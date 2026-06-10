import { Request, Response, NextFunction } from "express";
import { logger } from "../lib/logger";

interface FailureRecord {
  count: number;
  firstSeen: number;
  blockedUntil?: number;
}

const failures = new Map<string, FailureRecord>();

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 20;
const BLOCK_DURATION_MS = 30 * 60 * 1000;

function getClientIp(req: Request): string {
  return (
    (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
    req.socket.remoteAddress ||
    "unknown"
  );
}

export function recordFailure(ip: string): void {
  const now = Date.now();
  const existing = failures.get(ip);

  if (!existing) {
    failures.set(ip, { count: 1, firstSeen: now });
    return;
  }

  if (now - existing.firstSeen > WINDOW_MS) {
    failures.set(ip, { count: 1, firstSeen: now });
    return;
  }

  existing.count++;

  if (existing.count >= MAX_FAILURES) {
    existing.blockedUntil = now + BLOCK_DURATION_MS;
    logger.warn(
      { ip, count: existing.count },
      "Suspicious activity detected: IP temporarily blocked"
    );
  }
}

export function isBlocked(ip: string): boolean {
  const record = failures.get(ip);
  if (!record?.blockedUntil) return false;
  if (Date.now() > record.blockedUntil) {
    failures.delete(ip);
    return false;
  }
  return true;
}

export function suspiciousActivityGuard(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const ip = getClientIp(req);

  if (isBlocked(ip)) {
    logger.warn({ ip, path: req.path }, "Blocked IP attempted access");
    res.status(429).json({
      error: "Too many failed attempts. Please try again later.",
    });
    return;
  }

  next();
}

export function trackFailedResponse(req: Request, res: Response, next: NextFunction): void {
  const ip = getClientIp(req);
  const originalEnd = res.end.bind(res);

  (res as any).end = function (...args: any[]) {
    if (res.statusCode === 401 || res.statusCode === 403) {
      recordFailure(ip);
    }
    return originalEnd(...args);
  };

  next();
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, record] of failures.entries()) {
    const expired =
      !record.blockedUntil && now - record.firstSeen > WINDOW_MS;
    const unblocked =
      record.blockedUntil && now > record.blockedUntil;
    if (expired || unblocked) {
      failures.delete(ip);
    }
  }
}, 5 * 60 * 1000);
