/**
 * Analytics endpoints — admin only.
 * GET /api/analytics/dashboard — revenue chart, order funnel, top products, stock alerts
 */
import { Router } from "express";
import { db, ordersTable, productsTable } from "@workspace/db";
import { eq, gte, sql, desc, and } from "drizzle-orm";
import { logger } from "../lib/logger";
import { requireAdmin } from "../middleware/adminAuth";
import { adminLimiter } from "../middleware/rateLimiter";

const router = Router();

// Require admin for all analytics routes
router.use(adminLimiter, requireAdmin);

// GET /api/analytics/dashboard
router.get("/dashboard", async (_req, res) => {
  try {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // --- Revenue by day (last 7 days) ---
    const allOrders = await db.select().from(ordersTable);
    const paidOrders = allOrders.filter(
      (o) => o.paymentStatus === "paid" && new Date(o.createdAt) >= sevenDaysAgo
    );

    const revenueByDay: Record<string, number> = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      revenueByDay[key] = 0;
    }
    for (const o of paidOrders) {
      const key = new Date(o.createdAt).toISOString().slice(0, 10);
      if (key in revenueByDay) {
        revenueByDay[key] = (revenueByDay[key] || 0) + parseFloat(o.totalAmount);
      }
    }
    const revenueChart = Object.entries(revenueByDay).map(([date, revenue]) => ({
      date,
      revenue: Math.round(revenue * 100) / 100,
    }));

    // --- Orders by status ---
    const statusCounts: Record<string, number> = {};
    for (const o of allOrders) {
      statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
    }

    // --- Orders last 30 days vs previous 30 days (growth) ---
    const last30 = allOrders.filter((o) => new Date(o.createdAt) >= thirtyDaysAgo);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
    const prev30 = allOrders.filter(
      (o) =>
        new Date(o.createdAt) >= sixtyDaysAgo &&
        new Date(o.createdAt) < thirtyDaysAgo
    );
    const revenueThisMonth = last30
      .filter((o) => o.paymentStatus === "paid")
      .reduce((s, o) => s + parseFloat(o.totalAmount), 0);
    const revenuePrevMonth = prev30
      .filter((o) => o.paymentStatus === "paid")
      .reduce((s, o) => s + parseFloat(o.totalAmount), 0);
    const revenueGrowth =
      revenuePrevMonth === 0
        ? null
        : Math.round(((revenueThisMonth - revenuePrevMonth) / revenuePrevMonth) * 100);

    // --- Top products by revenue ---
    const productRevenue: Record<number, { name: string; revenue: number; units: number }> = {};
    for (const o of allOrders) {
      if (o.paymentStatus !== "paid") continue;
      for (const item of o.items as any[]) {
        const existing = productRevenue[item.productId];
        if (existing) {
          existing.revenue += item.price * item.quantity;
          existing.units += item.quantity;
        } else {
          productRevenue[item.productId] = {
            name: item.productName,
            revenue: item.price * item.quantity,
            units: item.quantity,
          };
        }
      }
    }
    const topProducts = Object.entries(productRevenue)
      .map(([id, data]) => ({ id: Number(id), ...data, revenue: Math.round(data.revenue * 100) / 100 }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    // --- Low stock products ---
    const products = await db.select().from(productsTable);
    const lowStockThreshold = 5;
    const lowStock = products
      .filter(
        (p) =>
          p.stockCount !== null &&
          p.stockCount !== undefined &&
          p.stockCount <= lowStockThreshold &&
          p.inStock
      )
      .map((p) => ({
        id: p.id,
        name: p.name,
        stockCount: p.stockCount,
        category: p.category,
      }));
    const outOfStock = products
      .filter((p) => !p.inStock)
      .map((p) => ({ id: p.id, name: p.name, category: p.category }));

    // --- Conversion funnel ---
    const totalOrders = allOrders.length;
    const verifiedOrders = allOrders.filter((o) => o.paymentStatus === "paid").length;
    const shippedOrders = allOrders.filter((o) => o.status === "shipped" || o.status === "delivered").length;
    const deliveredOrders = allOrders.filter((o) => o.status === "delivered").length;

    // --- Summary stats ---
    const totalRevenue = allOrders
      .filter((o) => o.paymentStatus === "paid")
      .reduce((s, o) => s + parseFloat(o.totalAmount), 0);
    const avgOrderValue = verifiedOrders > 0 ? totalRevenue / verifiedOrders : 0;

    res.json({
      summary: {
        totalRevenue: Math.round(totalRevenue * 100) / 100,
        totalOrders,
        verifiedOrders,
        avgOrderValue: Math.round(avgOrderValue * 100) / 100,
        revenueThisMonth: Math.round(revenueThisMonth * 100) / 100,
        revenueGrowth,
      },
      revenueChart,
      statusCounts,
      topProducts,
      inventory: { lowStock, outOfStock },
      funnel: [
        { stage: "Orders Placed", count: totalOrders },
        { stage: "Payment Verified", count: verifiedOrders },
        { stage: "Shipped", count: shippedOrders },
        { stage: "Delivered", count: deliveredOrders },
      ],
    });
  } catch (err) {
    logger.error({ err }, "Error fetching analytics dashboard");
    res.status(500).json({ error: "Failed to fetch analytics" });
  }
});

export default router;
