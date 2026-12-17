import crypto from "node:crypto";

export function requireApiKey(req, res, next) {
  const expected = process.env.API_KEY || "";
  const supplied = req.get("x-api-key") || "";
  if (expected.length < 32) return res.status(500).json({ error: "Set API_KEY to a random secret of at least 32 characters." });
  const a = Buffer.from(supplied), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: "Unauthorized. Add your API key in Settings." });
  }
  next();
}
