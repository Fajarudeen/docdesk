import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

// Demo mode keeps a public deployment safe: visitors can ask questions about the documents that are already
// indexed, but cannot upload their own unless they know the demo password.
//   DEMO_MODE=true                  uploads are off for everyone
//   DEMO_MODE=true + DEMO_PASSWORD  uploads work only with the password (header X-Demo-Password)
// With DEMO_MODE unset, uploads are open as usual.
export type UploadAccess = "open" | "password" | "disabled";

export const demoMode = ["1", "true", "yes"].includes((process.env.DEMO_MODE ?? "").toLowerCase());
const demoPassword = process.env.DEMO_PASSWORD ?? "";

export function uploadAccess(demo = demoMode, password = demoPassword): UploadAccess {
  if (!demo) return "open";
  return password ? "password" : "disabled";
}

// Constant-time comparison so response timing doesn't leak how much of the password was right.
export function passwordMatches(supplied: string | undefined, expected = demoPassword): boolean {
  if (!supplied || !expected) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const uploadGuard: RequestHandler = (req, res, next) => {
  const access = uploadAccess();
  if (access === "open") return next();
  if (access === "disabled") return void res.status(403).json({ error: "Adding and removing documents is turned off in this demo." });
  if (passwordMatches(req.get("x-demo-password"))) return next();
  res.status(401).json({ error: "Adding or removing documents needs the demo password." });
};
