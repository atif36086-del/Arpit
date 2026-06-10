import { Link, useSearch } from "wouter";
import { useGetOrder, useCreatePaymentOrder, useVerifyPayment } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { XCircle, RefreshCw, MessageCircle, Home } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useState } from "react";

declare global {
  interface Window {
    Razorpay: new (options: any) => { open: () => void };
  }
}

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

const REASON_LABELS: Record<string, string> = {
  cancelled: "Payment was cancelled",
  verification_failed: "Payment verification failed",
  gateway_error: "Payment gateway error",
};

export default function PaymentFailed() {
  const search = useSearch();
  const params = new URLSearchParams(search);
  const orderId = parseInt(params.get("id") ?? "0", 10);
  const reason = params.get("reason") ?? "cancelled";
  const { toast } = useToast();
  const [retrying, setRetrying] = useState(false);

  const createPaymentOrder = useCreatePaymentOrder();
  const verifyPayment = useVerifyPayment();

  const { data: order, isLoading } = useGetOrder(orderId, {
    query: { enabled: !!orderId, retry: 2 },
  });

  const handleRetryPayment = async () => {
    if (!order || retrying) return;
    setRetrying(true);

    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        toast({ title: "Could not load payment gateway", variant: "destructive" });
        setRetrying(false);
        return;
      }

      createPaymentOrder.mutate(
        { data: { orderId: order.id } },
        {
          onSuccess: (paymentOrder) => {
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
                  setRetrying(false);
                  toast({ title: "Payment cancelled again", description: "Your order is saved." });
                },
              },
              handler: (response: any) => {
                verifyPayment.mutate(
                  {
                    data: {
                      razorpay_order_id: response.razorpay_order_id,
                      razorpay_payment_id: response.razorpay_payment_id,
                      razorpay_signature: response.razorpay_signature,
                      orderId: order.id,
                    },
                  },
                  {
                    onSuccess: () => {
                      sessionStorage.removeItem("arpit_pending_order");
                      window.location.href = `/order-success?id=${order.id}`;
                    },
                    onError: () => {
                      setRetrying(false);
                      toast({
                        title: "Verification failed",
                        description: "Contact support with your payment ID.",
                        variant: "destructive",
                      });
                    },
                  }
                );
              },
            });
            rzp.open();
          },
          onError: (err: any) => {
            setRetrying(false);
            const msg = err?.data?.error ?? "Could not initialize payment";
            // If order already has a Razorpay order, it means it was paid — go to success
            if (msg.includes("already created")) {
              window.location.href = `/order-success?id=${order.id}`;
              return;
            }
            toast({ title: msg, variant: "destructive" });
          },
        }
      );
    } catch {
      setRetrying(false);
      toast({ title: "Unexpected error. Please try again.", variant: "destructive" });
    }
  };

  const openWhatsApp = () => {
    const msg = order
      ? `Hi Arpit Thrift! I had a payment issue for order #${order.orderId}. Total: ₹${order.totalAmount}. Name: ${order.fullName}. Please help.`
      : `Hi Arpit Thrift! I had a payment issue (order ID: ${orderId || "unknown"}). Please help.`;
    window.open(`https://wa.me/918369221196?text=${encodeURIComponent(msg)}`, "_blank");
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-black border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const canRetry = order && order.status === "pending_payment";

  return (
    <div className="container mx-auto px-4 py-20 min-h-screen max-w-xl">
      <div className="flex flex-col items-center text-center mb-10">
        <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mb-6">
          <XCircle className="w-10 h-10 text-red-600" />
        </div>
        <h1 className="text-4xl font-black tracking-tighter uppercase mb-3">
          Payment {reason === "cancelled" ? "Cancelled" : "Failed"}
        </h1>
        <p className="text-gray-500">
          {REASON_LABELS[reason] ?? "Your payment was not completed."}
        </p>
        {order && (
          <p className="text-sm text-gray-400 mt-2">
            Order <span className="font-bold text-black">{order.orderId}</span> · {formatCurrency(order.totalAmount)}
          </p>
        )}
      </div>

      {order && (
        <div className="bg-amber-50 border border-amber-200 p-5 mb-8 text-sm text-amber-800">
          <p className="font-bold mb-1">Your order is saved — nothing is lost.</p>
          <p>
            {canRetry
              ? "You can retry the payment below, or contact us on WhatsApp for help."
              : "This order has already been processed. Contact us on WhatsApp if you have questions."}
          </p>
        </div>
      )}

      <div className="flex flex-col gap-3">
        {canRetry && (
          <Button
            onClick={handleRetryPayment}
            disabled={retrying || createPaymentOrder.isPending || verifyPayment.isPending}
            className="w-full h-14 bg-black text-white rounded-none font-bold uppercase tracking-wider text-base hover:bg-gray-900 disabled:opacity-60"
          >
            {retrying || createPaymentOrder.isPending || verifyPayment.isPending ? (
              <span className="flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Processing...
              </span>
            ) : (
              <span className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4" />
                Retry Payment
              </span>
            )}
          </Button>
        )}

        <Button
          onClick={openWhatsApp}
          className="w-full h-12 bg-[#25D366] hover:bg-[#1ebe5d] text-white rounded-none font-bold uppercase tracking-wider"
        >
          <MessageCircle className="w-4 h-4 mr-2" />
          Get Help on WhatsApp
        </Button>

        <Link href="/">
          <Button
            variant="outline"
            className="w-full h-12 rounded-none border-black font-bold uppercase tracking-wider"
          >
            <Home className="w-4 h-4 mr-2" />
            Back to Home
          </Button>
        </Link>
      </div>
    </div>
  );
}
