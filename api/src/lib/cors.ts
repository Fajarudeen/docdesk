import type { RequestHandler } from "express";

// The Next.js app runs on another origin (localhost:3000 in development), so the browser needs CORS headers.
// WEB_ORIGIN can hold several origins separated by commas.
const allowed = (process.env.WEB_ORIGIN ?? "http://localhost:3000").split(",").map((o) => o.trim());

export const cors: RequestHandler = (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowed.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Demo-Password");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
    res.setHeader("Access-Control-Expose-Headers", "RateLimit,RateLimit-Policy");
  }
  if (req.method === "OPTIONS") return void res.sendStatus(204);
  next();
};
