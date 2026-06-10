import rateLimit from "express-rate-limit";

const createLimiter = (windowMs: number, max: number, message: string) =>
  rateLimit({
    windowMs,
    max,
    message: { error: message },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) =>
      (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
      req.socket.remoteAddress ||
      "unknown",
  });

export const globalLimiter = createLimiter(
  15 * 60 * 1000,
  300,
  "Too many requests, please try again later"
);

export const orderLimiter = createLimiter(
  60 * 60 * 1000,
  20,
  "Too many orders created from this IP, please try again later"
);

export const paymentLimiter = createLimiter(
  15 * 60 * 1000,
  15,
  "Too many payment requests, please try again later"
);

export const adminLimiter = createLimiter(
  15 * 60 * 1000,
  100,
  "Too many admin requests, please try again later"
);

export const searchLimiter = createLimiter(
  60 * 1000,
  60,
  "Too many search requests, please slow down"
);
