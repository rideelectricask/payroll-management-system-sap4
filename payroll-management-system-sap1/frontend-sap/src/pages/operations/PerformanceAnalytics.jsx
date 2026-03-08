import { useState, useEffect, useCallback, useMemo } from "react";
import { BarChart3, TrendingUp, TrendingDown, Users, Clock, Package, Truck, MapPin, RefreshCw, Loader2, Factory } from "lucide-react";

const API_URL = "http://localhost:5000";

const formatWeight = (val) => {
  if (val >= 1000) return `${(val / 1000).toFixed(1)}t`;
  return `${val.toLocaleString("id-ID")} kg`;
};

export default function PerformanceAnalytics({ selectedProject = "jne" }) {
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/merchant-orders/${selectedProject}/all`);
      const result = await res.json();
      if (result.success) {
        setOrders(result.data);
        setLastUpdated(new Date().toLocaleString("id-ID"));
      }
    } catch (err) {
      console.error("Error loading analytics data:", err);
    } finally {
      setIsLoading(false);
    }
  }, [selectedProject]);

  useEffect(() => {
    setOrders([]);
    loadData();
  }, [loadData]);

  const projectTitle = useMemo(() => {
    const titles = {
      jne: "JNE",
      mup: "MUP Distribution",
      sayurbox: "Sayurbox Distribution",
      primaku: "Primaku Distribution",
      wings: "Wings Distribution",
      unilever: "Unilever Distribution",
    };
    return titles[selectedProject] || selectedProject.toUpperCase();
  }, [selectedProject]);

  const metrics = useMemo(() => {
    const total = orders.length;
    const completed = orders.filter((o) => o.assignment_status === "completed").length;
    const inProgress = orders.filter((o) => o.assignment_status === "in_progress").length;
    const assigned = orders.filter((o) => o.assignment_status === "assigned").length;
    const unassigned = orders.filter(
      (o) => !o.assignment_status || o.assignment_status === "unassigned" || o.assignment_status === "created"
    ).length;
    const totalWeight = orders.reduce((s, o) => s + (parseFloat(o.weight) || 0), 0);
    const codOrders = orders.filter((o) => o.payment_type === "cod");
    const totalCOD = codOrders.reduce((s, o) => s + (o.cod_amount || 0), 0);
    const completedCOD = codOrders.filter((o) => o.assignment_status === "completed").length;
    const onTimeRate = total > 0 ? Math.round((completed / total) * 100) : 0;
    const codSuccessRate = codOrders.length > 0 ? Math.round((completedCOD / codOrders.length) * 100) : 0;

    const deliveredOrders = orders.filter((o) => o.assignment_status === "completed");
    const avgDeliveryTime =
      deliveredOrders.length > 0
        ? (
            deliveredOrders.reduce((s, o) => {
              const days = (new Date(o.updatedAt) - new Date(o.createdAt)) / (1000 * 60 * 60 * 24);
              return s + (isNaN(days) ? 0 : days);
            }, 0) / deliveredOrders.length
          ).toFixed(1)
        : "-";

    return {
      total,
      completed,
      inProgress,
      assigned,
      unassigned,
      totalWeight,
      codOrders: codOrders.length,
      totalCOD,
      onTimeRate,
      codSuccessRate,
      avgDeliveryTime,
    };
  }, [orders]);

  const senderStats = useMemo(() => {
    const map = {};
    orders.forEach((o) => {
      const name = o.sender_name || "Unknown";
      if (!map[name]) map[name] = { name, total: 0, completed: 0, inProgress: 0, cod: 0, weight: 0 };
      map[name].total++;
      if (o.assignment_status === "completed") map[name].completed++;
      if (o.assignment_status === "in_progress") map[name].inProgress++;
      if (o.payment_type === "cod") map[name].cod++;
      map[name].weight += parseFloat(o.weight) || 0;
    });
    return Object.values(map)
      .map((s) => ({ ...s, rate: s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0 }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [orders]);

  const cityStats = useMemo(() => {
    const map = {};
    orders.forEach((o) => {
      const city = o.destination_city || "Unknown";
      if (!map[city]) map[city] = { city, total: 0, completed: 0 };
      map[city].total++;
      if (o.assignment_status === "completed") map[city].completed++;
    });
    return Object.values(map)
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [orders]);

  const paymentStats = useMemo(() => {
    const cod = orders.filter((o) => o.payment_type === "cod");
    const nonCod = orders.filter((o) => o.payment_type !== "cod");
    return { cod: cod.length, nonCod: nonCod.length };
  }, [orders]);

  const statusDistribution = useMemo(() => [
    { label: "Completed", value: metrics.completed, color: "bg-green-500", textColor: "text-green-700", bg: "bg-green-50" },
    { label: "In Progress", value: metrics.inProgress, color: "bg-blue-500", textColor: "text-blue-700", bg: "bg-blue-50" },
    { label: "Assigned", value: metrics.assigned, color: "bg-yellow-500", textColor: "text-yellow-700", bg: "bg-yellow-50" },
    { label: "Unassigned/Created", value: metrics.unassigned, color: "bg-red-400", textColor: "text-red-700", bg: "bg-red-50" },
  ], [metrics]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 className="w-10 h-10 text-blue-500 animate-spin" />
        <p className="text-gray-500 text-sm">Memuat data analytics...</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <BarChart3 className="w-6 h-6 text-blue-600" />
            <div>
              <h1 className="text-2xl font-bold text-gray-800">{projectTitle} — Performance Analytics</h1>
              <p className="text-gray-500 text-sm">Analisis performa delivery & distribusi order secara real-time</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {lastUpdated && <span className="text-xs text-gray-400">Update: {lastUpdated}</span>}
            <button
              onClick={loadData}
              disabled={isLoading}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium disabled:opacity-50"
            >
              {isLoading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              Refresh
            </button>
          </div>
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-16 text-center">
          <Package className="w-14 h-14 mx-auto mb-3 text-gray-300" />
          <p className="text-gray-600 font-medium">Belum ada data order untuk project ini</p>
          <p className="text-gray-400 text-sm mt-1">Upload merchant orders terlebih dahulu untuk melihat analytics</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl p-5 text-white">
              <div className="flex items-center justify-between mb-3">
                <Package className="w-8 h-8 opacity-80" />
                <div className="text-right">
                  <p className="text-xs opacity-80">Total Orders</p>
                  <p className="text-3xl font-bold">{metrics.total.toLocaleString()}</p>
                </div>
              </div>
              <div className="flex items-center gap-1 text-xs opacity-80">
                <TrendingUp size={13} />
                <span>{metrics.codOrders} COD · {metrics.total - metrics.codOrders} Non-COD</span>
              </div>
            </div>
            <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl p-5 text-white">
              <div className="flex items-center justify-between mb-3">
                <Clock className="w-8 h-8 opacity-80" />
                <div className="text-right">
                  <p className="text-xs opacity-80">On-Time Delivery</p>
                  <p className="text-3xl font-bold">{metrics.onTimeRate}%</p>
                </div>
              </div>
              <div className="flex items-center gap-1 text-xs opacity-80">
                <TrendingUp size={13} />
                <span>{metrics.completed} completed dari {metrics.total}</span>
              </div>
            </div>
            <div className="bg-gradient-to-br from-purple-500 to-purple-600 rounded-xl p-5 text-white">
              <div className="flex items-center justify-between mb-3">
                <Clock className="w-8 h-8 opacity-80" />
                <div className="text-right">
                  <p className="text-xs opacity-80">Avg Delivery Time</p>
                  <p className="text-3xl font-bold">{metrics.avgDeliveryTime}{metrics.avgDeliveryTime !== "-" ? "d" : ""}</p>
                </div>
              </div>
              <div className="flex items-center gap-1 text-xs opacity-80">
                <TrendingDown size={13} />
                <span>Dari {metrics.completed} order selesai</span>
              </div>
            </div>
            <div className="bg-gradient-to-br from-orange-500 to-orange-600 rounded-xl p-5 text-white">
              <div className="flex items-center justify-between mb-3">
                <Users className="w-8 h-8 opacity-80" />
                <div className="text-right">
                  <p className="text-xs opacity-80">COD Success Rate</p>
                  <p className="text-3xl font-bold">{metrics.codSuccessRate}%</p>
                </div>
              </div>
              <div className="flex items-center gap-1 text-xs opacity-80">
                <TrendingUp size={13} />
                <span>Total COD: Rp {Number(metrics.totalCOD).toLocaleString("id-ID")}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {statusDistribution.map((s) => (
              <div key={s.label} className={`${s.bg} rounded-xl border p-4`}>
                <p className={`text-xs font-medium ${s.textColor} mb-1`}>{s.label}</p>
                <p className={`text-2xl font-bold ${s.textColor}`}>{s.value.toLocaleString()}</p>
                <div className="mt-2 w-full bg-white/60 rounded-full h-1.5">
                  <div
                    className={`${s.color} h-1.5 rounded-full`}
                    style={{ width: metrics.total > 0 ? `${Math.round((s.value / metrics.total) * 100)}%` : "0%" }}
                  />
                </div>
                <p className={`text-xs ${s.textColor} mt-1 opacity-70`}>
                  {metrics.total > 0 ? Math.round((s.value / metrics.total) * 100) : 0}% dari total
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-gray-200 rounded-xl p-6">
              <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
                <Factory className="w-5 h-5 text-blue-600" />
                Performance by Sender
              </h3>
              {senderStats.length === 0 ? (
                <p className="text-gray-400 text-sm text-center py-8">Tidak ada data sender</p>
              ) : (
                <div className="space-y-3">
                  {senderStats.map((s) => (
                    <div key={s.name}>
                      <div className="flex justify-between text-sm mb-1">
                        <div>
                          <span className="font-medium text-gray-700 truncate block max-w-xs">{s.name}</span>
                          <span className="text-xs text-gray-400">{s.total} orders · {s.completed} selesai · {formatWeight(s.weight)}</span>
                        </div>
                        <span className="font-bold text-gray-800 ml-2 shrink-0">{s.rate}%</span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2">
                        <div className="bg-blue-500 h-2 rounded-full" style={{ width: `${s.rate}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-6">
              <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-green-600" />
                Top Destination Cities
              </h3>
              {cityStats.length === 0 ? (
                <p className="text-gray-400 text-sm text-center py-8">Tidak ada data kota tujuan</p>
              ) : (
                <div className="space-y-3">
                  {cityStats.map((c) => (
                    <div key={c.city} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                      <div>
                        <p className="font-semibold text-gray-800 text-sm">{c.city}</p>
                        <p className="text-xs text-gray-500">{c.total} orders · {c.completed} selesai</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-bold text-green-600">
                          {c.total > 0 ? Math.round((c.completed / c.total) * 100) : 0}%
                        </p>
                        <p className="text-xs text-gray-400">completion</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white border border-gray-200 rounded-xl p-6">
              <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
                <Truck className="w-5 h-5 text-orange-600" />
                Payment Distribution
              </h3>
              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 bg-amber-50 rounded-lg border border-amber-100">
                  <div>
                    <p className="text-sm font-semibold text-amber-800">COD</p>
                    <p className="text-2xl font-bold text-amber-700">{paymentStats.cod.toLocaleString()}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-amber-600">
                      {metrics.total > 0 ? Math.round((paymentStats.cod / metrics.total) * 100) : 0}%
                    </p>
                    <p className="text-xs text-amber-500">dari total</p>
                  </div>
                </div>
                <div className="flex items-center justify-between p-4 bg-blue-50 rounded-lg border border-blue-100">
                  <div>
                    <p className="text-sm font-semibold text-blue-800">Non-COD</p>
                    <p className="text-2xl font-bold text-blue-700">{paymentStats.nonCod.toLocaleString()}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-blue-600">
                      {metrics.total > 0 ? Math.round((paymentStats.nonCod / metrics.total) * 100) : 0}%
                    </p>
                    <p className="text-xs text-blue-500">dari total</p>
                  </div>
                </div>
                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-100">
                  <div>
                    <p className="text-sm font-semibold text-gray-700">Total Nilai COD</p>
                    <p className="text-lg font-bold text-gray-800">
                      Rp {Number(metrics.totalCOD).toLocaleString("id-ID")}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 bg-white border border-gray-200 rounded-xl p-6">
              <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-blue-600" />
                Ringkasan Operasional
              </h3>
              <div className="grid grid-cols-2 gap-4">
                {[
                  { label: "Total Orders", value: metrics.total.toLocaleString(), sub: "Semua status", color: "text-gray-900" },
                  { label: "Total Berat", value: formatWeight(metrics.totalWeight), sub: "Semua order", color: "text-orange-600" },
                  { label: "Unique Sender", value: [...new Set(orders.map((o) => o.sender_name).filter(Boolean))].length, sub: "Nama pengirim unik", color: "text-blue-600" },
                  { label: "Unique City", value: [...new Set(orders.map((o) => o.destination_city).filter(Boolean))].length, sub: "Kota tujuan unik", color: "text-green-600" },
                  { label: "Avg Berat/Order", value: metrics.total > 0 ? `${(metrics.totalWeight / metrics.total).toFixed(2)} kg` : "-", sub: "Rata-rata per order", color: "text-purple-600" },
                  { label: "Completion Rate", value: `${metrics.onTimeRate}%`, sub: `${metrics.completed} dari ${metrics.total}`, color: "text-green-600" },
                ].map(({ label, value, sub, color }) => (
                  <div key={label} className="p-4 bg-gray-50 rounded-lg">
                    <p className="text-xs text-gray-500 mb-1">{label}</p>
                    <p className={`text-xl font-bold ${color}`}>{value}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}