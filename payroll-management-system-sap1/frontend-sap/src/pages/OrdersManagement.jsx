import React, { useState, memo, createContext, useContext, useCallback, useRef, useMemo, useEffect } from "react";
import { Package, Database, Upload, Truck, Users, BarChart3, MapPin, Calendar, RefreshCw, Loader2, Factory, CheckCircle, AlertCircle, Clock } from "lucide-react";
import { useAuth } from "../contexts/authContext";
import JNE from "./operations/3PL/JNE";
import MUP from "./operations/3PL/MUP";
import SayurboxDistribution from "./operations/3PL/SB";
import WingsDistribution from "./operations/3PL/WingsDistribution";
import Primaku from "./operations/3PL/Primaku.jsx";
import OrderTracking from "./operations/OrderTracking";
import DeliveryAssignment from "./operations/DeliveryAssignment";
import PerformanceAnalytics from "./operations/PerformanceAnalytics";

const API_URL = "http://localhost:5000";

export const BlitzContext = createContext({
  blitzData: {},
  fetchingProjects: {},
  refreshBlitzData: () => {},
  forceRefreshBlitzData: () => {},
});

export const useBlitz = (projectKey) => {
  const ctx = useContext(BlitzContext);
  const isFetchingBlitz = projectKey
    ? !!ctx.fetchingProjects[projectKey]
    : Object.keys(ctx.fetchingProjects).length > 0;
  return {
    blitzData: ctx.blitzData,
    isFetchingBlitz,
    refreshBlitzData: ctx.refreshBlitzData,
    forceRefreshBlitzData: ctx.forceRefreshBlitzData,
  };
};

export const ProjectOrdersContext = createContext({
  getProjectCache: () => null,
  setProjectCache: () => {},
  isFetchingProject: () => false,
  setFetchingProject: () => {},
});

export const useProjectOrders = () => useContext(ProjectOrdersContext);

const BLITZ_UN = "merapi";
const BLITZ_PW = "qRKzNbami4";
const STREAM_BATCH_SIZE = 100;
const BLITZ_ID_CACHE_TTL = 3 * 60 * 1000;
const BLITZ_NEG_CACHE_TTL = 30 * 1000;
const DEDUP_WINDOW_MS = 3 * 60 * 1000;

const blitzIdCache = new Map();
const pendingBatchRequests = new Map();

const getCachedId = (id) => {
  const entry = blitzIdCache.get(id);
  if (!entry) return undefined;
  const ttl = entry.data?.exists ? BLITZ_ID_CACHE_TTL : BLITZ_NEG_CACHE_TTL;
  if (Date.now() - entry.ts > ttl) { blitzIdCache.delete(id); return undefined; }
  return entry.data;
};

const invalidateCachedIds = (ids) => {
  ids.forEach((id) => blitzIdCache.delete(id));
};

