import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { logger } from "../lib/logger";

export interface AuthenticatedRequest extends Request {
  adminUser?: { sub: string; email?: string };
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers["authorization"];
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized: missing token" });
    return;
  }

  const token = authHeader.slice(7);
  const secret = process.env.SUPABASE_JWT_SECRET;

  if (!secret) {
    logger.error("SUPABASE_JWT_SECRET is not configured");
    res.status(500).json({ error: "Server misconfiguration" });
    return;
  }

  try {
    const decoded = jwt.verify(token, secret, { algorithms: ["HS256"] }) as jwt.JwtPayload;
    req.adminUser = { sub: decoded.sub as string, email: decoded.email as string | undefined };
    next();
  } catch (err) {
    logger.warn({ err }, "Admin auth failed: invalid token");
    res.status(401).json({ error: "Unauthorized: invalid token" });
  }
}
