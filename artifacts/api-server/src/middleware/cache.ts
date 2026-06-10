/**
 * Simple in-memory TTL cache middleware for Express.
 * Use for public, read-only endpoints (products list, featured, etc.)
 * Automatically skips caching for non-GET requests or when Cache-Control: no-cache is sent.
 */

import { Request, Response, NextFunction } from "express";

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const store = new Map<string, CacheEntry>();

export function cacheMiddleware(ttlMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method !== "GET") { next(); return; }
    if (req.headers["cache-control"] === "no-cache") { next(); return; }

    const key = req.originalUrl;
    const entry = store.get(key);

    if (entry && entry.expiresAt > Date.now()) {
      res.setHeader("X-Cache", "HIT");
      res.setHeader("Cache-Control", `public, max-age=${Math.floor(ttlMs / 1000)}`);
      res.json(entry.data);
      return;
    }

    const originalJson = res.json.bind(res);
    res.json = (data: unknown) => {
      if (res.statusCode === 200) {
        store.set(key, { data, expiresAt: Date.now() + ttlMs });
        res.setHeader("X-Cache", "MISS");
        res.setHeader("Cache-Control", `public, max-age=${Math.floor(ttlMs / 1000)}`);
      }
      return originalJson(data);
    };

    next();
  };
}

export function invalidateCache(pattern?: string): void {
  if (!pattern) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.includes(pattern)) store.delete(key);
  }
}

export function cacheStats() {
  return { size: store.size, keys: [...store.keys()] };
}