const searchBlitzOrders = async (merchantOrderIds) => {
  if (!merchantOrderIds || merchantOrderIds.length === 0) return {};
  const result = {};
  const needFetch = [];
  for (const id of merchantOrderIds) {
    const cached = getCachedId(id);
    if (cached !== undefined) result[id] = cached;
    else needFetch.push(id);
  }
  if (needFetch.length === 0) return result;
  const batchKey = needFetch.slice().sort().join(",");
  if (!pendingBatchRequests.has(batchKey)) {
    const promise = fetch(`${API_URL}/api/blitz-proxy/search-orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ merchantOrderIds: needFetch, _blitz_un: BLITZ_UN, _blitz_pw: BLITZ_PW }),
    })
      .then((res) => res.json())
      .then((data) => {
        pendingBatchRequests.delete(batchKey);
        if (data.success && data.data) {
          const now = Date.now();
          for (const id of needFetch) {
            const entry = data.data[id] || { exists: false };
            blitzIdCache.set(id, { data: entry, ts: now });
          }
          return data.data;
        }
        return {};
      })
      .catch(() => { pendingBatchRequests.delete(batchKey); return {}; });
    pendingBatchRequests.set(batchKey, promise);
  }
  const fetched = await pendingBatchRequests.get(batchKey);
  return { ...result, ...fetched };
};

function BlitzProvider({ children }) {
  const [blitzData, setBlitzData] = useState({});
  const [fetchingProjects, setFetchingProjects] = useState({});
  const activeTasksRef = useRef(new Map());
  const taskCounterRef = useRef(0);
  const fetchedIdsRef = useRef(new Map());

  const setProjectFetching = useCallback((projectKey, value) => {
    setFetchingProjects((prev) => {
      if (prev[projectKey] === value) return prev;
      const next = { ...prev };
      if (value) next[projectKey] = true;
      else delete next[projectKey];
      return next;
    });
  }, []);

  const fetchAndMerge = useCallback(
    async (ids, projectKey, force = false) => {
      if (!ids || ids.length === 0) return;
      const resolvedKey = projectKey || "shared";
      const now = Date.now();
      if (force) {
        invalidateCachedIds(ids);
        ids.forEach((id) => fetchedIdsRef.current.delete(id));
      }
      const newIds = ids.filter((id) => {
        if (!id) return false;
        if (!force && getCachedId(id) !== undefined) return false;
        const lastFetch = fetchedIdsRef.current.get(id) || 0;
        return force || now - lastFetch > DEDUP_WINDOW_MS;
      });
      if (newIds.length === 0) {
        const fromCache = {};
        ids.forEach((id) => {
          const cached = getCachedId(id);
          if (cached !== undefined) fromCache[id] = cached;
        });
        if (Object.keys(fromCache).length > 0) {
          setBlitzData((prev) => ({ ...prev, ...fromCache }));
        }
        return;
      }
      const taskId = ++taskCounterRef.current;
      if (!activeTasksRef.current.has(resolvedKey)) {
        activeTasksRef.current.set(resolvedKey, new Set());
      }
      activeTasksRef.current.get(resolvedKey).add(taskId);
      setProjectFetching(resolvedKey, true);
      newIds.forEach((id) => fetchedIdsRef.current.set(id, now));
      try {
        const batches = [];
        for (let i = 0; i < newIds.length; i += STREAM_BATCH_SIZE) {
          batches.push(newIds.slice(i, i + STREAM_BATCH_SIZE));
        }
        const results = await Promise.all(batches.map((b) => searchBlitzOrders(b)));
        const merged = Object.assign({}, ...results);
        if (Object.keys(merged).length > 0) {
          setBlitzData((prev) => ({ ...prev, ...merged }));
        }
      } finally {
        const projectTasks = activeTasksRef.current.get(resolvedKey);
        if (projectTasks) {
          projectTasks.delete(taskId);
          if (projectTasks.size === 0) {
            activeTasksRef.current.delete(resolvedKey);
            setProjectFetching(resolvedKey, false);
          }
        }
      }
    },
    [setProjectFetching]
  );

  const refreshBlitzData = useCallback(
    async (merchantOrderIds, projectKey) => {
      if (merchantOrderIds && merchantOrderIds.length > 0) {
        await fetchAndMerge(merchantOrderIds, projectKey, false);
      }
    },
    [fetchAndMerge]
  );

  const forceRefreshBlitzData = useCallback(
    async (merchantOrderIds, projectKey) => {
      if (merchantOrderIds && merchantOrderIds.length > 0) {
        await fetchAndMerge(merchantOrderIds, projectKey, true);
      }
    },
    [fetchAndMerge]
  );

  const contextValue = useMemo(
    () => ({ blitzData, fetchingProjects, refreshBlitzData, forceRefreshBlitzData }),
    [blitzData, fetchingProjects, refreshBlitzData, forceRefreshBlitzData]
  );

  return <BlitzContext.Provider value={contextValue}>{children}</BlitzContext.Provider>;
}

function ProjectOrdersProvider({ children }) {
  const projectCacheRef = useRef({});
  const fetchingProjectsRef = useRef(new Set());
  const [, forceUpdate] = useState(0);

  const getProjectCache = useCallback((project) => projectCacheRef.current[project] || null, []);

  const setProjectCache = useCallback((project, data) => {
    projectCacheRef.current[project] = data;
    forceUpdate((n) => n + 1);
  }, []);

  const isFetchingProject = useCallback((project) => fetchingProjectsRef.current.has(project), []);

  const setFetchingProject = useCallback((project, fetching) => {
    if (fetching) fetchingProjectsRef.current.add(project);
    else fetchingProjectsRef.current.delete(project);
    forceUpdate((n) => n + 1);
  }, []);

  const contextValue = useMemo(
    () => ({ getProjectCache, setProjectCache, isFetchingProject, setFetchingProject }),
    [getProjectCache, setProjectCache, isFetchingProject, setFetchingProject]
  );

  return <ProjectOrdersContext.Provider value={contextValue}>{children}</ProjectOrdersContext.Provider>;
}

const TabButton = memo(({ id, label, icon, isActive, onClick }) => (
  <button
    onClick={() => onClick(id)}
    className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
      isActive
        ? "bg-blue-100 text-blue-700 border border-blue-200"
        : "text-gray-600 hover:bg-gray-50 border border-transparent"
    }`}
  >
    {icon}
    {label}
  </button>
));

