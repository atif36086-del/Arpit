import { Request, Response, NextFunction } from "express";
import { z, ZodSchema } from "zod";

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const errors = result.error.errors.map((e) => ({
        field: e.path.join("."),
        message: e.message,
      }));
      res.status(400).json({ error: "Validation failed", details: errors });
      return;
    }
    req.body = result.data;
    next();
  };
}

export function validateQuery<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      const errors = result.error.errors.map((e) => ({
        field: e.path.join("."),
        message: e.message,
      }));
      res.status(400).json({ error: "Validation failed", details: errors });
      return;
    }
    req.query = result.data as any;
    next();
  };
}

const ALLOWED_CATEGORIES = [
  "caps",
  "shirts",
  "pants",
  "jackets",
  "accessories",
  "shoes",
  "other",
];

export const orderSchema = z.object({
  fullName: z
    .string()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name too long")
    .regex(/^[a-zA-Z\s.'-]+$/, "Name contains invalid characters"),
  phone: z
    .string()
    .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number"),
  address: z.string().min(10, "Address too short").max(500, "Address too long"),
  city: z
    .string()
    .min(2, "City required")
    .max(100, "City too long")
    .regex(/^[a-zA-Z\s.'-]+$/, "City contains invalid characters"),
  state: z
    .string()
    .min(2, "State required")
    .max(100, "State too long")
    .regex(/^[a-zA-Z\s]+$/, "State contains invalid characters"),
  pincode: z.string().regex(/^\d{6}$/, "Enter a valid 6-digit pincode"),
  email: z.string().email("Enter a valid email address").max(200).optional().or(z.literal("")),
  notes: z.string().max(500, "Notes too long").optional(),
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        productName: z.string().max(200),
        productImage: z.string().max(500).or(z.literal("")).optional(),
        quantity: z.number().int().min(1).max(10),
        size: z.string().max(20).nullable().optional(),
        color: z.string().max(50).nullable().optional(),
      })
    )
    .min(1, "Cart is empty")
    .max(20, "Too many items"),
});

export const productSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  price: z.number().positive().max(1000000),
  originalPrice: z.number().positive().max(1000000).nullable().optional(),
  images: z
    .array(z.string().max(500))
    .max(10)
    .default([]),
  category: z.string().min(1).max(50),
  sizes: z.array(z.string().max(20)).max(20).default([]),
  colors: z.array(z.string().max(50)).max(20).default([]),
  inStock: z.boolean().default(true),
  stockCount: z.number().int().min(0).max(10000).nullable().optional(),
  isNew: z.boolean().default(false),
  isBestSeller: z.boolean().default(false),
  isFeatured: z.boolean().default(false),
  tags: z.array(z.string().max(50)).max(20).default([]),
});

export const productPatchSchema = productSchema.partial();

export const paymentCreateSchema = z.object({
  orderId: z.number().int().positive(),
});

export const paymentVerifySchema = z.object({
  razorpay_order_id: z.string().min(1).max(100),
  razorpay_payment_id: z.string().min(1).max(100),
  razorpay_signature: z.string().min(1).max(200),
  orderId: z.number().int().positive(),
});

export const orderStatusSchema = z.object({
  status: z.enum([
    "pending_payment",
    "payment_verified",
    "shipped",
    "delivered",
    "cancelled",
  ]),
});

export const pushSubscribeSchema = z.object({
  endpoint: z.string().url().max(500),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(100),
  }),
});
