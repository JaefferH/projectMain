import { redis } from "../../config/redis";

/** Optional cache. Without REDIS_URL, or when Redis fails, every call goes straight to the database. */
async function attempt<T>(fn: (client: NonNullable<typeof redis>) => Promise<T>): Promise<T | null> {
  if (!redis) return null;
  try {
    return await fn(redis);
  } catch (error) {
    console.warn("Cache unavailable:", error instanceof Error ? error.message : error);
    return null;
  }
}

export class CacheUtils {
  static keys = {
    userProfile: (userId: string) => `user:${userId}:profile`,
    dashboard: (userId: string) => `dashboard:${userId}`,
    announcements: (userId: string) => `announcements:${userId}`,
  };

  static async getOrSet<T>(key: string, fetchFn: () => Promise<T>, ttlSeconds = 300): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;
    const data = await fetchFn();
    if (data !== null && data !== undefined) await this.set(key, data, ttlSeconds);
    return data;
  }

  static async set(key: string, data: unknown, ttlSeconds = 300): Promise<void> {
    await attempt((r) => r.setex(key, ttlSeconds, JSON.stringify(data)));
  }

  static async get<T>(key: string): Promise<T | null> {
    const data = await attempt((r) => r.get(key));
    return data ? (JSON.parse(data) as T) : null;
  }

  static async delete(...keys: string[]): Promise<void> {
    if (keys.length) await attempt((r) => r.del(...keys));
  }

  static async invalidatePattern(pattern: string): Promise<void> {
    await attempt(async (r) => {
      const keys = await r.keys(pattern);
      if (keys.length) await r.del(...keys);
    });
  }
}