const PROJECT_COMPONENTS = {
  jne: JNE,
  mup: MUP,
  sayurbox: SayurboxDistribution,
  primaku: Primaku,
  wings: WingsDistribution,
};

const PROJECT_META = {
  jne:      { label: "JNE",               emoji: "📦", gradient: "from-blue-500 to-indigo-500",   border: "border-blue-500",   bg: "bg-blue-50",   text: "text-blue-700",   bar: "bg-blue-500"   },
  mup:      { label: "MUP Distribution",  emoji: "🏢", gradient: "from-purple-500 to-pink-500",   border: "border-purple-500", bg: "bg-purple-50", text: "text-purple-700", bar: "bg-purple-500" },
  sayurbox: { label: "Sayurbox",          emoji: "🥬", gradient: "from-green-500 to-emerald-500", border: "border-green-500",  bg: "bg-green-50",  text: "text-green-700",  bar: "bg-green-500"  },
  primaku:  { label: "Primaku",           emoji: "🩺", gradient: "from-teal-500 to-cyan-500",     border: "border-teal-500",   bg: "bg-teal-50",   text: "text-teal-700",   bar: "bg-teal-500"   },
  wings:    { label: "Wings Distribution",emoji: "🦅", gradient: "from-orange-500 to-amber-500",  border: "border-orange-500", bg: "bg-orange-50", text: "text-orange-700", bar: "bg-orange-500" },
  unilever: { label: "Unilever",          emoji: "🧴", gradient: "from-cyan-500 to-blue-500",     border: "border-cyan-500",   bg: "bg-cyan-50",   text: "text-cyan-700",   bar: "bg-cyan-500"   },
};

