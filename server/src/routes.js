import { Router } from "express";
import multer from "multer";
import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { Readable } from "node:stream";
import { getDB, getBucket } from "./db.js";

const router = Router();
const maxMb = Number(process.env.MAX_FILE_SIZE_MB || 20);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxMb * 1024 * 1024, files: 1 } });
const oid = id => ObjectId.isValid(id) ? new ObjectId(id) : null;
const cleanName = name => String(name || "Untitled").trim().slice(0, 180);
const fileDto = f => ({
  id: f._id.toString(), name: f.filename, size: f.length,
  type: f.metadata?.contentType || "application/octet-stream",
  folderId: f.metadata?.folderId || null, createdAt: f.uploadDate
});
const folderDto = f => ({ id: f._id.toString(), name: f.name, parentId: f.parentId || null, createdAt: f.createdAt });

router.get("/overview", async (_req, res, next) => {
  try {
    const db = getDB();
    const [fileCount, folderCount, bytes] = await Promise.all([
      db.collection("drive.files").countDocuments({}),
      db.collection("folders").countDocuments({}),
      db.collection("drive.files").aggregate([{ $group: { _id: null, total: { $sum: "$length" } } }]).toArray()
    ]);
    res.json({ fileCount, folderCount, usedBytes: bytes[0]?.total || 0, maxBytes: 512 * 1024 * 1024 });
  } catch (e) { next(e); }
});

router.get("/folders", async (req, res, next) => {
  try {
    const parentId = req.query.parentId || null;
    const query = parentId ? { parentId } : { $or: [{ parentId: null }, { parentId: { $exists: false } }] };
    const folders = await getDB().collection("folders").find(query).sort({ name: 1 }).toArray();
    res.json(folders.map(folderDto));
  } catch (e) { next(e); }
});

router.post("/folders", async (req, res, next) => {
  try {
    const name = cleanName(req.body.name);
    if (!name) return res.status(400).json({ error: "Folder name is required." });
    const parentId = req.body.parentId || null;
    if (parentId && !oid(parentId)) return res.status(400).json({ error: "Invalid parent folder." });
    if (parentId && !await getDB().collection("folders").findOne({ _id: oid(parentId) })) return res.status(404).json({ error: "Parent folder not found." });
    const folder = { name, parentId, createdAt: new Date() };
    const result = await getDB().collection("folders").insertOne(folder);
    res.status(201).json(folderDto({ ...folder, _id: result.insertedId }));
  } catch (e) { next(e); }
});

