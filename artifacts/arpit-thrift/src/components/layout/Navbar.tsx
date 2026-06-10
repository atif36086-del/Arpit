import { Link, useLocation } from "wouter";
import { useCart } from "@/lib/cart";
import { ShoppingBag, Search, Menu, X } from "lucide-react";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";

export function Navbar() {
  const { totalItems } = useCart();
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [location] = useLocation();
  const isHome = location === "/";

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 50);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [mobileOpen]);

  return (
    <>
      <header
        className={`fixed top-0 w-full z-50 transition-colors duration-300 ${
          (!isHome || isScrolled) ? "bg-black text-white" : "bg-transparent text-white"
        }`}
      >
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden text-inherit hover:text-white hover:bg-white/10"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </Button>
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
              <Link href="/shop" className="hover:opacity-70 transition-opacity">Shop</Link>
              <Link href="/shop?category=new" className="hover:opacity-70 transition-opacity">New Arrivals</Link>
              <Link href="/shop?category=best" className="hover:opacity-70 transition-opacity">Best Sellers</Link>
            </nav>
          </div>

          <Link href="/" className="hover:opacity-80 transition-opacity flex items-center">
            <img
              src="/logo.png"
              alt="Arpit Thrift"
              className="h-12 w-auto object-contain"
              style={{ filter: "invert(1) brightness(2)" }}
            />
          </Link>

          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" className="hidden md:flex text-inherit hover:text-white hover:bg-white/10">
              <Search className="w-5 h-5" />
            </Button>
            <Link href="/cart" className="relative p-2 hover:opacity-70 transition-opacity">
              <ShoppingBag className="w-5 h-5" />
              {totalItems > 0 && (
                <span className="absolute top-1 right-1 bg-white text-black text-[10px] font-bold w-4 h-4 flex items-center justify-center rounded-full">
                  {totalItems}
                </span>
              )}
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile menu overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile menu drawer */}
      <div
        className={`fixed top-0 left-0 h-full w-72 bg-black text-white z-50 flex flex-col transition-transform duration-300 ease-in-out ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-6 h-16 border-b border-white/10">
          <img
            src="/logo.png"
            alt="Arpit Thrift"
            className="h-10 w-auto object-contain"
            style={{ filter: "invert(1) brightness(2)" }}
          />
          <button
            onClick={() => setMobileOpen(false)}
            className="p-2 hover:bg-white/10 rounded-sm transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex flex-col px-6 py-8 gap-1">
          <Link
            href="/shop"
            onClick={() => setMobileOpen(false)}
            className="py-4 text-lg font-black uppercase tracking-widest border-b border-white/10 hover:opacity-60 transition-opacity"
          >
            Shop
          </Link>
          <Link
            href="/shop?category=new"
            onClick={() => setMobileOpen(false)}
            className="py-4 text-lg font-black uppercase tracking-widest border-b border-white/10 hover:opacity-60 transition-opacity"
          >
            New Arrivals
          </Link>
          <Link
            href="/shop?category=best"
            onClick={() => setMobileOpen(false)}
            className="py-4 text-lg font-black uppercase tracking-widest border-b border-white/10 hover:opacity-60 transition-opacity"
          >
            Best Sellers
          </Link>
          <Link
            href="/cart"
            onClick={() => setMobileOpen(false)}
            className="py-4 text-lg font-black uppercase tracking-widest hover:opacity-60 transition-opacity flex items-center gap-3"
          >
            Cart
            {totalItems > 0 && (
              <span className="bg-white text-black text-xs font-bold px-2 py-0.5 rounded-full">
                {totalItems}
              </span>
            )}
          </Link>
        </nav>
      </div>
    </>
  );
}
