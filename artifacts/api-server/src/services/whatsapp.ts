/**
 * WhatsApp notification service via Twilio WhatsApp API.
 * Required env vars: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN,
 *                    TWILIO_WHATSAPP_FROM (e.g. whatsapp:+14155238886),
 *                    ADMIN_WHATSAPP_NUMBER (e.g. +918369221196)
 * Gracefully no-ops when env vars are absent.
 */

import { logger } from "../lib/logger";

function isConfigured(): boolean {
  return !!(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_WHATSAPP_FROM &&
    process.env.ADMIN_WHATSAPP_NUMBER
  );
}

async function sendWhatsApp(to: string, body: string): Promise<void> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const auth = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_WHATSAPP_FROM;

  if (!sid || !auth || !from) return;

  const url = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`;
  const credentials = Buffer.from(`${sid}:${auth}`).toString("base64");

  try {
    const params = new URLSearchParams({ To: `whatsapp:${to}`, From: from, Body: body });
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });
    if (!res.ok) {
      const err = await res.text();
      logger.warn({ to, err }, "WhatsApp send failed");
    }
  } catch (err) {
    logger.error({ err, to }, "WhatsApp service error (non-fatal)");
  }
}

export async function notifyAdminNewOrder(
  orderId: string,
  customerName: string,
  phone: string,
  totalAmount: number,
  itemCount: number
): Promise<void> {
  const adminNumber = process.env.ADMIN_WHATSAPP_NUMBER;
  if (!adminNumber || !isConfigured()) return;

  const msg =
    `🛍️ *New Order — ${orderId}*\n` +
    `Customer: ${customerName}\n` +
    `Phone: ${phone}\n` +
    `Items: ${itemCount}\n` +
    `Total: ₹${totalAmount.toFixed(2)}\n` +
    `Status: Awaiting Payment`;

  await sendWhatsApp(adminNumber, msg);
  logger.info({ orderId }, "Admin WhatsApp new-order notification sent");
}

export async function notifyAdminPaymentConfirmed(
  orderId: string,
  customerName: string,
  phone: string,
  totalAmount: number,
  paymentId: string
): Promise<void> {
  const adminNumber = process.env.ADMIN_WHATSAPP_NUMBER;
  if (!adminNumber || !isConfigured()) return;

  const msg =
    `✅ *Payment Confirmed — ${orderId}*\n` +
    `Customer: ${customerName} (${phone})\n` +
    `Amount: ₹${totalAmount.toFixed(2)}\n` +
    `Payment ID: ${paymentId}\n` +
    `Action: Please pack and ship!`;

  await sendWhatsApp(adminNumber, msg);
  logger.info({ orderId, paymentId }, "Admin WhatsApp payment-confirmed notification sent");
}

export { isConfigured };
