import { Router } from "express";
import jwt from "jsonwebtoken";
import { db, ordersTable, productsTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { requireAdmin } from "../middleware/adminAuth";
import { adminLimiter } from "../middleware/rateLimiter";

const router = Router();

// POST /api/admin/login — public, no auth required
// Checks ADMIN_PASSWORD env var and returns a signed JWT
router.post("/login", async (req, res) => {
  const { password } = req.body as { password?: string };

  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    logger.error("ADMIN_PASSWORD env var is not set");
    res.status(500).json({
      error: "Admin password not configured. Please set the ADMIN_PASSWORD environment variable.",
    });
    return;
  }

  if (!password || password !== adminPassword) {
    logger.warn("Admin login attempt with invalid password");
    res.status(401).json({ error: "Invalid password" });
    return;
  }

  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret) {
    logger.error("SUPABASE_JWT_SECRET env var is not set");
    res.status(500).json({ error: "Server misconfiguration: missing JWT secret" });
    return;
  }

  const token = jwt.sign(
    { sub: "admin", email: "admin@arpitthrift.com", role: "admin" },
    secret,
    { algorithm: "HS256", expiresIn: "7d" }
  );

  logger.info("Admin logged in successfully");
  res.json({ token });
});

// All routes below require admin auth
router.use(adminLimiter);
router.use(requireAdmin);

// GET /api/admin/stats
router.get("/stats", async (_req, res) => {
  try {
    const orders = await db.select().from(ordersTable);
    const products = await db.select().from(productsTable);

    const stats = {
      totalOrders: orders.length,
      pendingPayment: orders.filter((o) => o.status === "pending_payment").length,
      paymentVerified: orders.filter((o) => o.status === "payment_verified").length,
      shipped: orders.filter((o) => o.status === "shipped").length,
      delivered: orders.filter((o) => o.status === "delivered").length,
      totalRevenue: orders
        .filter((o) => ["payment_verified", "shipped", "delivered"].includes(o.status))
        .reduce((sum, o) => sum + parseFloat(o.totalAmount as string), 0),
      totalProducts: products.length,
    };

    res.json(stats);
  } catch (err) {
    logger.error({ err }, "Error getting admin stats");
    res.status(500).json({ error: "Failed to get admin stats" });
  }
});

