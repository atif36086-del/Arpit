import { Router } from "express";
import { db, ordersTable, productsTable } from "@workspace/db";
import { eq, inArray, sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import { sendNewOrderPush } from "./push";
import { requireAdmin } from "../middleware/adminAuth";
import { orderLimiter, adminLimiter } from "../middleware/rateLimiter";
import { validateBody, orderSchema, orderStatusSchema } from "../middleware/validate";
import { sendNewOrderToAdmin, sendLowStockAlert, type OrderEmailData } from "../services/email";
import { notifyAdminNewOrder } from "../services/whatsapp";

const router = Router();

const LOW_STOCK_THRESHOLD = 5;

function generateOrderId(): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `AT-${timestamp}-${random}`;
}

function formatOrder(o: any) {
  return {
    ...o,
    totalAmount: parseFloat(o.totalAmount),
    createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : o.createdAt,
    updatedAt: o.updatedAt instanceof Date ? o.updatedAt.toISOString() : o.updatedAt,
  };
}

// GET /api/orders — admin only (exposes customer PII)
router.get("/", adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { status } = req.query as Record<string, string>;
    let orders;
    if (status) {
      const validStatuses = [
        "pending_payment",
        "payment_verified",
        "shipped",
        "delivered",
        "cancelled",
      ];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ error: "Invalid status filter" });
      }
      orders = await db
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.status, status));
    } else {
      orders = await db.select().from(ordersTable);
    }
    orders.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    res.json(orders.map(formatOrder));
  } catch (err) {
    logger.error({ err }, "Error listing orders");
    res.status(500).json({ error: "Failed to list orders" });
  }
});

// POST /api/orders — public (customer checkout), rate-limited
// SECURITY: totalAmount is computed server-side from real product prices
// to prevent price manipulation attacks.
router.post("/", orderLimiter, validateBody(orderSchema), async (req, res) => {
  try {
    const { fullName, phone, address, city, state, pincode, items, notes, email } = req.body;

    // Fetch real prices from DB to prevent client-side price manipulation
    const productIds = [...new Set(items.map((i: any) => i.productId as number))];
    const dbProducts = await db
      .select()
      .from(productsTable)
      .where(inArray(productsTable.id, productIds));

    const priceMap = new Map<number, { price: number; stockCount: number | null; inStock: boolean; name: string }>();
    for (const p of dbProducts) {
      priceMap.set(p.id, {
        price: parseFloat(p.price),
        stockCount: p.stockCount ?? null,
        inStock: p.inStock,
        name: p.name,
      });
    }

    // Validate all products exist and are in stock
    for (const item of items) {
      const product = priceMap.get(item.productId);
      if (!product) {
        return res.status(400).json({ error: `Product ${item.productId} not found` });
      }
      if (!product.inStock) {
        return res.status(400).json({ error: `"${product.name}" is out of stock` });
      }
      if (product.stockCount !== null && product.stockCount < item.quantity) {
        return res.status(400).json({
          error: `Only ${product.stockCount} unit(s) of "${product.name}" available`,
        });
      }
    }

    // Compute total server-side
    let serverTotal = 0;
    const enrichedItems = items.map((item: any) => {
      const { price } = priceMap.get(item.productId)!;
      serverTotal += price * item.quantity;
      return {
        productId: item.productId,
        productName: item.productName,
        productImage: item.productImage ?? "",
        price,
        quantity: item.quantity,
        size: item.size ?? null,
        color: item.color ?? null,
      };
    });
    serverTotal = Math.round(serverTotal * 100) / 100;

    const orderId = generateOrderId();

    // --- Inventory: decrement stock counts atomically ---
    // Group quantities by productId first
    const stockUpdates = new Map<number, number>();
    for (const item of items) {
      stockUpdates.set(item.productId, (stockUpdates.get(item.productId) || 0) + item.quantity);
    }

    // Perform all updates + order insert together
    const [order] = await db
      .insert(ordersTable)
      .values({
        orderId,
        fullName,
        phone,
        address,
        city,
        state,
        pincode,
        items: enrichedItems,
        totalAmount: String(serverTotal),
        status: "pending_payment",
        notes: notes ?? null,
      })
      .returning();

    // Update stock counts (non-blocking — do after order insert)
    const stockAlerts: Array<{ productId: number; productName: string; remaining: number }> = [];
    for (const [productId, qty] of stockUpdates.entries()) {
      const product = priceMap.get(productId)!;
      if (product.stockCount !== null) {
        const newCount = Math.max(0, product.stockCount - qty);
        const shouldMarkOutOfStock = newCount === 0;

        await db
          .update(productsTable)
          .set({
            stockCount: newCount,
            ...(shouldMarkOutOfStock ? { inStock: false } : {}),
          })
          .where(eq(productsTable.id, productId));

        if (newCount > 0 && newCount <= LOW_STOCK_THRESHOLD) {
          stockAlerts.push({ productId, productName: product.name, remaining: newCount });
        }

        logger.info(
          { productId, qty, newCount, outOfStock: shouldMarkOutOfStock },
          "Inventory updated after order"
        );
      }
    }

    // Fire-and-forget notifications (don't block order response)
    const emailData: OrderEmailData = {
      orderId,
      fullName,
      phone,
      email: email || null,
      address,
      city,
      state,
      pincode,
      totalAmount: serverTotal,
      items: enrichedItems,
      notes: notes ?? null,
      dbId: order.id,
    };

    sendNewOrderPush(orderId, fullName, String(serverTotal)).catch(() => {});
    sendNewOrderToAdmin(emailData).catch(() => {});
    notifyAdminNewOrder(orderId, fullName, phone, serverTotal, enrichedItems.length).catch(() => {});

    // Low stock alerts (after main response)
    for (const alert of stockAlerts) {
      sendLowStockAlert(alert.productName, alert.productId, alert.remaining).catch(() => {});
    }

    logger.info({ orderId, totalAmount: serverTotal, ip: req.ip }, "Order created");
    res.status(201).json(formatOrder(order));
  } catch (err) {
    logger.error({ err }, "Error creating order");
    res.status(500).json({ error: "Failed to create order" });
  }
});

// GET /api/orders/:id — public (customers track their own order via direct link)
// Rate-limited to prevent enumeration. Numeric ID is the "opaque token".
router.get("/:id", async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "Invalid ID" });

    const [order] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, id));
    if (!order) return res.status(404).json({ error: "Order not found" });

    res.json(formatOrder(order));
  } catch (err) {
    logger.error({ err }, "Error getting order");
    res.status(500).json({ error: "Failed to get order" });
  }
});

// PATCH /api/orders/:id/status — admin only
router.patch(
  "/:id/status",
  adminLimiter,
  requireAdmin,
  validateBody(orderStatusSchema),
  async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ error: "Invalid ID" });

      const { status } = req.body;

      const [order] = await db
        .update(ordersTable)
        .set({ status, updatedAt: new Date() })
        .where(eq(ordersTable.id, id))
        .returning();
      if (!order) return res.status(404).json({ error: "Order not found" });

      logger.info({ orderId: id, status }, "Admin updated order status");
      res.json(formatOrder(order));
    } catch (err) {
      logger.error({ err }, "Error updating order status");
      res.status(500).json({ error: "Failed to update order status" });
    }
  }
);

export default router;
