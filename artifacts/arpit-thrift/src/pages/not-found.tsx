import { Link } from "wouter";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center text-center px-4 bg-white">
      <p className="text-8xl font-black tracking-tighter mb-6 text-black/10 select-none">404</p>
      <h1 className="text-4xl font-black tracking-tighter uppercase mb-4">Page Not Found</h1>
      <p className="text-gray-500 mb-8 max-w-sm">
        The page you're looking for doesn't exist or may have been moved.
      </p>
      <div className="flex gap-4">
        <Link href="/">
          <Button className="rounded-none bg-black text-white font-bold uppercase tracking-wider hover:bg-gray-900">
            Go Home
          </Button>
        </Link>
        <Link href="/shop">
          <Button variant="outline" className="rounded-none border-black font-bold uppercase tracking-wider">
            Shop Now
          </Button>
        </Link>
      </div>
    </div>
  );
}
