import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  Package, TrendingUp, CheckCircle, Truck, Clock, MapPin,
  RefreshCw, Loader2, Factory, Upload, Download, Trash2,
  CheckSquare, Square, X, Filter, LayoutList, CheckCheck, Navigation, Route,
} from "lucide-react";
import * as XLSX from "xlsx";
import { useBlitz } from "../../OrdersManagement";
import { useProjectOrders } from "../../OrdersManagement";
import PaginationComponent from "../../../components/PaginationComponent";



const API_URL = "http://localhost:5000";
const PROJECT_KEY = "mup";
const BLITZ_DEBOUNCE_MS = 600;
const EARTH_R_KM = 6371;

const isOrderCompleted = (blitzInfo) =>
  blitzInfo?.exists &&
  blitzInfo?.order_status?.toLowerCase() === "dropoff_done" &&
  blitzInfo?.batch_status?.toLowerCase() === "completed";

const formatDate = (dateVal) => {
  if (!dateVal) return "-";
  const d = dateVal.$date ? new Date(dateVal.$date) : new Date(dateVal);
  return isNaN(d) ? "-" : d.toLocaleString("id-ID");
};

const haversineKm = (a, b) => {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const sa = Math.sin(dLat / 2);
  const so = Math.sin(dLon / 2);
  const c = sa * sa + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * so * so;
  return EARTH_R_KM * 2 * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
};

const SkeletonPulse = () => (
  <span className="inline-block h-4 w-16 bg-gray-200 rounded-full animate-pulse" />
);

const BlitzStatusBadge = ({ blitzInfo, isLoading }) => {
  if (isLoading) return <SkeletonPulse />;
  if (!blitzInfo || !blitzInfo.exists) {
    return <span className="px-1.5 py-0.5 rounded-full text-xs bg-gray-100 text-gray-500">Available</span>;
  }
  const statusMap = {
    batched: { bg: "bg-purple-100", text: "text-purple-700", label: "Batched" },
    assigned: { bg: "bg-yellow-100", text: "text-yellow-700", label: "Assigned" },
    picked_up: { bg: "bg-blue-100", text: "text-purple-700", label: "Picked Up" },
    in_transit: { bg: "bg-indigo-100", text: "text-indigo-700", label: "In Transit" },
    delivered: { bg: "bg-green-100", text: "text-green-700", label: "Delivered" },
    cancelled: { bg: "bg-red-100", text: "text-red-700", label: "Cancelled" },
    created: { bg: "bg-blue-100", text: "text-purple-700", label: "Created" },
    dropoff_done: { bg: "bg-green-100", text: "text-green-700", label: "Dropoff Done" },
  };
  const cfg = statusMap[blitzInfo.order_status?.toLowerCase()] || {
    bg: "bg-gray-100", text: "text-gray-600", label: blitzInfo.order_status || "Available",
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

const BatchStatusCell = ({ blitzInfo, isLoading }) => {
  if (isLoading) return <SkeletonPulse />;
  if (!blitzInfo?.batch_status) return <span className="text-gray-300">—</span>;
  const statusMap = {
    in_assignment: { bg: "bg-yellow-100", text: "text-yellow-700" },
    assigned: { bg: "bg-yellow-100", text: "text-yellow-700" },
    in_progress: { bg: "bg-blue-100", text: "text-purple-700" },
    completed: { bg: "bg-green-100", text: "text-green-700" },
    cancelled: { bg: "bg-red-100", text: "text-red-700" },
    created: { bg: "bg-gray-100", text: "text-gray-600" },
  };
  const key = blitzInfo.batch_status.toLowerCase().replace(/\s+/g, "_");
  const cfg = statusMap[key] || { bg: "bg-gray-100", text: "text-gray-600" };
  const label = blitzInfo.batch_status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.text}`}>
      {label}
    </span>
  );
};

const DriverCell = ({ blitzInfo, order, isLoading }) => {
  if (isLoading) return <SkeletonPulse />;
  if (blitzInfo?.driver_name) {
    return (
      <>
        <div className="text-gray-900 font-medium">{blitzInfo.driver_name}</div>
        {blitzInfo.driver_contact && (
          <div className="text-xs text-gray-500">{blitzInfo.driver_contact}</div>
        )}
      </>
    );
  }
  if (order.assigned_to_driver_name) {
    return (
      <>
        <div className="text-gray-900 font-medium">{order.assigned_to_driver_name}</div>
        {order.assigned_to_driver_phone && (
          <div className="text-xs text-gray-500">{order.assigned_to_driver_phone}</div>
        )}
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
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={16} /></button>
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
          <p className="text-sm text-gray-500 text-center py-2">Tidak ada data yang diproses.</p>
        )}
      </div>
    </div>
  );
};

const FilterBar = ({ filters, onFilterChange, onClearFilters, senderNames, destinationCities, paymentTypes, blitzStatuses, isLoading, activeFilterCount }) => (
  <div className="bg-gray-50 px-6 py-4 border-b border-gray-200">
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
          <Filter size={14} />
          Filter Data
          {activeFilterCount > 0 && (
            <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded-full text-xs font-bold">{activeFilterCount} aktif</span>
          )}
        </h3>
        <button
          onClick={onClearFilters}
          disabled={isLoading || activeFilterCount === 0}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-500 text-white rounded-lg hover:bg-gray-600 transition-colors text-xs font-medium disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <X size={13} />Reset Filter
        </button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-gray-600">Sender Name <span className="text-red-500">*</span></label>
          <select
            value={filters.sender_name}
            onChange={(e) => onFilterChange("sender_name", e.target.value)}
            disabled={senderNames.length === 0}
            className="px-3 py-2 border border-purple-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-gray-100 disabled:cursor-not-allowed bg-white font-medium"
          >
            {senderNames.length === 0 ? (
              <option value="">— Tidak ada data —</option>
            ) : (
              senderNames.map((s) => <option key={s} value={s}>{s}</option>)
            )}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-gray-600">Destination City</label>
          <select value={filters.destination_city} onChange={(e) => onFilterChange("destination_city", e.target.value)} className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 bg-white">
            <option value="">All Cities</option>
            {destinationCities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-gray-600">Payment Type</label>
          <select value={filters.payment_type} onChange={(e) => onFilterChange("payment_type", e.target.value)} className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 bg-white">
            <option value="">All Types</option>
            {paymentTypes.map((p) => <option key={p} value={p}>{p.toUpperCase()}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-gray-600">Blitz Status</label>
          <select value={filters.blitz_status} onChange={(e) => onFilterChange("blitz_status", e.target.value)} className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 bg-white">
            <option value="">All Status</option>
            {blitzStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>
      {(activeFilterCount > 0 || filters.sender_name) && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
          <Filter size={12} />
          <span className="font-medium">Filter aktif:</span>
          {filters.sender_name && <span className="px-2 py-0.5 bg-blue-100 text-purple-700 rounded-full">Sender: {filters.sender_name}</span>}
          {filters.destination_city && <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded-full">City: {filters.destination_city}</span>}
          {filters.payment_type && <span className="px-2 py-0.5 bg-orange-100 text-orange-700 rounded-full">Payment: {filters.payment_type.toUpperCase()}</span>}
          {filters.blitz_status && <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded-full">Blitz: {filters.blitz_status}</span>}
        </div>
      )}
    </div>
  </div>
);

const TABLE_HEADERS = [
  "merchant_order_id", "batch_id", "blitz_status", "batch_status", "driver",
  "sender_name", "sender_phone", "consignee_name", "consignee_phone",
  "destination_city", "destination_district", "destination_province",
  "destination_address", "destination_postalcode", "payment_type", "cod_amount",
  "weight", "product_details", "pickup_instructions", "riders", "assigned_at", "createdAt",
];

const COMPLETED_TABLE_HEADERS = [
  "merchant_order_id", "batch_id", "blitz_status", "batch_status", "driver_name", "driver_contact",
  "sender_name", "consignee_name", "consignee_phone",
  "destination_city", "destination_address", "payment_type", "cod_amount",
  "weight", "product_details", "riders", "createdAt",
];

const OrderTableRow = ({ order, blitzInfo, isThisLoading, selectedOrders, onSelectOrder }) => (
  <tr className={`hover:bg-gray-50 ${selectedOrders.has(order._id) ? "bg-purple-50" : ""}`}>
    <td className="px-3 py-3">
      <button onClick={() => onSelectOrder(order._id)} className="flex items-center justify-center w-5 h-5 text-purple-600 hover:text-purple-700">
        {selectedOrders.has(order._id) ? <CheckSquare size={20} /> : <Square size={20} />}
      </button>
    </td>
    <td className="px-3 py-3 font-medium text-gray-900 whitespace-nowrap">{order.merchant_order_id}</td>
    <td className="px-3 py-3 whitespace-nowrap"><BatchIdCell blitzInfo={blitzInfo} isLoading={isThisLoading} /></td>
    <td className="px-3 py-3 whitespace-nowrap"><BlitzStatusBadge blitzInfo={blitzInfo} isLoading={isThisLoading} /></td>
    <td className="px-3 py-3 whitespace-nowrap"><BatchStatusCell blitzInfo={blitzInfo} isLoading={isThisLoading} /></td>
    <td className="px-3 py-3 whitespace-nowrap"><DriverCell blitzInfo={blitzInfo} order={order} isLoading={isThisLoading} /></td>
    <td className="px-3 py-3 whitespace-nowrap text-gray-700">{order.sender_name}</td>
    <td className="px-3 py-3 whitespace-nowrap text-xs text-gray-500">{order.sender_phone}</td>
    <td className="px-3 py-3 whitespace-nowrap text-gray-700">{order.consignee_name}</td>
    <td className="px-3 py-3 whitespace-nowrap text-xs text-gray-500">{order.consignee_phone}</td>
    <td className="px-3 py-3 whitespace-nowrap text-gray-700">{order.destination_city}</td>
    <td className="px-3 py-3 whitespace-nowrap text-xs text-gray-500">{order.destination_district}</td>
    <td className="px-3 py-3 whitespace-nowrap text-xs text-gray-500">{order.destination_province}</td>
    <td className="px-3 py-3 max-w-xs"><div className="text-gray-700 truncate">{order.destination_address}</div></td>
    <td className="px-3 py-3 whitespace-nowrap text-xs text-gray-500">{order.destination_postalcode}</td>
    <td className="px-3 py-3 whitespace-nowrap">
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${order.payment_type === "cod" ? "bg-orange-100 text-orange-800" : "bg-purple-100 text-purple-800"}`}>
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
    <td className="px-3 py-3 text-gray-700 whitespace-nowrap text-xs">{formatDate(order.assigned_at)}</td>
    <td className="px-3 py-3 text-gray-700 whitespace-nowrap text-xs">{formatDate(order.createdAt)}</td>
  </tr>
);

