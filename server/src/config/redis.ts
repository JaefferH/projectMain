import Redis from "ioredis";
import { env } from "./env";

/** Optional cache. Without REDIS_URL everything reads straight from the database. */
export const redis: Redis | null = env.redisUrl
  ? new Redis(env.redisUrl, { maxRetriesPerRequest: 1, enableOfflineQueue: false })
  : null;

redis?.on("error", (error) => console.warn("Redis unavailable:", error.message));
