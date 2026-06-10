import { useEffect, useState } from "react";
import { formatCurrency } from "@/lib/utils";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { TrendingUp, TrendingDown, AlertTriangle, Package } from "lucide-react";
import { useAuth } from "@/lib/auth";

interface DashboardData {
  summary: {
    totalRevenue: number;
    totalOrders: number;
    verifiedOrders: number;
    avgOrderValue: number;
    revenueThisMonth: number;
    revenueGrowth: number | null;
  };
  revenueChart: Array<{ date: string; revenue: number }>;
  statusCounts: Record<string, number>;
  topProducts: Array<{ id: number; name: string; revenue: number; units: number }>;
  inventory: {
    lowStock: Array<{ id: number; name: string; stockCount: number | null; category: string }>;
    outOfStock: Array<{ id: number; name: string; category: string }>;
  };
  funnel: Array<{ stage: string; count: number }>;
}

const STATUS_COLORS: Record<string, string> = {
  pending_payment: "#f59e0b",
  payment_verified: "#3b82f6",
  shipped: "#8b5cf6",
  delivered: "#10b981",
  cancelled: "#ef4444",
};

const STATUS_LABELS: Record<string, string> = {
  pending_payment: "Pending",
  payment_verified: "Verified",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

function StatCard({ label, value, sub, growth }: {
  label: string;
  value: string;
  sub?: string;
  growth?: number | null;
}) {
  return (
    <div className="border border-black/10 p-5 bg-white">
      <p className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-1">{label}</p>
      <p className="text-2xl font-black tracking-tighter">{value}</p>
      {sub && <p className="text-xs text-gray-500 mt-1">{sub}</p>}
      {growth !== undefined && growth !== null && (
        <div className={`flex items-center gap-1 mt-1 text-xs font-bold ${growth >= 0 ? "text-green-600" : "text-red-500"}`}>
          {growth >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
          {growth >= 0 ? "+" : ""}{growth}% vs last month
        </div>
      )}
    </div>
  );
}

function RevenueChart({ data }: { data: Array<{ date: string; revenue: number }> }) {
  const formatted = data.map((d) => ({
    ...d,
    label: new Date(d.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
  }));
  return (
    <div className="border border-black/10 bg-white p-5">
      <h3 className="font-black uppercase text-sm tracking-wider mb-4">Revenue — Last 7 Days</h3>
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={formatted} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis dataKey="label" tick={{ fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v}`} width={55} />
          <Tooltip
            formatter={(v: number) => [formatCurrency(v), "Revenue"]}
            contentStyle={{ border: "1px solid #000", borderRadius: 0, fontSize: 12 }}
          />
          <Bar dataKey="revenue" fill="#000000" radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function StatusDonut({ statusCounts }: { statusCounts: Record<string, number> }) {
  const data = Object.entries(statusCounts)
    .filter(([, v]) => v > 0)
    .map(([status, count]) => ({
      name: STATUS_LABELS[status] ?? status,
      value: count,
      fill: STATUS_COLORS[status] ?? "#aaa",
    }));

  if (data.length === 0) {
    return (
      <div className="border border-black/10 bg-white p-5 flex items-center justify-center h-48">
        <p className="text-gray-400 text-sm">No orders yet</p>
      </div>
    );
  }

  return (
    <div className="border border-black/10 bg-white p-5">
      <h3 className="font-black uppercase text-sm tracking-wider mb-4">Orders by Status</h3>
      <ResponsiveContainer width="100%" height={200}>
        <PieChart>
          <Pie data={data} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={2} dataKey="value">
            {data.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
          </Pie>
          <Tooltip
            formatter={(v: number, name: string) => [v, name]}
            contentStyle={{ border: "1px solid #000", borderRadius: 0, fontSize: 12 }}
          />
          <Legend iconType="circle" iconSize={8} formatter={(v) => <span style={{ fontSize: 11, fontWeight: 600 }}>{v}</span>} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

function ConversionFunnel({ funnel }: { funnel: Array<{ stage: string; count: number }> }) {
  const max = funnel[0]?.count || 1;
  return (
    <div className="border border-black/10 bg-white p-5">
      <h3 className="font-black uppercase text-sm tracking-wider mb-4">Conversion Funnel</h3>
      <div className="space-y-3">
        {funnel.map((step, i) => {
          const pct = Math.round((step.count / max) * 100);
          return (
            <div key={i}>
              <div className="flex justify-between text-xs font-bold mb-1">
                <span>{step.stage}</span>
                <span>{step.count}</span>
              </div>
              <div className="h-5 bg-gray-100 relative">
                <div
                  className="h-full bg-black transition-all duration-500"
                  style={{ width: `${pct}%` }}
                />
                {step.count > 0 && (
                  <span className="absolute right-2 top-0 h-full flex items-center text-xs font-bold text-gray-400">
                    {pct}%
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TopProducts({ products }: { products: DashboardData["topProducts"] }) {
  if (!products.length) return null;
  return (
    <div className="border border-black/10 bg-white p-5">
      <h3 className="font-black uppercase text-sm tracking-wider mb-4">Top Products by Revenue</h3>
      <div className="space-y-2">
        {products.slice(0, 8).map((p, i) => (
          <div key={p.id} className="flex items-center gap-3 text-sm">
            <span className="text-xs font-black text-gray-300 w-4">{i + 1}</span>
            <div className="flex-1 min-w-0">
              <p className="font-bold truncate">{p.name}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-black text-sm">{formatCurrency(p.revenue)}</p>
              <p className="text-xs text-gray-400">{p.units} sold</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function InventoryAlerts({ inventory }: { inventory: DashboardData["inventory"] }) {
  const hasAlerts = inventory.lowStock.length > 0 || inventory.outOfStock.length > 0;
  if (!hasAlerts) {
    return (
      <div className="border border-black/10 bg-white p-5 flex items-center gap-3 text-sm text-green-700">
        <Package className="w-4 h-4" />
        All products are well-stocked.
      </div>
    );
  }

  return (
    <div className="border border-black/10 bg-white p-5">
      <h3 className="font-black uppercase text-sm tracking-wider mb-4 flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-500" />
        Inventory Alerts
      </h3>
      {inventory.outOfStock.length > 0 && (
        <div className="mb-4">
          <p className="text-xs font-bold uppercase text-red-600 mb-2">Out of Stock ({inventory.outOfStock.length})</p>
          <div className="space-y-1">
            {inventory.outOfStock.map((p) => (
              <div key={p.id} className="flex justify-between text-sm">
                <span className="truncate">{p.name}</span>
                <span className="text-xs text-gray-400 ml-2">{p.category}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {inventory.lowStock.length > 0 && (
        <div>
          <p className="text-xs font-bold uppercase text-amber-600 mb-2">Low Stock ({inventory.lowStock.length})</p>
          <div className="space-y-1">
            {inventory.lowStock.map((p) => (
              <div key={p.id} className="flex justify-between text-sm">
                <span className="truncate">{p.name}</span>
                <span className="text-xs font-bold text-amber-600 ml-2">{p.stockCount} left</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function AnalyticsCharts() {
  const { session } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = session?.access_token;
    if (!token) return;

    const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
    fetch(`${baseUrl}/api/analytics/dashboard`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d) => { setData(d); setLoading(false); })
      .catch((err) => { setError(err.message); setLoading(false); });
  }, [session?.access_token]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48 text-gray-400">
        <div className="w-6 h-6 border-2 border-black border-t-transparent rounded-full animate-spin mr-3" />
        Loading analytics...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
        Failed to load analytics: {error}
      </div>
    );
  }

  const { summary, revenueChart, statusCounts, topProducts, inventory, funnel } = data;

  return (
    <div className="space-y-6">
      {/* Summary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Total Revenue" value={formatCurrency(summary.totalRevenue)} />
        <StatCard
          label="This Month"
          value={formatCurrency(summary.revenueThisMonth)}
          growth={summary.revenueGrowth}
        />
        <StatCard label="Avg Order Value" value={formatCurrency(summary.avgOrderValue)} />
        <StatCard
          label="Conversion Rate"
          value={summary.totalOrders > 0 ? `${Math.round((summary.verifiedOrders / summary.totalOrders) * 100)}%` : "—"}
          sub={`${summary.verifiedOrders} of ${summary.totalOrders} orders paid`}
        />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <RevenueChart data={revenueChart} />
        <StatusDonut statusCounts={statusCounts} />
      </div>

      {/* Funnel + Top Products */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ConversionFunnel funnel={funnel} />
        <TopProducts products={topProducts} />
      </div>

      {/* Inventory alerts */}
      <InventoryAlerts inventory={inventory} />
    </div>
  );
}