router.patch("/folders/:id", async (req, res, next) => {
  try {
    const id = oid(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid folder ID." });
    const name = cleanName(req.body.name);
    if (!name) return res.status(400).json({ error: "Folder name is required." });
    const result = await getDB().collection("folders").updateOne({ _id: id }, { $set: { name } });
    if (!result.matchedCount) return res.status(404).json({ error: "Folder not found." });
    res.json({ success: true });
  } catch (e) { next(e); }
});

router.delete("/folders/:id", async (req, res, next) => {
  try {
    const id = oid(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid folder ID." });
    const folderId = id.toString();
    const childFolders = await getDB().collection("folders").countDocuments({ parentId: folderId });
    const childFiles = await getDB().collection("drive.files").countDocuments({ "metadata.folderId": folderId });
    if (childFolders || childFiles) return res.status(409).json({ error: "Folder is not empty. Move or delete its contents first." });
    const result = await getDB().collection("folders").deleteOne({ _id: id });
    if (!result.deletedCount) return res.status(404).json({ error: "Folder not found." });
    await getDB().collection("shares").deleteMany({ resourceType: "folder", resourceId: folderId });
    res.json({ success: true });
  } catch (e) { next(e); }
});

router.get("/files", async (req, res, next) => {
  try {
    const folderId = req.query.folderId || null;
    const filter = folderId ? { "metadata.folderId": folderId } : { $or: [{ "metadata.folderId": null }, { "metadata.folderId": { $exists: false } }] };
    const page = Math.max(Number(req.query.page || 1), 1);
    const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 200);
    const [files, total] = await Promise.all([
      getBucket().find(filter).sort({ uploadDate: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
      getDB().collection("drive.files").countDocuments(filter)
    ]);
    res.json({ files: files.map(fileDto), total, page, limit });
  } catch (e) { next(e); }
});

router.post("/files/upload", upload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Choose a file to upload using form field 'file'." });
    const folderId = req.body.folderId || null;
    if (folderId && (!oid(folderId) || !await getDB().collection("folders").findOne({ _id: oid(folderId) }))) {
      return res.status(400).json({ error: "Selected folder does not exist." });
    }
    const contentType = req.file.mimetype || "application/octet-stream";
    const stream = getBucket().openUploadStream(cleanName(req.file.originalname), {
      contentType,
      metadata: { contentType, folderId, originalName: req.file.originalname }
    });
    stream.on("error", next);
    stream.on("finish", () => res.status(201).json({
      file: { id: stream.id.toString(), name: req.file.originalname, size: req.file.size, type: contentType, folderId }
    }));
    Readable.from([req.file.buffer]).pipe(stream);
  } catch (e) { next(e); }
});

// Stream a private file download (the /api middleware enforces the owner API key).
router.get("/files/:id/download", async (req, res, next) => {
  try {
    const id = oid(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid file ID." });
    const file = await getDB().collection("drive.files").findOne({ _id: id });
    if (!file) return res.status(404).json({ error: "File not found." });
    streamGridFsFile(id, file, res, "attachment");
  } catch (e) { next(e); }
});

// Inline endpoint used by authenticated image previews.
router.get("/files/:id/view", async (req, res, next) => {
  try {
    const id = oid(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid file ID." });
    const file = await getDB().collection("drive.files").findOne({ _id: id });
    if (!file) return res.status(404).json({ error: "File not found." });
    streamGridFsFile(id, file, res, "inline");
  } catch (e) { next(e); }
});

function streamGridFsFile(id, file, res, disposition) {
  const type = file.metadata?.contentType || "application/octet-stream";
  res.setHeader("Content-Type", type);
  res.setHeader("Content-Length", file.length);
  res.setHeader("Content-Disposition", `${disposition}; filename*=UTF-8''${encodeURIComponent(file.filename)}`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  const stream = getBucket().openDownloadStream(id);
  stream.on("error", error => {
    if (!res.headersSent) res.status(404).json({ error: "File data not found." });
    else res.destroy(error);
  });
  stream.pipe(res);
}

router.patch("/files/:id", async (req, res, next) => {
  try {
    const id = oid(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid file ID." });
    const update = {};
    if (req.body.name) update.filename = cleanName(req.body.name);
    if (Object.prototype.hasOwnProperty.call(req.body, "folderId")) {
      const folderId = req.body.folderId || null;
      if (folderId && (!oid(folderId) || !await getDB().collection("folders").findOne({ _id: oid(folderId) }))) return res.status(400).json({ error: "Folder not found." });
      update["metadata.folderId"] = folderId;
    }
    const result = await getDB().collection("drive.files").updateOne({ _id: id }, { $set: update });
    if (!result.matchedCount) return res.status(404).json({ error: "File not found." });
    res.json({ success: true });
  } catch (e) { next(e); }
});

router.delete("/files/:id", async (req, res, next) => {
  try {
    const id = oid(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid file ID." });
    const file = await getDB().collection("drive.files").findOne({ _id: id });
    if (!file) return res.status(404).json({ error: "File not found." });
    await getBucket().delete(id);
    await getDB().collection("shares").deleteMany({ resourceType: "file", resourceId: id.toString() });
    res.json({ success: true });
  } catch (e) { next(e); }
});

router.post("/shares", async (req, res, next) => {
  try {
    const { resourceType, resourceId } = req.body;
    if (!["file", "folder"].includes(resourceType) || !oid(resourceId)) return res.status(400).json({ error: "Provide a valid file or folder resource." });
    const collection = resourceType === "file" ? "drive.files" : "folders";
    const resource = await getDB().collection(collection).findOne({ _id: oid(resourceId) });
    if (!resource) return res.status(404).json({ error: "Resource not found." });
    const token = crypto.randomBytes(24).toString("base64url");
    await getDB().collection("shares").insertOne({ token, resourceType, resourceId: resourceId.toString(), createdAt: new Date() });
    const base = (process.env.PUBLIC_APP_URL || "http://localhost:5173").replace(/\/$/, "");
    res.status(201).json({ url: `${base}/share/${token}`, token });
  } catch (e) { next(e); }
});

export default router;
