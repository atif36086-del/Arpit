import { useRef, useState, useEffect } from "react";
import { useCart } from "@/lib/cart";
import { useCreateOrder, useCreatePaymentOrder, useVerifyPayment } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency } from "@/lib/utils";
import { useLocation } from "wouter";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";

declare global {
  interface Window {
    Razorpay: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  image: string;
  order_id: string;
  handler: (response: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => void;
  prefill: { name: string; contact: string };
  theme: { color: string };
  modal: { ondismiss: () => void };
}

interface RazorpayInstance {
  open: () => void;
}

const PENDING_ORDER_KEY = "arpit_pending_order";
const PENDING_ORDER_TTL_MS = 30 * 60 * 1000; // 30 minutes

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (document.getElementById("razorpay-script")) { resolve(true); return; }
    const s = document.createElement("script");
    s.id = "razorpay-script";
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

function getPendingOrderId(): number | null {
  try {
    const raw = sessionStorage.getItem(PENDING_ORDER_KEY);
    if (!raw) return null;
    const { orderId, createdAt } = JSON.parse(raw);
    if (Date.now() - createdAt > PENDING_ORDER_TTL_MS) {
      sessionStorage.removeItem(PENDING_ORDER_KEY);
      return null;
    }
    return orderId as number;
  } catch {
    sessionStorage.removeItem(PENDING_ORDER_KEY);
    return null;
  }
}

function savePendingOrderId(orderId: number): void {
  try {
    sessionStorage.setItem(PENDING_ORDER_KEY, JSON.stringify({ orderId, createdAt: Date.now() }));
  } catch { /* ignore storage errors */ }
}

function clearPendingOrderId(): void {
  try { sessionStorage.removeItem(PENDING_ORDER_KEY); } catch { /* ignore */ }
}

const checkoutSchema = z.object({
  fullName: z.string().min(2, "Name must be at least 2 characters"),
  phone: z.string().min(10, "Valid phone number required"),
  address: z.string().min(10, "Full address required"),
  city: z.string().min(2, "City required"),
  state: z.string().min(2, "State required"),
  pincode: z.string().min(6, "Valid pincode required"),
  notes: z.string().optional(),
});

type CheckoutFormValues = z.infer<typeof checkoutSchema>;

export default function Checkout() {
  const { items, totalPrice, clearCart } = useCart();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  // Tracks whether the user has already progressed past order creation
  // (prevents redirect back to cart on empty items while payment is open)
  const progressedRef = useRef(false);
  // Prevents double-submit (e.g. double-click or back-button re-submit)
  const isSubmittingRef = useRef(false);
  // Full-screen overlay while verifying payment after modal closes
  const [verifying, setVerifying] = useState(false);

  const createOrder = useCreateOrder();
  const createPaymentOrder = useCreatePaymentOrder();
  const verifyPayment = useVerifyPayment();

  const form = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: { fullName: "", phone: "", address: "", city: "", state: "", pincode: "", notes: "" },
  });

  // Redirect to cart if empty, but only before the user has started the payment flow
  useEffect(() => {
    if (items.length === 0 && !progressedRef.current) {
      setLocation("/cart");
    }
  }, []); // only on mount

  if (items.length === 0 && !progressedRef.current) {
    return null;
  }

  const onSubmit = async (data: CheckoutFormValues) => {
    // Hard guard: prevent double-submission
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;

    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        toast({
          title: "Could not load payment gateway",
          description: "Please check your internet connection and try again.",
          variant: "destructive",
        });
        return;
      }

      // --- Step 1: Create or reuse pending order ---
      // If a pending order exists in sessionStorage (e.g. user refreshed), reuse it
      // to prevent duplicate orders being created.
      let orderId = getPendingOrderId();

      if (!orderId) {
        const orderItems = items.map((item) => ({
          productId: item.product.id,
          productName: item.product.name,
          productImage: item.product.images[0] || "",
          quantity: item.quantity,
          size: item.size || null,
          color: item.color || null,
        }));

        try {
          // NOTE: totalAmount is intentionally omitted — backend calculates it
          // server-side from real product prices to prevent manipulation.
          const order = await new Promise<{ id: number; orderId: string }>((resolve, reject) => {
            createOrder.mutate(
              { data: { ...data, items: orderItems as any, totalAmount: 0 } },
              { onSuccess: resolve, onError: reject }
            );
          });
          orderId = order.id;
          savePendingOrderId(orderId);
        } catch {
          toast({
            title: "Failed to place order",
            description: "Please try again. Your card will not be charged.",
            variant: "destructive",
          });
          return;
        }
      }

      progressedRef.current = true;

      // --- Step 2: Create Razorpay order ---
      let paymentOrder: {
        razorpayOrderId: string;
        amount: number;
        currency: string;
        keyId: string;
        orderId: number;
        orderRef: string;
        customerName: string;
        customerPhone: string;
      };

      try {
        paymentOrder = await new Promise((resolve, reject) => {
          createPaymentOrder.mutate(
            { data: { orderId } },
            {
              onSuccess: resolve,
              onError: (err: any) => {
                // If a Razorpay order already exists (409) the order was already paid — go to success
                if (err?.status === 409) {
                  clearPendingOrderId();
                  clearCart();
                  setLocation(`/order-success?id=${orderId}`);
                  resolve(null as any);
                } else {
                  reject(err);
                }
              },
            }
          );
        });
        if (!paymentOrder) return; // redirected above
      } catch {
        toast({ title: "Could not initialize payment. Please try again.", variant: "destructive" });
        return;
      }

      // --- Step 3: Open Razorpay modal ---
      const rzp = new window.Razorpay({
        key: paymentOrder.keyId,
        amount: paymentOrder.amount,
        currency: paymentOrder.currency,
        name: "Arpit Thrift",
        description: `Order ${paymentOrder.orderRef}`,
        image: "/logo.png",
        order_id: paymentOrder.razorpayOrderId,
        prefill: {
          name: paymentOrder.customerName,
          contact: paymentOrder.customerPhone,
        },
        theme: { color: "#000000" },
        modal: {
          ondismiss: () => {
            // User closed the modal without paying — send to payment-failed
            // Order is preserved; they can retry from that page.
            clearCart();
            setLocation(`/payment-failed?id=${orderId}&reason=cancelled`);
          },
        },
        handler: (response) => {
          // Payment submitted — show verification overlay while we confirm with backend
          setVerifying(true);

          verifyPayment.mutate(
            {
              data: {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                orderId: orderId!,
              },
            },
            {
              onSuccess: () => {
                clearPendingOrderId();
                clearCart();
                setLocation(`/order-success?id=${orderId}`);
              },
              onError: () => {
                setVerifying(false);
                clearCart();
                setLocation(`/payment-failed?id=${orderId}&reason=verification_failed`);
              },
            }
          );
        },
      });

      rzp.open();
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const isLoading =
    createOrder.isPending ||
    createPaymentOrder.isPending ||
    verifyPayment.isPending ||
    verifying;

  return (
    <>
      {/* Full-screen verification overlay */}
      {verifying && (
        <div className="fixed inset-0 z-50 bg-white flex flex-col items-center justify-center gap-4">
          <Loader2 className="w-10 h-10 animate-spin text-black" />
          <p className="text-lg font-bold uppercase tracking-wider">Verifying payment…</p>
          <p className="text-sm text-gray-400">Please do not close this page.</p>
        </div>
      )}

      <div className="container mx-auto px-4 py-24 min-h-screen">
        <h1 className="text-5xl font-black tracking-tighter uppercase mb-12">Checkout</h1>

        <div className="flex flex-col lg:flex-row gap-12">
          <div className="flex-1">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <FormField control={form.control} name="fullName" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="font-bold uppercase text-xs">Full Name</FormLabel>
                      <FormControl><Input className="rounded-none border-black h-12" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="phone" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="font-bold uppercase text-xs">Phone Number</FormLabel>
                      <FormControl><Input className="rounded-none border-black h-12" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>

                <FormField control={form.control} name="address" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-bold uppercase text-xs">Address</FormLabel>
                    <FormControl><Textarea className="rounded-none border-black resize-none" rows={3} {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <FormField control={form.control} name="city" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="font-bold uppercase text-xs">City</FormLabel>
                      <FormControl><Input className="rounded-none border-black h-12" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="state" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="font-bold uppercase text-xs">State</FormLabel>
                      <FormControl><Input className="rounded-none border-black h-12" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="pincode" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="font-bold uppercase text-xs">Pincode</FormLabel>
                      <FormControl><Input className="rounded-none border-black h-12" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>

                <FormField control={form.control} name="notes" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-bold uppercase text-xs">Order Notes (Optional)</FormLabel>
                    <FormControl><Textarea className="rounded-none border-black resize-none" rows={2} {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />

                <Button
                  type="submit"
                  disabled={isLoading}
                  className="w-full h-14 bg-black text-white hover:bg-gray-900 rounded-none font-bold uppercase tracking-wider text-lg mt-8 disabled:opacity-60"
                >
                  {isLoading ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Processing…
                    </span>
                  ) : (
                    "Proceed to Payment"
                  )}
                </Button>

                <p className="text-xs text-center text-gray-400 mt-2">
                  Secured by Razorpay · UPI, Cards, Net Banking accepted
                </p>
              </form>
            </Form>
          </div>

          {/* Order summary sidebar */}
          <div className="w-full lg:w-96 shrink-0">
            <div className="bg-gray-50 p-6 border border-black/10 sticky top-24">
              <h2 className="text-xl font-bold uppercase mb-6 border-b border-black/10 pb-4">Order Summary</h2>
              <div className="space-y-4 mb-6 max-h-64 overflow-y-auto pr-2">
                {items.map((item, i) => (
                  <div key={i} className="flex gap-4 text-sm">
                    <div className="w-16 h-20 bg-gray-200 shrink-0">
                      <img
                        src={item.product.images[0] || `https://picsum.photos/seed/cap${item.product.id}/800/900`}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1">
                      <p className="font-bold line-clamp-1">{item.product.name}</p>
                      <p className="text-gray-500">Qty: {item.quantity}</p>
                      {(item.size || item.color) && (
                        <p className="text-gray-500 text-xs mt-1">
                          {item.size}{item.color ? ` / ${item.color}` : ""}
                        </p>
                      )}
                    </div>
                    <p className="font-bold">{formatCurrency(item.product.price * item.quantity)}</p>
                  </div>
                ))}
              </div>
              <div className="border-t border-black/10 pt-4 space-y-2 mb-4">
                <div className="flex justify-between text-sm">
                  <span>Subtotal</span><span>{formatCurrency(totalPrice)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span>Shipping</span>
                  <span className="text-green-600 font-medium">Free</span>
                </div>
              </div>
              <div className="border-t border-black pt-4">
                <div className="flex justify-between font-bold text-xl">
                  <span>Total</span><span>{formatCurrency(totalPrice)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
