/**
 * Email notification service via Resend (https://resend.com).
 * Requires: RESEND_API_KEY, ADMIN_EMAIL
 * Optional: STORE_DOMAIN (for email links)
 * Gracefully no-ops when env vars are absent.
 */

import { logger } from "../lib/logger";

const RESEND_API = "https://api.resend.com/emails";
const FROM = process.env.SMTP_FROM || "Arpit Thrift <noreply@arpitthrift.com>";

function isConfigured(): boolean {
  return !!(process.env.RESEND_API_KEY && process.env.ADMIN_EMAIL);
}

async function send(to: string, subject: string, html: string): Promise<void> {
  if (!process.env.RESEND_API_KEY) return;
  try {
    const res = await fetch(RESEND_API, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: FROM, to, subject, html }),
    });
    if (!res.ok) {
      const err = await res.text();
      logger.warn({ to, subject, err }, "Email send failed");
    }
  } catch (err) {
    logger.error({ err, to }, "Email service error (non-fatal)");
  }
}

function itemRows(items: any[]): string {
  return items.map(i =>
    `<tr style="border-bottom:1px solid #eee">
      <td style="padding:8px 0">${i.productName}${i.size ? ` (${i.size})` : ""}</td>
      <td style="padding:8px;text-align:center">×${i.quantity}</td>
      <td style="padding:8px;text-align:right">₹${(i.price * i.quantity).toFixed(2)}</td>
    </tr>`
  ).join("");
}

