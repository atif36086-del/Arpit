import { Router } from "express";
import { db, productsTable } from "@workspace/db";
import { eq, ilike, and, desc, asc, sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import { requireAdmin } from "../middleware/adminAuth";
import { adminLimiter, searchLimiter } from "../middleware/rateLimiter";
import { validateBody, productSchema, productPatchSchema } from "../middleware/validate";
import { cacheMiddleware, invalidateCache } from "../middleware/cache";

const router = Router();
const PRODUCTS_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// GET /api/products — public, search-rate-limited, cached
router.get("/", searchLimiter, cacheMiddleware(PRODUCTS_CACHE_TTL), async (req, res) => {
  try {
    const { category, search, sortBy, inStock } = req.query as Record<string, string>;

    const conditions = [];
    if (category) conditions.push(eq(productsTable.category, category));
    if (inStock === "true") conditions.push(eq(productsTable.inStock, true));
    if (search) {
      const safe = search.slice(0, 100).replace(/[%_\\]/g, (c) => `\\${c}`);
      conditions.push(ilike(productsTable.name, `%${safe}%`));
    }

    let finalQuery: any =
      conditions.length > 0
        ? db.select().from(productsTable).where(and(...conditions))
        : db.select().from(productsTable);

    if (sortBy === "price_asc") finalQuery = finalQuery.orderBy(asc(sql`price::numeric`));
    else if (sortBy === "price_desc") finalQuery = finalQuery.orderBy(desc(sql`price::numeric`));
    else if (sortBy === "popular") finalQuery = finalQuery.orderBy(desc(productsTable.isBestSeller));
    else finalQuery = finalQuery.orderBy(desc(productsTable.createdAt));

    const products = await finalQuery;
    res.json(products.map(formatProduct));
  } catch (err) {
    logger.error({ err }, "Error listing products");
    res.status(500).json({ error: "Failed to list products" });
  }
});

// GET /api/products/featured — public, cached
router.get("/featured", cacheMiddleware(PRODUCTS_CACHE_TTL), async (_req, res) => {
  try {
    const allProducts = await db
      .select()
      .from(productsTable)
      .where(eq(productsTable.inStock, true));
    const featured = allProducts.filter((p) => p.isFeatured).slice(0, 6);
    const newArrivals = allProducts.filter((p) => p.isNew).slice(0, 6);
    const bestSellers = allProducts.filter((p) => p.isBestSeller).slice(0, 6);
    res.json({
      featured: featured.map(formatProduct),
      newArrivals: newArrivals.map(formatProduct),
      bestSellers: bestSellers.map(formatProduct),
    });
  } catch (err) {
    logger.error({ err }, "Error getting featured products");
    res.status(500).json({ error: "Failed to get featured products" });
  }
});

// GET /api/products/:id — public
router.get("/:id", async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "Invalid ID" });

    const [product] = await db
      .select()
      .from(productsTable)
      .where(eq(productsTable.id, id));
    if (!product) return res.status(404).json({ error: "Product not found" });

    res.json(formatProduct(product));
  } catch (err) {
    logger.error({ err }, "Error getting product");
    res.status(500).json({ error: "Failed to get product" });
  }
});

// POST /api/products — admin only
router.post("/", adminLimiter, requireAdmin, validateBody(productSchema), async (req, res) => {
  try {
    const body = req.body;
    const [product] = await db
      .insert(productsTable)
      .values({
        name: body.name,
        description: body.description,
        price: String(body.price),
        originalPrice: body.originalPrice != null ? String(body.originalPrice) : null,
        images: body.images,
        category: body.category,
        sizes: body.sizes,
        colors: body.colors,
        inStock: body.inStock,
        stockCount: body.stockCount,
        isNew: body.isNew,
        isBestSeller: body.isBestSeller,
        isFeatured: body.isFeatured,
        tags: body.tags,
      })
      .returning();
    invalidateCache("/api/products");
    logger.info({ productId: product.id }, "Admin created product");
    res.status(201).json(formatProduct(product));
  } catch (err) {
    logger.error({ err }, "Error creating product");
    res.status(500).json({ error: "Failed to create product" });
  }
});

// PATCH /api/products/:id — admin only
router.patch("/:id", adminLimiter, requireAdmin, validateBody(productPatchSchema), async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "Invalid ID" });

    const body = req.body;
    const updates: Record<string, any> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.description !== undefined) updates.description = body.description;
    if (body.price !== undefined) updates.price = String(body.price);
    if (body.originalPrice !== undefined)
      updates.originalPrice = body.originalPrice != null ? String(body.originalPrice) : null;
    if (body.images !== undefined) updates.images = body.images;
    if (body.category !== undefined) updates.category = body.category;
    if (body.sizes !== undefined) updates.sizes = body.sizes;
    if (body.colors !== undefined) updates.colors = body.colors;
    if (body.inStock !== undefined) updates.inStock = body.inStock;
    if (body.stockCount !== undefined) updates.stockCount = body.stockCount;
    if (body.isNew !== undefined) updates.isNew = body.isNew;
    if (body.isBestSeller !== undefined) updates.isBestSeller = body.isBestSeller;
    if (body.isFeatured !== undefined) updates.isFeatured = body.isFeatured;
    if (body.tags !== undefined) updates.tags = body.tags;

    const [product] = await db
      .update(productsTable)
      .set(updates)
      .where(eq(productsTable.id, id))
      .returning();
    if (!product) return res.status(404).json({ error: "Product not found" });

    invalidateCache("/api/products");
    logger.info({ productId: id }, "Admin updated product");
    res.json(formatProduct(product));
  } catch (err) {
    logger.error({ err }, "Error updating product");
    res.status(500).json({ error: "Failed to update product" });
  }
});

// DELETE /api/products/:id — admin only
router.delete("/:id", adminLimiter, requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "Invalid ID" });

    await db.delete(productsTable).where(eq(productsTable.id, id));
    invalidateCache("/api/products");
    logger.info({ productId: id }, "Admin deleted product");
    res.status(204).send();
  } catch (err) {
    logger.error({ err }, "Error deleting product");
    res.status(500).json({ error: "Failed to delete product" });
  }
});

function formatProduct(p: any) {
  return {
    ...p,
    price: parseFloat(p.price),
    originalPrice: p.originalPrice != null ? parseFloat(p.originalPrice) : null,
    createdAt: p.createdAt instanceof Date ? p.createdAt.toISOString() : p.createdAt,
  };
}

export default router;
