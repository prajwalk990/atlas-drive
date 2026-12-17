import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDB, getBucket } from "./db.js";

const router = Router();
const oid = id => ObjectId.isValid(id) ? new ObjectId(id) : null;
const dto = f => ({ id: f._id.toString(), name: f.filename, size: f.length, type: f.metadata?.contentType || "application/octet-stream" });

router.get("/:token", async (req, res, next) => {
  try {
    const share = await getDB().collection("shares").findOne({ token: req.params.token });
    if (!share) return res.status(404).json({ error: "This share link is invalid or has been revoked." });
    if (share.resourceType === "file") {
      const file = await getDB().collection("drive.files").findOne({ _id: oid(share.resourceId) });
      if (!file) return res.status(404).json({ error: "Shared file no longer exists." });
      return res.json({ type: "file", file: dto(file), downloadUrl: `/api/public/${share.token}/download` });
    }
    const folder = await getDB().collection("folders").findOne({ _id: oid(share.resourceId) });
    if (!folder) return res.status(404).json({ error: "Shared folder no longer exists." });
    const files = await getBucket().find({ "metadata.folderId": share.resourceId }).sort({ uploadDate: -1 }).toArray();
    res.json({ type: "folder", folder: { id: folder._id.toString(), name: folder.name }, files: files.map(f => ({
      ...dto(f), downloadUrl: `/api/public/${share.token}/files/${f._id.toString()}/download`
    })) });
  } catch (e) { next(e); }
});

router.get("/:token/download", async (req, res, next) => {
  try {
    const share = await getDB().collection("shares").findOne({ token: req.params.token, resourceType: "file" });
    if (!share) return res.status(404).json({ error: "File share not found." });
    await sendFile(share.resourceId, res);
  } catch (e) { next(e); }
});

router.get("/:token/files/:fileId/download", async (req, res, next) => {
  try {
    const share = await getDB().collection("shares").findOne({ token: req.params.token, resourceType: "folder" });
    const id = oid(req.params.fileId);
    if (!share || !id) return res.status(404).json({ error: "Shared file not found." });
    const file = await getDB().collection("drive.files").findOne({ _id: id, "metadata.folderId": share.resourceId });
    if (!file) return res.status(404).json({ error: "File is not part of this shared folder." });
    await sendFile(file._id.toString(), res);
  } catch (e) { next(e); }
});

async function sendFile(idString, res) {
  const id = oid(idString);
  const file = await getDB().collection("drive.files").findOne({ _id: id });
  if (!file) return res.status(404).json({ error: "File not found." });
  const type = file.metadata?.contentType || "application/octet-stream";
  const inline = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"].includes(type);
  res.setHeader("Content-Type", type);
  res.setHeader("Content-Length", file.length);
  res.setHeader("Content-Disposition", `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.filename)}`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  getBucket().openDownloadStream(id).on("error", e => res.destroy(e)).pipe(res);
}

export default router;
