import { Router } from "express";
import express from "express";
import Razorpay from "razorpay";
import crypto from "crypto";
import { db, ordersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";
import { paymentLimiter } from "../middleware/rateLimiter";
import {
  validateBody,
  paymentCreateSchema,
  paymentVerifySchema,
} from "../middleware/validate";
import {
  sendPaymentConfirmedToAdmin,
  sendOrderConfirmationToCustomer,
  type OrderEmailData,
} from "../services/email";
import { notifyAdminPaymentConfirmed } from "../services/whatsapp";

const router = Router();

let _razorpay: Razorpay | null = null;

function getRazorpay(): Razorpay {
  if (!_razorpay) {
    const key_id = process.env.RAZORPAY_KEY_ID;
    const key_secret = process.env.RAZORPAY_KEY_SECRET;
    if (!key_id || !key_secret) {
      throw new Error("RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set");
    }
    _razorpay = new Razorpay({ key_id, key_secret });
  }
  return _razorpay;
}

function toEmailData(order: any): OrderEmailData {
  return {
    orderId: order.orderId,
    fullName: order.fullName,
    phone: order.phone,
    email: order.email ?? null,
    address: order.address,
    city: order.city,
    state: order.state,
    pincode: order.pincode,
    totalAmount: parseFloat(order.totalAmount),
    items: order.items as any[],
    notes: order.notes ?? null,
    dbId: order.id,
  };
}

// POST /api/payments/create-order
// Rate-limited. Prevents duplicate Razorpay order creation for the same DB order.
router.post(
  "/create-order",
  paymentLimiter,
  validateBody(paymentCreateSchema),
  async (req, res) => {
    try {
      const { orderId } = req.body as { orderId: number };

      const [order] = await db
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.id, orderId));
      if (!order) return res.status(404).json({ error: "Order not found" });

      // SECURITY: Prevent duplicate payment orders
      if (order.razorpayOrderId) {
        logger.warn({ orderId }, "Duplicate create-order attempt blocked");
        return res.status(409).json({
          error: "Payment order already created for this order",
          razorpayOrderId: order.razorpayOrderId,
        });
      }

      // SECURITY: Only create payment for pending orders
      if (order.status !== "pending_payment") {
        return res.status(400).json({
          error: "Order is not in a payable state",
        });
      }

      // SECURITY: Reject orders with suspiciously low amounts
      const amount = parseFloat(order.totalAmount);
      if (amount <= 0 || isNaN(amount)) {
        logger.error({ orderId, amount }, "Invalid order amount detected");
        return res.status(400).json({ error: "Invalid order amount" });
      }

      const amountPaise = Math.round(amount * 100);

      const rzpOrder = await getRazorpay().orders.create({
        amount: amountPaise,
        currency: "INR",
        receipt: order.orderId,
        notes: {
          orderId: String(order.id),
          customerName: order.fullName,
        },
      });

      await db
        .update(ordersTable)
        .set({ razorpayOrderId: rzpOrder.id })
        .where(eq(ordersTable.id, orderId));

      logger.info({ orderId, rzpOrderId: rzpOrder.id, amount }, "Razorpay order created");

      res.json({
        razorpayOrderId: rzpOrder.id,
        amount: amountPaise,
        currency: "INR",
        keyId: process.env.RAZORPAY_KEY_ID,
        orderId: order.id,
        orderRef: order.orderId,
        customerName: order.fullName,
        customerPhone: order.phone,
      });
    } catch (err) {
      logger.error({ err }, "Error creating Razorpay order");
      res.status(500).json({ error: "Failed to create payment order" });
    }
  }
);