function baseTemplate(title: string, body: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${title}</title></head>
  <body style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#111">
    <div style="border-bottom:3px solid #000;padding-bottom:16px;margin-bottom:24px">
      <h1 style="font-size:24px;font-weight:900;text-transform:uppercase;letter-spacing:-1px;margin:0">
        ARPIT THRIFT
      </h1>
    </div>
    ${body}
    <div style="border-top:1px solid #eee;margin-top:32px;padding-top:16px;font-size:12px;color:#888">
      Arpit Thrift · Indian Streetwear
    </div>
  </body></html>`;
}

export interface OrderEmailData {
  orderId: string;
  fullName: string;
  phone: string;
  email?: string | null;
  address: string;
  city: string;
  state: string;
  pincode: string;
  totalAmount: number;
  items: Array<{ productName: string; quantity: number; price: number; size?: string | null }>;
  notes?: string | null;
  dbId: number;
}

export async function sendNewOrderToAdmin(order: OrderEmailData): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!adminEmail || !process.env.RESEND_API_KEY) return;

  const storeDomain = process.env.STORE_DOMAIN || "";
  const trackLink = storeDomain ? `${storeDomain}/order/${order.dbId}` : `Order ID: ${order.orderId}`;

  const html = baseTemplate(`New Order — ${order.orderId}`, `
    <h2 style="font-size:20px;font-weight:700;margin:0 0 16px">🛍️ New Order Received</h2>
    <p style="margin:0 0 8px"><strong>Order:</strong> ${order.orderId}</p>
    <p style="margin:0 0 8px"><strong>Customer:</strong> ${order.fullName}</p>
    <p style="margin:0 0 8px"><strong>Phone:</strong> ${order.phone}</p>
    <p style="margin:0 0 8px"><strong>Address:</strong> ${order.address}, ${order.city}, ${order.state} — ${order.pincode}</p>
    ${order.notes ? `<p style="margin:0 0 16px"><strong>Notes:</strong> ${order.notes}</p>` : ""}
    <table style="width:100%;border-collapse:collapse;margin:16px 0">
      <thead><tr style="border-bottom:2px solid #000">
        <th style="text-align:left;padding:8px 0">Item</th>
        <th style="padding:8px;text-align:center">Qty</th>
        <th style="padding:8px;text-align:right">Price</th>
      </tr></thead>
      <tbody>${itemRows(order.items)}</tbody>
    </table>
    <p style="font-size:18px;font-weight:700;text-align:right;border-top:2px solid #000;padding-top:8px">
      Total: ₹${order.totalAmount.toFixed(2)}
    </p>
    <p style="margin-top:16px"><a href="${trackLink}" style="color:#000;font-weight:bold">View Order →</a></p>
  `);

  await send(adminEmail, `New Order — ${order.orderId} — ₹${order.totalAmount}`, html);
  logger.info({ orderId: order.orderId }, "Admin new-order email sent");
}

export async function sendOrderConfirmationToCustomer(order: OrderEmailData): Promise<void> {
  if (!order.email || !process.env.RESEND_API_KEY) return;

  const storeDomain = process.env.STORE_DOMAIN || "";
  const trackLink = storeDomain
    ? `<a href="${storeDomain}/order/${order.dbId}" style="color:#000;font-weight:bold">Track your order →</a>`
    : `<p>Order Reference: <strong>${order.orderId}</strong></p>`;

  const html = baseTemplate(`Order Confirmed — ${order.orderId}`, `
    <h2 style="font-size:22px;font-weight:900;text-transform:uppercase;margin:0 0 8px">
      Order Confirmed ✓
    </h2>
    <p style="color:#555;margin:0 0 24px">Thank you, ${order.fullName}! Your order has been placed successfully.</p>

    <div style="background:#f8f8f8;padding:16px;margin-bottom:24px">
      <p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;color:#888;font-weight:700">Order Number</p>
      <p style="margin:0;font-size:24px;font-weight:900">${order.orderId}</p>
    </div>

    <h3 style="font-size:14px;text-transform:uppercase;font-weight:700;margin:0 0 12px">Items Ordered</h3>
    <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
      <tbody>${itemRows(order.items)}</tbody>
    </table>
    <p style="font-size:18px;font-weight:700;text-align:right;border-top:2px solid #000;padding-top:8px">
      Total: ₹${order.totalAmount.toFixed(2)}
    </p>

    <h3 style="font-size:14px;text-transform:uppercase;font-weight:700;margin:24px 0 8px">Delivery Address</h3>
    <p style="margin:0;color:#555">${order.address}, ${order.city}, ${order.state} — ${order.pincode}</p>

    <div style="margin-top:24px">${trackLink}</div>
  `);

  await send(order.email, `Order Confirmed — ${order.orderId} | Arpit Thrift`, html);
  logger.info({ orderId: order.orderId, email: order.email }, "Customer confirmation email sent");
}

export async function sendPaymentConfirmedToAdmin(order: OrderEmailData, paymentId: string): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!adminEmail || !process.env.RESEND_API_KEY) return;

  const html = baseTemplate(`Payment Confirmed — ${order.orderId}`, `
    <h2 style="font-size:20px;font-weight:700;margin:0 0 16px">💰 Payment Received</h2>
    <p style="margin:0 0 8px"><strong>Order:</strong> ${order.orderId}</p>
    <p style="margin:0 0 8px"><strong>Payment ID:</strong> ${paymentId}</p>
    <p style="margin:0 0 8px"><strong>Customer:</strong> ${order.fullName} · ${order.phone}</p>
    <p style="margin:0 0 8px"><strong>Amount:</strong> ₹${order.totalAmount.toFixed(2)}</p>
    <p style="margin:0 0 8px"><strong>Ship to:</strong> ${order.address}, ${order.city}, ${order.state} — ${order.pincode}</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0">
      <tbody>${itemRows(order.items)}</tbody>
    </table>
    <p style="margin-top:16px;color:#555;font-size:14px">Mark this order as Shipped once dispatched.</p>
  `);

  await send(adminEmail, `✅ Payment Confirmed — ${order.orderId} — ₹${order.totalAmount}`, html);
  logger.info({ orderId: order.orderId }, "Admin payment-confirmed email sent");
}

export async function sendLowStockAlert(productName: string, productId: number, remaining: number): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!adminEmail || !process.env.RESEND_API_KEY) return;

  const html = baseTemplate(`Low Stock Alert — ${productName}`, `
    <h2 style="font-size:20px;font-weight:700;color:#b45309;margin:0 0 16px">⚠️ Low Stock Alert</h2>
    <p><strong>${productName}</strong> (ID: ${productId}) has only <strong>${remaining} unit${remaining === 1 ? "" : "s"}</strong> remaining.</p>
    <p style="margin-top:16px;color:#555">Please restock or mark as out-of-stock in the admin dashboard.</p>
  `);

  await send(adminEmail, `⚠️ Low Stock: ${productName} (${remaining} left)`, html);
  logger.info({ productId, productName, remaining }, "Low stock alert email sent");
}

export { isConfigured };