// POST /api/admin/seed-products — insert sample ₹1 test products (idempotent)
const SAMPLE_PRODUCTS = [
  {
    name: "Vintage Bollywood Tee",
    description: "Retro-style tee featuring classic Bollywood poster art. Oversized fit, 100% cotton. Perfect for the streets of Mumbai.",
    price: "1.00",
    originalPrice: "599.00",
    images: [
      "https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=800&q=80",
      "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=800&q=80",
    ],
    category: "Tops",
    sizes: ["XS", "S", "M", "L", "XL", "XXL"],
    colors: ["Black", "White", "Cream"],
    inStock: true,
    stockCount: 50,
    isNew: true,
    isBestSeller: false,
    isFeatured: true,
    tags: ["bollywood", "vintage", "tee", "test"],
  },
  {
    name: "Desi Street Hoodie",
    description: "Heavy-weight fleece hoodie with \"Desi by Nature\" embroidery on the chest. Kangaroo pocket, drawstring hood.",
    price: "1.00",
    originalPrice: "1299.00",
    images: [
      "https://images.unsplash.com/photo-1556821840-3a63f15732ce?w=800&q=80",
      "https://images.unsplash.com/photo-1509942774463-acf339cf87d5?w=800&q=80",
    ],
    category: "Hoodies",
    sizes: ["S", "M", "L", "XL", "XXL"],
    colors: ["Black", "Olive", "Navy"],
    inStock: true,
    stockCount: 30,
    isNew: true,
    isBestSeller: true,
    isFeatured: true,
    tags: ["hoodie", "desi", "streetwear", "test"],
  },
  {
    name: "Mumbai Night Cargo Pants",
    description: "Multi-pocket cargo pants inspired by Mumbai's late-night street culture. Relaxed fit with adjustable straps.",
    price: "1.00",
    originalPrice: "1599.00",
    images: [
      "https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?w=800&q=80",
      "https://images.unsplash.com/photo-1594938298603-c8148c4b4daa?w=800&q=80",
    ],
    category: "Bottoms",
    sizes: ["28", "30", "32", "34", "36"],
    colors: ["Khaki", "Black", "Olive"],
    inStock: true,
    stockCount: 25,
    isNew: false,
    isBestSeller: true,
    isFeatured: true,
    tags: ["cargo", "pants", "streetwear", "mumbai", "test"],
  },
  {
    name: "Chai Wala Crewneck",
    description: "Cozy crewneck with hand-drawn chai cup graphic. Brushed fleece interior, ribbed cuffs and hem. The perfect winter layer.",
    price: "1.00",
    originalPrice: "899.00",
    images: [
      "https://images.unsplash.com/photo-1512400930990-e0bc0bd9d456?w=800&q=80",
      "https://images.unsplash.com/photo-1578768079052-aa76e52ff947?w=800&q=80",
    ],
    category: "Hoodies",
    sizes: ["S", "M", "L", "XL"],
    colors: ["Maroon", "Mustard", "Forest Green"],
    inStock: true,
    stockCount: 40,
    isNew: false,
    isBestSeller: false,
    isFeatured: false,
    tags: ["crewneck", "chai", "graphic", "test"],
  },
  {
    name: "Gully Gang Windbreaker",
    description: "Lightweight pullover windbreaker with reflective Devanagari script print. Water-resistant shell, mesh lining.",
    price: "1.00",
    originalPrice: "1899.00",
    images: [
      "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=800&q=80",
      "https://images.unsplash.com/photo-1539533018447-63fcce2678e3?w=800&q=80",
    ],
    category: "Jackets",
    sizes: ["S", "M", "L", "XL", "XXL"],
    colors: ["Black/Gold", "Navy/White"],
    inStock: true,
    stockCount: 20,
    isNew: true,
    isBestSeller: true,
    isFeatured: true,
    tags: ["windbreaker", "jacket", "reflective", "test"],
  },
  {
    name: "Delhi Drip Joggers",
    description: "Tapered joggers with subtle \"DL\" monogram and side-stripe. French terry fabric. Elastic waistband with drawstring.",
    price: "1.00",
    originalPrice: "999.00",
    images: [
      "https://images.unsplash.com/photo-1552902865-b72c031ac5ea?w=800&q=80",
      "https://images.unsplash.com/photo-1585518419759-7fe2e0fbf8a6?w=800&q=80",
    ],
    category: "Bottoms",
    sizes: ["S", "M", "L", "XL", "XXL"],
    colors: ["Charcoal", "Black", "Stone"],
    inStock: true,
    stockCount: 35,
    isNew: false,
    isBestSeller: false,
    isFeatured: false,
    tags: ["joggers", "delhi", "streetwear", "test"],
  },
  {
    name: "Bombay Beach Shorts",
    description: "Board shorts with hand-painted Marine Lines batik pattern. Quick-dry fabric. Two side pockets, back zip pocket.",
    price: "1.00",
    originalPrice: "799.00",
    images: [
      "https://images.unsplash.com/photo-1565084888279-aca607ecce0c?w=800&q=80",
      "https://images.unsplash.com/photo-1622302798291-a9a5571bc0f9?w=800&q=80",
    ],
    category: "Bottoms",
    sizes: ["S", "M", "L", "XL"],
    colors: ["Blue/White", "Black/Gold"],
    inStock: true,
    stockCount: 45,
    isNew: true,
    isBestSeller: false,
    isFeatured: false,
    tags: ["shorts", "bombay", "beach", "test"],
  },
  {
    name: "Aam Aadmi Bucket Hat",
    description: "100% cotton bucket hat with embroidered marigold flower motif. Adjustable size. Packable design for travel.",
    price: "1.00",
    originalPrice: "499.00",
    images: [
      "https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=800&q=80",
      "https://images.unsplash.com/photo-1521369909029-2afed882baee?w=800&q=80",
    ],
    category: "Accessories",
    sizes: ["One Size"],
    colors: ["Beige", "Black", "Olive"],
    inStock: true,
    stockCount: 60,
    isNew: false,
    isBestSeller: true,
    isFeatured: false,
    tags: ["hat", "bucket", "accessories", "test"],
  },
];

router.post("/seed-products", async (_req, res) => {
  try {
    const existing = await db.select().from(productsTable);
    const existingTestProducts = existing.filter((p) =>
      (p.tags as string[])?.includes("test")
    );

    if (existingTestProducts.length > 0) {
      return res.json({
        message: `${existingTestProducts.length} test products already exist. No duplicates added.`,
        count: existingTestProducts.length,
        skipped: true,
      });
    }

    const inserted = await db
      .insert(productsTable)
      .values(SAMPLE_PRODUCTS)
      .returning();

    logger.info({ count: inserted.length }, "Admin seeded sample test products");

    res.status(201).json({
      message: `${inserted.length} sample products added at ₹1 for payment gateway testing.`,
      count: inserted.length,
      products: inserted.map((p) => ({ id: p.id, name: p.name, price: p.price })),
    });
  } catch (err) {
    logger.error({ err }, "Error seeding products");
    res.status(500).json({ error: "Failed to seed products" });
  }
});

export default router;