const buildSegmentRouteUrl = (fromCoord, toCoord) => {
  if (!fromCoord || !toCoord) return null;
  return `https://www.google.com/maps/dir/?api=1&origin=${fromCoord.lat},${fromCoord.lng}&destination=${toCoord.lat},${toCoord.lng}&travelmode=two-wheeler`;
};

const buildFullRouteUrl = (pickupCoord, orderedNodes) => {
  const validNodes = orderedNodes.filter((n) => n.coordinate?.lat && n.coordinate?.lng);
  if (validNodes.length < 2) return null;
  const dest = validNodes[validNodes.length - 1];
  const wps = validNodes.slice(0, -1).slice(0, 8)
    .map((n) => `${n.coordinate.lat},${n.coordinate.lng}`)
    .join("|");
  const origin = pickupCoord
    ? `${pickupCoord.lat},${pickupCoord.lng}`
    : `${validNodes[0].coordinate.lat},${validNodes[0].coordinate.lng}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${dest.coordinate.lat},${dest.coordinate.lng}${wps ? `&waypoints=${wps}` : ""}&travelmode=two-wheeler`;
};

const computeSegmentDistances = (pickupCoord, orderedNodes) => {
  const results = [];
  let prev = pickupCoord;
  let cumulativeKm = 0;

  orderedNodes.forEach((node, idx) => {
    const coord = node.coordinate;
    const hasCoord = coord?.lat && coord?.lng;

    if (!hasCoord) {
      results.push({
        stopNum: idx + 1,
        segmentKm: null,
        cumulativeKm: null,
        fromLabel: idx === 0 ? (pickupCoord ? "Pickup" : "Stop 1") : `Stop ${idx}`,
        fromCoord: prev,
        coordinate: null,
        merchantOrderIds: node.merchantOrderIds || node.orders?.map((o) => o.merchant_order_id) || [],
      });
      return;
    }

    const curr = { lat: coord.lat, lng: coord.lng };
    const segKm = prev ? haversineKm(prev, curr) : null;
    if (segKm !== null) cumulativeKm += segKm;

    results.push({
      stopNum: idx + 1,
      segmentKm: segKm !== null ? segKm.toFixed(2) : null,
      cumulativeKm: segKm !== null ? cumulativeKm.toFixed(2) : null,
      fromLabel: idx === 0 ? (pickupCoord ? "Pickup" : "Stop 1") : `Stop ${idx}`,
      fromCoord: prev ? { ...prev } : null,
      coordinate: curr,
      merchantOrderIds: node.merchantOrderIds || node.orders?.map((o) => o.merchant_order_id) || [],
    });
    prev = curr;
  });

  return results;
};