function OverviewDashboard({ selectedProject, onTabChange, onProjectChange }) {
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);

  const loadProject = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/merchant-orders/${selectedProject}/all`);
      const result = await res.json();
      if (result.success) {
        setOrders(result.data);
        setLastUpdated(new Date().toLocaleString("id-ID"));
      }
    } catch (err) {
      console.error("Error loading overview data:", err);
    } finally {
      setIsLoading(false);
    }
  }, [selectedProject]);

  useEffect(() => {
    setOrders([]);
    loadProject();
  }, [loadProject]);

  const meta = PROJECT_META[selectedProject] || { label: selectedProject.toUpperCase(), emoji: "📦", gradient: "from-blue-500 to-indigo-500", border: "border-blue-500", bg: "bg-blue-50", text: "text-blue-700", bar: "bg-blue-500" };

  const stats = useMemo(() => {
    const total = orders.length;
    const completed = orders.filter((o) => o.assignment_status === "completed").length;
    const inProgress = orders.filter((o) => o.assignment_status === "in_progress").length;
    const assigned = orders.filter((o) => o.assignment_status === "assigned").length;
    const unassigned = orders.filter((o) => !o.assignment_status || o.assignment_status === "unassigned" || o.assignment_status === "created").length;
    const codOrders = orders.filter((o) => o.payment_type === "cod");
    const totalCOD = codOrders.reduce((s, o) => s + (o.cod_amount || 0), 0);
    const codCount = codOrders.length;
    const totalWeight = orders.reduce((s, o) => s + (parseFloat(o.weight) || 0), 0);
    const cityMap = {};
    const senderMap = {};
    orders.forEach((o) => {
      if (o.destination_city) cityMap[o.destination_city] = (cityMap[o.destination_city] || 0) + 1;
      if (o.sender_name) senderMap[o.sender_name] = (senderMap[o.sender_name] || 0) + 1;
    });
    const topCities = Object.entries(cityMap).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([city, count]) => ({ city, count }));
    const topSenders = Object.entries(senderMap).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => ({ name, count }));
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;
    const inProgressRate = total > 0 ? Math.round((inProgress / total) * 100) : 0;
    return { total, completed, inProgress, assigned, unassigned, totalCOD, codCount, totalWeight, topCities, topSenders, completionRate, inProgressRate, uniqueSenders: Object.keys(senderMap).length, uniqueCities: Object.keys(cityMap).length };
  }, [orders]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg bg-gradient-to-br ${meta.gradient} text-white`}>
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">{meta.emoji} Overview — {meta.label}</h2>
              {lastUpdated && <p className="text-xs text-gray-400">Update: {lastUpdated}</p>}
            </div>
          </div>
          <button
            onClick={loadProject}
            disabled={isLoading}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium disabled:opacity-50"
          >
            {isLoading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            Refresh
          </button>
        </div>
      </div>

      {isLoading && orders.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 gap-3">
          <Loader2 className="w-10 h-10 text-blue-500 animate-spin" />
          <p className="text-gray-500 text-sm">Memuat data {meta.label}...</p>
        </div>
      ) : orders.length === 0 && !isLoading ? (
        <div className="bg-white rounded-xl border border-gray-200 p-16 text-center">
          <Package className="w-14 h-14 mx-auto mb-3 text-gray-300" />
          <p className="text-gray-600 font-medium">Belum ada data order untuk {meta.label}</p>
          <p className="text-gray-400 text-sm mt-1">Upload merchant orders terlebih dahulu</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className={`bg-gradient-to-br ${meta.gradient} rounded-xl shadow-lg p-6 text-white`}>
              <div className="flex items-center justify-between mb-3">
                <Package className="w-8 h-8 opacity-80" />
                <div className="text-right">
                  <p className="text-xs opacity-90">Total Orders</p>
                  <p className="text-3xl font-bold">{stats.total.toLocaleString()}</p>
                </div>
              </div>
              <p className="text-xs opacity-80">{stats.uniqueSenders} sender · {stats.uniqueCities} kota tujuan</p>
            </div>
            <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl shadow-lg p-6 text-white">
              <div className="flex items-center justify-between mb-3">
                <CheckCircle className="w-8 h-8 opacity-80" />
                <div className="text-right">
                  <p className="text-xs opacity-90">Completed</p>
                  <p className="text-3xl font-bold">{stats.completed.toLocaleString()}</p>
                </div>
              </div>
              <p className="text-xs opacity-80">{stats.completionRate}% completion rate</p>
            </div>
            <div className="bg-gradient-to-br from-orange-500 to-orange-600 rounded-xl shadow-lg p-6 text-white">
              <div className="flex items-center justify-between mb-3">
                <Truck className="w-8 h-8 opacity-80" />
                <div className="text-right">
                  <p className="text-xs opacity-90">In Transit</p>
                  <p className="text-3xl font-bold">{stats.inProgress.toLocaleString()}</p>
                </div>
              </div>
              <p className="text-xs opacity-80">{stats.inProgressRate}% sedang dalam perjalanan</p>
            </div>
            <div className="bg-gradient-to-br from-amber-500 to-amber-600 rounded-xl shadow-lg p-6 text-white">
              <div className="flex items-center justify-between mb-3">
                <Users className="w-8 h-8 opacity-80" />
                <div className="text-right">
                  <p className="text-xs opacity-90">Total Nilai COD</p>
                  <p className="text-2xl font-bold">Rp {(stats.totalCOD / 1000000).toFixed(1)}jt</p>
                </div>
              </div>
              <p className="text-xs opacity-80">{stats.codCount} order COD</p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: "Assigned",    value: stats.assigned,                             color: "text-yellow-700", bg: "bg-yellow-50", border: "border-yellow-200", icon: <Clock size={16} className="text-yellow-500" /> },
              { label: "Unassigned",  value: stats.unassigned,                           color: "text-red-700",    bg: "bg-red-50",    border: "border-red-200",    icon: <AlertCircle size={16} className="text-red-500" /> },
              { label: "Total Berat", value: `${stats.totalWeight.toLocaleString("id-ID")} kg`, color: "text-purple-700", bg: "bg-purple-50", border: "border-purple-200", icon: <Package size={16} className="text-purple-500" /> },
              { label: "Order COD",   value: stats.codCount.toLocaleString(),            color: "text-amber-700",  bg: "bg-amber-50",  border: "border-amber-200",  icon: <MapPin size={16} className="text-amber-500" /> },
            ].map(({ label, value, color, bg, border, icon }) => (
              <div key={label} className={`${bg} border ${border} rounded-xl p-4`}>
                <div className="flex items-center gap-2 mb-1">{icon}<p className="text-xs text-gray-500">{label}</p></div>
                <p className={`text-xl font-bold ${color}`}>{value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                <Factory className="w-5 h-5 text-blue-600" />
                Top 5 Sender
              </h3>
              {stats.topSenders.length === 0 ? (
                <div className="text-center py-8">
                  <Factory className="w-10 h-10 mx-auto mb-2 text-gray-300" />
                  <p className="text-gray-400 text-sm">Belum ada data sender</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {stats.topSenders.map(({ name, count }, idx) => (
                    <div key={name} className="flex items-center gap-3">
                      <span className={`w-6 h-6 rounded-full ${meta.bg} ${meta.text} text-xs font-bold flex items-center justify-center shrink-0`}>{idx + 1}</span>
                      <div className="flex-1">
                        <div className="flex justify-between text-sm mb-1">
                          <span className="font-medium text-gray-700 truncate max-w-[200px]">{name}</span>
                          <span className="text-gray-500 shrink-0 ml-2">{count} orders</span>
                        </div>
                        <div className="w-full bg-gray-100 rounded-full h-1.5">
                          <div
                            className={`${meta.bar} h-1.5 rounded-full`}
                            style={{ width: stats.total > 0 ? `${Math.round((count / stats.total) * 100)}%` : "0%" }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-blue-600" />
                Top 5 Kota Tujuan
              </h3>
              {stats.topCities.length === 0 ? (
                <div className="text-center py-8">
                  <MapPin className="w-10 h-10 mx-auto mb-2 text-gray-300" />
                  <p className="text-gray-400 text-sm">Belum ada data kota tujuan</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {stats.topCities.map(({ city, count }, idx) => (
                    <div key={city} className="flex items-center gap-3">
                      <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center shrink-0">{idx + 1}</span>
                      <div className="flex-1">
                        <div className="flex justify-between text-sm mb-1">
                          <span className="font-medium text-gray-700">{city}</span>
                          <span className="text-gray-500">{count} orders</span>
                        </div>
                        <div className="w-full bg-gray-100 rounded-full h-1.5">
                          <div
                            className="bg-blue-500 h-1.5 rounded-full"
                            style={{ width: stats.total > 0 ? `${Math.round((count / stats.total) * 100)}%` : "0%" }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-6 pt-4 border-t border-gray-100">
                <h4 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                  <BarChart3 size={14} className="text-blue-600" />
                  Status Distribution
                </h4>
                <div className="space-y-2">
                  {[
                    { label: "Completed", value: stats.completed,  color: "bg-green-500"  },
                    { label: "In Transit", value: stats.inProgress, color: "bg-blue-500"   },
                    { label: "Assigned",   value: stats.assigned,   color: "bg-yellow-500" },
                    { label: "Unassigned", value: stats.unassigned, color: "bg-red-400"    },
                  ].map(({ label, value, color }) => (
                    <div key={label}>
                      <div className="flex justify-between text-xs mb-0.5">
                        <span className="text-gray-600">{label}</span>
                        <span className="font-medium text-gray-800">
                          {value.toLocaleString()} ({stats.total > 0 ? Math.round((value / stats.total) * 100) : 0}%)
                        </span>
                      </div>
                      <div className="w-full bg-gray-100 rounded-full h-1.5">
                        <div
                          className={`${color} h-1.5 rounded-full`}
                          style={{ width: stats.total > 0 ? `${Math.round((value / stats.total) * 100)}%` : "0%" }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-xl shadow-sm border border-slate-700 p-8 text-white">
            <h2 className="text-xl font-bold mb-6 flex items-center gap-2">
              <Database className="w-5 h-5" />
              Quick Access
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {[
                { tab: "tracking",   icon: <MapPin className="w-6 h-6 mb-2" />,   title: "Order Tracking",      desc: "Lacak semua pesanan real-time" },
                { tab: "assignment", icon: <Truck className="w-6 h-6 mb-2" />,    title: "Delivery Assignment", desc: "Assign driver & route"          },
                { tab: "analytics",  icon: <BarChart3 className="w-6 h-6 mb-2" />, title: "Analytics",          desc: "Performa & insights"            },
              ].map((item) => (
                <button
                  key={item.tab}
                  onClick={() => onTabChange(item.tab)}
                  className="bg-white/10 hover:bg-white/20 rounded-lg p-4 backdrop-blur transition-all text-left"
                >
                  {item.icon}
                  <p className="font-semibold mb-1">{item.title}</p>
                  <p className="text-sm text-slate-300">{item.desc}</p>
                </button>
              ))}
              <button
                onClick={() => onTabChange("project")}
                className="bg-white/10 hover:bg-white/20 rounded-lg p-4 backdrop-blur transition-all text-left"
              >
                <Database className="w-6 h-6 mb-2" />
                <p className="font-semibold mb-1">{meta.emoji} {meta.label}</p>
                <p className="text-sm text-slate-300">Buka detail project ini</p>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function OrdersManagementInner() {
  const { user } = useAuth();
  const isPrimakulClient = user?.role === "client" && user?.username?.toLowerCase() === "primaku";

  const [activeTab, setActiveTab] = useState("project");
  const [selectedProject, setSelectedProject] = useState(isPrimakulClient ? "primaku" : "jne");
  const [projectKey, setProjectKey] = useState(0);

  const handleProjectChange = useCallback((newProject) => {
    if (isPrimakulClient) return;
    setSelectedProject(newProject);
  }, [isPrimakulClient]);

  const handleProjectSelectChange = useCallback((e) => {
    if (isPrimakulClient) return;
    setSelectedProject(e.target.value);
    if (activeTab !== "overview") setActiveTab("project");
  }, [isPrimakulClient, activeTab]);

  const handleTabChange = useCallback((tabId) => {
    setActiveTab(tabId);
  }, []);

  const handleRefreshProject = useCallback(() => {
    setProjectKey((k) => k + 1);
  }, []);

  const ActiveProjectComponent = PROJECT_COMPONENTS[selectedProject] || null;

  return (
    <div className="min-h-screen bg-slate-50 p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8">
          <div className="flex items-start gap-4 mb-6">
            <div className="p-3 bg-blue-50 rounded-lg">
              <Package className="w-8 h-8 text-blue-600" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-slate-800 mb-2">Orders Management</h1>
              <p className="text-slate-600 text-lg">Sistem Manajemen Pesanan & Pengiriman Logistics</p>
            </div>
          </div>
          <div className="border-t border-slate-200 pt-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-green-50 text-green-700 rounded-full text-sm font-medium mb-4">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              Sistem Operasional Aktif
            </div>
          </div>
        </div>

        <div className="mb-6 border-b border-gray-200 bg-white rounded-lg p-2">
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <div className="flex flex-wrap gap-2">
              <TabButton id="overview" label="Overview" icon={<Upload size={18} />} isActive={activeTab === "overview"} onClick={handleTabChange} />
              <TabButton id="tracking" label="Order Tracking" icon={<MapPin size={18} />} isActive={activeTab === "tracking"} onClick={handleTabChange} />
              <TabButton id="assignment" label="Delivery Assignment" icon={<Truck size={18} />} isActive={activeTab === "assignment"} onClick={handleTabChange} />
              <TabButton id="analytics" label="Performance Analytics" icon={<BarChart3 size={18} />} isActive={activeTab === "analytics"} onClick={handleTabChange} />
            </div>
            <div className="flex items-center gap-2 bg-gradient-to-r from-blue-50 to-purple-50 px-4 py-2 rounded-lg border border-blue-200">
              <Database size={18} className="text-blue-600" />
              <span className="text-sm font-semibold text-gray-700">3PL Project:</span>
              <select
                value={selectedProject}
                onChange={handleProjectSelectChange}
                disabled={isPrimakulClient}
                className="px-3 py-1.5 border-0 bg-white rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-medium text-gray-700 cursor-pointer shadow-sm disabled:cursor-default"
              >
                {isPrimakulClient ? (
                  <option value="primaku">🩺 Primaku Distribution</option>
                ) : (
                  <>
                    <option value="jne">📦 JNE Overview</option>
                    <option value="mup">🏢 MUP Distribution</option>
                    <option value="sayurbox">🥬 Sayurbox Distribution</option>
                    <option value="primaku">🩺 Primaku Distribution</option>
                    <option value="unilever">🧴 Unilever Distribution</option>
                    <option value="wings">🦅 Wings Distribution</option>
                  </>
                )}
              </select>
            </div>
          </div>
        </div>

        {activeTab === "tracking" && (
          <div className="mb-6">
            <OrderTracking selectedProject={selectedProject} />
          </div>
        )}
        {activeTab === "assignment" && (
          <div className="mb-6">
            <DeliveryAssignment selectedProject={selectedProject} />
          </div>
        )}
        {activeTab === "analytics" && (
          <div className="mb-6">
            <PerformanceAnalytics selectedProject={selectedProject} />
          </div>
        )}
        {activeTab === "project" && ActiveProjectComponent && (
          <div className="mb-6">
            <ActiveProjectComponent
              key={`${selectedProject}-${projectKey}`}
              forceRefreshKey={projectKey}
            />
          </div>
        )}
        {activeTab === "overview" && (
          <OverviewDashboard
            selectedProject={selectedProject}
            onTabChange={handleTabChange}
            onProjectChange={handleProjectChange}
          />
        )}
      </div>
    </div>
  );
}

export default function OrdersManagement() {
  return (
    <BlitzProvider>
      <ProjectOrdersProvider>
        <OrdersManagementInner />
      </ProjectOrdersProvider>
    </BlitzProvider>
  );
}