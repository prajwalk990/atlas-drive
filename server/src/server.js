import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { connectDB, closeDB } from "./db.js";
import { requireApiKey } from "./auth.js";
import routes from "./routes.js";
import publicRoutes from "./publicRoutes.js";

const app = express();
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
const origins = (process.env.CLIENT_ORIGIN || "http://localhost:5173").split(",").map(x => x.trim());
app.use(cors({ origin: origins }));
app.use(express.json({ limit: "1mb" }));
app.get("/health", (_req, res) => res.json({ success: true, status: "healthy" }));

app.use("/api/public", rateLimit({ windowMs: 15 * 60 * 1000, limit: 120 }), publicRoutes);
app.use("/api", requireApiKey, rateLimit({ windowMs: 15 * 60 * 1000, limit: 400 }), routes);

app.use((err, _req, res, _next) => {
  console.error(err);
  if (err?.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: `File exceeds ${process.env.MAX_FILE_SIZE_MB || 20} MB upload limit.` });
  if (err?.name === "MulterError") return res.status(400).json({ error: err.message });
  res.status(500).json({ error: "Server error. Check server logs." });
});

await connectDB();
const port = Number(process.env.PORT || 5000);
const server = app.listen(port, () => console.log(`API ready at http://localhost:${port}`));
async function shutdown() { server.close(); await closeDB(); process.exit(0); }
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
