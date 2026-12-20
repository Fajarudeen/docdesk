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
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
}
