import type { NextFunction, Request, RequestHandler, Response } from "express";
import multer from "multer";

// Express 4 does not catch errors thrown in async handlers, and Node 22 exits on an
// unhandled rejection. Wrapping each async route sends the error to the error handler instead.
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (res.headersSent) return res.end();
  // Upload problems (file too large, wrong field name) are the caller's mistake, not a crash.
  if (err instanceof multer.MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return res.status(status).json({ error: err.message, field: err.field });
  }
  // Bad JSON or an oversized body from express.json() is the caller's mistake too.
  const parseErr = err as { type?: string; status?: number };
  if (parseErr.type === "entity.parse.failed") return res.status(400).json({ error: "Request body is not valid JSON" });
  if (parseErr.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large" });
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
}