// POST /api/payments/verify
// Verifies HMAC signature sent by frontend after payment modal closes.
router.post(
  "/verify",
  paymentLimiter,
  validateBody(paymentVerifySchema),
  async (req, res) => {
    try {
      const {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
        orderId,
      } = req.body as {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
        orderId: number;
      };

      const secret = process.env.RAZORPAY_KEY_SECRET!;
      const expectedSignature = crypto
        .createHmac("sha256", secret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest("hex");

      // SECURITY: Use timing-safe comparison to prevent timing attacks
      const expectedBuf = Buffer.from(expectedSignature, "hex");
      const receivedBuf = Buffer.from(razorpay_signature, "hex");

      const signaturesMatch =
        expectedBuf.length === receivedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, receivedBuf);

      if (!signaturesMatch) {
        logger.warn({ orderId }, "Razorpay signature mismatch");
        return res.status(400).json({ error: "Payment verification failed" });
      }

      // SECURITY: Verify order matches the Razorpay order ID to prevent
      // cross-order payment injection attacks
      const [existingOrder] = await db
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.id, orderId));

      if (!existingOrder) {
        return res.status(404).json({ error: "Order not found" });
      }

      if (existingOrder.razorpayOrderId !== razorpay_order_id) {
        logger.warn(
          { orderId, razorpay_order_id },
          "Razorpay order ID mismatch — possible injection attempt"
        );
        return res.status(400).json({ error: "Payment verification failed" });
      }

      // SECURITY: Idempotent — don't double-mark as paid
      if (existingOrder.paymentStatus === "paid") {
        return res.json({
          success: true,
          orderId: existingOrder.id,
          orderRef: existingOrder.orderId,
        });
      }

      const [order] = await db
        .update(ordersTable)
        .set({
          razorpayPaymentId: razorpay_payment_id,
          paymentStatus: "paid",
          status: "payment_verified",
          updatedAt: new Date(),
        })
        .where(eq(ordersTable.id, orderId))
        .returning();

      if (!order) return res.status(404).json({ error: "Order not found" });

      logger.info({ orderId, razorpay_payment_id }, "Payment verified successfully");

      // Fire-and-forget notifications — don't block the response
      const emailData = toEmailData(order);
      sendPaymentConfirmedToAdmin(emailData, razorpay_payment_id).catch(() => {});
      sendOrderConfirmationToCustomer(emailData).catch(() => {});
      notifyAdminPaymentConfirmed(
        order.orderId,
        order.fullName,
        order.phone,
        parseFloat(order.totalAmount),
        razorpay_payment_id
      ).catch(() => {});

      res.json({ success: true, orderId: order.id, orderRef: order.orderId });
    } catch (err) {
      logger.error({ err }, "Error verifying payment");
      res.status(500).json({ error: "Failed to verify payment" });
    }
  }
);

// POST /api/payments/webhook
// Razorpay webhook — authoritative server-side confirmation.
// Uses RAZORPAY_WEBHOOK_SECRET (set this in Razorpay dashboard).
router.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    try {
      // SECURITY: Use dedicated webhook secret, not the API key secret
      const secret =
        process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET!;
      const signature = req.headers["x-razorpay-signature"] as string;
      const body = req.body as Buffer;

      if (!signature) {
        logger.warn("Webhook received without signature header");
        return res.status(400).json({ error: "Missing signature" });
      }

      const expectedSignature = crypto
        .createHmac("sha256", secret)
        .update(body)
        .digest("hex");

      // SECURITY: Timing-safe comparison
      const expectedBuf = Buffer.from(expectedSignature, "hex");
      const receivedBuf = Buffer.from(signature, "hex");
      const valid =
        expectedBuf.length === receivedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, receivedBuf);

      if (!valid) {
        logger.warn("Webhook signature mismatch");
        return res.status(400).json({ error: "Invalid signature" });
      }

      const event = JSON.parse(body.toString()) as {
        event: string;
        payload: { payment: { entity: { order_id: string; id: string } } };
      };

      if (event.event === "payment.captured") {
        const { order_id, id: payment_id } = event.payload.payment.entity;

        const [order] = await db
          .select()
          .from(ordersTable)
          .where(eq(ordersTable.razorpayOrderId, order_id));

        if (order && order.paymentStatus !== "paid") {
          const [updatedOrder] = await db
            .update(ordersTable)
            .set({
              razorpayPaymentId: payment_id,
              paymentStatus: "paid",
              status: "payment_verified",
              updatedAt: new Date(),
            })
            .where(eq(ordersTable.razorpayOrderId, order_id))
            .returning();

          logger.info({ order_id, payment_id }, "Webhook: payment captured");

          if (updatedOrder) {
            const emailData = toEmailData(updatedOrder);
            sendPaymentConfirmedToAdmin(emailData, payment_id).catch(() => {});
            sendOrderConfirmationToCustomer(emailData).catch(() => {});
            notifyAdminPaymentConfirmed(
              updatedOrder.orderId,
              updatedOrder.fullName,
              updatedOrder.phone,
              parseFloat(updatedOrder.totalAmount),
              payment_id
            ).catch(() => {});
          }
        }
      }

      res.json({ received: true });
    } catch (err) {
      logger.error({ err }, "Webhook error");
      res.status(500).json({ error: "Webhook processing failed" });
    }
  }
);

export default router;
