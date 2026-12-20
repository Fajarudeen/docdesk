import { Queue } from "bullmq";
import { Redis } from "ioredis";

// BullMQ needs a ready-made ioredis client under ESM. Workers block on Redis, so each
// Queue/Worker gets its own connection, and maxRetriesPerRequest must be null.
export const createRedis = () =>
  new Redis({
    host: process.env.REDIS_HOST ?? "localhost",
    port: Number(process.env.REDIS_PORT ?? 6379),
    maxRetriesPerRequest: null,
  });

export type IngestJob = { documentId: number; filename: string; base64: string };

export const ingestQueue = new Queue<IngestJob>("ingest", { connection: createRedis() });
