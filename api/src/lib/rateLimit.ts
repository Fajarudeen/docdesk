import { rateLimit } from "express-rate-limit";

// Each question costs a Claude call, so cap them per IP. Default 20 an hour; override with ASK_LIMIT_PER_HOUR.
const limit = Number(process.env.ASK_LIMIT_PER_HOUR ?? 20);

export const askLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: Number.isFinite(limit) && limit > 0 ? limit : 20,
  standardHeaders: "draft-7", // RateLimit-* headers so clients can see their budget
  legacyHeaders: false,
  message: { error: "Too many questions from this address. Try again later." },
});
