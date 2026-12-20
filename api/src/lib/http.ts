import type { NextFunction, Request, RequestHandler, Response } from "express";

// Express 4 does not catch errors thrown in async handlers, and Node 22 exits on an
// unhandled rejection. Wrapping each async route sends the error to the error handler instead.
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  console.error(err);
  if (res.headersSent) return res.end();
  res.status(500).json({ error: "Internal server error" });
}
