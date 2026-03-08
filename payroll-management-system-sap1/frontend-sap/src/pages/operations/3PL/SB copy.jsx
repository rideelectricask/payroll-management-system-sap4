import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  Package, TrendingUp, CheckCircle, Truck, Clock, MapPin,
  RefreshCw, Loader2, Factory, Upload, Download, Trash2,
  CheckSquare, Square, X,
} from "lucide-react";
import * as XLSX from "xlsx";
import { useBlitz } from "../../OrdersManagement";
import { useProjectOrders } from "../../OrdersManagement";

const API_URL = "http://localhost:5000";
const PROJECT_KEY = "sayurbox";
const STREAM_CHUNK_SIZE = 5;
const STREAM_CHUNK_DELAY = 0;

const formatDate = (dateVal) => {
  if (!dateVal) return "-";
  const d = dateVal.$date ? new Date(dateVal.$date) : new Date(dateVal);
  return isNaN(d) ? "-" : d.toLocaleString("id-ID");
};

const SkeletonPulse = () => (
  <span className="inline-block h-4 w-16 bg-gray-200 rounded-full animate-pulse" />
);

const BlitzStatusBadge = ({ blitzInfo, isLoading }) => {
  if (isLoading) return <SkeletonPulse />;
  if (!blitzInfo || !blitzInfo.exists) {
    return (
      <span className="px-1.5 py-0.5 rounded-full text-xs bg-gray-100 text-gray-500">
        Available
      </span>
    );
  }
  const statusMap = {
    batched: { bg: "bg-purple-100", text: "text-purple-700", label: "Batched" },
    assigned: { bg: "bg-yellow-100", text: "text-yellow-700", label: "Assigned" },
    picked_up: { bg: "bg-blue-100", text: "text-blue-700", label: "Picked Up" },
    in_transit: { bg: "bg-indigo-100", text: "text-indigo-700", label: "In Transit" },
    delivered: { bg: "bg-green-100", text: "text-green-700", label: "Delivered" },
    cancelled: { bg: "bg-red-100", text: "text-red-700", label: "Cancelled" },
    created: { bg: "bg-blue-100", text: "text-blue-700", label: "Created" },
    dropoff_done: { bg: "bg-green-100", text: "text-green-700", label: "Dropoff Done" },
  };
  const cfg = statusMap[blitzInfo.order_status?.toLowerCase()] || {
    bg: "bg-gray-100",
    text: "text-gray-600",
    label: blitzInfo.order_status || "Available",
  };
  return (
    <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.text}`}>
      {cfg.label}
    </span>
  );
};

const BatchIdCell = ({ blitzInfo, isLoading }) => {
  if (isLoading) return <SkeletonPulse />;
  if (!blitzInfo?.batch_id) return <span className="text-gray-300">—</span>;
  return (
    <span className="px-1.5 py-0.5 rounded-full text-xs font-mono bg-purple-100 text-purple-700">
      #{blitzInfo.batch_id}
    </span>
  );
};

const RiderAssignmentCell = ({ blitzInfo, order, isLoading }) => {
  if (isLoading) return <SkeletonPulse />;
  if (blitzInfo?.driver_name) {
    return (
      <>
        <div className="text-gray-900">{blitzInfo.driver_name}</div>
        <div className="text-xs text-gray-500">{blitzInfo.driver_contact}</div>
      </>
    );
  }
  if (order.assigned_to_driver_name) {
    return (
      <>
        <div className="text-gray-900">{order.assigned_to_driver_name}</div>
        <div className="text-xs text-gray-500">{order.assigned_to_driver_phone}</div>
      </>
    );
  }
  return <span className="text-gray-400">-</span>;
};

const UploadNotification = ({ result, onClose }) => {
  if (!result) return null;
  return (
    <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 bg-gray-50 border-b border-gray-200">
        <span className="font-semibold text-gray-700 text-sm">Upload Result</span>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
          <X size={16} />
        </button>
      </div>
      <div className="p-4 space-y-2">
        {(result.inserted > 0 || result.updated > 0) && (
          <div className="flex items-start gap-3 p-3 bg-green-50 border border-green-200 rounded-lg">
            <CheckCircle size={18} className="text-green-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-green-800">Success</p>
              <p className="text-xs text-green-700">
                {result.inserted > 0 && `${result.inserted} data baru ditambahkan. `}
                {result.updated > 0 && `${result.updated} data diperbarui.`}
              </p>
            </div>
          </div>
        )}
        {result.inserted === 0 && result.updated === 0 && (
          <p className="text-sm text-gray-500 text-center py-2">
            Tidak ada data yang diproses.
          </p>
        )}
      </div>
    </div>
  );
};

export default function SayurboxDistribution({ forceRefreshKey }) {
  const { blitzData, isFetchingBlitz, refreshBlitzData } = useBlitz(PROJECT_KEY);
  const { getProjectCache, setProjectCache, isFetchingProject, setFetchingProject } = useProjectOrders();

  const cachedData = getProjectCache(PROJECT_KEY);
  const isAlreadyFetching = isFetchingProject(PROJECT_KEY);

  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(cachedData?.lastUpdated || null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [uploadResult, setUploadResult] = useState(null);
  const [orders, setOrders] = useState(cachedData?.orders || []);
  const [selectedOrders, setSelectedOrders] = useState(new Set());
  const [isDeleting, setIsDeleting] = useState(false);

  const mountedRef = useRef(true);
  const initialFetchDone = useRef(!!cachedData);
  const prevRefreshKey = useRef(forceRefreshKey);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const statistics = useMemo(() => {
    const total = orders.length;
    const delivered = orders.filter((o) => o.assignment_status === "completed").length;
    const inTransit = orders.filter((o) => o.assignment_status === "in_progress").length;
    const destinations = new Set(orders.map((o) => o.destination_city)).size;
    const totalWeight = orders.reduce((sum, o) => sum + (parseFloat(o.weight) || 0), 0);
    const warehouses = new Set(
      orders.map((o) => {
        const s = o.sender_name || "";
        if (s.includes("Jakarta") || s.includes("JKT")) return "Jakarta";
        if (s.includes("Bandung") || s.includes("BDG")) return "Bandung";
        if (s.includes("Surabaya") || s.includes("SBY")) return "Surabaya";
        if (s.includes("Semarang") || s.includes("SMG")) return "Semarang";
        return "Other";
      })
    ).size;
    const routes = new Set(
      orders.map(
        (o) =>
          `${o.sender_name?.split("-")[0]?.trim() || "Unknown"}-${o.destination_city || "Unknown"}`
      )
    ).size;
    return {
      total, delivered, inTransit, destinations, totalWeight,
      warehouses: Math.max(warehouses, 1), activeRoutes: routes,
    };
  }, [orders]);

  const warehouseData = useMemo(() => {
    const map = {};
    orders.forEach((order) => {
      const s = order.sender_name || "";
      let warehouse = "Other Warehouse";
      if (s.includes("Jakarta") || s.includes("JKT")) warehouse = "Warehouse Jakarta";
      else if (s.includes("Bandung") || s.includes("BDG")) warehouse = "Warehouse Bandung";
      else if (s.includes("Surabaya") || s.includes("SBY")) warehouse = "Warehouse Surabaya";
      else if (s.includes("Semarang") || s.includes("SMG")) warehouse = "Warehouse Semarang";
      if (!map[warehouse]) map[warehouse] = { name: warehouse, orders: 0, delivered: 0 };
      map[warehouse].orders++;
      if (order.assignment_status === "completed") map[warehouse].delivered++;
    });
    return Object.values(map)
      .map((w) => ({ ...w, rate: w.orders > 0 ? Math.round((w.delivered / w.orders) * 100) : 0 }))
      .sort((a, b) => b.orders - a.orders);
  }, [orders]);

  const performanceMetrics = useMemo(() => {
    if (orders.length === 0) return { avgDeliveryTime: 1.8, onTimeRate: 92, customerSatisfaction: 94 };
    const deliveredOrders = orders.filter((o) => o.assignment_status === "completed");
    const avgDeliveryTime =
      deliveredOrders.length > 0
        ? deliveredOrders.reduce((sum, o) => {
            const days = (new Date(o.updatedAt) - new Date(o.createdAt)) / (1000 * 60 * 60 * 24);
            return sum + days;
          }, 0) / deliveredOrders.length
        : 1.8;
    const onTimeRate = orders.length > 0 ? Math.round((deliveredOrders.length / orders.length) * 100) : 92;
    const codOrders = orders.filter((o) => o.payment_type === "cod").length;
    const successfulCod = orders.filter((o) => o.payment_type === "cod" && o.assignment_status === "completed").length;
    const customerSatisfaction = codOrders > 0 ? Math.round((successfulCod / codOrders) * 100) : 94;
    return { avgDeliveryTime: avgDeliveryTime.toFixed(1), onTimeRate, customerSatisfaction };
  }, [orders]);

  const streamBlitzData = useCallback(async (ids) => {
    if (!ids.length) return;
    for (let i = 0; i < ids.length; i += STREAM_CHUNK_SIZE) {
      const chunk = ids.slice(i, i + STREAM_CHUNK_SIZE);
      await refreshBlitzData(chunk, PROJECT_KEY);
      if (STREAM_CHUNK_DELAY > 0) {
        await new Promise((r) => setTimeout(r, STREAM_CHUNK_DELAY));
      }
    }
  }, [refreshBlitzData]);

  const loadOrders = useCallback(async () => {
    if (isAlreadyFetching) return;
    setFetchingProject(PROJECT_KEY, true);
    if (mountedRef.current) setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/merchant-orders/${PROJECT_KEY}/all`);
      const result = await response.json();
      if (result.success) {
        const now = new Date().toLocaleString("id-ID");
        setProjectCache(PROJECT_KEY, { orders: result.data, lastUpdated: now });
        if (mountedRef.current) {
          setOrders(result.data);
          setLastUpdated(now);
          setLoading(false);
        }
        const ids = result.data.slice(0, 200).map((o) => o.merchant_order_id).filter(Boolean);
        if (ids.length) {
          await streamBlitzData(ids);
        }
      } else {
        if (mountedRef.current) setLoading(false);
      }
    } catch (error) {
      console.error("Error loading orders:", error);
      if (mountedRef.current) setLoading(false);
    } finally {
      setFetchingProject(PROJECT_KEY, false);
    }
  }, [isAlreadyFetching, setFetchingProject, setProjectCache, streamBlitzData]);

  useEffect(() => {
    if (!initialFetchDone.current) {
      initialFetchDone.current = true;
      loadOrders();
    }
  }, [loadOrders]);

  useEffect(() => {
    if (forceRefreshKey !== prevRefreshKey.current) {
      prevRefreshKey.current = forceRefreshKey;
      loadOrders();
    }
  }, [forceRefreshKey, loadOrders]);

  const readExcelFile = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const workbook = XLSX.read(e.target.result, { type: "binary" });
          const worksheet = workbook.Sheets[workbook.SheetNames[0]];
          resolve(XLSX.utils.sheet_to_json(worksheet, { header: 1 }));
        } catch (error) {
          reject(error);
        }
      };
      reader.onerror = () => reject(new Error("Gagal membaca file"));
      reader.readAsBinaryString(file);
    });

  const transformMerchantDataForUpload = (data) => {
    if (data.length < 2) throw new Error("File Excel kosong atau tidak valid");
    const headers = data[0].map((h) => h.toString().toLowerCase().replace(/\*/g, "").trim());
    return data
      .slice(1)
      .filter((row) => row.some((cell) => cell && cell.toString().trim()))
      .map((row) => {
        const obj = {};
        headers.forEach((header, index) => { obj[header] = row[index] || ""; });
        return {
          merchant_order_id: obj.merchant_order_id?.toString() || "",
          weight: parseFloat(obj.weight) || 0,
          width: parseFloat(obj.width) || 0,
          height: parseFloat(obj.height) || 0,
          length: parseFloat(obj.length) || 0,
          payment_type: obj.payment_type?.toString() || "non_cod",
          cod_amount: parseFloat(obj.cod_amount) || 0,
          sender_name: obj.sender_name?.toString() || "",
          sender_phone: obj.sender_phone?.toString() || "",
          pickup_instructions: obj.pickup_instructions?.toString() || "",
          consignee_name: obj.consignee_name?.toString() || "",
          consignee_phone: obj.consignee_phone?.toString() || "",
          destination_district: obj.destination_district?.toString() || "",
          destination_city: obj.destination_city?.toString() || "",
          destination_province: obj.destination_province?.toString() || "",
          destination_postalcode: obj.destination_postalcode?.toString() || "",
          destination_address: obj.destination_address?.toString() || "",
          dropoff_lat: parseFloat(obj.dropoff_lat) || 0,
          dropoff_long: parseFloat(obj.dropoff_long) || 0,
          dropoff_instructions: obj.dropoff_instructions?.toString() || "",
          item_value: parseFloat(obj.item_value) || 0,
          product_details: obj.product_details?.toString() || "",
          riders: obj.riders?.toString() || null,
        };
      })
      .filter((obj) => obj.merchant_order_id && obj.consignee_name);
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    e.target.value = null;
    if (!file) return;
    if (!file.name.match(/\.(xlsx|xls)$/i)) {
      alert("Format file tidak didukung. Silakan pilih file Excel (.xlsx atau .xls)");
      return;
    }
    if (mountedRef.current) {
      setIsUploading(true);
      setUploadResult(null);
      setUploadProgress({ current: 0, total: 1, percentage: 0 });
    }
    try {
      const data = await readExcelFile(file);
      const transformedData = transformMerchantDataForUpload(data);
      const response = await fetch(`${API_URL}/api/merchant-orders/${PROJECT_KEY}/upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: transformedData }),
      });
      const result = await response.json();
      if (result.success) {
        if (mountedRef.current) {
          setUploadProgress({ current: 1, total: 1, percentage: 100 });
          setUploadResult({ inserted: result.inserted, updated: result.updated });
        }
        await loadOrders();
        setTimeout(() => { if (mountedRef.current) setUploadProgress(null); }, 2000);
      } else {
        throw new Error(result.message || "Upload gagal");
      }
    } catch (error) {
      alert(`Upload gagal: ${error.message}`);
      if (mountedRef.current) setUploadProgress(null);
    } finally {
      if (mountedRef.current) setIsUploading(false);
    }
  };

  const handleSelectAll = useCallback(() => {
    if (selectedOrders.size === orders.length && orders.length > 0) {
      setSelectedOrders(new Set());
    } else {
      setSelectedOrders(new Set(orders.map((o) => o._id)));
    }
  }, [orders, selectedOrders.size]);

  const handleSelectOrder = useCallback((orderId) => {
    setSelectedOrders((prev) => {
      const newSet = new Set(prev);
      newSet.has(orderId) ? newSet.delete(orderId) : newSet.add(orderId);
      return newSet;
    });
  }, []);

  const handleBulkDelete = async () => {
    if (selectedOrders.size === 0) {
      alert("Silakan pilih minimal 1 order untuk dihapus");
      return;
    }
    if (!window.confirm(`Apakah Anda yakin ingin menghapus ${selectedOrders.size} order(s)?`)) return;
    if (mountedRef.current) setIsDeleting(true);
    try {
      await Promise.all(
        Array.from(selectedOrders).map((id) =>
          fetch(`${API_URL}/api/merchant-orders/${PROJECT_KEY}/${id}`, { method: "DELETE" })
        )
      );
      alert(`Berhasil menghapus ${selectedOrders.size} order(s)`);
      if (mountedRef.current) setSelectedOrders(new Set());
      await loadOrders();
    } catch (error) {
      console.error("Error deleting orders:", error);
      alert("Terjadi kesalahan saat menghapus orders");
    } finally {
      if (mountedRef.current) setIsDeleting(false);
    }
  };

  const isRefreshDisabled = loading || isAlreadyFetching;

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-green-500 to-emerald-600 rounded-xl p-6 text-white">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <Package className="w-10 h-10" />
            <div>
              <h2 className="text-2xl font-bold">Sayurbox Distribution</h2>
              <p className="text-sm opacity-90">Fresh Grocery Logistics Management</p>
            </div>
          </div>
          <div className="flex gap-2">
            {selectedOrders.size > 0 && (
              <button
                onClick={handleBulkDelete}
                disabled={isDeleting}
                className="flex items-center gap-2 px-4 py-2 bg-red-500/20 hover:bg-red-500/30 rounded-lg transition-colors text-sm"
              >
                {isDeleting ? (
                  <><Loader2 size={16} className="animate-spin" />Deleting...</>
                ) : (
                  <><Trash2 size={16} />Delete ({selectedOrders.size})</>
                )}
              </button>
            )}
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileUpload}
              className="hidden"
              id="file-upload-sayurbox"
              disabled={isUploading}
            />
            <label
              htmlFor="file-upload-sayurbox"
              className={`flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 rounded-lg transition-colors text-sm cursor-pointer ${
                isUploading ? "opacity-50 cursor-not-allowed" : ""
              }`}
            >
              {isUploading ? (
                <><Loader2 size={16} className="animate-spin" />Uploading...</>
              ) : (
                <><Upload size={16} />Import Excel</>
              )}
            </label>
            <button
              onClick={loadOrders}
              disabled={isRefreshDisabled}
              className={`flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 rounded-lg transition-colors text-sm ${
                isRefreshDisabled ? "opacity-50 cursor-not-allowed" : ""
              }`}
            >
              {isRefreshDisabled ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              Refresh
            </button>
          </div>
        </div>
        {uploadProgress && !loading && (
          <div className="mb-2 bg-white/20 rounded-full h-2">
            <div
              className="bg-white h-2 rounded-full transition-all duration-500"
              style={{ width: `${uploadProgress.percentage}%` }}
            />
          </div>
        )}
        {lastUpdated && <p className="text-xs opacity-75">Last updated: {lastUpdated}</p>}
      </div>

      {uploadResult && (
        <UploadNotification result={uploadResult} onClose={() => setUploadResult(null)} />
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white rounded-lg p-4 border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-600 text-sm font-medium">Total Orders</p>
              <p className="text-2xl font-bold text-gray-900">{statistics.total}</p>
            </div>
            <Package className="w-8 h-8 text-blue-600 opacity-80" />
          </div>
        </div>
        <div className="bg-white rounded-lg p-4 border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-600 text-sm font-medium">Delivered</p>
              <p className="text-2xl font-bold text-green-600">{statistics.delivered}</p>
            </div>
            <CheckCircle className="w-8 h-8 text-green-600 opacity-80" />
          </div>
        </div>
        <div className="bg-white rounded-lg p-4 border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-600 text-sm font-medium">Warehouses</p>
              <p className="text-2xl font-bold text-blue-600">{statistics.warehouses}</p>
            </div>
            <Factory className="w-8 h-8 text-blue-600 opacity-80" />
          </div>
        </div>
        <div className="bg-white rounded-lg p-4 border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-600 text-sm font-medium">Total Weight</p>
              <p className="text-2xl font-bold text-orange-600">
                {statistics.totalWeight.toLocaleString()} kg
              </p>
            </div>
            <TrendingUp className="w-8 h-8 text-orange-600 opacity-80" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
            <Factory className="w-5 h-5 text-blue-600" />
            Performance by Warehouse
          </h3>
          <div className="space-y-4">
            {warehouseData.length > 0 ? (
              warehouseData.map((warehouse) => (
                <div key={warehouse.name} className="border-l-4 border-green-500 bg-green-50 p-4 rounded-r-lg">
                  <div className="flex justify-between items-center mb-2">
                    <h4 className="font-semibold text-gray-800">{warehouse.name}</h4>
                    <span className="text-sm font-semibold text-green-600">{warehouse.rate}%</span>
                  </div>
                  <div className="grid grid-cols-2 gap-4 text-sm text-gray-600">
                    <div>
                      <p className="text-xs">Total Orders</p>
                      <p className="font-semibold text-gray-900">{warehouse.orders}</p>
                    </div>
                    <div>
                      <p className="text-xs">Delivered</p>
                      <p className="font-semibold text-green-600">{warehouse.delivered}</p>
                    </div>
                  </div>
                  <div className="mt-2 w-full bg-gray-200 rounded-full h-2">
                    <div className="bg-green-500 h-2 rounded-full" style={{ width: `${warehouse.rate}%` }} />
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-gray-500">
                <Factory className="w-12 h-12 mx-auto mb-2 opacity-50" />
                <p>No warehouse data available</p>
                <p className="text-xs">Upload merchant orders to see performance</p>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
            <MapPin className="w-5 h-5 text-green-600" />
            Distribution Overview
          </h3>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-4 bg-blue-50 rounded-lg">
              <div>
                <p className="text-sm text-gray-600">Active Routes</p>
                <p className="text-2xl font-bold text-blue-600">{statistics.activeRoutes}</p>
              </div>
              <Truck className="w-10 h-10 text-blue-600 opacity-80" />
            </div>
            <div className="flex items-center justify-between p-4 bg-green-50 rounded-lg">
              <div>
                <p className="text-sm text-gray-600">Delivery Locations</p>
                <p className="text-2xl font-bold text-green-600">{statistics.destinations}</p>
              </div>
              <MapPin className="w-10 h-10 text-green-600 opacity-80" />
            </div>
            <div className="flex items-center justify-between p-4 bg-orange-50 rounded-lg">
              <div>
                <p className="text-sm text-gray-600">In Transit</p>
                <p className="text-2xl font-bold text-orange-600">{statistics.inTransit}</p>
              </div>
              <Clock className="w-10 h-10 text-orange-600 opacity-80" />
            </div>
          </div>
        </div>
      </div>

      <div className="bg-gradient-to-br from-green-500 to-emerald-600 rounded-xl p-6 text-white">
        <h3 className="text-xl font-bold mb-2">Project Highlights</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
          <div className="bg-white/10 backdrop-blur rounded-lg p-4">
            <p className="text-sm opacity-90">Avg Delivery Time</p>
            <p className="text-2xl font-bold">{performanceMetrics.avgDeliveryTime} days</p>
          </div>
          <div className="bg-white/10 backdrop-blur rounded-lg p-4">
            <p className="text-sm opacity-90">On-Time Rate</p>
            <p className="text-2xl font-bold">{performanceMetrics.onTimeRate}%</p>
          </div>
          <div className="bg-white/10 backdrop-blur rounded-lg p-4">
            <p className="text-sm opacity-90">Customer Satisfaction</p>
            <p className="text-2xl font-bold">{performanceMetrics.customerSatisfaction}%</p>
          </div>
        </div>
      </div>

      {orders.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="bg-gray-50 px-6 py-4 border-b border-gray-200 flex items-center justify-between">
            <h3 className="text-lg font-bold text-gray-800">
              Merchant Orders ({orders.length})
              {selectedOrders.size > 0 && (
                <span className="ml-2 text-sm font-normal text-blue-600">
                  {selectedOrders.size} selected
                </span>
              )}
              {isFetchingBlitz && (
                <span className="ml-2 text-sm font-normal text-purple-500 flex items-center gap-1 inline-flex">
                  <Loader2 size={12} className="animate-spin" />
                  Memuat status Blitz...
                </span>
              )}
            </h3>
            <button className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm">
              <Download size={16} />Export
            </button>
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 sticky top-0 z-10">
                <tr>
                  <th className="px-3 py-3 text-left">
                    <button
                      onClick={handleSelectAll}
                      className="flex items-center justify-center w-5 h-5 text-green-600 hover:text-green-700"
                    >
                      {selectedOrders.size === orders.length && orders.length > 0 ? (
                        <CheckSquare size={20} />
                      ) : (
                        <Square size={20} />
                      )}
                    </button>
                  </th>
                  {[
                    "merchant_order_id", "batch_id", "blitz_status", "sender_name", "sender_phone",
                    "consignee_name", "consignee_phone", "destination_city", "destination_district",
                    "destination_province", "destination_address", "destination_postalcode",
                    "payment_type", "cod_amount", "weight", "product_details", "pickup_instructions",
                    "riders", "assigned_to_driver_name", "assigned_at", "createdAt",
                  ].map((h) => (
                    <th key={h} className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {orders.map((order, index) => {
                  const blitzInfo = blitzData[order.merchant_order_id];
                  const isThisLoading = isFetchingBlitz && blitzInfo === undefined;
                  return (
                    <tr
                      key={order._id || index}
                      className={`hover:bg-gray-50 ${selectedOrders.has(order._id) ? "bg-blue-50" : ""}`}
                    >
                      <td className="px-3 py-3">
                        <button
                          onClick={() => handleSelectOrder(order._id)}
                          className="flex items-center justify-center w-5 h-5 text-green-600 hover:text-green-700"
                        >
                          {selectedOrders.has(order._id) ? <CheckSquare size={20} /> : <Square size={20} />}
                        </button>
                      </td>
                      <td className="px-3 py-3 font-medium text-gray-900 whitespace-nowrap">{order.merchant_order_id}</td>
                      <td className="px-3 py-3 text-gray-700 whitespace-nowrap">
                        <BatchIdCell blitzInfo={blitzInfo} isLoading={isThisLoading} />
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <BlitzStatusBadge blitzInfo={blitzInfo} isLoading={isThisLoading} />
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-gray-700">{order.sender_name}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs text-gray-500">{order.sender_phone}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-gray-700">{order.consignee_name}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs text-gray-500">{order.consignee_phone}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-gray-700">{order.destination_city}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs text-gray-500">{order.destination_district}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs text-gray-500">{order.destination_province}</td>
                      <td className="px-3 py-3 max-w-xs">
                        <div className="text-gray-700 truncate">{order.destination_address}</div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs text-gray-500">{order.destination_postalcode}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                          order.payment_type === "cod" ? "bg-orange-100 text-orange-800" : "bg-blue-100 text-blue-800"
                        }`}>
                          {order.payment_type?.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-gray-700 whitespace-nowrap">
                        {order.cod_amount > 0 ? `Rp ${Number(order.cod_amount).toLocaleString("id-ID")}` : "-"}
                      </td>
                      <td className="px-3 py-3 text-gray-700 whitespace-nowrap">{order.weight} kg</td>
                      <td className="px-3 py-3 text-gray-700 whitespace-nowrap">{order.product_details || "-"}</td>
                      <td className="px-3 py-3 text-gray-700 whitespace-nowrap">{order.pickup_instructions || "-"}</td>
                      <td className="px-3 py-3 text-gray-700 whitespace-nowrap">{order.riders || "-"}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <RiderAssignmentCell blitzInfo={blitzInfo} order={order} isLoading={isThisLoading} />
                      </td>
                      <td className="px-3 py-3 text-gray-700 whitespace-nowrap text-xs">{formatDate(order.assigned_at)}</td>
                      <td className="px-3 py-3 text-gray-700 whitespace-nowrap text-xs">{formatDate(order.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}