import { useEffect } from "react";
import { Link, useSearch } from "wouter";
import { useGetOrder } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { CheckCircle2, Copy, MessageCircle, Package } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function OrderSuccess() {
  const search = useSearch();
  const params = new URLSearchParams(search);
  const orderId = parseInt(params.get("id") ?? "0", 10);
  const { toast } = useToast();

  const { data: order, isLoading } = useGetOrder(orderId, {
    query: { enabled: !!orderId, retry: 2 },
  });

  // Clear pending order from sessionStorage on success landing
  useEffect(() => {
    sessionStorage.removeItem("arpit_pending_order");
  }, []);

  const copyOrderId = () => {
    if (!order) return;
    navigator.clipboard.writeText(order.orderId);
    toast({ title: "Order ID copied!" });
  };

  const openWhatsApp = () => {
    if (!order) return;
    const itemsList = (order.items as any[])
      .map(
        (item: any) =>
          `${item.quantity}x ${item.productName}${item.size ? ` (${item.size})` : ""}`
      )
      .join("\n");
    const msg = `Hi Arpit Thrift! I placed order #${order.orderId}\nItems:\n${itemsList}\nTotal: ₹${order.totalAmount}\nName: ${order.fullName}\nPhone: ${order.phone}\nAddress: ${order.address}, ${order.city}, ${order.state} - ${order.pincode}`;
    window.open(
      `https://wa.me/918369221196?text=${encodeURIComponent(msg)}`,
      "_blank"
    );
  };

  if (!orderId) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center text-center px-4">
        <h1 className="text-4xl font-black uppercase mb-4">Invalid Order</h1>
        <Link href="/">
          <Button className="rounded-none bg-black text-white">Go Home</Button>
        </Link>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-black border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-20 min-h-screen max-w-2xl">
      {/* Success header */}
      <div className="flex flex-col items-center text-center mb-12">
        <div className="w-20 h-20 bg-black rounded-full flex items-center justify-center mb-6">
          <CheckCircle2 className="w-10 h-10 text-white" />
        </div>
        <h1 className="text-5xl font-black tracking-tighter uppercase mb-3">
          Order Confirmed!
        </h1>
        <p className="text-gray-500 text-lg">
          {order
            ? `Thank you, ${order.fullName}! Your payment was received.`
            : "Your payment was received."}
        </p>
      </div>

      {order && (
        <>
          {/* Order reference */}
          <div className="bg-gray-50 border border-black/10 p-6 mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <p className="text-xs font-bold uppercase text-gray-400 tracking-wider mb-1">
                Order Number
              </p>
              <div className="flex items-center gap-2">
                <span className="text-2xl font-black tracking-tighter">
                  {order.orderId}
                </span>
                <button
                  onClick={copyOrderId}
                  className="text-gray-400 hover:text-black transition-colors"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
              {(order as any).razorpayPaymentId && (
                <p className="text-xs text-gray-400 mt-1">
                  Payment ID: {(order as any).razorpayPaymentId}
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="text-xs font-bold uppercase text-gray-400 tracking-wider mb-1">
                Total Paid
              </p>
              <p className="text-2xl font-black tracking-tighter">
                {formatCurrency(order.totalAmount)}
              </p>
            </div>
          </div>

          {/* Delivery info */}
          <div className="border border-black/10 p-6 mb-6">
            <div className="flex items-center gap-2 mb-3">
              <Package className="w-4 h-4" />
              <h2 className="font-bold uppercase text-sm tracking-wider">
                Delivery Details
              </h2>
            </div>
            <p className="font-bold">{order.fullName}</p>
            <p className="text-gray-600 text-sm">
              {order.address}, {order.city}, {order.state} — {order.pincode}
            </p>
            <p className="text-gray-600 text-sm">{order.phone}</p>
          </div>

          {/* Order items */}
          <div className="mb-8">
            <h2 className="font-bold uppercase text-sm tracking-wider mb-4">
              Items Ordered
            </h2>
            <div className="border-t border-black">
              {(order.items as any[]).map((item: any, i: number) => (
                <div
                  key={i}
                  className="flex gap-4 py-4 border-b border-black/10"
                >
                  <img
                    src={
                      item.productImage ||
                      `https://picsum.photos/seed/cap${item.productId}/80/96`
                    }
                    className="w-14 h-18 object-cover bg-gray-100 shrink-0"
                    alt=""
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold truncate">{item.productName}</p>
                    <p className="text-sm text-gray-500">
                      Qty: {item.quantity}
                      {item.size && ` · ${item.size}`}
                      {item.color && ` · ${item.color}`}
                    </p>
                  </div>
                  <p className="font-bold shrink-0">
                    {formatCurrency(item.price * item.quantity)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* WhatsApp CTA */}
          <div className="bg-black text-white p-8 flex flex-col items-center text-center mb-8">
            <MessageCircle className="w-10 h-10 mb-4 opacity-70" />
            <h2 className="text-xl font-bold uppercase mb-2">
              Track Your Order
            </h2>
            <p className="text-white/60 text-sm mb-6">
              We'll share tracking details soon. Message us on WhatsApp for
              real-time updates.
            </p>
            <Button
              className="bg-[#25D366] hover:bg-[#1ebe5d] text-white rounded-none font-bold h-12 px-8 uppercase tracking-wider"
              onClick={openWhatsApp}
            >
              <MessageCircle className="w-4 h-4 mr-2" />
              Message on WhatsApp
            </Button>
          </div>
        </>
      )}

      <div className="flex justify-center">
        <Link href="/shop">
          <Button
            variant="outline"
            className="rounded-none border-black font-bold uppercase tracking-wider"
          >
            Continue Shopping
          </Button>
        </Link>
      </div>
    </div>
  );
}
