import IORedis from 'ioredis';

const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_WINDOW_SECONDS = 15 * 60; // 15 minutes

interface MemoryEntry {
  count: number;
  resetAt: number;
}

const globalRateLimitState = globalThis as unknown as {
  rateLimitMemory?: Map<string, MemoryEntry>;
  rateLimitRedis?: IORedis | null;
};

function getMemoryStore(): Map<string, MemoryEntry> {
  if (!globalRateLimitState.rateLimitMemory) {
    globalRateLimitState.rateLimitMemory = new Map<string, MemoryEntry>();
  }
  return globalRateLimitState.rateLimitMemory;
}

function getRedisClient(): IORedis | null {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (!redisUrl) return null;

  if (globalRateLimitState.rateLimitRedis === undefined) {
    try {
      const client = new IORedis(redisUrl, {
        maxRetriesPerRequest: 1,
        lazyConnect: true,
        enableOfflineQueue: false,
      });
      client.on('error', () => {
        // Fallback silently to in-memory window if Redis disconnects
      });
      globalRateLimitState.rateLimitRedis = client;
    } catch {
      globalRateLimitState.rateLimitRedis = null;
    }
  }
  return globalRateLimitState.rateLimitRedis;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

function normalizeKey(key: string): string {
  return `rl:${key.toLowerCase().trim()}`;
}

export async function checkRateLimit(
  key: string,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
  windowSeconds = DEFAULT_WINDOW_SECONDS
): Promise<RateLimitResult> {
  const storeKey = normalizeKey(key);
  const redis = getRedisClient();

  if (redis) {
    try {
      const raw = await redis.get(storeKey);
      const count = raw ? parseInt(raw, 10) : 0;
      if (count >= maxAttempts) {
        const ttl = await redis.ttl(storeKey);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: ttl > 0 ? ttl : windowSeconds,
        };
      }
      return {
        allowed: true,
        remaining: Math.max(0, maxAttempts - count),
        retryAfterSeconds: 0,
      };
    } catch {
      // Fall through to memory store
    }
  }

  const store = getMemoryStore();
  const now = Date.now();
  const existing = store.get(storeKey);

  if (!existing || existing.resetAt <= now) {
    if (existing) store.delete(storeKey);
    return { allowed: true, remaining: maxAttempts, retryAfterSeconds: 0 };
  }

  if (existing.count >= maxAttempts) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - existing.count),
    retryAfterSeconds: 0,
  };
}

export async function recordFailedAttempt(
  key: string,
  windowSeconds = DEFAULT_WINDOW_SECONDS
): Promise<number> {
  const storeKey = normalizeKey(key);
  const redis = getRedisClient();

  if (redis) {
    try {
      const count = await redis.incr(storeKey);
      if (count === 1) {
        await redis.expire(storeKey, windowSeconds);
      }
      return count;
    } catch {
      // Fall through to memory store
    }
  }

  const store = getMemoryStore();
  const now = Date.now();
  const existing = store.get(storeKey);

  if (!existing || existing.resetAt <= now) {
    store.set(storeKey, {
      count: 1,
      resetAt: now + windowSeconds * 1000,
    });
    return 1;
  }

  existing.count += 1;
  store.set(storeKey, existing);
  return existing.count;
}

export async function resetRateLimit(key: string): Promise<void> {
  const storeKey = normalizeKey(key);
  const redis = getRedisClient();

  if (redis) {
    try {
      await redis.del(storeKey);
    } catch {
      // Ignore Redis errors on cleanup
    }
  }

  getMemoryStore().delete(storeKey);
}