const CompletedGroupRow = ({ groupOrders, blitzData, batchRouteCache, senderLocationCache, selectedCompletedOrders, onSelectCompletedOrder }) => {
  const allSelected = groupOrders.every((o) => selectedCompletedOrders.has(o._id));
  const someSelected = groupOrders.some((o) => selectedCompletedOrders.has(o._id));
  const selectedInGroup = groupOrders.filter((o) => selectedCompletedOrders.has(o._id));
  const selectedCount = selectedInGroup.length;

  const batchId = groupOrders[0]?.completed_batch_id || null;
  const awbNumbers = [...new Set(groupOrders.map((o) => o.completed_awb_number).filter(Boolean))];

  const handleSelectGroup = () => {
    if (allSelected) {
      groupOrders.forEach((o) => onSelectCompletedOrder(o._id));
    } else {
      groupOrders.forEach((o) => {
        if (!selectedCompletedOrders.has(o._id)) onSelectCompletedOrder(o._id);
      });
    }
  };

  const routeData = useMemo(() => {
    if (batchId && batchRouteCache?.[batchId]) return batchRouteCache[batchId];
    for (const o of groupOrders) {
      const info = blitzData?.[o.merchant_order_id];
      if (info?.exists && info.route_sequence) return info;
    }
    return null;
  }, [batchId, batchRouteCache, groupOrders, blitzData]);

  const isLoadingRoute = batchId && batchRouteCache?.[batchId] === undefined;
  const routeSequence = routeData?.route_sequence || null;
  const senderName = groupOrders[0]?.sender_name || null;
  const pickupCoord = senderName && senderLocationCache?.[senderName]
    ? senderLocationCache[senderName]
    : null;

  const orderedNodes = useMemo(() => {
    if (!routeSequence || !routeSequence.length) return [];
    return [...routeSequence].sort((a, b) => a.sequence - b.sequence);
  }, [routeSequence]);

  const orderByMerchantId = useMemo(() => {
    const map = {};
    groupOrders.forEach((o) => { map[o.merchant_order_id] = o; });
    return map;
  }, [groupOrders]);

  const orderedOrders = useMemo(() => {
    if (!orderedNodes.length) return groupOrders.map((o) => ({ order: o, node: null }));
    const result = [];
    const seen = new Set();
    orderedNodes.forEach((node) => {
      node.merchantOrderIds?.forEach((mid) => {
        const order = orderByMerchantId[mid];
        if (order && !seen.has(order._id)) {
          seen.add(order._id);
          result.push({ order, node });
        }
      });
    });
    groupOrders.forEach((o) => {
      if (!seen.has(o._id)) result.push({ order: o, node: null });
    });
    return result;
  }, [orderedNodes, orderByMerchantId, groupOrders]);

  const segmentDistances = useMemo(
    () => computeSegmentDistances(pickupCoord, orderedNodes),
    [pickupCoord, orderedNodes]
  );

  const nodeDistanceMap = useMemo(() => {
    const map = {};
    segmentDistances.forEach((seg) => {
      seg.merchantOrderIds?.forEach((mid) => { map[mid] = seg; });
    });
    return map;
  }, [segmentDistances]);

  const routeValidation = useMemo(() => {
    if (selectedCount === 0) return { valid: false, reason: "none" };
    if (selectedCount < 2) return { valid: false, reason: "min2" };
    if (selectedCount > 10) return { valid: false, reason: "max10" };
    const batchIds = new Set(selectedInGroup.map((o) => o.completed_batch_id || "__none__"));
    if (batchIds.size > 1) return { valid: false, reason: "difbatch" };
    return { valid: true, reason: null };
  }, [selectedCount, selectedInGroup]);

  const selectedRouteUrl = useMemo(() => {
    if (!routeValidation.valid) return null;
    const selectedMids = new Set(selectedInGroup.map((o) => o.merchant_order_id));
    const selectedNodes = orderedNodes.filter((node) =>
      node.merchantOrderIds?.some((mid) => selectedMids.has(mid))
    );
    if (selectedNodes.length < 2) return null;
    return buildFullRouteUrl(pickupCoord, selectedNodes);
  }, [routeValidation.valid, selectedInGroup, orderedNodes, pickupCoord]);

  const totalDistKm = useMemo(() => {
    if (!segmentDistances.length) return null;
    const last = segmentDistances[segmentDistances.length - 1];
    return last?.cumulativeKm || null;
  }, [segmentDistances]);

  const driverName = groupOrders[0]?.completed_driver_name || null;

  return (
    <>
      <tr className="bg-gray-50 border-t-2 border-gray-200">
        <td colSpan={COMPLETED_TABLE_HEADERS.length + 2} className="px-3 py-2">
          <div className="flex items-center gap-3 flex-wrap">
            <button onClick={handleSelectGroup} className="flex items-center justify-center w-5 h-5 text-green-600 hover:text-green-700 shrink-0">
              {allSelected ? <CheckSquare size={18} /> : someSelected ? <CheckSquare size={18} className="opacity-50" /> : <Square size={18} />}
            </button>
            <div className="flex items-center gap-2 flex-1 flex-wrap">
              {batchId ? (
                <>
                  <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Batch</span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-purple-50 text-purple-700 border border-purple-200">
                    #{batchId}
                  </span>
                </>
              ) : (
                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide">No Batch</span>
              )}
              {driverName && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-indigo-100 text-indigo-700 font-medium">
                  <Truck size={10} />{driverName}
                </span>
              )}
              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
                {groupOrders.length} order{groupOrders.length > 1 ? "s" : ""}
              </span>
              {awbNumbers.length > 0 && (
                <span className="text-xs text-gray-400 font-mono">
                  AWB: {awbNumbers.slice(0, 2).join(", ")}{awbNumbers.length > 2 ? ` +${awbNumbers.length - 2}` : ""}
                </span>
              )}
              {totalDistKm && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700 font-medium">
                  <Route size={10} />{totalDistKm} km total
                </span>
              )}
              {pickupCoord && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-blue-100 text-purple-700 font-medium">
                  <MapPin size={10} />Ada pickup point
                </span>
              )}
              {isLoadingRoute && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-400">
                  <Loader2 size={9} className="animate-spin" />Memuat rute...
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {selectedCount > 0 && routeValidation.reason === "min2" && (
                <span className="flex items-center gap-1 px-2.5 py-1.5 bg-yellow-100 text-yellow-800 rounded-lg text-xs font-medium border border-yellow-200">
                  ⚠ Pilih minimal 2 order untuk rute
                </span>
              )}
              {selectedCount > 0 && routeValidation.reason === "max10" && (
                <span className="flex items-center gap-1 px-2.5 py-1.5 bg-red-100 text-red-700 rounded-lg text-xs font-medium border border-red-200">
                  ⚠ Maks 10 order ({selectedCount} dipilih)
                </span>
              )}
              {selectedCount > 0 && routeValidation.reason === "difbatch" && (
                <span className="flex items-center gap-1 px-2.5 py-1.5 bg-red-100 text-red-700 rounded-lg text-xs font-medium border border-red-200">
                  ⚠ Order harus dari batch yang sama
                </span>
              )}
              {pickupCoord && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${pickupCoord.lat},${pickupCoord.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-2.5 py-1.5 bg-gray-100 text-gray-600 rounded-lg text-xs font-medium hover:bg-gray-200 whitespace-nowrap"
                >
                  <MapPin size={11} />Pickup
                </a>
              )}
              {selectedCount === 0 && orderedNodes.length > 0 && (
                <span className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-400 rounded-lg text-xs font-medium border border-gray-200 whitespace-nowrap">
                  <Navigation size={11} />Pilih 2–10 order untuk rute
                </span>
              )}
              {selectedCount > 0 && routeValidation.valid && selectedRouteUrl && (
                <a
                  href={selectedRouteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-pink-600 whitespace-nowrap shadow-sm"
                >
                  <Navigation size={11} />Semua Rute ({selectedCount} Order, Motor)
                </a>
              )}
              {selectedCount > 0 && !routeValidation.valid && routeValidation.reason !== "none" && (
                <span className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-300 text-gray-500 rounded-lg text-xs font-medium cursor-not-allowed whitespace-nowrap">
                  <Navigation size={11} />Semua Rute (Motor)
                </span>
              )}
            </div>
          </div>
        </td>
      </tr>

      {orderedOrders.map(({ order, node }, idx) => {
        const distInfo = nodeDistanceMap[order.merchant_order_id] || null;
        const coord = node?.coordinate || distInfo?.coordinate || null;
        const hasCoord = coord?.lat && coord?.lng;
        const stopNum = distInfo?.stopNum ?? idx + 1;
        const segmentUrl = (distInfo?.fromCoord && hasCoord)
          ? buildSegmentRouteUrl(distInfo.fromCoord, { lat: coord.lat, lng: coord.lng })
          : null;

        return (
          <tr
            key={order._id || idx}
            className={`hover:bg-green-50 border-b border-gray-100 ${selectedCompletedOrders.has(order._id) ? "bg-green-100" : "bg-white"}`}
          >
            <td className="px-3 py-3 pl-10">
              <button onClick={() => onSelectCompletedOrder(order._id)} className="flex items-center justify-center w-5 h-5 text-green-600 hover:text-green-700">
                {selectedCompletedOrders.has(order._id) ? <CheckSquare size={20} /> : <Square size={20} />}
              </button>
            </td>

            <td className="px-3 py-3">
              <div className="flex items-start gap-2">
                <div className="w-6 h-6 rounded-full bg-green-500 flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5">
                  {stopNum}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-medium text-gray-900 whitespace-nowrap text-sm">{order.merchant_order_id}</span>
                    {segmentUrl && (
                      <a
                        href={segmentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center w-5 h-5 rounded bg-blue-100 text-purple-600 hover:bg-purple-200 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                        title={`Rute ${stopNum === 1 ? "Pickup" : `Stop ${stopNum - 1}`} → Stop ${stopNum}`}
                      >
                        <MapPin size={10} />
                      </a>
                    )}
                  </div>

                  {distInfo?.segmentKm != null ? (
                    <div className="flex items-center gap-1 mt-1">
                      <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-green-50 border border-green-200 text-xs">
                        <Route size={9} className="text-green-500 shrink-0" />
                        <span className="text-gray-500">{distInfo.fromLabel} →</span>
                        <span className="text-green-700 font-bold">{distInfo.segmentKm} km</span>
                      </div>
                      {distInfo.cumulativeKm && (
                        <span className="text-xs text-gray-400">({distInfo.cumulativeKm} km total)</span>
                      )}
                    </div>
                  ) : !hasCoord ? (
                    <div className="text-xs text-gray-300 mt-0.5">Koordinat tidak tersedia</div>
                  ) : null}
                </div>
              </div>
            </td>

            <td className="px-3 py-3 whitespace-nowrap">
              {order.completed_batch_id ? (
                <span className="px-1.5 py-0.5 rounded-full text-xs font-mono bg-purple-100 text-purple-700">
                  #{order.completed_batch_id}
                </span>
              ) : <span className="text-gray-300">—</span>}
            </td>
            <td className="px-3 py-3 whitespace-nowrap">
              <span className="px-1.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">Dropoff Done</span>
            </td>
            <td className="px-3 py-3 whitespace-nowrap">
              <span className="px-1.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">Completed</span>
            </td>
            <td className="px-3 py-3 whitespace-nowrap text-gray-900">{order.completed_driver_name || "-"}</td>
            <td className="px-3 py-3 whitespace-nowrap text-xs text-gray-500">{order.completed_driver_contact || "-"}</td>
            <td className="px-3 py-3 whitespace-nowrap text-gray-700">{order.sender_name}</td>
            <td className="px-3 py-3 whitespace-nowrap text-gray-700">{order.consignee_name}</td>
            <td className="px-3 py-3 whitespace-nowrap text-xs text-gray-500">{order.consignee_phone}</td>
            <td className="px-3 py-3 whitespace-nowrap text-gray-700">{order.destination_city}</td>
            <td className="px-3 py-3 max-w-xs"><div className="text-gray-700 truncate">{order.destination_address}</div></td>
            <td className="px-3 py-3 whitespace-nowrap">
              <span className={`px-2 py-1 rounded-full text-xs font-medium ${order.payment_type === "cod" ? "bg-orange-100 text-orange-800" : "bg-purple-100 text-purple-800"}`}>
                {order.payment_type?.toUpperCase()}
              </span>
            </td>
            <td className="px-3 py-3 text-gray-700 whitespace-nowrap">
              {order.cod_amount > 0 ? `Rp ${Number(order.cod_amount).toLocaleString("id-ID")}` : "-"}
            </td>
            <td className="px-3 py-3 text-gray-700 whitespace-nowrap">{order.weight} kg</td>
            <td className="px-3 py-3 text-gray-700 whitespace-nowrap">{order.product_details || "-"}</td>
            <td className="px-3 py-3 text-gray-700 whitespace-nowrap">{order.riders || "-"}</td>
            <td className="px-3 py-3 text-gray-700 whitespace-nowrap text-xs">{formatDate(order.createdAt)}</td>
          </tr>
        );
      })}
    </>
  );
};

export default function MUP({ forceRefreshKey }) {
  const { blitzData, isFetchingBlitz, refreshBlitzData, forceRefreshBlitzData } = useBlitz(PROJECT_KEY);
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
  const [selectedCompletedOrders, setSelectedCompletedOrders] = useState(new Set());
  const [isDeleting, setIsDeleting] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [filters, setFilters] = useState({ sender_name: "", destination_city: "", payment_type: "", blitz_status: "" });
  const [activeTableTab, setActiveTableTab] = useState("active");
  const [completedPage, setCompletedPage] = useState(1);
  const [completedItemsPerPage, setCompletedItemsPerPage] = useState(25);
  const [batchRouteCache, setBatchRouteCache] = useState({});
  const [senderLocationCache, setSenderLocationCache] = useState({});
  const fetchingBatchIdsRef = useRef(new Set());
  const fetchingSenderNamesRef = useRef(new Set());

  const mountedRef = useRef(true);
  const initialFetchDone = useRef(!!cachedData);
  const prevRefreshKey = useRef(forceRefreshKey);
  const blitzDebounceRef = useRef(null);
  const pendingBlitzIdsRef = useRef(new Set());
  const allOrderIdsRef = useRef([]);
  const completedOrderIdsRef = useRef(new Set(cachedData?.completedOrderIds || []));
  const savingInProgressIdsRef = useRef(new Set());

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const senderNames = useMemo(
    () => [...new Set(orders.map((o) => o.sender_name).filter(Boolean))].sort(),
    [orders]
  );

  const destinationCities = useMemo(() => {
    const base = filters.sender_name ? orders.filter((o) => o.sender_name === filters.sender_name) : orders;
    return [...new Set(base.map((o) => o.destination_city).filter(Boolean))].sort();
  }, [orders, filters.sender_name]);

  const paymentTypes = useMemo(
    () => [...new Set(orders.map((o) => o.payment_type).filter(Boolean))].sort(),
    [orders]
  );

  const blitzStatuses = [
    "Available", "Created", "Batched", "Assigned",
    "Picked Up", "In Transit", "Delivered", "Dropoff Done", "Cancelled",
  ];

  useEffect(() => {
    if (senderNames.length > 0 && !filters.sender_name) {
      const firstSender = senderNames[0];
      setFilters((prev) => ({ ...prev, sender_name: firstSender }));
      try {
        sessionStorage.setItem("mup_active_sender_filter", firstSender);
        const ch = new BroadcastChannel("mup_sender_filter");
        ch.postMessage({ project: PROJECT_KEY, senderFilter: firstSender });
        ch.close();
      } catch {}
    }
  }, [senderNames, filters.sender_name]);

  const saveCompletedOrderToDb = useCallback(async (order, blitzInfo) => {
    if (savingInProgressIdsRef.current.has(order._id)) return;
    savingInProgressIdsRef.current.add(order._id);
    try {
      await fetch(`${API_URL}/api/merchant-orders/${PROJECT_KEY}/${order._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_completed: true,
          completed_blitz_status: "dropoff_done",
          completed_batch_status: "completed",
          completed_batch_id: blitzInfo.batch_id || null,
          completed_driver_name: blitzInfo.driver_name || null,
          completed_driver_contact: blitzInfo.driver_contact || null,
          completed_awb_number: blitzInfo.awb_number || null,
        }),
      });
    } catch (err) {
      console.error("Error saving completed order:", err);
      savingInProgressIdsRef.current.delete(order._id);
    }
  }, []);

  useEffect(() => {
    if (Object.keys(blitzData).length === 0 || orders.length === 0) return;

    const newlyCompleted = orders.filter((order) => {
      if (completedOrderIdsRef.current.has(order._id)) return false;
      const blitzInfo = blitzData[order.merchant_order_id];
      return isOrderCompleted(blitzInfo);
    });

    if (newlyCompleted.length === 0) return;

    newlyCompleted.forEach((order) => {
      completedOrderIdsRef.current.add(String(order._id ?? order._id));
      const blitzInfo = blitzData[order.merchant_order_id];
      saveCompletedOrderToDb(order, blitzInfo);
    });

    setOrders((prev) =>
      prev.map((o) => {
        if (!completedOrderIdsRef.current.has(o._id)) return o;
        const blitzInfo = blitzData[o.merchant_order_id];
        if (!blitzInfo) return o;
        return {
          ...o,
          is_completed: true,
          completed_blitz_status: "dropoff_done",
          completed_batch_status: "completed",
          completed_batch_id: blitzInfo.batch_id || o.completed_batch_id || null,
          completed_driver_name: blitzInfo.driver_name || o.completed_driver_name || null,
          completed_driver_contact: blitzInfo.driver_contact || o.completed_driver_contact || null,
          completed_awb_number: blitzInfo.awb_number || o.completed_awb_number || null,
        };
      })
    );

    setProjectCache(PROJECT_KEY, {
      orders,
      lastUpdated,
      completedOrderIds: [...completedOrderIdsRef.current],
    });
  }, [blitzData, orders, saveCompletedOrderToDb, setProjectCache, lastUpdated]);

  const completedOrders = useMemo(
    () => orders.filter((o) => {
      if (o.is_completed) return true;
      const blitzInfo = blitzData[o.merchant_order_id];
      return isOrderCompleted(blitzInfo);
    }),
    [orders, blitzData]
  );

  const completedOrderIdSet = useMemo(
    () => new Set(completedOrders.map((o) => o._id)),
    [completedOrders]
  );

  const activeOrders = useMemo(
    () => orders.filter((o) => !completedOrderIdSet.has(o._id)),
    [orders, completedOrderIdSet]
  );

  const filteredOrders = useMemo(() => {
    return activeOrders.filter((order) => {
      if (filters.sender_name && order.sender_name !== filters.sender_name) return false;
      if (filters.destination_city && order.destination_city !== filters.destination_city) return false;
      if (filters.payment_type && order.payment_type !== filters.payment_type) return false;
      return true;
    });
  }, [activeOrders, filters]);

  const displayedOrders = useMemo(() => {
    if (!filters.blitz_status) return filteredOrders;
    return filteredOrders.filter((order) => {
      const blitzInfo = blitzData[order.merchant_order_id];
      const label = blitzInfo?.exists
        ? (blitzInfo.order_status || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
        : "Available";
      return label.toLowerCase() === filters.blitz_status.toLowerCase();
    });
  }, [filteredOrders, filters.blitz_status, blitzData]);

  const filteredCompletedOrders = useMemo(() => {
    return completedOrders.filter((order) => {
      if (filters.sender_name && order.sender_name !== filters.sender_name) return false;
      if (filters.destination_city && order.destination_city !== filters.destination_city) return false;
      if (filters.payment_type && order.payment_type !== filters.payment_type) return false;
      return true;
    });
  }, [completedOrders, filters]);

  const activeFilterCount = useMemo(
    () => [filters.destination_city, filters.payment_type, filters.blitz_status].filter(Boolean).length,
    [filters]
  );

  const statistics = useMemo(() => {
    const total = displayedOrders.length;
    const delivered = displayedOrders.filter((o) => o.assignment_status === "completed").length;
    const inTransit = displayedOrders.filter((o) => o.assignment_status === "in_progress").length;
    const destinations = new Set(displayedOrders.map((o) => o.destination_city)).size;
    const totalWeight = displayedOrders.reduce((sum, o) => sum + (parseFloat(o.weight) || 0), 0);
    const warehouses = new Set(
      displayedOrders.map((o) => {
        const s = o.sender_name || "";
        if (s.includes("Jakarta") || s.includes("JKT")) return "Jakarta";
        if (s.includes("Bandung") || s.includes("BDG")) return "Bandung";
        if (s.includes("Surabaya") || s.includes("SBY")) return "Surabaya";
        if (s.includes("Semarang") || s.includes("SMG")) return "Semarang";
        return "Other";
      })
    ).size;
    const routes = new Set(
      displayedOrders.map((o) => `${o.sender_name?.split("-")[0]?.trim() || "Unknown"}-${o.destination_city || "Unknown"}`)
    ).size;
    return { total, delivered, inTransit, destinations, totalWeight, warehouses: Math.max(warehouses, 1), activeRoutes: routes };
  }, [displayedOrders]);

  const warehouseData = useMemo(() => {
    const map = {};
    displayedOrders.forEach((order) => {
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
  }, [displayedOrders]);

  const performanceMetrics = useMemo(() => {
    if (displayedOrders.length === 0) return { avgDeliveryTime: 1.8, onTimeRate: 92, customerSatisfaction: 94 };
    const deliveredOrders = displayedOrders.filter((o) => o.assignment_status === "completed");
    const avgDeliveryTime =
      deliveredOrders.length > 0
        ? (deliveredOrders.reduce((sum, o) => {
            const days = (new Date(o.updatedAt) - new Date(o.createdAt)) / (1000 * 60 * 60 * 24);
            return sum + days;
          }, 0) / deliveredOrders.length).toFixed(1)
        : 1.8;
    const onTimeRate = displayedOrders.length > 0 ? Math.round((deliveredOrders.length / displayedOrders.length) * 100) : 0;
    const codOrders = displayedOrders.filter((o) => o.payment_type === "cod").length;
    const successfulCod = displayedOrders.filter((o) => o.payment_type === "cod" && o.assignment_status === "completed").length;
    const customerSatisfaction = codOrders > 0 ? Math.round((successfulCod / codOrders) * 100) : 94;
    return { avgDeliveryTime, onTimeRate, customerSatisfaction };
  }, [displayedOrders]);

  const paginatedOrders = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return displayedOrders.slice(start, start + itemsPerPage);
  }, [displayedOrders, currentPage, itemsPerPage]);

  const totalPages = useMemo(
    () => Math.ceil(displayedOrders.length / itemsPerPage),
    [displayedOrders.length, itemsPerPage]
  );

  const allCompletedGroups = useMemo(() => {
    const map = new Map();
    const groupOrder = [];
    filteredCompletedOrders.forEach((order) => {
      const key = order.completed_batch_id
        ? `batch_${order.completed_batch_id}`
        : `__no_batch__${order._id}`;
      if (!map.has(key)) {
        map.set(key, []);
        groupOrder.push(key);
      }
      map.get(key).push(order);
    });
    return { map, groupOrder };
  }, [filteredCompletedOrders]);

  const totalCompletedPages = useMemo(
    () => Math.ceil(allCompletedGroups.groupOrder.length / completedItemsPerPage),
    [allCompletedGroups.groupOrder.length, completedItemsPerPage]
  );

  const paginatedCompletedGroups = useMemo(() => {
    const start = (completedPage - 1) * completedItemsPerPage;
    return allCompletedGroups.groupOrder.slice(start, start + completedItemsPerPage);
  }, [allCompletedGroups, completedPage, completedItemsPerPage]);

  const handleFilterChange = useCallback((key, value) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "sender_name") next.destination_city = "";
      return next;
    });
    setCurrentPage(1);
    setCompletedPage(1);
    if (key === "sender_name") {
      try {
        sessionStorage.setItem("mup_active_sender_filter", value || "");
        const ch = new BroadcastChannel("mup_sender_filter");
        ch.postMessage({ project: PROJECT_KEY, senderFilter: value || "" });
        ch.close();
      } catch {}
    }
  }, []);

  const handleClearFilters = useCallback(() => {
    setFilters((prev) => ({ sender_name: prev.sender_name, destination_city: "", payment_type: "", blitz_status: "" }));
    setCurrentPage(1);
    setCompletedPage(1);
  }, []);

  const fetchBatchRoutes = useCallback(async (batchIds) => {
    const toFetch = batchIds.filter(
      (id) => id && batchRouteCache[id] === undefined && !fetchingBatchIdsRef.current.has(id)
    );
    if (toFetch.length === 0) return;

    toFetch.forEach((id) => fetchingBatchIdsRef.current.add(id));

    const results = await Promise.allSettled(
      toFetch.map(async (batchId) => {
        try {
          const res = await fetch(
            `${API_URL}/api/blitz-proxy/batch-details/${batchId}?_blitz_un=merapi&_blitz_pw=qRKzNbami4`
          );
          if (!res.ok) return { batchId, data: null };
          const json = await res.json();
          if (!json.result || !json.data) return { batchId, data: null };

          const d = json.data;
          const routing = Array.isArray(d.routing) ? d.routing : [];

          const pickupNode = routing.find((n) => n.node_type?.id === 1);
          const pickupCoordinate = pickupNode?.coordinate
            ? { lat: pickupNode.coordinate.lat, lng: pickupNode.coordinate.lng }
            : null;

          const dropoffNodes = routing
            .filter((n) => n.node_type?.id === 2)
            .sort((a, b) => a.sequence - b.sequence);

          const routeSequence = dropoffNodes.map((node) => ({
            sequence: node.sequence,
            coordinate: node.coordinate ? { lat: node.coordinate.lat, lng: node.coordinate.lng } : null,
            address: node.address || null,
            orders: (node.batch_node_orders || []).map((o) => ({
              merchant_order_id: o.merchant_order_id,
              awb_number: o.awb_number || null,
            })),
            merchantOrderIds: (node.batch_node_orders || []).map((o) => o.merchant_order_id),
          }));

          return { batchId, data: { route_sequence: routeSequence, pickup_coordinate: pickupCoordinate } };
        } catch {
          return { batchId, data: null };
        } finally {
          fetchingBatchIdsRef.current.delete(batchId);
        }
      })
    );

    if (!mountedRef.current) return;
    const updates = {};
    results.forEach((r) => {
      if (r.status === "fulfilled" && r.value) {
        updates[r.value.batchId] = r.value.data;
      }
    });
    if (Object.keys(updates).length > 0) {
      setBatchRouteCache((prev) => ({ ...prev, ...updates }));
    }
  }, [batchRouteCache]);

  const fetchSenderLocations = useCallback(async (names) => {
    const toFetch = names.filter(
      (n) => n && senderLocationCache[n] === undefined && !fetchingSenderNamesRef.current.has(n)
    );
    if (toFetch.length === 0) return;
    toFetch.forEach((n) => fetchingSenderNamesRef.current.add(n));
    await Promise.allSettled(
      toFetch.map(async (senderName) => {
        try {
          const res = await fetch(
            `${API_URL}/api/validations/sender-location?sender_name=${encodeURIComponent(senderName)}`
          );
          if (!res.ok) throw new Error("not found");
          const json = await res.json();
          const coords = json?.location?.coordinates;
          const coord = Array.isArray(coords) && coords.length === 2
            ? { lat: coords[1], lng: coords[0] }
            : null;
          setSenderLocationCache((prev) => ({ ...prev, [senderName]: coord }));
        } catch {
          setSenderLocationCache((prev) => ({ ...prev, [senderName]: null }));
        } finally {
          fetchingSenderNamesRef.current.delete(senderName);
        }
      })
    );
  }, [senderLocationCache]);

  useEffect(() => {
    if (activeTableTab !== "completed") return;
    const batchIds = [...new Set(
      filteredCompletedOrders.map((o) => o.completed_batch_id).filter(Boolean)
    )];
    const needFetch = batchIds.filter(
      (id) => batchRouteCache[id] === undefined && !fetchingBatchIdsRef.current.has(id)
    );
    if (needFetch.length > 0) fetchBatchRoutes(needFetch);

    const senderNamesInCompleted = [...new Set(
      filteredCompletedOrders.map((o) => o.sender_name).filter(Boolean)
    )];
    const needFetchSenders = senderNamesInCompleted.filter(
      (n) => senderLocationCache[n] === undefined && !fetchingSenderNamesRef.current.has(n)
    );
    if (needFetchSenders.length > 0) fetchSenderLocations(needFetchSenders);
  }, [activeTableTab, filteredCompletedOrders]);

  const flushBlitzFetch = useCallback(() => {
    const ids = Array.from(pendingBlitzIdsRef.current);
    if (ids.length === 0) return;
    pendingBlitzIdsRef.current = new Set();
    refreshBlitzData(ids, PROJECT_KEY);
  }, [refreshBlitzData]);

  const scheduleBlitzFetch = useCallback((ids) => {
    ids.forEach((id) => { if (id) pendingBlitzIdsRef.current.add(id); });
    if (blitzDebounceRef.current) clearTimeout(blitzDebounceRef.current);
    blitzDebounceRef.current = setTimeout(flushBlitzFetch, BLITZ_DEBOUNCE_MS);
  }, [flushBlitzFetch]);

  const isNonCompletedOrder = (o) => {
    if (o.is_completed === true) return false;
    const idStr = String(o._id ?? "");
    return !completedOrderIdsRef.current.has(idStr) && !completedOrderIdsRef.current.has(o._id);
  };

  const triggerBlitzRefresh = useCallback((orderList) => {
    if (!orderList || orderList.length === 0) return;
    const nonCompletedOrders = orderList.filter(isNonCompletedOrder);
    const allIds = nonCompletedOrders.map((o) => o.merchant_order_id).filter(Boolean);
    if (allIds.length === 0) return;
    allOrderIdsRef.current = allIds;
    pendingBlitzIdsRef.current = new Set();
    if (blitzDebounceRef.current) clearTimeout(blitzDebounceRef.current);
    forceRefreshBlitzData(allIds, PROJECT_KEY);
  }, [forceRefreshBlitzData]);

  useEffect(() => {
    if (orders.length === 0) return;
    const nonCompletedOrders = orders.filter(isNonCompletedOrder);
    const allIds = nonCompletedOrders.map((o) => o.merchant_order_id).filter(Boolean);
    const prevIds = new Set(allOrderIdsRef.current);
    const newIds = allIds.filter((id) => !prevIds.has(id));
    if (newIds.length === 0) return;
    allOrderIdsRef.current = allIds;
    scheduleBlitzFetch(allIds);
    return () => { if (blitzDebounceRef.current) clearTimeout(blitzDebounceRef.current); };
  }, [orders]);

  const loadOrders = useCallback(async (forceBlitzRefresh = false) => {
    if (isAlreadyFetching) return;
    setFetchingProject(PROJECT_KEY, true);
    if (mountedRef.current) setLoading(true);
    allOrderIdsRef.current = [];
    pendingBlitzIdsRef.current = new Set();
    try {
      const response = await fetch(`${API_URL}/api/merchant-orders/${PROJECT_KEY}/all`);
      const result = await response.json();
      if (result.success) {
        const now = new Date().toLocaleString("id-ID");
        result.data
          .filter((o) => o.is_completed === true)
          .forEach((o) => {
            const idStr = String(o._id ?? "");
            if (idStr) completedOrderIdsRef.current.add(idStr);
          });

        setProjectCache(PROJECT_KEY, {
          orders: result.data,
          lastUpdated: now,
          completedOrderIds: [...completedOrderIdsRef.current],
        });

        if (mountedRef.current) {
          setOrders(result.data);
          setLastUpdated(now);
          setLoading(false);
          setCurrentPage(1);
        }
        if (forceBlitzRefresh && result.data.length > 0) {
          triggerBlitzRefresh(result.data);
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
  }, [isAlreadyFetching, setFetchingProject, setProjectCache, triggerBlitzRefresh]);

  const handleRefresh = useCallback(async () => {
    allOrderIdsRef.current = [];
    pendingBlitzIdsRef.current = new Set();
    await loadOrders(true);
  }, [loadOrders]);

  useEffect(() => {
    if (!initialFetchDone.current) {
      initialFetchDone.current = true;
      loadOrders(true);
    }
  }, [loadOrders]);

  useEffect(() => {
    if (forceRefreshKey !== prevRefreshKey.current) {
      prevRefreshKey.current = forceRefreshKey;
      handleRefresh();
    }
  }, [forceRefreshKey, handleRefresh]);

  const readExcelFile = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const workbook = XLSX.read(e.target.result, { type: "binary" });
          const worksheet = workbook.Sheets[workbook.SheetNames[0]];
          resolve(XLSX.utils.sheet_to_json(worksheet, { header: 1 }));
        } catch (err) { reject(err); }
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
    if (!file.name.match(/\.(xlsx|xls)$/i)) { alert("Format file tidak didukung."); return; }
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
        await loadOrders(true);
        setTimeout(() => { if (mountedRef.current) setUploadProgress(null); }, 2000);
      } else { throw new Error(result.message || "Upload gagal"); }
    } catch (error) {
      alert(`Upload gagal: ${error.message}`);
      if (mountedRef.current) setUploadProgress(null);
    } finally {
      if (mountedRef.current) setIsUploading(false);
    }
  };

  const handleSelectAll = useCallback(() => {
    if (selectedOrders.size === displayedOrders.length && displayedOrders.length > 0) {
      setSelectedOrders(new Set());
    } else {
      setSelectedOrders(new Set(displayedOrders.map((o) => o._id)));
    }
  }, [displayedOrders, selectedOrders.size]);

  const handleSelectOrder = useCallback((orderId) => {
    setSelectedOrders((prev) => {
      const s = new Set(prev);
      s.has(orderId) ? s.delete(orderId) : s.add(orderId);
      return s;
    });
  }, []);

  const handleSelectAllCompleted = useCallback(() => {
    if (selectedCompletedOrders.size === filteredCompletedOrders.length && filteredCompletedOrders.length > 0) {
      setSelectedCompletedOrders(new Set());
    } else {
      setSelectedCompletedOrders(new Set(filteredCompletedOrders.map((o) => o._id)));
    }
  }, [filteredCompletedOrders, selectedCompletedOrders.size]);

  const handleSelectCompletedOrder = useCallback((orderId) => {
    setSelectedCompletedOrders((prev) => {
      const s = new Set(prev);
      if (s.has(orderId)) {
        s.delete(orderId);
      } else {
        s.add(orderId);
      }
      return s;
    });
  }, []);

  const handleBulkDelete = async () => {
    if (selectedOrders.size === 0) { alert("Silakan pilih minimal 1 order untuk dihapus"); return; }
    if (!window.confirm(`Apakah Anda yakin ingin menghapus ${selectedOrders.size} order(s)?`)) return;
    if (mountedRef.current) setIsDeleting(true);
    try {
      const BATCH_SIZE = 20;
      const ids = Array.from(selectedOrders);
      for (let i = 0; i < ids.length; i += BATCH_SIZE) {
        await Promise.all(
          ids.slice(i, i + BATCH_SIZE).map((id) =>
            fetch(`${API_URL}/api/merchant-orders/${PROJECT_KEY}/${id}`, { method: "DELETE" })
          )
        );
      }
      alert(`Berhasil menghapus ${selectedOrders.size} order(s)`);
      if (mountedRef.current) setSelectedOrders(new Set());
      await loadOrders(true);
    } catch (error) {
      console.error("Error deleting orders:", error);
      alert("Terjadi kesalahan saat menghapus orders");
    } finally {
      if (mountedRef.current) setIsDeleting(false);
    }
  };

  const exportCompletedCSV = useCallback((ordersToExport) => {
    const escape = (val) => {
      const s = val === null || val === undefined ? "" : String(val);
      return s.includes(",") || s.includes('"') || s.includes("\n") ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const groupMap = new Map();
    ordersToExport.forEach((order) => {
      const key = order.completed_batch_id
        ? `batch_${order.completed_batch_id}`
        : `__no_batch__${order._id}`;
      if (!groupMap.has(key)) groupMap.set(key, []);
      groupMap.get(key).push(order);
    });

    const distLookup = new Map();
    groupMap.forEach((groupOrders) => {
      const batchId = groupOrders[0]?.completed_batch_id || null;
      const senderName = groupOrders[0]?.sender_name || null;
      const pickupCoord = senderName && senderLocationCache?.[senderName]
        ? senderLocationCache[senderName]
        : null;

      const routeData = batchId && batchRouteCache?.[batchId] ? batchRouteCache[batchId] : null;
      const routeSequence = routeData?.route_sequence || null;
      const orderedNodes = routeSequence
        ? [...routeSequence].sort((a, b) => a.sequence - b.sequence)
        : [];

      const segments = computeSegmentDistances(pickupCoord, orderedNodes);

      segments.forEach((seg) => {
        seg.merchantOrderIds?.forEach((mid) => {
          distLookup.set(mid, {
            stop_number: seg.stopNum,
            from_label: seg.fromLabel,
            segment_km: seg.segmentKm,
            cumulative_km: seg.cumulativeKm,
            pickup_lat: pickupCoord?.lat ?? "",
            pickup_lng: pickupCoord?.lng ?? "",
            drop_lat: seg.coordinate?.lat ?? "",
            drop_lng: seg.coordinate?.lng ?? "",
          });
        });
      });
    });

    const csvHeaders = [
      "merchant_order_id", "awb_number", "batch_id", "blitz_status", "batch_status",
      "driver_name", "driver_contact", "sender_name", "consignee_name", "consignee_phone",
      "destination_city", "destination_address", "payment_type", "cod_amount",
      "weight", "product_details", "riders", "createdAt",
      "stop_number", "from_label", "segment_km", "cumulative_km",
      "pickup_lat", "pickup_lng", "drop_lat", "drop_lng",
    ];

    const sortedGroups = [...groupMap.entries()].sort((a, b) => {
      const batchA = a[1][0]?.completed_batch_id;
      const batchB = b[1][0]?.completed_batch_id;
      if (batchA && batchB) return batchA - batchB;
      if (batchA) return -1;
      if (batchB) return 1;
      return 0;
    });

    const rows = [];
    sortedGroups.forEach(([, groupOrders]) => {
      const batchId = groupOrders[0]?.completed_batch_id || null;
      const senderName = groupOrders[0]?.sender_name || null;
      const pickupCoord = senderName && senderLocationCache?.[senderName]
        ? senderLocationCache[senderName]
        : null;
      const routeData = batchId && batchRouteCache?.[batchId] ? batchRouteCache[batchId] : null;
      const routeSequence = routeData?.route_sequence || null;
      const orderedNodes = routeSequence
        ? [...routeSequence].sort((a, b) => a.sequence - b.sequence)
        : [];

      const orderByMerchantId = {};
      groupOrders.forEach((o) => { orderByMerchantId[o.merchant_order_id] = o; });

      const sortedOrders = [];
      const seen = new Set();

      orderedNodes.forEach((node) => {
        node.merchantOrderIds?.forEach((mid) => {
          const order = orderByMerchantId[mid];
          if (order && !seen.has(order._id)) {
            seen.add(order._id);
            sortedOrders.push(order);
          }
        });
      });

      groupOrders.forEach((o) => {
        if (!seen.has(o._id)) sortedOrders.push(o);
      });

      sortedOrders.forEach((order) => {
        const dist = distLookup.get(order.merchant_order_id) || {};
        rows.push([
          order.merchant_order_id,
          order.completed_awb_number || "",
          order.completed_batch_id || "",
          "Dropoff Done",
          "Completed",
          order.completed_driver_name || "",
          order.completed_driver_contact || "",
          order.sender_name,
          order.consignee_name,
          order.consignee_phone,
          order.destination_city,
          order.destination_address,
          order.payment_type,
          order.cod_amount,
          order.weight,
          order.product_details,
          order.riders || "",
          formatDate(order.createdAt),
          dist.stop_number ?? "",
          dist.from_label ?? "",
          dist.segment_km ?? "",
          dist.cumulative_km ?? "",
          dist.pickup_lat ?? "",
          dist.pickup_lng ?? "",
          dist.drop_lat ?? "",
          dist.drop_lng ?? "",
        ].map(escape).join(","));
      });
    });

    const csv = [
      `# JNE Completed Orders Export — ${new Date().toLocaleString("id-ID")}`,
      `# Total: ${ordersToExport.length} orders`,
      "",
      csvHeaders.join(","),
      ...rows,
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `MUP_Completed_Orders_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [batchRouteCache, senderLocationCache]);

  const handleExport = useCallback(() => {
    const escape = (val) => {
      const s = val === null || val === undefined ? "" : String(val);
      return s.includes(",") || s.includes('"') || s.includes("\n") ? `"${s.replace(/"/g, '""')}"` : s;
    };

    if (activeTableTab === "completed") {
      const ordersToExport = selectedCompletedOrders.size > 0
        ? filteredCompletedOrders.filter((o) => selectedCompletedOrders.has(o._id))
        : filteredCompletedOrders;
      if (ordersToExport.length === 0) { alert("Tidak ada data untuk diekspor."); return; }
      exportCompletedCSV(ordersToExport);
      return;
    }

    const ordersToExport = selectedOrders.size > 0
      ? displayedOrders.filter((o) => selectedOrders.has(o._id))
      : displayedOrders;

    if (ordersToExport.length === 0) { alert("Tidak ada data untuk diekspor."); return; }

    const sortedOrders = [...ordersToExport].sort((a, b) => {
      const senderCmp = (a.sender_name || "").localeCompare(b.sender_name || "");
      if (senderCmp !== 0) return senderCmp;
      const cityCmp = (a.destination_city || "").localeCompare(b.destination_city || "");
      if (cityCmp !== 0) return cityCmp;
      return (a.merchant_order_id || "").localeCompare(b.merchant_order_id || "");
    });

    const csvHeaders = [
      "merchant_order_id", "sender_name", "sender_phone", "consignee_name", "consignee_phone",
      "destination_city", "destination_district", "destination_province", "destination_address",
      "destination_postalcode", "payment_type", "cod_amount", "weight", "product_details",
      "pickup_instructions", "riders", "driver_name", "driver_phone", "blitz_batch_id",
      "blitz_status", "batch_status", "assigned_at", "createdAt",
    ];

    const rows = sortedOrders.map((order) => {
      const blitzInfo = blitzData[order.merchant_order_id];
      const blitzStatus = blitzInfo?.exists
        ? (blitzInfo.order_status || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
        : "Available";
      const batchStatus = blitzInfo?.batch_status
        ? blitzInfo.batch_status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
        : "";
      return [
        order.merchant_order_id, order.sender_name, order.sender_phone, order.consignee_name,
        order.consignee_phone, order.destination_city, order.destination_district, order.destination_province,
        order.destination_address, order.destination_postalcode, order.payment_type, order.cod_amount,
        order.weight, order.product_details, order.pickup_instructions, order.riders,
        blitzInfo?.driver_name || order.assigned_to_driver_name || "",
        blitzInfo?.driver_contact || order.assigned_to_driver_phone || "",
        blitzInfo?.batch_id || "", blitzStatus, batchStatus,
        formatDate(order.assigned_at), formatDate(order.createdAt),
      ].map(escape).join(",");
    });

    const activeNote = [
      `Sender: ${filters.sender_name || "All"}`,
      filters.destination_city && `City: ${filters.destination_city}`,
      filters.payment_type && `Payment: ${filters.payment_type}`,
      filters.blitz_status && `Blitz: ${filters.blitz_status}`,
    ].filter(Boolean).join(" | ");

    const csv = [
      `# JNE Orders Export — ${new Date().toLocaleString("id-ID")}`,
      `# Filter: ${activeNote}`,
      `# Total: ${sortedOrders.length} orders`,
      "",
      csvHeaders.join(","),
      ...rows,
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `MUP_Orders_${(filters.sender_name || "All").replace(/\s+/g, "_")}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [displayedOrders, filteredCompletedOrders, selectedOrders, selectedCompletedOrders, blitzData, filters, activeTableTab, exportCompletedCSV]);

  const isRefreshDisabled = loading || isAlreadyFetching;

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-purple-500 to-pink-500 rounded-xl p-6 text-white">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <Package className="w-10 h-10" />
            <div>
              <h2 className="text-2xl font-bold">MUP Distribution</h2>
              <p className="text-sm opacity-90">MUP Logistics Management</p>
            </div>
          </div>
          <div className="flex gap-2">
            {selectedOrders.size > 0 && (
              <button onClick={handleBulkDelete} disabled={isDeleting} className="flex items-center gap-2 px-4 py-2 bg-red-500/20 hover:bg-red-500/30 rounded-lg transition-colors text-sm">
                {isDeleting ? <><Loader2 size={16} className="animate-spin" />Deleting...</> : <><Trash2 size={16} />Delete ({selectedOrders.size})</>}
              </button>
            )}
            <input type="file" accept=".xlsx,.xls" onChange={handleFileUpload} className="hidden" id="file-upload-mup" disabled={isUploading} />
            <label htmlFor="file-upload-mup" className={`flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 rounded-lg transition-colors text-sm cursor-pointer ${isUploading ? "opacity-50 cursor-not-allowed" : ""}`}>
              {isUploading ? <><Loader2 size={16} className="animate-spin" />Uploading...</> : <><Upload size={16} />Import Excel</>}
            </label>
            <button onClick={handleRefresh} disabled={isRefreshDisabled} className={`flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 rounded-lg transition-colors text-sm ${isRefreshDisabled ? "opacity-50 cursor-not-allowed" : ""}`}>
              {isRefreshDisabled ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              Refresh
            </button>
          </div>
        </div>
        {(loading || isFetchingBlitz) && (
          <div className="mb-2">
            <div className="flex items-center gap-2 text-xs opacity-80 mb-1">
              <Loader2 size={12} className="animate-spin" />
              {loading ? "Memuat orders..." : "Memuat status Blitz..."}
            </div>
            <div className="bg-white/20 rounded-full h-1.5">
              <div className="bg-white h-1.5 rounded-full animate-pulse w-full" />
            </div>
          </div>
        )}
        {uploadProgress && !loading && (
          <div className="mb-2 bg-white/20 rounded-full h-2">
            <div className="bg-white h-2 rounded-full transition-all duration-500" style={{ width: `${uploadProgress.percentage}%` }} />
          </div>
        )}
        {lastUpdated && <p className="text-xs opacity-75">Last updated: {lastUpdated}</p>}
      </div>

      {uploadResult && <UploadNotification result={uploadResult} onClose={() => setUploadResult(null)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        {[
          { label: "Total Orders", value: statistics.total, color: "text-gray-900", Icon: Package, iconClass: "text-purple-600" },
          { label: "Delivered", value: statistics.delivered, color: "text-green-600", Icon: CheckCircle, iconClass: "text-green-600" },
          { label: "Warehouses", value: statistics.warehouses, color: "text-purple-600", Icon: Factory, iconClass: "text-purple-600" },
          { label: "Total Weight", value: `${statistics.totalWeight.toLocaleString()} kg`, color: "text-orange-600", Icon: TrendingUp, iconClass: "text-orange-600" },
        ].map(({ label, value, color, Icon, iconClass }) => (
          <div key={label} className="bg-white rounded-lg p-4 border border-gray-200 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm font-medium">{label}</p>
                <p className={`text-2xl font-bold ${color}`}>{value}</p>
              </div>
              <Icon className={`w-8 h-8 ${iconClass} opacity-80`} />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
            <Factory className="w-5 h-5 text-purple-600" />Performance by Warehouse
          </h3>
          <div className="space-y-4">
            {warehouseData.length > 0 ? warehouseData.map((w) => (
              <div key={w.name} className="border-l-4 border-purple-500 bg-purple-50 p-4 rounded-r-lg">
                <div className="flex justify-between items-center mb-2">
                  <h4 className="font-semibold text-gray-800">{w.name}</h4>
                  <span className="text-sm font-semibold text-purple-600">{w.rate}%</span>
                </div>
                <div className="grid grid-cols-2 gap-4 text-sm text-gray-600">
                  <div><p className="text-xs">Total Orders</p><p className="font-semibold text-gray-900">{w.orders}</p></div>
                  <div><p className="text-xs">Delivered</p><p className="font-semibold text-green-600">{w.delivered}</p></div>
                </div>
                <div className="mt-2 w-full bg-gray-200 rounded-full h-2">
                  <div className="bg-purple-500 h-2 rounded-full" style={{ width: `${w.rate}%` }} />
                </div>
              </div>
            )) : (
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
            <MapPin className="w-5 h-5 text-green-600" />Distribution Overview
          </h3>
          <div className="space-y-4">
            {[
              { label: "Active Routes", value: statistics.activeRoutes, color: "text-purple-600", bg: "bg-purple-50", Icon: Truck },
              { label: "Delivery Locations", value: statistics.destinations, color: "text-green-600", bg: "bg-green-50", Icon: MapPin },
              { label: "In Transit", value: statistics.inTransit, color: "text-orange-600", bg: "bg-orange-50", Icon: Clock },
            ].map(({ label, value, color, bg, Icon }) => (
              <div key={label} className={`flex items-center justify-between p-4 ${bg} rounded-lg`}>
                <div>
                  <p className="text-sm text-gray-600">{label}</p>
                  <p className={`text-2xl font-bold ${color}`}>{value}</p>
                </div>
                <Icon className={`w-10 h-10 ${color} opacity-80`} />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-gradient-to-br from-purple-500 to-pink-500 rounded-xl p-6 text-white">
        <h3 className="text-xl font-bold mb-2">Project Highlights</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
          {[
            { label: "Avg Delivery Time", value: `${performanceMetrics.avgDeliveryTime} days` },
            { label: "On-Time Rate", value: `${performanceMetrics.onTimeRate}%` },
            { label: "Customer Satisfaction", value: `${performanceMetrics.customerSatisfaction}%` },
          ].map(({ label, value }) => (
            <div key={label} className="bg-white/10 backdrop-blur rounded-lg p-4">
              <p className="text-sm opacity-90">{label}</p>
              <p className="text-2xl font-bold">{value}</p>
            </div>
          ))}
        </div>
      </div>

      {orders.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="bg-gray-50 px-6 py-4 border-b border-gray-200">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-1 bg-white border border-gray-200 rounded-lg p-1">
                <button
                  onClick={() => setActiveTableTab("active")}
                  className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTableTab === "active" ? "bg-purple-600 text-white shadow-sm" : "text-gray-600 hover:bg-gray-100"}`}
                >
                  <LayoutList size={15} />
                  Active Orders
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${activeTableTab === "active" ? "bg-white/20 text-white" : "bg-blue-100 text-purple-700"}`}>
                    {displayedOrders.length}
                  </span>
                </button>
                <button
                  onClick={() => setActiveTableTab("completed")}
                  className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTableTab === "completed" ? "bg-green-600 text-white shadow-sm" : "text-gray-600 hover:bg-gray-100"}`}
                >
                  <CheckCheck size={15} />
                  Completed
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${activeTableTab === "completed" ? "bg-white/20 text-white" : "bg-green-100 text-green-700"}`}>
                    {filteredCompletedOrders.length}
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-3">
                {activeTableTab === "active" && selectedOrders.size > 0 && (
                  <span className="text-sm text-purple-600 font-medium">{selectedOrders.size} selected</span>
                )}
                {activeTableTab === "completed" && selectedCompletedOrders.size > 0 && (
                  <span className={`text-sm font-medium ${selectedCompletedOrders.size > 10 ? "text-red-600" : "text-green-600"}`}>
                    {selectedCompletedOrders.size} dipilih{selectedCompletedOrders.size > 10 ? " (maks 10 untuk rute)" : ""}
                  </span>
                )}
                {activeTableTab === "active" && isFetchingBlitz && (
                  <span className="text-sm text-purple-500 inline-flex items-center gap-1">
                    <Loader2 size={12} className="animate-spin" />Memuat status Blitz...
                  </span>
                )}
                <button
                  onClick={handleExport}
                  disabled={
                    activeTableTab === "active"
                      ? (selectedOrders.size > 0 ? false : displayedOrders.length === 0)
                      : (selectedCompletedOrders.size > 0 ? false : filteredCompletedOrders.length === 0)
                  }
                  className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Download size={16} />
                  {activeTableTab === "completed" && selectedCompletedOrders.size > 0
                    ? `Export (${selectedCompletedOrders.size})`
                    : activeTableTab === "active" && selectedOrders.size > 0
                    ? `Export (${selectedOrders.size})`
                    : "Export"}
                </button>
              </div>
            </div>
          </div>

          <FilterBar
            filters={filters}
            onFilterChange={handleFilterChange}
            onClearFilters={handleClearFilters}
            senderNames={senderNames}
            destinationCities={destinationCities}
            paymentTypes={paymentTypes}
            blitzStatuses={blitzStatuses}
            isLoading={loading || isAlreadyFetching}
            activeFilterCount={activeFilterCount}
          />

          {activeTableTab === "active" && (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-gray-50 sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-3 text-left">
                        <button onClick={handleSelectAll} className="flex items-center justify-center w-5 h-5 text-purple-600 hover:text-purple-700">
                          {selectedOrders.size === displayedOrders.length && displayedOrders.length > 0
                            ? <CheckSquare size={20} /> : <Square size={20} />}
                        </button>
                      </th>
                      {TABLE_HEADERS.map((h) => (
                        <th key={h} className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {paginatedOrders.length === 0 ? (
                      <tr>
                        <td colSpan={23} className="px-6 py-10 text-center text-gray-500">
                          <Filter className="w-8 h-8 mx-auto mb-2 opacity-40" />
                          <p>Tidak ada data yang cocok dengan filter ini.</p>
                        </td>
                      </tr>
                    ) : paginatedOrders.map((order, index) => {
                      const blitzInfo = blitzData[order.merchant_order_id];
                      const isThisLoading = blitzInfo === undefined && isFetchingBlitz;
                      return (
                        <OrderTableRow
                          key={order._id || index}
                          order={order}
                          blitzInfo={blitzInfo}
                          isThisLoading={isThisLoading}
                          selectedOrders={selectedOrders}
                          onSelectOrder={handleSelectOrder}
                        />
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationComponent
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                itemsPerPage={itemsPerPage}
                totalItems={displayedOrders.length}
                onItemsPerPageChange={(val) => { setItemsPerPage(val); setCurrentPage(1); }}
              />
            </>
          )}

          {activeTableTab === "completed" && (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-green-50 sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-3 text-left">
                        <button onClick={handleSelectAllCompleted} className="flex items-center justify-center w-5 h-5 text-green-600 hover:text-green-700">
                          {selectedCompletedOrders.size === filteredCompletedOrders.length && filteredCompletedOrders.length > 0
                            ? <CheckSquare size={20} /> : <Square size={20} />}
                        </button>
                      </th>
                      <th className="px-3 py-3 text-left text-xs font-medium text-green-700 uppercase whitespace-nowrap">stop / jarak</th>
                      {COMPLETED_TABLE_HEADERS.slice(1).map((h) => (
                        <th key={h} className="px-3 py-3 text-left text-xs font-medium text-green-700 uppercase whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="bg-white">
                    {allCompletedGroups.groupOrder.length === 0 ? (
                      <tr>
                        <td colSpan={COMPLETED_TABLE_HEADERS.length + 1} className="px-6 py-10 text-center text-gray-500">
                          <CheckCheck className="w-8 h-8 mx-auto mb-2 opacity-40" />
                          <p>Belum ada order yang selesai.</p>
                        </td>
                      </tr>
                    ) : paginatedCompletedGroups.map((groupKey) => {
                      const groupOrders = allCompletedGroups.map.get(groupKey);
                      return (
                        <CompletedGroupRow
                          key={groupKey}
                          groupOrders={groupOrders}
                          blitzData={blitzData}
                          batchRouteCache={batchRouteCache}
                          senderLocationCache={senderLocationCache}
                          selectedCompletedOrders={selectedCompletedOrders}
                          onSelectCompletedOrder={handleSelectCompletedOrder}
                        />
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationComponent
                currentPage={completedPage}
                totalPages={totalCompletedPages}
                onPageChange={setCompletedPage}
                itemsPerPage={completedItemsPerPage}
                totalItems={allCompletedGroups.groupOrder.length}
                onItemsPerPageChange={(val) => { setCompletedItemsPerPage(val); setCompletedPage(1); }}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}