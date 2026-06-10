/**
 * Abandoned cart recovery nudge.
 * Shows a bottom-sheet prompt after 20 minutes of inactivity when
 * the user has items in their cart but hasn't checked out.
 * Respects dismissal (won't show again for 24h after dismiss).
 */
import { useEffect, useRef, useState } from "react";
import { useCart } from "@/lib/cart";
import { useLocation } from "wouter";
import { ShoppingBag, X, ArrowRight } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

const IDLE_MS = 20 * 60 * 1000; // 20 minutes
const DISMISS_KEY = "arpit_cart_recovery_dismissed";
const DISMISS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function wasDismissedRecently(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = parseInt(raw, 10);
    return Date.now() - ts < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

function markDismissed(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {}
}

export function AbandonedCartRecovery() {
  const { items, totalPrice, totalItems } = useCart();
  const [location, setLocation] = useLocation();
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const shouldShow =
    items.length > 0 &&
    location !== "/checkout" &&
    location !== "/cart" &&
    !location.startsWith("/order") &&
    !wasDismissedRecently();

  useEffect(() => {
    if (!shouldShow) {
      setVisible(false);
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }

    timerRef.current = setTimeout(() => {
      setVisible(true);
    }, IDLE_MS);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [shouldShow, items.length]);

  if (!visible || !shouldShow) return null;

  return (
    <div
      role="dialog"
      aria-label="You have items in your cart"
      className="fixed bottom-4 left-4 right-4 md:left-auto md:right-6 md:w-96 z-50 bg-white border border-black shadow-2xl animate-in slide-in-from-bottom-4 duration-300"
    >
      <div className="p-5">
        {/* Dismiss */}
        <button
          onClick={() => { setVisible(false); markDismissed(); }}
          className="absolute top-3 right-3 text-gray-400 hover:text-black"
          aria-label="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 bg-black text-white flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <p className="font-black uppercase tracking-tight text-sm">
              Still thinking?
            </p>
            <p className="text-xs text-gray-500">
              {totalItems} item{totalItems !== 1 ? "s" : ""} waiting in your cart
            </p>
          </div>
        </div>

        {/* Item preview */}
        <div className="space-y-2 mb-4 max-h-28 overflow-hidden">
          {items.slice(0, 2).map((item, i) => (
            <div key={i} className="flex items-center gap-3 text-sm">
              <img
                src={item.product.images[0] || `https://picsum.photos/seed/cap${item.product.id}/40/48`}
                alt=""
                className="w-8 h-10 object-cover bg-gray-100 shrink-0"
                loading="lazy"
              />
              <span className="truncate flex-1">{item.product.name}</span>
              <span className="font-bold shrink-0">{formatCurrency(item.product.price)}</span>
            </div>
          ))}
          {items.length > 2 && (
            <p className="text-xs text-gray-400">+{items.length - 2} more item{items.length - 2 !== 1 ? "s" : ""}</p>
          )}
        </div>

        {/* Total + CTA */}
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs text-gray-500 uppercase font-bold">Total</span>
          <span className="font-black text-lg">{formatCurrency(totalPrice)}</span>
        </div>

        <button
          onClick={() => { setVisible(false); markDismissed(); setLocation("/checkout"); }}
          className="w-full h-11 bg-black text-white font-bold uppercase tracking-wider text-sm hover:bg-gray-900 flex items-center justify-center gap-2"
        >
          Checkout Now
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
