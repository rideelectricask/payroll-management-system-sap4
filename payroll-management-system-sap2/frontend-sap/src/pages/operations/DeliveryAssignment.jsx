import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Truck, User, Upload, RefreshCw, Loader2,
  FileSpreadsheet, Trash2, CheckSquare, Square, MapPin, Zap,
  Navigation, Package, Route, ChevronDown, ChevronUp,
  Search, X, AlertCircle, Warehouse, Activity,
  Shield, ArrowLeftRight, Eye, Info, BarChart2, Move, Send, Download, Minus, Lock
} from 'lucide-react';
import * as XLSX from 'xlsx';

import { API_URL, GOOGLE_MAPS_API_KEY, DRIVER_COLORS, SLA_THRESHOLDS } from './constants';
import {
  hasCoords,
  enrichOrdersWithCoords,
  kMeansCluster,
  buildOptimalRoute,
  buildReassignedRoute,
  generateDeliveryStrategy,
  getSlaStatus,
  fetchDirections,
  buildMapsUrl,
} from './generateStrategy';
import {
  validateInvoiceStatuses,
  checkRiderCondition,
  executeAssign,
} from './assignValidation';
import {
  BlitzStatusBadge,
  BatchIdCell,
  SlaIndicator,
  RouteInsightPanel,
  RiderStatusDot,
  SlaWarningBanner,
} from './StrategyTableHelpers';
import { useBlitz } from '../OrdersManagement';

const BLITZ_UN = 'merapi';
const BLITZ_PW = 'qRKzNbami4';

const STRATEGY_CACHE_KEY = (project) => `delivery_strategy_${project}`;
const PICKUP_MAP_CACHE_KEY = (project) => `delivery_pickup_map_${project}`;
const SELECTED_DRIVERS_CACHE_KEY = (project) => `delivery_selected_drivers_${project}`;

const blitzGet = (url) =>
  fetch(`${url}${url.includes('?') ? '&' : '?'}_blitz_un=${BLITZ_UN}&_blitz_pw=${BLITZ_PW}`);

const blitzPost = (url, body) =>
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, _blitz_un: BLITZ_UN, _blitz_pw: BLITZ_PW }),
  });

const normalizePhone = (phone) => {
  if (!phone) return '';
  const str = String(phone).replace(/\D/g, '');
  if (str.startsWith('62')) return str.slice(2);
  if (str.startsWith('0')) return str.slice(1);
  return str;
};

const phonesMatch = (a, b) => {
  if (!a || !b) return false;
  return normalizePhone(a) === normalizePhone(b);
};

const fetchDriverAttendanceStatus = async (driverPhone) => {
  try {
    const res = await blitzGet(`${API_URL}/api/blitz-proxy/driver-attendance/${driverPhone}`);
    const data = await res.json();
    return data.success ? (data.status || 'offline') : 'offline';
  } catch { return 'offline'; }
};

const fetchActiveBatchId = async (driverId) => {
  try {
    const res = await blitzGet(`${API_URL}/api/blitz-proxy/active-batch/${driverId}`);
    const data = await res.json();
    return (data.success && data.batchId) ? data.batchId : null;
  } catch { return null; }
};

const fetchNearbyDrivers = async (lat, lon) => {
  try {
    const res = await blitzPost(`${API_URL}/api/blitz-proxy/nearby-drivers`, { lat, lon });
    const data = await res.json();
    if (!data.success) return [];
    const list = data.data?.driverList || data.data?.driver_list || data.data || [];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
};

const isDriverNearby = (driverPhone, nearbyList) => {
  if (!driverPhone || !nearbyList.length) return false;
  return nearbyList.some((d) => {
    const candidatePhone = d.mobile || d.driver_phone || d.phone || d.contact || '';
    return phonesMatch(driverPhone, candidatePhone);
  });
};

const isValidSenderName = (name) =>
  typeof name === 'string' &&
  name.trim().length > 0 &&
  !name.startsWith('#') &&
  !name.toUpperCase().includes('REF') &&
  !name.toUpperCase().includes('N/A') &&
  name !== '-';

const normalizeStr = (s) => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();

const matchSenderToValidation = (orderSender, validationPoints) => {
  const norm = normalizeStr(orderSender);
  let match = validationPoints.find((p) => normalizeStr(p.sender_name) === norm);
  if (match) return match;
  match = validationPoints.find((p) => {
    const pn = normalizeStr(p.sender_name);
    return pn.includes(norm) || norm.includes(pn);
  });
  if (match) return match;
  const tokens = (s) => normalizeStr(s).split(/\s+/).filter(Boolean);
  const orderTokens = tokens(orderSender);
  if (orderTokens.length >= 2) {
    match = validationPoints.find((p) => {
      const pt = tokens(p.sender_name);
      const overlap = orderTokens.filter((t) => pt.includes(t)).length;
      return overlap >= Math.ceil(orderTokens.length * 0.7);
    });
  }
  return match || null;
};

const fetchPickupPoints = async (project) => {
  try {
    const senderRes = await fetch(`${API_URL}/api/merchant-orders/${project}/all`);
    const senderData = await senderRes.json();
    if (!senderData.success) return { points: [], invalidOrders: [] };

    const invalidOrders = senderData.data
      .filter((o) => o.sender_name && !isValidSenderName(o.sender_name))
      .map((o) => ({ merchant_order_id: o.merchant_order_id, sender_name: o.sender_name }));

    const uniqueSenders = [...new Set(senderData.data.map((o) => o.sender_name).filter(isValidSenderName))];
    if (!uniqueSenders.length) return { points: [], invalidOrders };

    let backendMap = {};
    try {
      const res = await fetch(
        `${API_URL}/api/merchant-orders/${project}/validate-multiple-senders`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senderNames: uniqueSenders }) }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.data) backendMap = data.data;
      }
    } catch {}

    const points = uniqueSenders.map((senderName) => {
      let entry = backendMap[senderName];
      if (!entry) {
        const normSender = normalizeStr(senderName);
        const foundKey = Object.keys(backendMap).find((k) => {
          const nk = normalizeStr(k);
          return nk === normSender || nk.includes(normSender) || normSender.includes(nk);
        });
        if (foundKey) entry = backendMap[foundKey];
      }
      if (entry?.location?.coordinates?.length === 2) {
        const [lng, lat] = entry.location.coordinates;
        if (lat !== 0 && lng !== 0) return { sender_name: senderName, coords: { lat, lng }, hasCoords: true };
      }
      return { sender_name: senderName, coords: null, hasCoords: false };
    });

    return { points, invalidOrders };
  } catch { return { points: [], invalidOrders: [] }; }
};

const computeCentroidFromOrders = (orders) => {
  const valid = orders.filter(hasCoords);
  if (!valid.length) return null;
  const lat = valid.reduce((s, o) => s + o.dropoff_lat, 0) / valid.length;
  const lng = valid.reduce((s, o) => s + o.dropoff_long, 0) / valid.length;
  return { lat, lng };
};

const buildFallbackPickupPoint = (senderName, orders) => {
  const senderOrders = orders.filter((o) => o.sender_name === senderName);
  const centroid = computeCentroidFromOrders(senderOrders.length > 0 ? senderOrders : orders);
  if (!centroid) return null;
  return { sender_name: senderName, coords: centroid, hasCoords: true, isFallback: true };
};

const saveToSession = (key, value) => { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch {} };
const loadFromSession = (key) => { try { const raw = sessionStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; } };
const clearFromSession = (key) => { try { sessionStorage.removeItem(key); } catch {} };

const saveStrategyToCache = (project, strategyList) => {
  try {
    saveToSession(STRATEGY_CACHE_KEY(project), strategyList.map((s) => ({ ...s, directionsResult: null })));
  } catch {}
};

const loadStrategyFromCache = (project) => loadFromSession(STRATEGY_CACHE_KEY(project));
const clearStrategyCache = (project) => clearFromSession(STRATEGY_CACHE_KEY(project));
const savePickupMapToCache = (project, pickupMap) => {
  try {
    const serializable = {};
    Object.entries(pickupMap).forEach(([k, v]) => { if (v) serializable[k] = v; });
    saveToSession(PICKUP_MAP_CACHE_KEY(project), serializable);
  } catch {}
};
const loadPickupMapFromCache = (project) => loadFromSession(PICKUP_MAP_CACHE_KEY(project)) || {};
const saveSelectedDriversToCache = (project, selectedSet) => saveToSession(SELECTED_DRIVERS_CACHE_KEY(project), [...selectedSet]);
const loadSelectedDriversFromCache = (project) => {
  const arr = loadFromSession(SELECTED_DRIVERS_CACHE_KEY(project));
  return arr ? new Set(arr) : new Set();
};

const validateCachedStrategy = (strategyList) => {
  if (!strategyList || !Array.isArray(strategyList) || strategyList.length === 0) return false;
  return strategyList.every(
    (s) => s && s.driver && s.driver._id && Array.isArray(s.route) && s.route.length > 0 &&
      typeof s.totalDistance !== 'undefined' && typeof s.estimatedTime !== 'undefined' && s.color
  );
};

const findPickupByFilter = (pickupPoints, senderFilter) => {
  if (!senderFilter || !pickupPoints.length) return null;
  const normalized = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const normFilter = normalized(senderFilter);
  const exact = pickupPoints.find((p) => p.sender_name === senderFilter && p.hasCoords);
  if (exact) return exact;
  const normMatch = pickupPoints.find((p) => p.hasCoords && normalized(p.sender_name) === normFilter);
  if (normMatch) return normMatch;
  const partialMatch = pickupPoints.find((p) => p.hasCoords && (
    normalized(p.sender_name).includes(normFilter) || normFilter.includes(normalized(p.sender_name))
  ));
  if (partialMatch) return partialMatch;
  const tokens = (s) => normalized(s).split(/\s+/).filter(Boolean);
  const filterTokens = tokens(senderFilter);
  if (filterTokens.length >= 2) {
    const tokenMatch = pickupPoints.find((p) => {
      if (!p.hasCoords) return false;
      const pickupTokens = tokens(p.sender_name);
      const overlap = filterTokens.filter((t) => pickupTokens.includes(t)).length;
      return overlap >= Math.ceil(filterTokens.length * 0.7);
    });
    if (tokenMatch) return tokenMatch;
  }
  return null;
};

function InvalidSenderCard({ invalidOrders, onDismiss }) {
  const [expanded, setExpanded] = useState(false);
  if (!invalidOrders || invalidOrders.length === 0) return null;
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 flex-1">
          <AlertCircle size={18} className="text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm font-semibold text-amber-800">{invalidOrders.length} order dengan sender name tidak valid ditemukan</p>
              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-200 text-amber-700 font-medium">Dilewati saat validasi</span>
            </div>
            <p className="text-xs text-amber-600 mt-0.5">Order berikut memiliki nilai <code className="bg-amber-100 px-1 rounded font-mono">#REF!</code> atau sender name tidak valid.</p>
            <button onClick={() => setExpanded(!expanded)} className="mt-2 flex items-center gap-1 text-xs text-amber-700 hover:text-amber-900 font-medium">
              {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              {expanded ? 'Sembunyikan' : `Lihat ${invalidOrders.length} merchant_order_id`}
            </button>
            {expanded && (
              <div className="mt-2 max-h-48 overflow-y-auto border border-amber-200 rounded-lg bg-white">
                <table className="min-w-full text-xs divide-y divide-amber-100">
                  <thead className="bg-amber-50 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left text-amber-600 font-semibold">#</th>
                      <th className="px-3 py-2 text-left text-amber-600 font-semibold">merchant_order_id</th>
                      <th className="px-3 py-2 text-left text-amber-600 font-semibold">sender_name (tidak valid)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-50">
                    {invalidOrders.map((o, i) => (
                      <tr key={i} className="hover:bg-amber-50">
                        <td className="px-3 py-2 text-amber-400">{i + 1}</td>
                        <td className="px-3 py-2 font-mono text-gray-800 font-medium">{o.merchant_order_id}</td>
                        <td className="px-3 py-2"><code className="bg-red-50 text-red-600 px-1.5 py-0.5 rounded font-mono border border-red-100">{o.sender_name}</code></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        <button onClick={onDismiss} className="text-amber-400 hover:text-amber-600 flex-shrink-0"><X size={16} /></button>
      </div>
    </div>
  );
}

function AssignConfirmModal({ isOpen, onClose, onConfirmAssign, onConfirmBatchOnly, title, message }) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-xl shadow-2xl border border-gray-200 max-w-md w-full mx-4 p-6">
        <div className="flex items-start gap-3 mb-4">
          <AlertCircle size={20} className="text-amber-500 flex-shrink-0 mt-0.5" />
          <div><h3 className="font-bold text-gray-800 text-sm">{title}</h3><p className="text-gray-600 text-xs mt-1">{message}</p></div>
        </div>
        <div className="flex justify-end gap-2 flex-wrap">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-gray-600 text-sm hover:bg-gray-50">Batal</button>
          <button onClick={onConfirmBatchOnly} className="px-4 py-2 rounded-lg border border-amber-300 text-amber-700 bg-amber-50 text-sm font-medium hover:bg-amber-100">Buat Batch Saja</button>
          <button onClick={onConfirmAssign} className="px-4 py-2 rounded-lg text-white text-sm font-medium bg-green-600 hover:bg-green-700">Assign ke Rider</button>
        </div>
      </div>
    </div>
  );
}

function RiderOfflineModal({ isOpen, onClose, onConfirm, riderStatus }) {
  if (!isOpen) return null;
  const isOffline = riderStatus === 'offline';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-xl shadow-2xl border border-gray-200 max-w-md w-full mx-4 p-6">
        <div className="flex items-start gap-3 mb-4">
          <AlertCircle size={20} className="text-amber-500 flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="font-bold text-gray-800 text-sm">{isOffline ? 'Rider Offline' : 'Rider di Luar Lokasi Pickup'}</h3>
            <p className="text-gray-600 text-xs mt-1">{isOffline ? 'Rider offline. Apakah tetap ingin create batch?' : 'Rider online namun di luar lokasi pickup. Apakah tetap ingin create batch?'}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-gray-600 text-sm hover:bg-gray-50">Tidak</button>
          <button onClick={onConfirm} className="px-4 py-2 rounded-lg text-white text-sm font-medium bg-amber-600 hover:bg-amber-700">Ya, Create Batch</button>
        </div>
      </div>
    </div>
  );
}

const MAP_ICON_CACHE = new Map();

const getMarkerSvg = (type, params) => {
  const cacheKey = `${type}:${JSON.stringify(params)}`;
  if (MAP_ICON_CACHE.has(cacheKey)) return MAP_ICON_CACHE.get(cacheKey);
  let svg;
  if (type === 'origin') {
    const { color, isActive, dimOpacity } = params;
    const fillColor = isActive ? color : '#9CA3AF';
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="50" viewBox="0 0 44 50" opacity="${isActive ? 1 : dimOpacity}"><path d="M22 0C9.85 0 0 9.85 0 22c0 16.5 22 28 22 28s22-11.5 22-28C44 9.85 34.15 0 22 0z" fill="${fillColor}"/><rect x="10" y="11" width="24" height="22" rx="3" fill="white"/><rect x="16" y="22" width="5" height="11" fill="${fillColor}"/><rect x="23" y="17" width="7" height="7" fill="${fillColor}"/></svg>`;
  } else if (type === 'stop') {
    const { color, isActive, isHighlighted, markerOpacity, stopNum, markerW, markerH, isSelected } = params;
    const strokeAttr = isSelected ? ' stroke="#2563EB" stroke-width="2.5"' : (isHighlighted ? ' stroke="#FFFFFF" stroke-width="1.5"' : '');
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${markerW}" height="${markerH}" viewBox="0 0 34 40" opacity="${markerOpacity}"><path d="M17 0C7.611 0 0 7.611 0 17c0 12.75 17 23 17 23s17-10.25 17-23C34 7.611 26.389 0 17 0z" fill="${color}"${strokeAttr}/><circle cx="17" cy="17" r="10" fill="white" opacity="0.95"/><text x="17" y="22" text-anchor="middle" font-size="11" font-weight="bold" fill="${color}">${stopNum}</text></svg>`;
  } else {
    const { c, isSelected: sel } = params;
    const strokeAttr = sel ? ' stroke="#2563EB" stroke-width="2"' : '';
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="32" viewBox="0 0 26 32"><path d="M13 0C5.82 0 0 5.82 0 13c0 9.75 13 19 13 19S26 22.75 26 13C26 5.82 20.18 0 13 0z" fill="${c}"${strokeAttr}/><circle cx="13" cy="13" r="5.5" fill="white" opacity="0.9"/></svg>`;
  }
  const url = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
  MAP_ICON_CACHE.set(cacheKey, url);
  return url;
};

function MapView({ orders, strategyList, selectedOrders: selIds, onOrderSelect, onOrderDeselect, focusedDriverIdx, onFocusCleared, onClearFocus, reassignTarget, onReassignOrder, onRemoveOrderFromStrategy, searchHighlightIds, isRestoringDirections, geocodeCacheRef: externalGeocodeCache }) {
  const mapRef = useRef(null);
  const mapInstRef = useRef(null);
  const markersRef = useRef([]);
  const rendererRef = useRef([]);
  const polylinesRef = useRef([]);
  const originMarkersRef = useRef([]);
  const iwRef = useRef(null);
  const trafficLayerRef = useRef(null);
  const internalGeocodeCache = useRef(new Map());
  const geocodeCacheRef = externalGeocodeCache || internalGeocodeCache;
  const [mapLoaded, setMapLoaded] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [geocodePct, setGeocodePct] = useState(0);
  const [enriched, setEnriched] = useState([]);
  const [trafficVisible, setTrafficVisible] = useState(false);
  const [activeFocusIdx, setActiveFocusIdx] = useState(null);
  const pendingRenderRef = useRef(null);

  useEffect(() => {
    if (window.google?.maps) { setMapLoaded(true); return; }
    const existing = document.getElementById('gmap-sdk');
    if (existing) { existing.addEventListener('load', () => setMapLoaded(true)); return; }
    const s = document.createElement('script');
    s.id = 'gmap-sdk';
    s.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}&libraries=geometry`;
    s.async = true;
    s.onload = () => setMapLoaded(true);
    document.head.appendChild(s);
  }, []);

  useEffect(() => {
    if (!mapLoaded || !mapRef.current) return;
    mapInstRef.current = new window.google.maps.Map(mapRef.current, {
      center: { lat: -6.2, lng: 106.8 }, zoom: 11,
      mapTypeControl: false, fullscreenControl: false, streetViewControl: false,
      styles: [{ featureType: 'poi', stylers: [{ visibility: 'off' }] }]
    });
    iwRef.current = new window.google.maps.InfoWindow();
    trafficLayerRef.current = new window.google.maps.TrafficLayer();
  }, [mapLoaded]);

  useEffect(() => {
    if (!mapLoaded || !orders.length) return;
    const withCache = orders.map((o) => {
      if (hasCoords(o)) return o;
      const cached = geocodeCacheRef.current.get(o._id);
      return cached ? { ...o, ...cached } : o;
    });
    const needGeocode = withCache.some((o) => !hasCoords(o));
    if (!needGeocode) { setEnriched(withCache); return; }
    setGeocoding(true);
    enrichOrdersWithCoords(withCache, (pct) => setGeocodePct(pct)).then((e) => {
      e.forEach((eo) => {
        if (hasCoords(eo) && !geocodeCacheRef.current.has(eo._id)) {
          geocodeCacheRef.current.set(eo._id, { dropoff_lat: eo.dropoff_lat, dropoff_long: eo.dropoff_long });
        }
      });
      setEnriched(e);
      setGeocoding(false);
    });
  }, [orders, mapLoaded]);

  const toggleTraffic = useCallback(() => {
    if (!trafficLayerRef.current || !mapInstRef.current) return;
    if (trafficVisible) { trafficLayerRef.current.setMap(null); setTrafficVisible(false); }
    else { trafficLayerRef.current.setMap(mapInstRef.current); setTrafficVisible(true); }
  }, [trafficVisible]);

  useEffect(() => {
    if (!mapInstRef.current || !mapLoaded || focusedDriverIdx === null || focusedDriverIdx === undefined) return;
    if (!strategyList?.length || focusedDriverIdx >= strategyList.length) return;
    setActiveFocusIdx(focusedDriverIdx);
    const strategy = strategyList[focusedDriverIdx];
    const bounds = new window.google.maps.LatLngBounds();
    let hasPoints = false;
    if (strategy.originCoords) { bounds.extend(strategy.originCoords); hasPoints = true; }
    strategy.route.forEach((o) => { if (hasCoords(o)) { bounds.extend({ lat: o.dropoff_lat, lng: o.dropoff_long }); hasPoints = true; } });
    if (hasPoints) mapInstRef.current.fitBounds(bounds, { padding: 80 });
    if (!trafficVisible && trafficLayerRef.current) { trafficLayerRef.current.setMap(mapInstRef.current); setTrafficVisible(true); }
    onFocusCleared?.();
  }, [focusedDriverIdx, strategyList, mapLoaded]);

  const clearMap = useCallback(() => {
    [...markersRef.current, ...originMarkersRef.current].forEach((m) => m.setMap(null));
    rendererRef.current.forEach((r) => r.setMap(null));
    polylinesRef.current.forEach((p) => p.setMap(null));
    markersRef.current = [];
    rendererRef.current = [];
    polylinesRef.current = [];
    originMarkersRef.current = [];
  }, []);

  const scheduleRender = useCallback((renderFn) => {
    if (pendingRenderRef.current) cancelAnimationFrame(pendingRenderRef.current);
    pendingRenderRef.current = requestAnimationFrame(() => { renderFn(); pendingRenderRef.current = null; });
  }, []);

  useEffect(() => {
    if (!mapInstRef.current || !mapLoaded) return;
    scheduleRender(() => {
      clearMap();
      const bounds = new window.google.maps.LatLngBounds();
      let hasPoints = false;
      const isFocused = activeFocusIdx !== null && strategyList?.length > activeFocusIdx;
      const dimOpacity = 0.12;

      if (strategyList?.length > 0) {
        strategyList.forEach((strategy, stratIdx) => {
          const color = strategy.color;
          const isActive = !isFocused || stratIdx === activeFocusIdx;

          if (strategy.originCoords) {
            const pos = { lat: strategy.originCoords.lat, lng: strategy.originCoords.lng };
            const iconUrl = getMarkerSvg('origin', { color, isActive, dimOpacity });
            const iw = `<div style="font-family:sans-serif;padding:8px;max-width:220px"><b style="color:${color}">🏭 ${strategy.pickupPoint?.sender_name || '-'}</b><br><span style="background:${color};color:white;padding:2px 8px;border-radius:10px;font-size:11px;display:inline-block;margin-top:4px">Driver: ${strategy.driver?.driver_name} — ${strategy.route.length} stops</span></div>`;
            const m = new window.google.maps.Marker({ position: pos, map: mapInstRef.current, icon: { url: iconUrl, scaledSize: new window.google.maps.Size(44, 50) }, zIndex: isActive ? 200 : 1 });
            m.addListener('click', () => { iwRef.current.setContent(iw); iwRef.current.open(mapInstRef.current, m); });
            originMarkersRef.current.push(m);
            if (isActive) { bounds.extend(pos); hasPoints = true; }
          }

          strategy.route.forEach((order, si) => {
            if (!hasCoords(order)) return;
            const pos = { lat: order.dropoff_lat, lng: order.dropoff_long };
            const isSearchMatch = !searchHighlightIds || searchHighlightIds.size === 0 || searchHighlightIds.has(order._id);
            const isOrderSelected = selIds.has(order._id);
            const effectiveActive = isActive && isSearchMatch;
            const markerOpacity = effectiveActive ? 1 : (searchHighlightIds && searchHighlightIds.size > 0 ? 0.08 : dimOpacity);
            const isHighlighted = isSearchMatch && searchHighlightIds?.size > 0;
            const markerW = isHighlighted ? 40 : 34;
            const markerH = isHighlighted ? 46 : 40;
            const markerColor = effectiveActive ? color : '#D1D5DB';
            const iconUrl = getMarkerSvg('stop', { color: markerColor, isActive: effectiveActive, isHighlighted, markerOpacity, stopNum: si + 1, markerW, markerH, isSelected: isOrderSelected });

            let iwContent;
            if (reassignTarget) {
              const isSameDriver = reassignTarget._id === strategy.driver?._id;
              iwContent = `<div style="font-family:sans-serif;padding:10px;max-width:260px"><b style="color:#1e40af;font-size:12px">${order.merchant_order_id}</b><br/><span style="font-size:11px;color:#374151">👤 ${order.consignee_name}</span><br/><span style="font-size:10px;color:#6B7280">${order.destination_address?.substring(0, 70)}…</span>${order.payment_type === 'cod' ? `<br/><b style="color:#f59e0b;font-size:11px">💰 COD: Rp ${Number(order.cod_amount).toLocaleString('id-ID')}</b>` : ''}<br/><span style="background:${color};color:white;padding:2px 8px;border-radius:10px;font-size:11px;display:inline-block;margin-top:5px">${strategy.driver?.driver_name} — Stop #${si + 1}</span>${!isSameDriver ? `<div style="margin-top:8px;padding:6px 8px;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:6px"><div style="font-size:11px;color:#1e40af;margin-bottom:4px">🔄 Pindah ke: <b>${reassignTarget.driver_name}</b></div><button onclick="window.__mapReassign('${order._id}','${stratIdx}')" style="background:#2563EB;color:white;border:none;padding:4px 12px;border-radius:5px;font-size:11px;cursor:pointer;font-weight:600;width:100%">Pindahkan Order Ini</button></div>` : `<div style="margin-top:8px;padding:4px 8px;background:#F0FDF4;border:1px dashed #86EFAC;border-radius:6px;font-size:10px;color:#16A34A">✓ Sudah di driver ini</div>`}</div>`;
            } else {
              const toggleLabel = isOrderSelected ? '✓ Terpilih — Klik untuk unselect' : 'Klik untuk select order ini';
              iwContent = `<div style="font-family:sans-serif;padding:8px;max-width:240px"><b style="color:#1e40af">${order.merchant_order_id}</b><br>👤 ${order.consignee_name}<br><span style="font-size:11px;color:#666">${order.destination_address?.substring(0, 80)}…</span>${order.payment_type === 'cod' ? `<br><b style="color:#f59e0b">💰 COD: Rp ${Number(order.cod_amount).toLocaleString('id-ID')}</b>` : ''}<br><span style="background:${color};color:white;padding:2px 8px;border-radius:10px;font-size:11px;display:inline-block;margin-top:4px">${strategy.driver?.driver_name} — Stop #${si + 1}</span>${strategy.mapsUrl ? `<br><a href="${strategy.mapsUrl}" target="_blank" style="font-size:11px;color:#2563eb;margin-top:4px;display:inline-block">🗺 Google Maps</a>` : ''}<br><div style="margin-top:6px;padding:4px 8px;background:${isOrderSelected ? '#EFF6FF' : '#F9FAFB'};border:1px solid ${isOrderSelected ? '#BFDBFE' : '#E5E7EB'};border-radius:6px;font-size:10px;color:${isOrderSelected ? '#1e40af' : '#6B7280'};cursor:pointer" onclick="window.__mapToggleOrder('${order._id}')">${toggleLabel}</div><div style="margin-top:4px"><button onclick="window.__mapRemoveOrder('${order._id}','${stratIdx}')" style="background:#FEF2F2;color:#DC2626;border:1px solid #FECACA;padding:4px 10px;border-radius:5px;font-size:11px;cursor:pointer;font-weight:600;width:100%">🗑 Hapus dari kelompok ini</button></div></div>`;
            }

            const marker = new window.google.maps.Marker({
              position: pos, map: mapInstRef.current,
              icon: { url: iconUrl, scaledSize: new window.google.maps.Size(markerW, markerH) },
              zIndex: isHighlighted ? 500 + si : (effectiveActive ? 10 + si : 1),
            });
            marker.addListener('click', () => {
              window.__mapReassign = (orderId, fromStratIdxStr) => { onReassignOrder?.(orderId, parseInt(fromStratIdxStr)); iwRef.current.close(); };
              window.__mapToggleOrder = (orderId) => {
                if (selIds.has(orderId)) { onOrderDeselect?.(orderId); }
                else { onOrderSelect?.(orderId); }
                iwRef.current.close();
              };
              window.__mapRemoveOrder = (orderId, fromStratIdxStr) => { onRemoveOrderFromStrategy?.(orderId, parseInt(fromStratIdxStr)); iwRef.current.close(); };
              iwRef.current.setContent(iwContent);
              iwRef.current.open(mapInstRef.current, marker);
            });
            markersRef.current.push(marker);
            if (isActive) { bounds.extend(pos); hasPoints = true; }
          });

          if (strategy.directionsResult) {
            const renderer = new window.google.maps.DirectionsRenderer({
              map: mapInstRef.current, directions: strategy.directionsResult, suppressMarkers: true, preserveViewport: true,
              polylineOptions: { strokeColor: isActive ? color : '#D1D5DB', strokeOpacity: isActive ? 0.9 : 0.15, strokeWeight: isActive ? 5 : 2, icons: isActive ? [{ icon: { path: window.google.maps.SymbolPath.FORWARD_CLOSED_ARROW, scale: 3, fillColor: color, fillOpacity: 1, strokeWeight: 0 }, offset: '35%', repeat: '90px' }] : [] },
            });
            rendererRef.current.push(renderer);
            if (isActive) { strategy.directionsResult.routes[0].legs.forEach((leg) => leg.steps.forEach((step) => step.path.forEach((p) => bounds.extend(p)))); hasPoints = true; }
          } else if (!isRestoringDirections) {
            const coords = [];
            if (strategy.originCoords) coords.push(strategy.originCoords);
            strategy.route.filter(hasCoords).forEach((o) => coords.push({ lat: o.dropoff_lat, lng: o.dropoff_long }));
            if (coords.length > 1) {
              const pl = new window.google.maps.Polyline({ path: coords, strokeColor: isActive ? color : '#D1D5DB', strokeOpacity: isActive ? 0.7 : 0.15, strokeWeight: isActive ? 4 : 2, geodesic: true, icons: isActive ? [{ icon: { path: window.google.maps.SymbolPath.FORWARD_CLOSED_ARROW, scale: 3, fillColor: color, fillOpacity: 1 }, offset: '50%', repeat: '90px' }] : [] });
              pl.setMap(mapInstRef.current);
              polylinesRef.current.push(pl);
            }
          }
        });
      } else {
        enriched.filter(hasCoords).forEach((order) => {
          const pos = { lat: order.dropoff_lat, lng: order.dropoff_long };
          const isSelected = selIds.has(order._id);
          const iconUrl = getMarkerSvg('plain', { c: isSelected ? '#2563EB' : '#9CA3AF', isSelected });
          const iw = `<div style="font-family:sans-serif;padding:8px;max-width:220px"><b style="color:#1e40af">${order.merchant_order_id}</b><br>👤 ${order.consignee_name}<br><span style="font-size:11px;color:#666">${order.destination_address?.substring(0, 70)}…</span><br><div style="margin-top:6px;padding:4px 8px;background:${isSelected ? '#EFF6FF' : '#F9FAFB'};border:1px solid ${isSelected ? '#BFDBFE' : '#E5E7EB'};border-radius:6px;font-size:10px;color:${isSelected ? '#1e40af' : '#6B7280'};cursor:pointer" onclick="window.__mapToggleOrder('${order._id}')">${isSelected ? '✓ Terpilih — Klik untuk unselect' : 'Klik untuk select order ini'}</div></div>`;
          const marker = new window.google.maps.Marker({ position: pos, map: mapInstRef.current, icon: { url: iconUrl, scaledSize: new window.google.maps.Size(26, 32) } });
          marker.addListener('click', () => {
            window.__mapToggleOrder = (orderId) => {
              if (selIds.has(orderId)) { onOrderDeselect?.(orderId); }
              else { onOrderSelect?.(orderId); }
              iwRef.current.close();
            };
            iwRef.current.setContent(iw);
            iwRef.current.open(mapInstRef.current, marker);
            onOrderSelect?.(order._id);
          });
          markersRef.current.push(marker);
          bounds.extend(pos);
          hasPoints = true;
        });
      }

      if (hasPoints && !isFocused) mapInstRef.current.fitBounds(bounds, { padding: 60 });
    });
  }, [enriched, strategyList, mapLoaded, selIds, activeFocusIdx, reassignTarget, isRestoringDirections, searchHighlightIds, scheduleRender, clearMap]);

  useEffect(() => {
    return () => { if (pendingRenderRef.current) cancelAnimationFrame(pendingRenderRef.current); };
  }, []);

  const handleClearFocus = useCallback(() => {
    setActiveFocusIdx(null);
    onClearFocus?.();
    if (mapInstRef.current && strategyList?.length > 0) {
      const bounds = new window.google.maps.LatLngBounds();
      let hasPoints = false;
      strategyList.forEach((s) => {
        if (s.originCoords) { bounds.extend(s.originCoords); hasPoints = true; }
        s.route.forEach((o) => { if (hasCoords(o)) { bounds.extend({ lat: o.dropoff_lat, lng: o.dropoff_long }); hasPoints = true; } });
      });
      if (hasPoints) mapInstRef.current.fitBounds(bounds, { padding: 60 });
    }
  }, [strategyList, onClearFocus]);

  return (
    <div className="relative w-full rounded-xl overflow-hidden border border-gray-200 shadow-sm" style={{ height: 500 }}>
      <div ref={mapRef} className="w-full h-full" />
      {mapLoaded && (
        <div className="absolute top-3 right-3 flex flex-col gap-2">
          <button onClick={toggleTraffic} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium shadow-md transition-all border ${trafficVisible ? 'bg-orange-500 text-white border-orange-600' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}>
            <Activity size={12} />{trafficVisible ? 'Traffic ON' : 'Traffic'}
          </button>
          {trafficVisible && (
            <div className="bg-white rounded-lg shadow-md border border-gray-200 p-2 text-xs">
              <p className="font-semibold text-gray-600 mb-1.5">Kondisi Lalu Lintas</p>
              <div className="space-y-1">
                <div className="flex items-center gap-1.5"><div className="w-4 h-2 rounded-full bg-green-500" /><span className="text-gray-600">Lancar</span></div>
                <div className="flex items-center gap-1.5"><div className="w-4 h-2 rounded-full bg-orange-400" /><span className="text-gray-600">Padat</span></div>
                <div className="flex items-center gap-1.5"><div className="w-4 h-2 rounded-full bg-red-500" /><span className="text-gray-600">Macet</span></div>
              </div>
            </div>
          )}
        </div>
      )}
      {activeFocusIdx !== null && strategyList?.length > 0 && (
        <div className="absolute top-3 left-3 flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2 bg-white border border-gray-200 shadow-md rounded-lg px-3 py-1.5 text-xs">
            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: strategyList[activeFocusIdx]?.color }} />
            <span className="font-semibold text-gray-700">Fokus: {strategyList[activeFocusIdx]?.driver?.driver_name}</span>
            <span className="text-gray-400">· {strategyList[activeFocusIdx]?.route?.length} stops</span>
          </div>
          <button onClick={handleClearFocus} className="flex items-center gap-1 bg-white border border-gray-200 shadow-md rounded-lg px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50 font-medium">
            <Eye size={11} /> Tampilkan Semua
          </button>
        </div>
      )}
      {reassignTarget && strategyList?.length > 0 && (
        <div className="absolute bottom-3 left-3 right-3 pointer-events-none">
          <div className="bg-blue-700 text-white rounded-lg px-3 py-2 text-xs shadow-lg flex items-center gap-2 pointer-events-auto">
            <ArrowLeftRight size={12} className="flex-shrink-0" />
            <span>Mode Pindah Aktif — klik titik order mana saja untuk memindahkannya ke <b>{reassignTarget.driver_name}</b></span>
          </div>
        </div>
      )}
      {!mapLoaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-50">
          <div className="flex flex-col items-center gap-2"><Loader2 className="w-8 h-8 text-blue-500 animate-spin" /><p className="text-sm text-gray-500">Memuat peta…</p></div>
        </div>
      )}
      {mapLoaded && (geocoding || isRestoringDirections) && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/90">
          <div className="text-center w-64">
            <Loader2 className="w-8 h-8 text-blue-500 animate-spin mx-auto mb-3" />
            <p className="text-sm font-medium text-gray-700 mb-1">Geocoding alamat…</p>
            {geocoding && (
              <>
                <p className="text-xs text-gray-500 mb-2">{geocodePct}%</p>
                <div className="w-full bg-gray-200 rounded-full h-1.5"><div className="bg-blue-500 h-1.5 rounded-full transition-all" style={{ width: `${geocodePct}%` }} /></div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const ASSIGN_STATE = { IDLE: 'idle', VALIDATING: 'validating', CREATING_BATCH: 'creating_batch', ASSIGNING: 'assigning', DONE: 'done', ERROR: 'error' };

const STRATEGY_TABLE_HEADERS = [
  { label: 'Stop', field: 'stop' },
  { label: 'merchant_order_id', field: 'merchant_order_id' },
  { label: 'sender_name', field: 'sender_name' },
  { label: 'consignee_name', field: 'consignee_name' },
  { label: 'consignee_phone', field: 'consignee_phone' },
  { label: 'destination_city', field: 'destination_city' },
  { label: 'destination_address', field: 'destination_address' },
  { label: 'payment_type', field: 'payment_type' },
  { label: 'cod_amount', field: 'cod_amount' },
  { label: 'weight', field: 'weight' },
  { label: 'blitz_status', field: 'blitz_status' },
  { label: 'batch_id', field: 'batch_id' },
  { label: 'batch_status', field: 'batch_status' },
  { label: 'assigned_to_driver_name', field: 'assigned_to_driver_name' },
  { label: 'Aksi', field: 'action' },
];

const renderBatchStatusBadge = (batchStatus) => {
  if (!batchStatus) return <span className="text-gray-300">—</span>;
  const statusMap = {
    in_assignment: { bg: 'bg-yellow-100', text: 'text-yellow-700' },
    assigned: { bg: 'bg-yellow-100', text: 'text-yellow-700' },
    in_progress: { bg: 'bg-blue-100', text: 'text-blue-700' },
    completed: { bg: 'bg-green-100', text: 'text-green-700' },
    cancelled: { bg: 'bg-red-100', text: 'text-red-700' },
    created: { bg: 'bg-gray-100', text: 'text-gray-600' },
  };
  const key = batchStatus.toLowerCase().replace(/\s+/g, '_');
  const cfg = statusMap[key] || { bg: 'bg-gray-100', text: 'text-gray-600' };
  const label = batchStatus.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.text}`}>{label}</span>;
};

function StrategyResultList({ strategyList, errors, onClose, onFocusDriver, onReassignOrders, onRemoveOrderFromStrategy, onRemoveDriver, selectedProject, onAssignSuccess, driverRiderStatuses, driverActiveBatchIds, blitzData, isFetchingBlitz, onRefreshBlitzOrders, onRefreshDriverStatuses, senderFilter, selectedOrders, onOrderSelect, onOrderDeselect, reassignTargetId, onSetReassignTarget }) {
  const [expanded, setExpanded] = useState(null);
  const [selectedInvoices, setSelectedInvoices] = useState(new Set());
  const [moveTargetDriverIdx, setMoveTargetDriverIdx] = useState(null);
  const [showMovePanel, setShowMovePanel] = useState(false);
  const [sourceDriverIdx, setSourceDriverIdx] = useState(null);
  const [driverAssignStates, setDriverAssignStates] = useState({});
  const [pendingAssign, setPendingAssign] = useState(null);
  const [riderModal, setRiderModal] = useState({ open: false, stratIdx: null, riderStatus: null });
  const [choiceModal, setChoiceModal] = useState({ open: false, stratIdx: null });
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);

  const setDriverState = useCallback((driverId, state) => {
    setDriverAssignStates((prev) => ({ ...prev, [driverId]: state }));
  }, []);

  const getDriverState = useCallback((driverId) => {
    return driverAssignStates[driverId] || ASSIGN_STATE.IDLE;
  }, [driverAssignStates]);

  const getButtonLabel = useCallback((driverId) => {
    const state = getDriverState(driverId);
    if (state === ASSIGN_STATE.VALIDATING) return { label: 'Validating…', icon: <Loader2 size={11} className="animate-spin" /> };
    if (state === ASSIGN_STATE.CREATING_BATCH) return { label: 'Buat Batch…', icon: <Loader2 size={11} className="animate-spin" /> };
    if (state === ASSIGN_STATE.ASSIGNING) return { label: 'Assigning…', icon: <Loader2 size={11} className="animate-spin" /> };
    if (isFetchingBlitz) return { label: 'Checking…', icon: <Loader2 size={11} className="animate-spin" /> };
    return { label: 'Assign', icon: <Send size={11} /> };
  }, [getDriverState, isFetchingBlitz]);

  const isDriverBusy = useCallback((driverId) => {
    const state = getDriverState(driverId);
    return state !== ASSIGN_STATE.IDLE && state !== ASSIGN_STATE.DONE && state !== ASSIGN_STATE.ERROR;
  }, [getDriverState]);

  const handleRefreshAll = useCallback(async () => {
    setIsRefreshingStatus(true);
    await Promise.all([onRefreshBlitzOrders?.(), onRefreshDriverStatuses?.()]);
    setIsRefreshingStatus(false);
  }, [onRefreshBlitzOrders, onRefreshDriverStatuses]);

  const handleExportStrategy = useCallback(() => {
    const rows = [];
    strategyList.forEach((strategy) => {
      strategy.route.forEach((order, si) => {
        const blitzInfo = blitzData[order.merchant_order_id];
        rows.push({
          driver_name: strategy.driver?.driver_name || '',
          driver_id: strategy.driver?.driver_id || '',
          driver_phone: strategy.driver?.driver_phone || '',
          stop: si + 1,
          merchant_order_id: order.merchant_order_id || '',
          sender_name: order.sender_name || '',
          sender_phone: order.sender_phone || '',
          consignee_name: order.consignee_name || '',
          consignee_phone: order.consignee_phone || '',
          destination_city: order.destination_city || '',
          destination_district: order.destination_district || '',
          destination_province: order.destination_province || '',
          destination_address: order.destination_address || '',
          destination_postalcode: order.destination_postalcode || '',
          dropoff_lat: order.dropoff_lat || '',
          dropoff_long: order.dropoff_long || '',
          payment_type: order.payment_type || '',
          cod_amount: order.cod_amount || 0,
          item_value: order.item_value || 0,
          weight: order.weight || 0,
          product_details: order.product_details || '',
          pickup_instructions: order.pickup_instructions || '',
          dropoff_instructions: order.dropoff_instructions || '',
          blitz_status: blitzInfo?.order_status || 'available',
          batch_id: blitzInfo?.batch_id || order.batch_id || '',
          batch_status: blitzInfo?.batch_status || '',
          assigned_to_driver_name: blitzInfo?.driver_name || order.assigned_to_driver_name || '',
          assigned_to_driver_phone: blitzInfo?.driver_contact || order.assigned_to_driver_phone || '',
          assignment_status: order.assignment_status || 'unassigned',
          total_distance_km: strategy.totalDistance,
          estimated_time_min: strategy.estimatedTime,
          eta_finish: strategy.etaFinish,
        });
      });
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Delivery Strategy');
    XLSX.writeFile(wb, `delivery_strategy_${selectedProject}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }, [strategyList, blitzData, selectedProject]);

  const visibleStrategyList = useMemo(() => {
    if (!senderFilter) return strategyList;
    return strategyList.map((s) => ({ ...s, route: s.route.filter((o) => o.sender_name === senderFilter) })).filter((s) => s.route.length > 0);
  }, [strategyList, senderFilter]);

  const totals = useMemo(() => ({
    orders: visibleStrategyList.reduce((s, r) => s + r.route.length, 0),
    dist: visibleStrategyList.reduce((s, r) => s + parseFloat(r.totalDistance || 0), 0).toFixed(1),
    atRisk: visibleStrategyList.filter((r) => r.slaStatus?.level !== 'ok').length,
  }), [visibleStrategyList]);

  const handleToggleInvoiceInDriver = useCallback((orderId, stratIdx) => {
    setSelectedInvoices((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
        const stillHasFromSource = strategyList[stratIdx]?.route.some((o) => next.has(o._id));
        if (!stillHasFromSource && sourceDriverIdx === stratIdx) setSourceDriverIdx(null);
      } else {
        next.add(orderId);
        setSourceDriverIdx(stratIdx);
      }
      return next;
    });
    if (selectedOrders?.has(orderId)) {
      onOrderDeselect?.(orderId);
    } else {
      onOrderSelect?.(orderId);
    }
  }, [strategyList, sourceDriverIdx, selectedOrders, onOrderSelect, onOrderDeselect]);

  const selIds = selectedOrders || new Set();

  const handleSelectAllInDriver = useCallback((stratIdx) => {
    const strategy = strategyList[stratIdx];
    const driverOrderIds = strategy.route.map((o) => o._id);
    const allSelected = driverOrderIds.every((id) => selectedInvoices.has(id));
    setSelectedInvoices((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        driverOrderIds.forEach((id) => next.delete(id));
        if (sourceDriverIdx === stratIdx) setSourceDriverIdx(null);
        driverOrderIds.forEach((id) => onOrderDeselect?.(id));
      } else {
        driverOrderIds.forEach((id) => next.add(id));
        setSourceDriverIdx(stratIdx);
        driverOrderIds.forEach((id) => onOrderSelect?.(id));
      }
      return next;
    });
  }, [strategyList, selectedInvoices, sourceDriverIdx, onOrderSelect, onOrderDeselect]);

  const handleMoveSelected = useCallback(() => {
    if (!selectedInvoices.size || moveTargetDriverIdx === null) return;
    onReassignOrders?.(Array.from(selectedInvoices), moveTargetDriverIdx);
    setSelectedInvoices(new Set());
    setMoveTargetDriverIdx(null);
    setShowMovePanel(false);
    setSourceDriverIdx(null);
  }, [selectedInvoices, moveTargetDriverIdx, onReassignOrders]);

  const doAssign = useCallback(async (stratIdx, strategy, batchOnly) => {
    const driverId = strategy.driver?._id;
    setRiderModal({ open: false, stratIdx: null, riderStatus: null });
    setChoiceModal({ open: false, stratIdx: null });
    setPendingAssign(null);
    setDriverState(driverId, ASSIGN_STATE.VALIDATING);

    try {
      const validRes = await fetch(
        `${API_URL}/api/merchant-orders/${selectedProject}/validate-multiple-senders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            senderNames: [...new Set(strategy.route.map((o) => o.sender_name).filter(isValidSenderName))],
          }),
        }
      );
      const validData = await validRes.json();
      if (!validData.success) {
        alert(`Validasi sender gagal: ${validData.message}`);
        setDriverState(driverId, ASSIGN_STATE.ERROR);
        return;
      }

      setDriverState(driverId, batchOnly ? ASSIGN_STATE.CREATING_BATCH : ASSIGN_STATE.ASSIGNING);

      const { totalSuccess, totalFail, failMessages } = await executeAssign(
        strategy, selectedProject, validData.data, batchOnly, API_URL
      );

      setDriverState(driverId, ASSIGN_STATE.IDLE);

      if (totalFail === 0) {
        alert(`✅ Berhasil ${batchOnly ? 'buat batch' : 'assign'} ${totalSuccess} order(s)!`);
        onAssignSuccess?.();
      } else {
        let msg = '';
        if (totalSuccess > 0) { msg += `✅ Berhasil: ${totalSuccess} order(s)\n`; onAssignSuccess?.(); }
        msg += `❌ Gagal: ${totalFail} order(s)\n${failMessages.join('\n')}`;
        alert(msg);
      }
    } catch (err) {
      alert(`Error: ${err.message}`);
      setDriverState(driverId, ASSIGN_STATE.ERROR);
    }
  }, [selectedProject, onAssignSuccess, setDriverState]);

  const handleAssignClick = useCallback(async (stratIdx) => {
    if (isFetchingBlitz) { alert('Pengecekan status order masih berjalan. Harap tunggu.'); return; }
    const strategy = strategyList[stratIdx];
    const driverId = strategy.driver?._id;
    if (isDriverBusy(driverId)) return;

    const validation = validateInvoiceStatuses(strategy.route, blitzData);
    if (!validation.valid) { alert(validation.message); return; }

    const riderStatus = driverRiderStatuses[driverId] || 'unknown';
    const riderCondition = checkRiderCondition(riderStatus);

    if (!riderCondition.canDirectAssign) {
      setPendingAssign({ stratIdx, strategy });
      setRiderModal({ open: true, stratIdx, riderStatus });
      return;
    }

    setPendingAssign({ stratIdx, strategy });
    setChoiceModal({ open: true, stratIdx });
  }, [isFetchingBlitz, strategyList, isDriverBusy, blitzData, driverRiderStatuses]);

  const handleRiderModalConfirm = useCallback(() => {
    if (!pendingAssign) return;
    doAssign(pendingAssign.stratIdx, pendingAssign.strategy, true);
  }, [pendingAssign, doAssign]);

  const handleRiderModalClose = useCallback(() => {
    setRiderModal({ open: false, stratIdx: null, riderStatus: null });
    setPendingAssign(null);
  }, []);

  const handleChoiceAssign = useCallback(() => {
    if (!pendingAssign) return;
    doAssign(pendingAssign.stratIdx, pendingAssign.strategy, false);
  }, [pendingAssign, doAssign]);

  const handleChoiceBatchOnly = useCallback(() => {
    if (!pendingAssign) return;
    doAssign(pendingAssign.stratIdx, pendingAssign.strategy, true);
  }, [pendingAssign, doAssign]);

  const handleChoiceModalClose = useCallback(() => {
    setChoiceModal({ open: false, stratIdx: null });
    setPendingAssign(null);
  }, []);

  const selectedCount = selectedInvoices.size;
  const availableTargetDrivers = useMemo(
    () => visibleStrategyList.map((s, i) => ({ ...s, idx: i })).filter((_, i) => i !== sourceDriverIdx),
    [visibleStrategyList, sourceDriverIdx]
  );
  const isRefreshing = isFetchingBlitz || isRefreshingStatus;

  if (visibleStrategyList.length === 0 && senderFilter) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-blue-700 to-indigo-700 px-6 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Zap className="w-5 h-5" />
            <div>
              <h3 className="text-base font-bold">Hasil Delivery Strategy</h3>
              <p className="text-xs opacity-75">Tidak ada data untuk sender: {senderFilter}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-white/20 rounded-lg"><X size={18} /></button>
        </div>
        <div className="p-8 text-center text-gray-400">
          <Package className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="text-sm font-medium">Strategy yang tersimpan dibuat untuk sender yang berbeda.</p>
          <p className="text-xs mt-1 mb-4">Tutup strategy ini dan generate ulang untuk sender <b className="text-blue-600">{senderFilter}</b>.</p>
          <button onClick={onClose} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700">Tutup & Generate Ulang</button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <RiderOfflineModal isOpen={riderModal.open} onClose={handleRiderModalClose} onConfirm={handleRiderModalConfirm} riderStatus={riderModal.riderStatus} />
      <AssignConfirmModal isOpen={choiceModal.open} onClose={handleChoiceModalClose} onConfirmAssign={handleChoiceAssign} onConfirmBatchOnly={handleChoiceBatchOnly} title="Pilih Mode Assign" message="Apakah ingin langsung assign batch ke rider sekarang, atau hanya membuat batch saja (tanpa assign ke rider)?" />

      <div className="bg-gradient-to-r from-blue-700 to-indigo-700 px-6 py-4 text-white flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Zap className="w-5 h-5" />
          <div>
            <h3 className="text-base font-bold">Hasil Delivery Strategy</h3>
            <p className="text-xs opacity-75">{visibleStrategyList.length}{senderFilter && strategyList.length !== visibleStrategyList.length ? `/${strategyList.length}` : ''} driver · {totals.orders} orders · {totals.dist} km total{totals.atRisk > 0 ? ` · ⚠ ${totals.atRisk} risiko SLA` : ''}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isRefreshing && <span className="text-xs opacity-70 flex items-center gap-1"><Loader2 size={11} className="animate-spin" />Memperbarui…</span>}
          <button onClick={handleExportStrategy} className="flex items-center gap-1.5 px-3 py-1.5 bg-white/20 hover:bg-white/30 rounded-lg text-xs font-medium"><Download size={11} />Export XLSX</button>
          <button onClick={handleRefreshAll} disabled={isRefreshing} className="flex items-center gap-1.5 px-3 py-1.5 bg-white/20 hover:bg-white/30 rounded-lg text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed">
            {isRefreshing ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />}Refresh Status
          </button>
          {selectedCount > 0 && (
            <button onClick={() => setShowMovePanel(!showMovePanel)} className="flex items-center gap-1.5 px-3 py-1.5 bg-white/20 hover:bg-white/30 rounded-lg text-xs font-medium">
              <Move size={13} />{selectedCount} dipilih · Pindahkan
            </button>
          )}
          <button onClick={onClose} className="p-1 hover:bg-white/20 rounded-lg"><X size={18} /></button>
        </div>
      </div>

      {showMovePanel && selectedCount > 0 && (
        <div className="px-4 py-3 bg-indigo-50 border-b border-indigo-100 flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-sm text-indigo-800"><Move size={14} /><span className="font-semibold">{selectedCount} invoice dipilih</span><span className="text-indigo-600">· Pindahkan ke driver:</span></div>
          <select value={moveTargetDriverIdx ?? ''} onChange={(e) => setMoveTargetDriverIdx(e.target.value === '' ? null : Number(e.target.value))} className="px-3 py-1.5 border border-indigo-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white">
            <option value="">— Pilih Driver Tujuan —</option>
            {availableTargetDrivers.map((s) => <option key={s.idx} value={s.idx}>{s.driver.driver_name} (saat ini {s.route.length} orders)</option>)}
          </select>
          <button onClick={handleMoveSelected} disabled={moveTargetDriverIdx === null} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"><ArrowLeftRight size={13} />Pindahkan Sekarang</button>
          <button onClick={() => { setShowMovePanel(false); setSelectedInvoices(new Set()); setMoveTargetDriverIdx(null); setSourceDriverIdx(null); }} className="text-xs text-indigo-500 hover:text-indigo-700">Batal</button>
        </div>
      )}

      {errors?.length > 0 && <div className="px-4 py-2 bg-amber-50 border-b border-amber-200">{errors.map((e, i) => <div key={i} className="flex items-center gap-2 text-amber-700 text-xs"><AlertCircle size={12} />{e}</div>)}</div>}

      <div className="grid grid-cols-4 gap-3 p-4 bg-gray-50 border-b border-gray-200">
        {[
          { icon: <Truck size={15} className="text-blue-600" />, label: 'Driver', value: strategyList.length },
          { icon: <Package size={15} className="text-indigo-600" />, label: 'Total Order', value: totals.orders },
          { icon: <Route size={15} className="text-green-600" />, label: 'Total Jarak', value: `${totals.dist} km` },
          { icon: <Shield size={15} className={totals.atRisk > 0 ? 'text-red-600' : 'text-green-600'} />, label: 'Risiko SLA', value: totals.atRisk > 0 ? `${totals.atRisk} driver` : 'Aman', valueColor: totals.atRisk > 0 ? 'text-red-600' : 'text-green-600' },
        ].map((item, i) => (
          <div key={i} className="bg-white rounded-lg p-3 border border-gray-100 text-center shadow-sm">
            <div className="flex justify-center mb-1">{item.icon}</div>
            <div className={`text-base font-bold ${item.valueColor || 'text-gray-800'}`}>{item.value}</div>
            <div className="text-xs text-gray-400">{item.label}</div>
          </div>
        ))}
      </div>

      <div className="p-4 space-y-3 max-h-[520px] overflow-y-auto">
        {visibleStrategyList.map((strategy, idx) => {
          const driverOrderIds = strategy.route.map((o) => o._id);
          const allDriverSelected = driverOrderIds.length > 0 && driverOrderIds.every((id) => selectedInvoices.has(id));
          const someDriverSelected = driverOrderIds.some((id) => selectedInvoices.has(id));
          const isSourceDriver = sourceDriverIdx === idx;
          const driverId = strategy.driver?._id;
          const riderStatus = driverRiderStatuses[driverId] || 'unknown';
          const activeBatchId = driverActiveBatchIds[driverId] || null;
          const busy = isDriverBusy(driverId);
          const { label: btnLabel, icon: btnIcon } = getButtonLabel(driverId);
          const isReassignTarget = reassignTargetId === driverId;

          return (
            <div key={idx} className={`border rounded-xl overflow-hidden ${isReassignTarget ? 'ring-2 ring-blue-400' : ''}`} style={{ borderColor: strategy.color + '50' }}>
              <div className="flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50 transition-colors" style={{ borderLeft: `4px solid ${strategy.color}` }} onClick={() => setExpanded(expanded === idx ? null : idx)}>
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold" style={{ backgroundColor: strategy.color }}>{idx + 1}</div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-gray-800">{strategy.driver?.driver_name}</span>
                      <RiderStatusDot status={riderStatus} activeBatchId={activeBatchId} />
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${strategy.isRoadBased ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}`}>{strategy.isRoadBased ? '🛣 Road-based' : '⚠ Estimasi'}</span>
                      {strategy.originCoords && <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">📦 {strategy.pickupPoint?.sender_name?.substring(0, 20)}</span>}
                      <SlaIndicator estimatedMinutes={strategy.estimatedTime} />
                      {strategy.insight && <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-medium">⚡ {strategy.insight.method}</span>}
                      {isReassignTarget && <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-semibold flex items-center gap-1"><ArrowLeftRight size={9} />Target Pindah</span>}
                    </div>
                    <div className="text-xs text-gray-400 mt-0.5">{strategy.driver?.driver_id} · {strategy.driver?.driver_phone}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-sm">
                  <div className="text-center hidden sm:block"><div className="font-bold text-gray-800">{strategy.route.length}</div><div className="text-xs text-gray-400">Orders</div></div>
                  <div className="text-center hidden sm:block"><div className="font-bold text-gray-800">{strategy.totalDistance} km</div><div className="text-xs text-gray-400">Jarak</div></div>
                  <div className="text-center"><div className="font-bold text-blue-600">{strategy.etaFinish}</div><div className="text-xs text-gray-400">ETA</div></div>
                  <div className="text-center hidden sm:block"><div className="font-bold text-purple-600">{strategy.estimatedTime} min</div><div className="text-xs text-gray-400">Durasi</div></div>
                  {strategy.totalCOD > 0 && <div className="text-center hidden md:block"><div className="font-bold text-amber-600 text-xs">Rp {Number(strategy.totalCOD).toLocaleString('id-ID')}</div><div className="text-xs text-gray-400">COD</div></div>}
                  <button onClick={(e) => { e.stopPropagation(); onFocusDriver?.(idx); }} className="flex items-center gap-1 text-xs px-2 py-1.5 bg-gray-100 text-gray-600 rounded-lg hover:bg-blue-100 hover:text-blue-700 font-medium" title="Fokus di peta"><MapPin size={11} /></button>
                  <button onClick={(e) => { e.stopPropagation(); onSetReassignTarget?.(driverId === reassignTargetId ? null : driverId); }} className={`flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg font-medium transition-all ${isReassignTarget ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-blue-100 hover:text-blue-700'}`} title="Set sebagai target pindah"><ArrowLeftRight size={11} /></button>
                  <button onClick={(e) => { e.stopPropagation(); handleAssignClick(idx); }} disabled={busy || isFetchingBlitz} className="flex items-center gap-1 text-xs px-2.5 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 font-medium whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed">{btnIcon}{btnLabel}</button>
                  {strategy.mapsUrl && <a href={strategy.mapsUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 text-xs px-2.5 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium whitespace-nowrap"><Navigation size={12} />Nav</a>}
                  {expanded === idx ? <ChevronUp size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
                  <button onClick={(e) => { e.stopPropagation(); onRemoveDriver?.(idx); }} className="flex items-center justify-center w-7 h-7 rounded-full bg-red-50 text-red-400 hover:bg-red-100 hover:text-red-600 transition-colors ml-1 flex-shrink-0" title={`Hapus ${strategy.driver?.driver_name} dari strategy`}>
                    <X size={13} />
                  </button>
                </div>
              </div>

              {expanded === idx && (
                <div className="border-t border-gray-100">
                  <SlaWarningBanner slaStatus={strategy.slaStatus} estimatedTime={strategy.estimatedTime} />
                  {strategy.originCoords && <div className="px-4 py-2 bg-blue-50 border-b border-blue-100 flex items-center gap-2 text-xs text-blue-700"><MapPin size={12} /><span>Berangkat dari: <b>{strategy.pickupPoint?.sender_name}</b> ({strategy.originCoords.lat.toFixed(4)}, {strategy.originCoords.lng.toFixed(4)}){strategy.pickupPoint?.isFallback ? ' ⚠ (estimasi centroid)' : ''}</span></div>}
                  <RouteInsightPanel insight={strategy.insight} />
                  <div className="px-4 py-2 bg-gray-50 border-t border-gray-100 flex items-center gap-3">
                    <button onClick={() => handleSelectAllInDriver(idx)} className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 font-medium transition-colors">
                      {allDriverSelected ? <CheckSquare size={13} className="text-blue-600" /> : someDriverSelected ? <CheckSquare size={13} className="text-gray-400" /> : <Square size={13} />}
                      {allDriverSelected ? 'Deselect Semua' : 'Select Semua'}
                    </button>
                    {someDriverSelected && <span className="text-xs text-blue-600 font-medium">{driverOrderIds.filter((id) => selectedInvoices.has(id)).length} invoice dipilih</span>}
                    {someDriverSelected && isSourceDriver && (
                      <button onClick={() => setShowMovePanel(true)} className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-medium ml-auto"><Move size={11} />Pindahkan Terpilih</button>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-xs">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-3 py-2 w-8">
                            <button onClick={() => handleSelectAllInDriver(idx)}>{allDriverSelected ? <CheckSquare size={14} className="text-blue-600" /> : <Square size={14} className="text-gray-400" />}</button>
                          </th>
                          {STRATEGY_TABLE_HEADERS.map((h) => <th key={h.field} className="px-3 py-2 text-left text-gray-400 font-medium whitespace-nowrap">{h.label}</th>)}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {strategy.route.map((order, si) => {
                          const isSelected = selectedInvoices.has(order._id);
                          const orderBlitzInfo = blitzData[order.merchant_order_id];
                          return (
                            <tr key={si} className={`hover:bg-gray-50 cursor-pointer ${isSelected ? 'bg-blue-50' : ''}`} onClick={() => handleToggleInvoiceInDriver(order._id, idx)}>
                              <td className="px-3 py-2" onClick={(e) => { e.stopPropagation(); handleToggleInvoiceInDriver(order._id, idx); }}>{isSelected ? <CheckSquare size={14} className="text-blue-600" /> : <Square size={14} className="text-gray-400" />}</td>
                              <td className="px-3 py-2"><div className="w-6 h-6 rounded-full flex items-center justify-center text-white text-xs font-bold" style={{ backgroundColor: strategy.color }}>{si + 1}</div></td>
                              <td className="px-3 py-2 font-medium text-gray-800 whitespace-nowrap">{order.merchant_order_id}</td>
                              <td className="px-3 py-2 text-gray-600 whitespace-nowrap text-xs">{order.sender_name?.substring(0, 24) || '—'}</td>
                              <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{order.consignee_name?.substring(0, 22)}</td>
                              <td className="px-3 py-2 text-gray-500 whitespace-nowrap text-xs">{order.consignee_phone}</td>
                              <td className="px-3 py-2 text-gray-500 whitespace-nowrap">{order.destination_city}</td>
                              <td className="px-3 py-2 text-gray-400 whitespace-nowrap text-xs max-w-[160px] truncate">{order.destination_address}</td>
                              <td className="px-3 py-2"><span className={`px-1.5 py-0.5 rounded-full text-xs ${order.payment_type === 'cod' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{order.payment_type?.toUpperCase()}</span></td>
                              <td className="px-3 py-2 text-amber-600 font-medium whitespace-nowrap">{order.payment_type === 'cod' && order.cod_amount > 0 ? `Rp ${Number(order.cod_amount).toLocaleString('id-ID')}` : '—'}</td>
                              <td className="px-3 py-2 text-gray-500 whitespace-nowrap">{order.weight ? `${order.weight} kg` : '—'}</td>
                              <td className="px-3 py-2"><BlitzStatusBadge blitzInfo={orderBlitzInfo} isLoading={isFetchingBlitz} /></td>
                              <td className="px-3 py-2"><BatchIdCell blitzInfo={orderBlitzInfo} isLoading={isFetchingBlitz} /></td>
                              <td className="px-3 py-2">{renderBatchStatusBadge(orderBlitzInfo?.batch_status)}</td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                {orderBlitzInfo?.driver_name ? (
                                  <div>
                                    <div className="text-gray-900 text-xs font-medium">{orderBlitzInfo.driver_name}</div>
                                    {orderBlitzInfo.driver_contact && <div className="text-xs text-gray-500">{orderBlitzInfo.driver_contact}</div>}
                                  </div>
                                ) : <span className="text-gray-300 text-xs">—</span>}
                              </td>
                              <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                                <button onClick={() => onRemoveOrderFromStrategy && onRemoveOrderFromStrategy(order._id, idx)} className="flex items-center gap-1 text-xs px-2 py-1 bg-red-50 text-red-500 rounded hover:bg-red-100 hover:text-red-700 font-medium transition-colors" title="Hapus order dari kelompok ini">
                                  <Minus size={11} />Hapus
                                </button>
                              </td>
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
        })}
      </div>
    </div>
  );
}

const ORDERS_TABLE_HEADERS = [
  { label: 'merchant_order_id', field: 'merchant_order_id' },
  { label: 'sender_name', field: 'sender_name' },
  { label: 'consignee_name', field: 'consignee_name' },
  { label: 'consignee_phone', field: 'consignee_phone' },
  { label: 'destination_city', field: 'destination_city' },
  { label: 'destination_address', field: 'destination_address' },
  { label: 'payment_type', field: 'payment_type' },
  { label: 'cod_amount', field: 'cod_amount' },
  { label: 'weight', field: 'weight' },
  { label: 'riders', field: 'riders' },
  { label: 'blitz_status', field: 'blitz_status' },
  { label: 'batch_id', field: 'batch_id' },
  { label: 'batch_status', field: 'batch_status' },
  { label: 'assigned_to_driver_name', field: 'assigned_to_driver_name' },
];

const getSavedSenderFilter = (project) => {
  try {
    return sessionStorage.getItem(`${project}_active_sender_filter`) || '';
  } catch { return ''; }
};

const searchBlitzOrdersTargeted = async (merchantOrderIds) => {
  if (!merchantOrderIds || merchantOrderIds.length === 0) return {};
  try {
    const res = await fetch(`${API_URL}/api/blitz-proxy/search-orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchantOrderIds, _blitz_un: BLITZ_UN, _blitz_pw: BLITZ_PW }),
    });
    const data = await res.json();
    return (data.success && data.data) ? data.data : {};
  } catch { return {}; }
};

export default function DeliveryAssignment({
  selectedProject = 'jne',
  initialSenderFilter = '',
  blitzData: blitzDataProp,
  isFetchingBlitz: isFetchingBlitzProp,
  refreshBlitzData: refreshBlitzDataProp,
  forceRefreshBlitzData: forceRefreshBlitzDataProp,
}) {
  const blitzLocal = useBlitz(selectedProject);
  const blitzData = blitzDataProp !== undefined ? blitzDataProp : blitzLocal.blitzData;
  const isFetchingBlitz = isFetchingBlitzProp !== undefined ? isFetchingBlitzProp : blitzLocal.isFetchingBlitz;
  const refreshBlitzData = refreshBlitzDataProp !== undefined ? refreshBlitzDataProp : blitzLocal.refreshBlitzData;
  const forceRefreshBlitzData = forceRefreshBlitzDataProp !== undefined ? forceRefreshBlitzDataProp : blitzLocal.forceRefreshBlitzData;

  const cachedStrategy = useMemo(() => loadStrategyFromCache(selectedProject), [selectedProject]);
  const cachedPickupMap = useMemo(() => loadPickupMapFromCache(selectedProject), [selectedProject]);
  const cachedSelectedDrivers = useMemo(() => loadSelectedDriversFromCache(selectedProject), [selectedProject]);

  const [assignments, setAssignments] = useState([]);
  const [orders, setOrders] = useState([]);
  const [pickupPoints, setPickupPoints] = useState([]);
  const [invalidSenderOrders, setInvalidSenderOrders] = useState([]);
  const [showInvalidCard, setShowInvalidCard] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [isLoadingPickupPoints, setIsLoadingPickupPoints] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [selectedOrders, setSelectedOrders] = useState(new Set());
  const [selectedDrivers, setSelectedDrivers] = useState(cachedSelectedDrivers);
  const [driverPickupMap, setDriverPickupMap] = useState(cachedPickupMap);
  const [statistics, setStatistics] = useState({ totalDrivers: 0, uniqueUsers: 0 });
  const [driverSearch, setDriverSearch] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderSenderFilter, setOrderSenderFilter] = useState(
    () => initialSenderFilter || getSavedSenderFilter(selectedProject)
  );
  const [mapOrderSearch, setMapOrderSearch] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [genStage, setGenStage] = useState({ stage: '', pct: 0 });
  const [strategyList, setStrategyList] = useState([]);
  const [strategyErrors, setStrategyErrors] = useState([]);
  const [activeTab, setActiveTab] = useState('orders');
  const [focusedDriverIdx, setFocusedDriverIdx] = useState(null);
  const [reassignTargetId, setReassignTargetId] = useState(null);
  const [mapStrategyKey, setMapStrategyKey] = useState(0);
  const [driverRiderStatuses, setDriverRiderStatuses] = useState({});
  const [driverActiveBatchIds, setDriverActiveBatchIds] = useState({});
  const [isFetchingDriverStatuses, setIsFetchingDriverStatuses] = useState(false);
  const [isRestoringDirections, setIsRestoringDirections] = useState(false);
  const [lockedOrders, setLockedOrders] = useState(new Set());
  const [localBlitzData, setLocalBlitzData] = useState({});
  const [isFetchingLocalBlitz, setIsFetchingLocalBlitz] = useState(false);
  const [isFetchingStrategyBlitz, setIsFetchingStrategyBlitz] = useState(false);

  const sharedGeocodeCacheRef = useRef(new Map());
  const isGeneratingRef = useRef(false);
  const orderSenderFilterRef = useRef(orderSenderFilter);
  useEffect(() => { orderSenderFilterRef.current = orderSenderFilter; }, [orderSenderFilter]);

  const mergedBlitzData = useMemo(() => ({ ...blitzData, ...localBlitzData }), [blitzData, localBlitzData]);

  useEffect(() => {
    if (initialSenderFilter && initialSenderFilter !== orderSenderFilter) {
      setOrderSenderFilter(initialSenderFilter);
      return;
    }

    let channel = null;
    try {
      channel = new BroadcastChannel(`${selectedProject}_sender_filter`);
      channel.onmessage = (e) => {
        if (e.data?.project === selectedProject && typeof e.data?.senderFilter === 'string') {
          setOrderSenderFilter(e.data.senderFilter);
          try {
            sessionStorage.setItem(`${selectedProject}_active_sender_filter`, e.data.senderFilter);
          } catch {}
        }
      };
    } catch {}

    const pollInterval = setInterval(() => {
      const saved = getSavedSenderFilter(selectedProject);
      if (saved && saved !== orderSenderFilterRef.current) {
        setOrderSenderFilter(saved);
      }
    }, 500);

    return () => {
      channel?.close();
      clearInterval(pollInterval);
    };
  }, [selectedProject, initialSenderFilter]);

  const uniqueSenders = useMemo(
    () => [...new Set(orders.map((o) => o.sender_name).filter(isValidSenderName))].sort(),
    [orders]
  );

  const lockedDriverIds = useMemo(() => {
    if (!strategyList.length || !lockedOrders.size) return new Set();
    const driverIds = new Set();
    strategyList.forEach((s) => {
      const hasLocked = s.route.some((o) => lockedOrders.has(o._id));
      if (hasLocked) driverIds.add(s.driver._id);
    });
    return driverIds;
  }, [strategyList, lockedOrders]);

  useEffect(() => {
    if (uniqueSenders.length > 0 && !initialSenderFilter) {
      setOrderSenderFilter((prev) => {
        if (prev === null || prev === undefined) return uniqueSenders[0];
        if (prev !== '' && !uniqueSenders.includes(prev)) return uniqueSenders[0];
        return prev;
      });
    }
  }, [uniqueSenders, initialSenderFilter]);

  useEffect(() => {
    if (!orderSenderFilter || !orders.length) return;
    const senderOrders = orders.filter(
      (o) => o.sender_name === orderSenderFilter &&
             o.assignment_status !== 'completed' &&
             o.is_completed !== true
    );
    if (!senderOrders.length) return;
    setSelectedOrders((prev) => {
      const next = new Set(prev);
      let changed = false;
      senderOrders.forEach((o) => {
        if (!next.has(o._id) && !lockedOrders.has(o._id)) { next.add(o._id); changed = true; }
      });
      return changed ? next : prev;
    });
  }, [orderSenderFilter, orders]);

  const filteredOrdersForBlitz = useMemo(() => {
    let filtered = orders;
    if (orderSenderFilter) filtered = filtered.filter((o) => o.sender_name === orderSenderFilter);
    if (orderStatusFilter && orderStatusFilter !== 'all') {
      filtered = filtered.filter((o) =>
        orderStatusFilter === 'unassigned'
          ? !o.assignment_status || o.assignment_status === 'unassigned'
          : o.assignment_status === orderStatusFilter
      );
    }
    return filtered;
  }, [orders, orderSenderFilter, orderStatusFilter]);

  const fetchBlitzForFilteredOrders = useCallback(async (overrideIds) => {
    const ids = overrideIds || filteredOrdersForBlitz
      .slice(0, 200)
      .map((o) => o.merchant_order_id)
      .filter(Boolean);
    if (!ids.length) return;
    setIsFetchingLocalBlitz(true);
    try {
      const result = await searchBlitzOrdersTargeted(ids);
      setLocalBlitzData((prev) => ({ ...prev, ...result }));
    } finally {
      setIsFetchingLocalBlitz(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'orders' && filteredOrdersForBlitz.length > 0) {
      const ids = filteredOrdersForBlitz
        .slice(0, 200)
        .map((o) => o.merchant_order_id)
        .filter(Boolean);
      fetchBlitzForFilteredOrders(ids);
    }
  }, [activeTab, orderSenderFilter, orderStatusFilter]);

  const getEffectivePickupPoint = useCallback((senderFilter, currentOrders) => {
    const fromValidation = findPickupByFilter(pickupPoints, senderFilter);
    if (fromValidation) return fromValidation;
    if (senderFilter && currentOrders.length > 0) return buildFallbackPickupPoint(senderFilter, currentOrders);
    return null;
  }, [pickupPoints]);

  const computeDriverStatusFromPickup = useCallback(async (driver, pickupPoint, attendanceStatus, activeBatchId) => {
    if (activeBatchId) return 'online';
    if (attendanceStatus !== 'online') return 'offline';
    if (!pickupPoint?.hasCoords || !pickupPoint?.coords) return 'online';

    const nearbyList = await fetchNearbyDrivers(pickupPoint.coords.lat, pickupPoint.coords.lng);
    const driverPhone = driver.driver_phone;

    if (isDriverNearby(driverPhone, nearbyList)) return 'online_at_pickup';
    return 'online';
  }, []);

  const restoreDirectionsForCachedStrategy = useCallback(async (cachedList) => {
    if (!cachedList?.length) return;
    const needRestore = cachedList.some((s) => !s.directionsResult && s.route?.length >= 1);
    if (!needRestore) return;

    const waitForDirectionsService = () => new Promise((resolve) => {
      if (window.google?.maps?.DirectionsService) { resolve(); return; }
      const interval = setInterval(() => {
        if (window.google?.maps?.DirectionsService) { clearInterval(interval); clearTimeout(timeout); resolve(); }
      }, 300);
      const timeout = setTimeout(() => { clearInterval(interval); resolve(); }, 20000);
    });

    await waitForDirectionsService();
    if (!window.google?.maps?.DirectionsService) return;

    setIsRestoringDirections(true);
    const STOP_SEC = SLA_THRESHOLDS.STOP_TIME_MINUTES * 60;

    for (let idx = 0; idx < cachedList.length; idx++) {
      const strategy = cachedList[idx];
      if (strategy.directionsResult || !strategy.route?.length) continue;
      const validRoute = strategy.route.filter(hasCoords);
      if (!validRoute.length || !strategy.originCoords) continue;
      if (idx > 0) await new Promise((r) => setTimeout(r, 450));
      const roadData = await fetchDirections(strategy.originCoords, validRoute);
      if (!roadData) continue;
      const totalDurSec = roadData.totalDuration + validRoute.length * STOP_SEC;
      const estimatedMinutes = Math.round(totalDurSec / 60);
      const patch = {
        directionsResult: roadData.directionsResult,
        totalDistance: (roadData.totalDistance / 1000).toFixed(1),
        estimatedTime: estimatedMinutes,
        slaStatus: getSlaStatus(estimatedMinutes),
        etaFinish: new Date(Date.now() + totalDurSec * 1000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
        isRoadBased: true,
      };
      const capturedIdx = idx;
      setStrategyList((current) => {
        const next = [...current];
        next[capturedIdx] = { ...next[capturedIdx], ...patch };
        return next;
      });
      setMapStrategyKey((k) => k + 1);
    }
    setIsRestoringDirections(false);
  }, []);

  const fetchDriverStatuses = useCallback(async (driverList) => {
    if (!driverList.length) return;
    setIsFetchingDriverStatuses(true);
    const statuses = {};
    const batchIds = {};
    const BATCH_SIZE = 5;
    for (let i = 0; i < driverList.length; i += BATCH_SIZE) {
      const batch = driverList.slice(i, i + BATCH_SIZE);
      await Promise.all(batch.map(async (driver) => {
        const { _id: id, driver_phone: phone, driver_id: driverId } = driver;
        if (!phone) { statuses[id] = 'unknown'; batchIds[id] = null; return; }
        const [attendance, batchId] = await Promise.all([
          fetchDriverAttendanceStatus(phone),
          driverId ? fetchActiveBatchId(driverId) : Promise.resolve(null),
        ]);
        batchIds[id] = batchId || null;
        const assignedPickup = driverPickupMap[id] || null;
        statuses[id] = await computeDriverStatusFromPickup(driver, assignedPickup, attendance, batchId);
      }));
    }
    setDriverRiderStatuses(statuses);
    setDriverActiveBatchIds(batchIds);
    setIsFetchingDriverStatuses(false);
  }, [driverPickupMap, computeDriverStatusFromPickup]);

  const fetchDriverStatusesWithNearby = useCallback(async (driverList) => {
    if (!driverList.length) return;
    setIsFetchingDriverStatuses(true);
    const statuses = {};
    const batchIds = {};
    const BATCH_SIZE = 5;

    const activePickupCoords = (() => {
      const pp = findPickupByFilter(pickupPoints, orderSenderFilter);
      if (pp?.hasCoords && pp.coords) return pp.coords;
      const firstDriver = driverList[0];
      if (firstDriver && driverPickupMap[firstDriver._id]?.hasCoords) {
        return driverPickupMap[firstDriver._id].coords;
      }
      return null;
    })();

    let nearbyDriversList = [];
    if (activePickupCoords) {
      nearbyDriversList = await fetchNearbyDrivers(activePickupCoords.lat, activePickupCoords.lng);
    }

    for (let i = 0; i < driverList.length; i += BATCH_SIZE) {
      const batch = driverList.slice(i, i + BATCH_SIZE);
      await Promise.all(batch.map(async (driver) => {
        const { _id: id, driver_phone: phone, driver_id: driverId } = driver;
        if (!phone) { statuses[id] = 'unknown'; batchIds[id] = null; return; }
        const [attendance, batchId] = await Promise.all([
          fetchDriverAttendanceStatus(phone),
          driverId ? fetchActiveBatchId(driverId) : Promise.resolve(null),
        ]);
        batchIds[id] = batchId || null;

        if (batchId) {
          statuses[id] = 'online';
          return;
        }
        if (attendance !== 'online') {
          statuses[id] = 'offline';
          return;
        }
        if (nearbyDriversList.length > 0 && isDriverNearby(phone, nearbyDriversList)) {
          statuses[id] = 'online_at_pickup';
          return;
        }
        statuses[id] = 'online';
      }));
    }

    setDriverRiderStatuses(statuses);
    setDriverActiveBatchIds(batchIds);
    setIsFetchingDriverStatuses(false);
  }, [driverPickupMap, pickupPoints, orderSenderFilter]);

  const fetchStrategyDriverStatuses = useCallback(async () => {
    if (!strategyList.length) return;
    const strategyDrivers = strategyList.map((s) => s.driver).filter(Boolean);
    const uniqueDriverIds = new Set(strategyDrivers.map((d) => d._id));
    const driversToFetch = assignments.filter((a) => uniqueDriverIds.has(a._id));
    if (!driversToFetch.length) return;
    await fetchDriverStatusesWithNearby(driversToFetch);
  }, [strategyList, assignments, fetchDriverStatusesWithNearby]);

  const fetchStrategyBlitzAndDriverStatuses = useCallback(async () => {
    setIsFetchingStrategyBlitz(true);
    try {
      const ids = strategyList.flatMap((s) => s.route.map((o) => o.merchant_order_id)).filter(Boolean);
      if (ids.length) {
        const result = await searchBlitzOrdersTargeted(ids);
        setLocalBlitzData((prev) => ({ ...prev, ...result }));
      }
      await fetchStrategyDriverStatuses();
    } finally {
      setIsFetchingStrategyBlitz(false);
    }
  }, [strategyList, fetchStrategyDriverStatuses]);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/delivery/${selectedProject}/all`);
      const result = await res.json();
      if (result.success) {
        setAssignments(result.data);
        setStatistics({ totalDrivers: result.data.length, uniqueUsers: new Set(result.data.map((d) => d.user_id)).size });
      }
    } catch {} finally { setIsLoading(false); }
  }, [selectedProject]);

  const loadOrders = useCallback(async () => {
    setIsLoadingOrders(true);
    try {
      const res = await fetch(`${API_URL}/api/merchant-orders/${selectedProject}/all`);
      const result = await res.json();
      if (result.success) {
        const activeOrders = result.data.filter((o) => o.is_completed !== true);
        setOrders(activeOrders);
      }
    } catch {} finally { setIsLoadingOrders(false); }
  }, [selectedProject]);

  const loadPickupPoints = useCallback(async () => {
    setIsLoadingPickupPoints(true);
    try {
      const { points, invalidOrders } = await fetchPickupPoints(selectedProject);
      setPickupPoints(points);
      if (invalidOrders.length > 0) { setInvalidSenderOrders(invalidOrders); setShowInvalidCard(true); }
      else { setInvalidSenderOrders([]); setShowInvalidCard(false); }
    } catch {} finally { setIsLoadingPickupPoints(false); }
  }, [selectedProject]);

  useEffect(() => {
    setSelectedOrders(new Set());
    setReassignTargetId(null);
    setFocusedDriverIdx(null);
    setDriverRiderStatuses({});
    setDriverActiveBatchIds({});
    setInvalidSenderOrders([]);
    setShowInvalidCard(false);
    setOrderSenderFilter(initialSenderFilter || getSavedSenderFilter(selectedProject) || '');
    setLockedOrders(new Set());
    setLocalBlitzData({});

    const cachedStrat = loadStrategyFromCache(selectedProject);
    const cachedPM = loadPickupMapFromCache(selectedProject);
    const cachedSD = loadSelectedDriversFromCache(selectedProject);

    setDriverPickupMap(cachedPM);
    setSelectedDrivers(cachedSD);

    if (cachedStrat?.length && validateCachedStrategy(cachedStrat)) {
      setStrategyList(cachedStrat);
      setLockedOrders(new Set(cachedStrat.flatMap((s) => s.route.map((o) => o._id))));
      setActiveTab('orders');
      restoreDirectionsForCachedStrategy(cachedStrat);
    } else {
      if (cachedStrat?.length && !validateCachedStrategy(cachedStrat)) clearStrategyCache(selectedProject);
      setStrategyList([]);
      setStrategyErrors([]);
      setLockedOrders(new Set());
      setActiveTab('orders');
    }

    loadData();
    loadOrders();
    loadPickupPoints();
  }, [selectedProject]);

  useEffect(() => {
    if (activeTab === 'driver' && assignments.length > 0 && !isFetchingDriverStatuses && Object.keys(driverRiderStatuses).length === 0) {
      fetchDriverStatusesWithNearby(assignments);
    }
  }, [activeTab, assignments.length, isFetchingDriverStatuses]);

  const handlePickupChange = useCallback(async (driverId, pickupPoint) => {
    setDriverPickupMap((prev) => {
      const next = { ...prev, [driverId]: pickupPoint };
      savePickupMapToCache(selectedProject, next);
      return next;
    });
    if (!pickupPoint) return;
    const driver = assignments.find((a) => a._id === driverId);
    if (!driver?.driver_phone) return;
    const [attendance, batchId] = await Promise.all([
      fetchDriverAttendanceStatus(driver.driver_phone),
      driver.driver_id ? fetchActiveBatchId(driver.driver_id) : Promise.resolve(null),
    ]);
    const status = await computeDriverStatusFromPickup(driver, pickupPoint, attendance, batchId);
    setDriverRiderStatuses((prev) => ({ ...prev, [driverId]: status }));
    setDriverActiveBatchIds((prev) => ({ ...prev, [driverId]: batchId || null }));
  }, [assignments, computeDriverStatusFromPickup, selectedProject]);

  const handleToggleDriver = useCallback((id) => {
    if (lockedDriverIds.has(id)) return;
    setSelectedDrivers((prev) => {
      const s = new Set(prev);
      if (s.has(id)) {
        s.delete(id);
        setDriverPickupMap((m) => {
          const n = { ...m };
          delete n[id];
          savePickupMapToCache(selectedProject, n);
          return n;
        });
      } else {
        s.add(id);
        const resolveAndSetPickup = async () => {
          const fromValidation = findPickupByFilter(pickupPoints, orderSenderFilter);
          if (fromValidation) {
            setDriverPickupMap((m) => {
              const n = { ...m, [id]: fromValidation };
              savePickupMapToCache(selectedProject, n);
              return n;
            });
            return;
          }
          const senderOrders = orders.filter((o) => o.sender_name === orderSenderFilter && hasCoords(o));
          const allCoordsOrders = orders.filter(hasCoords);
          const validOrders = senderOrders.length > 0 ? senderOrders : allCoordsOrders;
          if (validOrders.length > 0) {
            const fallback = {
              sender_name: orderSenderFilter || 'Pickup',
              coords: {
                lat: validOrders.reduce((s2, o) => s2 + o.dropoff_lat, 0) / validOrders.length,
                lng: validOrders.reduce((s2, o) => s2 + o.dropoff_long, 0) / validOrders.length,
              },
              hasCoords: true,
              isFallback: true,
            };
            setDriverPickupMap((m) => {
              const n = { ...m, [id]: fallback };
              savePickupMapToCache(selectedProject, n);
              return n;
            });
          }
        };
        resolveAndSetPickup();
      }
      saveSelectedDriversToCache(selectedProject, s);
      return s;
    });
  }, [selectedProject, orders, orderSenderFilter, pickupPoints, lockedDriverIds]);

  useEffect(() => {
    if (!orderSenderFilter || !selectedDrivers.size || !orders.length) return;
    const senderOrders = orders.filter((o) => o.sender_name === orderSenderFilter && hasCoords(o));
    const allCoordsOrders = orders.filter(hasCoords);
    const validOrders = senderOrders.length > 0 ? senderOrders : allCoordsOrders;
    const fromValidation = findPickupByFilter(pickupPoints, orderSenderFilter);
    const activePickup = fromValidation || (validOrders.length > 0 ? {
      sender_name: orderSenderFilter,
      coords: {
        lat: validOrders.reduce((s, o) => s + o.dropoff_lat, 0) / validOrders.length,
        lng: validOrders.reduce((s, o) => s + o.dropoff_long, 0) / validOrders.length,
      },
      hasCoords: true,
      isFallback: !fromValidation,
    } : null);
    if (!activePickup) return;
    setDriverPickupMap((prev) => {
      const next = { ...prev };
      let changed = false;
      selectedDrivers.forEach((id) => {
        const existing = next[id];
        const needsUpdate = !existing || !existing.hasCoords ||
          (fromValidation && existing.isFallback) ||
          existing.sender_name !== activePickup.sender_name;
        if (needsUpdate) { next[id] = activePickup; changed = true; }
      });
      if (changed) savePickupMapToCache(selectedProject, next);
      return changed ? next : prev;
    });
  }, [orderSenderFilter, orders, pickupPoints, selectedDrivers, selectedProject]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const q = orderSearch.toLowerCase();
      const matchSearch = !q || o.merchant_order_id?.toLowerCase().includes(q) || o.consignee_name?.toLowerCase().includes(q) || o.destination_city?.toLowerCase().includes(q) || o.sender_name?.toLowerCase().includes(q) || o.riders?.toLowerCase().includes(q);
      const matchStatus = orderStatusFilter === 'all' || o.assignment_status === orderStatusFilter || (!o.assignment_status && orderStatusFilter === 'unassigned');
      const matchSender = !orderSenderFilter || o.sender_name === orderSenderFilter;
      return matchSearch && matchStatus && matchSender;
    });
  }, [orders, orderSearch, orderStatusFilter, orderSenderFilter]);

  const ordersForMap = useMemo(() => {
    let filtered = orders;
    if (orderSenderFilter) filtered = filtered.filter((o) => o.sender_name === orderSenderFilter);
    if (orderStatusFilter && orderStatusFilter !== 'all') {
      filtered = filtered.filter((o) =>
        orderStatusFilter === 'unassigned'
          ? !o.assignment_status || o.assignment_status === 'unassigned'
          : o.assignment_status === orderStatusFilter
      );
    }
    const base = filtered.slice(0, 300);
    if (!mapOrderSearch.trim()) return base;
    const q = mapOrderSearch.toLowerCase();
    return base.filter((o) =>
      o.merchant_order_id?.toLowerCase().includes(q) || o.consignee_name?.toLowerCase().includes(q) ||
      o.destination_city?.toLowerCase().includes(q) || o.destination_address?.toLowerCase().includes(q)
    );
  }, [orders, mapOrderSearch, orderSenderFilter, orderStatusFilter]);

  const handleSelectOrder = useCallback((id) => {
    if (lockedOrders.has(id)) return;
    setSelectedOrders((prev) => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  }, [lockedOrders]);

  const handleDeselectOrder = useCallback((id) => {
    if (lockedOrders.has(id)) return;
    setSelectedOrders((prev) => { const s = new Set(prev); s.delete(id); return s; });
  }, [lockedOrders]);

  const handleSelectAllOrders = useCallback(() => {
    const validFiltered = filteredOrders.filter((o) => o.assignment_status !== 'completed' && !lockedOrders.has(o._id));
    const allSelected = validFiltered.length > 0 && validFiltered.every((o) => selectedOrders.has(o._id));
    if (allSelected) {
      setSelectedOrders((prev) => { const next = new Set(prev); validFiltered.forEach((o) => next.delete(o._id)); return next; });
    } else {
      setSelectedOrders((prev) => { const next = new Set(prev); validFiltered.forEach((o) => next.add(o._id)); return next; });
    }
  }, [filteredOrders, selectedOrders, lockedOrders]);

  const filteredDrivers = useMemo(() => assignments.filter((d) => {
    const matchSearch = !driverSearch || d.driver_name.toLowerCase().includes(driverSearch.toLowerCase()) || d.driver_id.toString().includes(driverSearch) || d.driver_phone.includes(driverSearch);
    const matchProject = !orderSenderFilter || !d.projects?.length || d.projects.some((p) => p === orderSenderFilter);
    return matchSearch && matchProject;
  }), [assignments, driverSearch, orderSenderFilter]);

  const selectedDriverList = useMemo(() => assignments.filter((d) => selectedDrivers.has(d._id)), [assignments, selectedDrivers]);

  const visibleSelectedDrivers = useMemo(() => {
    if (!orderSenderFilter) return selectedDriverList;
    return selectedDriverList.filter((d) => !d.projects?.length || d.projects.some((p) => p === orderSenderFilter));
  }, [selectedDriverList, orderSenderFilter]);

  const readyDrivers = useMemo(() => selectedDriverList.filter((d) => {
    if (!driverPickupMap[d._id]?.hasCoords) return false;
    if (!orderSenderFilter) return true;
    return !d.projects?.length || d.projects.some((p) => p === orderSenderFilter);
  }), [selectedDriverList, driverPickupMap, orderSenderFilter]);

  const reassignTarget = useMemo(() => reassignTargetId ? assignments.find((a) => a._id === reassignTargetId) || null : null, [reassignTargetId, assignments]);

  const refreshDirectionsForStrategies = useCallback(async (updatedList, affectedIdxs) => {
    const STOP_SEC = SLA_THRESHOLDS.STOP_TIME_MINUTES * 60;
    const patches = await Promise.all(
      [...affectedIdxs].map(async (idx) => {
        const strategy = updatedList[idx];
        if (!strategy || strategy.route.length === 0) return { idx, patch: { directionsResult: null, isRoadBased: false } };
        const reoptimizedRoute = buildReassignedRoute(strategy.route, strategy.originCoords);
        const roadData = await fetchDirections(strategy.originCoords, reoptimizedRoute);
        if (roadData) {
          const totalDurSec = roadData.totalDuration + reoptimizedRoute.length * STOP_SEC;
          const estimatedMinutes = Math.round(totalDurSec / 60);
          return { idx, patch: { route: reoptimizedRoute, directionsResult: roadData.directionsResult, totalDistance: (roadData.totalDistance / 1000).toFixed(1), estimatedTime: estimatedMinutes, slaStatus: getSlaStatus(estimatedMinutes), etaFinish: new Date(Date.now() + totalDurSec * 1000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }), isRoadBased: true, mapsUrl: buildMapsUrl(strategy.originCoords, reoptimizedRoute) } };
        }
        return { idx, patch: { route: reoptimizedRoute, directionsResult: null, isRoadBased: false, mapsUrl: buildMapsUrl(strategy.originCoords, reoptimizedRoute) } };
      })
    );
    setStrategyList((current) => {
      const next = [...current];
      for (const { idx, patch } of patches) { next[idx] = { ...next[idx], ...patch }; }
      saveStrategyToCache(selectedProject, next);
      return next;
    });
    setMapStrategyKey((k) => k + 1);
  }, [selectedProject]);

  const handleReassignOrder = useCallback((orderId, fromStratIdx) => {
    if (!reassignTarget) return;
    let updatedList = null;
    let affectedIdxs = null;
    setStrategyList((prev) => {
      const next = prev.map((s) => ({ ...s, route: [...s.route] }));
      const fromStrategy = next[fromStratIdx];
      if (!fromStrategy) return prev;
      const orderIdx = fromStrategy.route.findIndex((o) => o._id === orderId);
      if (orderIdx === -1) return prev;
      const [order] = fromStrategy.route.splice(orderIdx, 1);
      const toStratIdx = next.findIndex((s) => s.driver._id === reassignTarget._id);
      if (toStratIdx === -1 || toStratIdx === fromStratIdx) { fromStrategy.route.splice(orderIdx, 0, order); return prev; }
      next[toStratIdx].route.push(order);
      next[fromStratIdx] = { ...next[fromStratIdx], directionsResult: null, isRoadBased: false };
      next[toStratIdx] = { ...next[toStratIdx], directionsResult: null, isRoadBased: false };
      updatedList = next;
      affectedIdxs = new Set([fromStratIdx, toStratIdx]);
      saveStrategyToCache(selectedProject, next);
      return next;
    });
    setMapStrategyKey((k) => k + 1);
    if (updatedList && affectedIdxs) refreshDirectionsForStrategies(updatedList, affectedIdxs);
  }, [reassignTarget, refreshDirectionsForStrategies, selectedProject]);

  const handleBulkReassignOrders = useCallback((orderIds, toStratIdx) => {
    let updatedList = null;
    let affectedIdxs = null;
    setStrategyList((prev) => {
      const next = prev.map((s) => ({ ...s, route: [...s.route] }));
      const orderIdSet = new Set(orderIds);
      const touched = new Set();
      const movedOrders = [];
      next.forEach((strategy, idx) => {
        if (idx === toStratIdx) return;
        const remaining = [];
        strategy.route.forEach((o) => {
          if (orderIdSet.has(o._id)) { movedOrders.push(o); touched.add(idx); }
          else remaining.push(o);
        });
        if (touched.has(idx)) next[idx] = { ...next[idx], route: remaining };
      });
      if (movedOrders.length > 0) { next[toStratIdx] = { ...next[toStratIdx], route: [...next[toStratIdx].route, ...movedOrders] }; touched.add(toStratIdx); }
      touched.forEach((idx) => { next[idx] = { ...next[idx], directionsResult: null, isRoadBased: false }; });
      updatedList = next;
      affectedIdxs = touched;
      saveStrategyToCache(selectedProject, next);
      return next;
    });
    setMapStrategyKey((k) => k + 1);
    if (updatedList && affectedIdxs) refreshDirectionsForStrategies(updatedList, affectedIdxs);
  }, [refreshDirectionsForStrategies, selectedProject]);

  const handleRemoveOrderFromStrategy = useCallback((orderId, stratIdx) => {
    setStrategyList((prev) => {
      const next = prev.map((s, i) => i === stratIdx ? { ...s, route: s.route.filter((o) => o._id !== orderId), directionsResult: null, isRoadBased: false } : { ...s, route: [...s.route] });
      saveStrategyToCache(selectedProject, next);
      setTimeout(() => { refreshDirectionsForStrategies(next, new Set([stratIdx])); }, 0);
      return next;
    });
    setLockedOrders((prev) => { const next = new Set(prev); next.delete(orderId); return next; });
    setSelectedOrders((prev) => { const next = new Set(prev); next.delete(orderId); return next; });
    setMapStrategyKey((k) => k + 1);
  }, [refreshDirectionsForStrategies, selectedProject]);

  const handleRemoveDriverFromStrategy = useCallback((stratIdx) => {
    setStrategyList((prev) => {
      const removedStrategy = prev[stratIdx];
      if (!removedStrategy) return prev;

      const removedOrderIds = removedStrategy.route.map((o) => o._id);
      setLockedOrders((lk) => { const next = new Set(lk); removedOrderIds.forEach((id) => next.delete(id)); return next; });
      setSelectedOrders((sel) => { const next = new Set(sel); removedOrderIds.forEach((id) => next.delete(id)); return next; });

      const removedDriverId = removedStrategy.driver?._id;
      if (removedDriverId) {
        setSelectedDrivers((sd) => { const next = new Set(sd); next.delete(removedDriverId); return next; });
        setDriverPickupMap((pm) => { const next = { ...pm }; delete next[removedDriverId]; savePickupMapToCache(selectedProject, next); return next; });
        setDriverRiderStatuses((s) => { const next = { ...s }; delete next[removedDriverId]; return next; });
        setDriverActiveBatchIds((b) => { const next = { ...b }; delete next[removedDriverId]; return next; });
        saveSelectedDriversToCache(selectedProject, new Set([...selectedDrivers].filter((id) => id !== removedDriverId)));
      }

      const next = prev.filter((_, i) => i !== stratIdx);

      if (next.length === 0) {
        clearStrategyCache(selectedProject);
        clearFromSession(SELECTED_DRIVERS_CACHE_KEY(selectedProject));
        clearFromSession(PICKUP_MAP_CACHE_KEY(selectedProject));
      } else {
        saveStrategyToCache(selectedProject, next);
      }
      return next;
    });
    setMapStrategyKey((k) => k + 1);
  }, [selectedProject, selectedDrivers]);

  const handleGenerateStrategy = useCallback(async () => {
    const ordersToGenerate = orderSenderFilter
      ? new Set([...selectedOrders].filter((id) => { const o = orders.find((x) => x._id === id); return o && o.sender_name === orderSenderFilter; }))
      : selectedOrders;
    if (!ordersToGenerate.size) { alert('Pilih minimal 1 order'); return; }
    if (!readyDrivers.length) { alert('Pilih minimal 1 driver dengan pickup point valid'); return; }
    if (isGeneratingRef.current) return;
    isGeneratingRef.current = true;
    setIsGenerating(true);
    setGenStage({ stage: 'geocoding', pct: 0 });
    setStrategyList([]);
    setStrategyErrors([]);
    setReassignTargetId(null);
    setFocusedDriverIdx(null);
    try {
      const results = await generateDeliveryStrategy(ordersToGenerate, orders, readyDrivers, driverPickupMap, assignments, setGenStage);
      if (!results.length) { alert('Tidak ada hasil strategy yang berhasil'); return; }
      setStrategyList(results);
      setStrategyErrors([]);
      saveStrategyToCache(selectedProject, results);
      const newLockedIds = new Set(results.flatMap((s) => s.route.map((o) => o._id)));
      setLockedOrders(newLockedIds);
      setSelectedOrders((prev) => {
        const next = new Set(prev);
        newLockedIds.forEach((id) => next.delete(id));
        return next;
      });
      setActiveTab('strategy');
      setMapStrategyKey((k) => k + 1);
    } catch (err) {
      alert('Gagal generate strategy: ' + err.message);
    } finally {
      setIsGenerating(false);
      setGenStage({ stage: '', pct: 0 });
      isGeneratingRef.current = false;
    }
  }, [selectedOrders, orderSenderFilter, readyDrivers, orders, driverPickupMap, assignments, selectedProject]);

  const stageLabel = () => {
    const { stage, pct } = genStage;
    if (stage === 'geocoding') return `Geocoding… ${pct}%`;
    if (stage === 'directions') return `Arah & Traffic… ${pct}%`;
    return 'Memproses…';
  };

  const mapSearchHighlightIds = useMemo(() => {
    if (!mapOrderSearch.trim()) return null;
    const q = mapOrderSearch.toLowerCase();
    const ids = new Set();
    const searchIn = strategyList.length > 0 ? strategyList.flatMap((s) => s.route) : ordersForMap;
    searchIn.forEach((o) => {
      if (o.merchant_order_id?.toLowerCase().includes(q) || o.consignee_name?.toLowerCase().includes(q) || o.destination_city?.toLowerCase().includes(q) || o.destination_address?.toLowerCase().includes(q)) ids.add(o._id);
    });
    return ids;
  }, [mapOrderSearch, strategyList, ordersForMap]);

  const getProjectTitle = () => ({ jne: 'JNE', mup: 'MUP', sayurbox: 'Sayurbox', unilever: 'Unilever', wings: 'Wings' }[selectedProject] || selectedProject.toUpperCase());
  const filteredValidCount = filteredOrders.filter((o) => o.assignment_status !== 'completed' && !lockedOrders.has(o._id)).length;
  const filteredAllSelected = filteredValidCount > 0 && filteredOrders.filter((o) => o.assignment_status !== 'completed' && !lockedOrders.has(o._id)).every((o) => selectedOrders.has(o._id));
  const handleDriverChipClick = useCallback((idx) => { setActiveTab('map'); setFocusedDriverIdx(idx); }, []);

  const strategyListForMap = useMemo(() => {
    if (!strategyList.length) return null;
    const hasFilter = orderSenderFilter || (orderStatusFilter && orderStatusFilter !== 'all');
    if (!hasFilter) return strategyList;
    return strategyList.map((s) => {
      const filteredRoute = s.route.filter((o) => {
        const matchSender = !orderSenderFilter || o.sender_name === orderSenderFilter;
        const matchStatus = orderStatusFilter === 'all' || !orderStatusFilter ? true : orderStatusFilter === 'unassigned' ? !o.assignment_status || o.assignment_status === 'unassigned' : o.assignment_status === orderStatusFilter;
        return matchSender && matchStatus;
      });
      return { ...s, route: filteredRoute };
    }).filter((s) => s.route.length > 0);
  }, [strategyList, orderSenderFilter, orderStatusFilter, mapStrategyKey]);

  const handleTabChange = useCallback((tabId) => {
    setActiveTab(tabId);
    if (tabId === 'driver' && assignments.length > 0 && !isFetchingDriverStatuses && Object.keys(driverRiderStatuses).length === 0) {
      fetchDriverStatusesWithNearby(assignments);
    }
  }, [assignments, isFetchingDriverStatuses, driverRiderStatuses, fetchDriverStatusesWithNearby]);

  const handleRefreshBlitzForStrategy = useCallback(() => {
    const ids = strategyList.flatMap((s) => s.route.map((o) => o.merchant_order_id)).filter(Boolean);
    if (ids.length) refreshBlitzData(ids, selectedProject);
  }, [strategyList, refreshBlitzData, selectedProject]);

  const handleRefreshBlitzOrdersTable = useCallback(async () => {
    const ids = filteredOrdersForBlitz
      .slice(0, 200)
      .map((o) => o.merchant_order_id)
      .filter(Boolean);
    await fetchBlitzForFilteredOrders(ids);
  }, [filteredOrdersForBlitz, fetchBlitzForFilteredOrders]);

  const handleSetReassignTarget = useCallback((driverId) => {
    setReassignTargetId(driverId);
    if (driverId) setActiveTab('map');
  }, []);

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    e.target.value = null;
    if (!file || !file.name.match(/\.(xlsx|xls)$/i)) { alert('Format file tidak didukung.'); return; }
    setIsUploading(true);
    setUploadProgress({ percentage: 0 });
    try {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (ev) => { try { const wb = XLSX.read(ev.target.result, { type: 'binary' }); resolve(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 })); } catch (err) { reject(err); } };
        reader.onerror = () => reject(new Error('Gagal membaca file'));
        reader.readAsBinaryString(file);
      });
      if (data.length < 2) throw new Error('File kosong');
      const headers = data[0].map((h) => h.toString().toLowerCase().trim());
      const transformed = data.slice(1).filter((row) => row.some((c) => c?.toString().trim())).map((row) => {
        const obj = {};
        headers.forEach((h, i) => { obj[h] = row[i] || ''; });
        return { user_id: obj.user_id?.toString() || '', driver_id: obj.driver_id?.toString() || '', driver_name: obj.driver_name?.toString() || '', driver_phone: obj.driver_phone?.toString() || '' };
      }).filter((o) => o.user_id && o.driver_id && o.driver_name);
      const res = await fetch(`${API_URL}/api/delivery/${selectedProject}/upload`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: transformed }) });
      const result = await res.json();
      if (result.success) { setUploadProgress({ percentage: 100 }); alert(`Berhasil upload ${result.count} driver`); await loadData(); setTimeout(() => setUploadProgress(null), 2000); }
      else throw new Error(result.message);
    } catch (err) { alert(`Upload gagal: ${err.message}`); setUploadProgress(null); }
    finally { setIsUploading(false); }
  };

  const handleDeleteAll = async () => {
    if (!window.confirm('Hapus semua data driver?')) return;
    try {
      const res = await fetch(`${API_URL}/api/delivery/${selectedProject}/all`, { method: 'DELETE' });
      const result = await res.json();
      if (result.success) { alert('Semua data dihapus'); await loadData(); }
    } catch { alert('Gagal menghapus'); }
  };

  const handleCloseStrategy = useCallback(() => {
    setStrategyList([]);
    setStrategyErrors([]);
    clearStrategyCache(selectedProject);
    clearFromSession(SELECTED_DRIVERS_CACHE_KEY(selectedProject));
    clearFromSession(PICKUP_MAP_CACHE_KEY(selectedProject));
    setActiveTab('map');
    setReassignTargetId(null);
    setFocusedDriverIdx(null);
    setLockedOrders(new Set());
    setSelectedOrders(new Set());
    setSelectedDrivers(new Set());
    setDriverPickupMap({});
    setMapStrategyKey((k) => k + 1);
  }, [selectedProject]);

  const renderAssignmentStatus = (status) => {
    const cfg = {
      unassigned: { bg: 'bg-gray-100', text: 'text-gray-600' },
      assigned: { bg: 'bg-yellow-100', text: 'text-yellow-700' },
      created: { bg: 'bg-blue-100', text: 'text-blue-700' },
      in_progress: { bg: 'bg-indigo-100', text: 'text-indigo-700' },
      completed: { bg: 'bg-green-100', text: 'text-green-700' },
      cancelled: { bg: 'bg-red-100', text: 'text-red-700' },
    }[status] || { bg: 'bg-gray-100', text: 'text-gray-500' };
    return <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.text}`}>{status || 'unassigned'}</span>;
  };

  const renderBatchStatus = (batchStatus) => {
    if (!batchStatus) return <span className="text-gray-300">—</span>;
    const statusMap = {
      in_assignment: { bg: 'bg-yellow-100', text: 'text-yellow-700' },
      assigned: { bg: 'bg-yellow-100', text: 'text-yellow-700' },
      in_progress: { bg: 'bg-blue-100', text: 'text-blue-700' },
      completed: { bg: 'bg-green-100', text: 'text-green-700' },
      cancelled: { bg: 'bg-red-100', text: 'text-red-700' },
      created: { bg: 'bg-gray-100', text: 'text-gray-600' },
    };
    const key = batchStatus.toLowerCase().replace(/\s+/g, '_');
    const cfg = statusMap[key] || { bg: 'bg-gray-100', text: 'text-gray-600' };
    const label = batchStatus.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.text}`}>{label}</span>;
  };

  const activePickupForFilter = useMemo(() => getEffectivePickupPoint(orderSenderFilter, orders), [orderSenderFilter, orders, getEffectivePickupPoint]);

  const pickupPointsCount = useMemo(() => {
    if (pickupPoints.length > 0) return pickupPoints.length;
    return uniqueSenders.length > 0 ? uniqueSenders.length : 0;
  }, [pickupPoints, uniqueSenders]);

  const filteredOrdersForSender = useMemo(() => {
    if (!orderSenderFilter) return orders;
    return orders.filter((o) => o.sender_name === orderSenderFilter);
  }, [orders, orderSenderFilter]);

  const filteredSelectedCount = useMemo(() =>
    [...selectedOrders].filter((id) => {
      const o = orders.find((x) => x._id === id);
      if (!o) return false;
      return !orderSenderFilter || o.sender_name === orderSenderFilter;
    }).length,
  [selectedOrders, orders, orderSenderFilter]);

  const effectiveSelectedCount = orderSenderFilter ? filteredSelectedCount : selectedOrders.size;
  const canGenerate = effectiveSelectedCount > 0 && readyDrivers.length > 0 && !isGenerating;

  const filteredReadyDriversCount = useMemo(() =>
    readyDrivers.filter((d) => {
      const pickup = driverPickupMap[d._id];
      if (!pickup?.hasCoords) return false;
      if (!orderSenderFilter) return true;
      return pickup.sender_name === orderSenderFilter || pickup.isFallback;
    }).length,
  [readyDrivers, driverPickupMap, orderSenderFilter]);

  useEffect(() => {
    if (!strategyList.length || !orderSenderFilter) return;
    const strategySenders = new Set(strategyList.flatMap((s) => s.route.map((o) => o.sender_name)));
    if (!strategySenders.has(orderSenderFilter)) {
      clearStrategyCache(selectedProject);
      setStrategyList([]);
      setStrategyErrors([]);
      setActiveTab('map');
    }
  }, [orderSenderFilter, strategyList, selectedProject]);

  const isStrategyReady = strategyList.length > 0 && validateCachedStrategy(strategyList);
  const isStrategyRefreshing = isFetchingStrategyBlitz || isFetchingDriverStatuses;

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-50 rounded-lg"><Truck className="w-6 h-6 text-blue-600" /></div>
            <div>
              <h1 className="text-xl font-bold text-gray-800">{getProjectTitle()} — Delivery Assignment</h1>
              <p className="text-gray-400 text-xs mt-0.5">Geo-Cluster + Sweep + 2-Opt Routing · Road-based · SLA-aware · Redistribusi Manual</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {canGenerate && (
              <button onClick={handleGenerateStrategy} disabled={isGenerating} className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-lg hover:from-blue-700 hover:to-indigo-700 font-medium shadow-sm disabled:opacity-60 text-sm">
                {isGenerating ? <><Loader2 size={15} className="animate-spin" />{stageLabel()}</> : <><Zap size={15} />Generate ({effectiveSelectedCount} orders, {readyDrivers.length} driver)</>}
              </button>
            )}
            <input type="file" accept=".xlsx,.xls" onChange={handleFileUpload} className="hidden" id={`fu-${selectedProject}`} />
            <label htmlFor={`fu-${selectedProject}`} className={`flex items-center gap-2 px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer text-sm ${isUploading ? 'opacity-50 cursor-not-allowed' : ''}`}>
              {isUploading ? <><Loader2 size={14} className="animate-spin" />Uploading…</> : <><Upload size={14} />Import Driver</>}
            </label>
            <button onClick={() => { loadData(); loadOrders(); loadPickupPoints(); }} disabled={isLoading} className="flex items-center gap-2 px-3 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm">
              {isLoading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}Refresh
            </button>
            <button onClick={handleDeleteAll} disabled={!assignments.length} className="flex items-center gap-2 px-3 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm disabled:opacity-40">
              <Trash2 size={14} />Delete All
            </button>
          </div>
        </div>
        {(selectedOrders.size > 0 || visibleSelectedDrivers.length > 0) && (
          <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded-lg flex items-center gap-3 text-sm flex-wrap">
            <div className="flex items-center gap-2 text-blue-700"><Package size={14} /><span><b>{selectedOrders.size}</b> orders</span></div>
            <div className="w-px h-4 bg-blue-300" />
            <div className="flex items-center gap-2 text-blue-700"><User size={14} /><span><b>{visibleSelectedDrivers.length}</b> driver dipilih</span></div>
            <div className="w-px h-4 bg-blue-300" />
            <div className="flex items-center gap-2 text-blue-700"><Warehouse size={14} /><span><b>{readyDrivers.length}</b> siap (pickup ✓)</span></div>
            {visibleSelectedDrivers.length > 0 && visibleSelectedDrivers.length > readyDrivers.length && (
              <span className="text-amber-600 text-xs flex items-center gap-1"><AlertCircle size={12} />{visibleSelectedDrivers.length - readyDrivers.length} driver belum pickup point</span>
            )}
          </div>
        )}
      </div>

      {showInvalidCard && <InvalidSenderCard invalidOrders={invalidSenderOrders} onDismiss={() => setShowInvalidCard(false)} />}

      {uploadProgress && (
        <div className="bg-white rounded-xl border border-blue-200 p-4">
          <div className="flex justify-between mb-2 text-sm"><span className="font-medium text-blue-800">Upload Progress</span><span className="text-blue-600">{Math.round(uploadProgress.percentage)}%</span></div>
          <div className="w-full bg-blue-100 rounded-full h-1.5"><div className="bg-blue-600 h-1.5 rounded-full transition-all" style={{ width: `${uploadProgress.percentage}%` }} /></div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Driver', value: statistics.totalDrivers, icon: <User size={18} className="text-blue-500" /> },
          { label: 'Pickup Points', value: pickupPointsCount, icon: <Warehouse size={18} className="text-green-500" /> },
          { label: 'Total Orders', value: filteredOrdersForSender.length, icon: <Package size={18} className="text-purple-500" />, filtered: !!orderSenderFilter },
          { label: 'Unassigned', value: filteredOrdersForSender.filter((o) => !o.assignment_status || o.assignment_status === 'unassigned').length, icon: <AlertCircle size={18} className="text-orange-500" />, filtered: !!orderSenderFilter },
        ].map((s, i) => (
          <div key={i} className={`bg-white rounded-xl border p-4 shadow-sm ${s.filtered ? 'border-blue-300 bg-blue-50/30' : 'border-gray-200'}`}>
            <div className="flex items-center justify-between"><div><p className="text-gray-400 text-xs flex items-center gap-1">{s.label}{s.filtered && <span className="w-1.5 h-1.5 rounded-full bg-blue-400 inline-block" title="Difilter per sender" />}</p><p className="text-2xl font-bold text-gray-800">{s.value}</p></div>{s.icon}</div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="flex border-b border-gray-200 overflow-x-auto">
          {[
            { id: 'orders', label: `Pilih Orders (${orderSenderFilter ? filteredSelectedCount : selectedOrders.size})`, icon: <Package size={15} /> },
            { id: 'driver', label: `Pilih Driver (${visibleSelectedDrivers.length}${readyDrivers.length > 0 ? ` · ${readyDrivers.length} siap` : ''})`, icon: <User size={15} /> },
            { id: 'map', label: 'Peta Drop Points', icon: <MapPin size={15} /> },
            ...(isStrategyReady ? [{ id: 'strategy', label: 'Hasil Strategy', icon: <Zap size={15} />, dot: true }] : [])
          ].map((tab) => (
            <button key={tab.id} onClick={() => handleTabChange(tab.id)} className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${activeTab === tab.id ? 'border-blue-600 text-blue-600 bg-blue-50/50' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`}>
              {tab.icon}{tab.label}{tab.dot && <span className="ml-0.5 w-1.5 h-1.5 bg-green-500 rounded-full" />}
            </button>
          ))}
        </div>

        <div className="p-4">
          {activeTab === 'map' && (
            <div>
              <div className="flex items-center gap-3 mb-3 flex-wrap">
                <div className="relative flex-1 min-w-60">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input type="text" value={mapOrderSearch} onChange={(e) => setMapOrderSearch(e.target.value)} placeholder="Cari order di peta…" className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  {mapOrderSearch && <button onClick={() => setMapOrderSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"><X size={13} /></button>}
                </div>
                {uniqueSenders.length > 0 && (
                  <div className="flex items-center gap-2">
                    <select value={orderSenderFilter} onChange={(e) => { setOrderSenderFilter(e.target.value); try { sessionStorage.setItem(`${selectedProject}_active_sender_filter`, e.target.value); } catch {} }} className="px-3 py-2 border border-blue-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white font-medium text-blue-800 max-w-56">
                      <option value="">Semua Sender</option>
                      {uniqueSenders.map((s) => <option key={s} value={s}>{s.length > 36 ? s.substring(0, 36) + '…' : s}</option>)}
                    </select>
                    <select value={orderStatusFilter} onChange={(e) => setOrderStatusFilter(e.target.value)} className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">
                      <option value="all">Semua Status</option>
                      <option value="unassigned">Unassigned</option>
                      <option value="assigned">Assigned</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                    </select>
                    <span className="flex items-center gap-1 text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded-full font-medium whitespace-nowrap"><span className="w-1.5 h-1.5 rounded-full bg-blue-500 inline-block" />{ordersForMap.length} order</span>
                  </div>
                )}
                <div className="flex items-center gap-2 flex-wrap ml-auto">
                  {isStrategyReady ? (
                    <>
                      <span className="text-sm text-gray-500 items-center gap-1.5 hidden sm:flex"><span className="inline-block w-2 h-2 bg-green-500 rounded-full" />Rute aktual dari pickup point masing-masing driver</span>
                      <div className="flex gap-1.5 flex-wrap">
                        {(strategyListForMap || strategyList).map((s, i) => (
                          <button key={i} onClick={() => handleDriverChipClick(i)} className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-full text-white font-medium transition-all hover:opacity-80 hover:scale-105 active:scale-95 shadow-sm" style={{ backgroundColor: s.color }}>
                            <MapPin size={10} />{s.driver.driver_name.split(' ')[0]} ({s.route.length})
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-gray-500">{ordersForMap.filter(hasCoords).length} dari {ordersForMap.length} order ditampilkan</p>
                  )}
                </div>
              </div>
              <MapView key={mapStrategyKey} orders={ordersForMap} strategyList={strategyListForMap} selectedOrders={selectedOrders} onOrderSelect={handleSelectOrder} onOrderDeselect={handleDeselectOrder} focusedDriverIdx={focusedDriverIdx} onFocusCleared={() => setFocusedDriverIdx(null)} onClearFocus={() => setFocusedDriverIdx(null)} reassignTarget={reassignTarget} onReassignOrder={handleReassignOrder} onRemoveOrderFromStrategy={handleRemoveOrderFromStrategy} searchHighlightIds={mapSearchHighlightIds} isRestoringDirections={isRestoringDirections} geocodeCacheRef={sharedGeocodeCacheRef} />
            </div>
          )}

          {activeTab === 'orders' && (
            <div>
              <div className="flex flex-wrap gap-2 mb-3 items-center">
                <div className="relative flex-1 min-w-48">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input type="text" value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} placeholder="Cari order ID, penerima, kota, sender, riders…" className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  {orderSearch && <button onClick={() => setOrderSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"><X size={13} /></button>}
                </div>
                <select value={orderStatusFilter} onChange={(e) => { setOrderStatusFilter(e.target.value); }} className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">
                  <option value="all">Semua Status</option>
                  <option value="unassigned">Unassigned</option>
                  <option value="assigned">Assigned</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                </select>
                <select value={orderSenderFilter} onChange={(e) => { setOrderSenderFilter(e.target.value); try { sessionStorage.setItem(`${selectedProject}_active_sender_filter`, e.target.value); } catch {} }} className="px-3 py-2 border border-blue-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white max-w-52 font-medium">
                  <option value="">Semua Sender</option>
                  {uniqueSenders.map((s) => <option key={s} value={s}>{s.length > 30 ? s.substring(0, 30) + '…' : s}</option>)}
                </select>
                <span className="text-xs text-gray-400">{filteredOrders.length} dari {orders.length}</span>
                {isFetchingLocalBlitz && <span className="text-xs text-purple-500 flex items-center gap-1"><Loader2 size={11} className="animate-spin" />Cek Blitz…</span>}
                <button onClick={handleRefreshBlitzOrdersTable} disabled={isFetchingLocalBlitz} className="text-xs px-2.5 py-1.5 bg-purple-50 text-purple-700 rounded-lg hover:bg-purple-100 font-medium flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"><RefreshCw size={11} />Refresh Status</button>
                <button onClick={handleSelectAllOrders} className="text-xs px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 font-medium">{filteredAllSelected ? 'Deselect All' : 'Select All'}</button>
              </div>
              <div className="overflow-x-auto border border-gray-200 rounded-lg" style={{ maxHeight: 360 }}>
                {isLoadingOrders
                  ? <div className="flex justify-center items-center h-40"><Loader2 className="w-6 h-6 text-blue-500 animate-spin" /></div>
                  : orders.length === 0
                    ? <div className="text-center py-10 text-gray-400"><Package className="w-10 h-10 mx-auto mb-2 opacity-30" /><p className="text-sm">Upload merchant orders terlebih dahulu</p></div>
                    : filteredOrders.length === 0
                      ? <div className="text-center py-10 text-gray-400"><Search className="w-10 h-10 mx-auto mb-2 opacity-30" /><p className="text-sm">Tidak ada order yang sesuai filter</p></div>
                      : (
                        <table className="min-w-full text-sm divide-y divide-gray-100">
                          <thead className="bg-gray-50 sticky top-0 z-10">
                            <tr>
                              <th className="px-3 py-2 text-left w-8"><button onClick={handleSelectAllOrders} className="text-blue-600">{filteredAllSelected ? <CheckSquare size={17} /> : <Square size={17} />}</button></th>
                              {ORDERS_TABLE_HEADERS.map((h) => <th key={h.field} className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase whitespace-nowrap">{h.label}</th>)}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100 bg-white">
                            {filteredOrders.map((order) => {
                              const blitzInfo = mergedBlitzData[order.merchant_order_id];
                              const isSelected = selectedOrders.has(order._id);
                              const isLocked = lockedOrders.has(order._id);
                              return (
                                <tr key={order._id} className={`transition-colors ${isLocked ? 'opacity-60 bg-slate-50' : isSelected ? 'bg-blue-50 cursor-pointer hover:bg-blue-100' : 'cursor-pointer hover:bg-gray-50'}`} onClick={() => { if (isLocked) return; isSelected ? handleDeselectOrder(order._id) : handleSelectOrder(order._id); }}>
                                  <td className="px-3 py-2">
                                    {isLocked
                                      ? <span title="Terkunci dalam strategy aktif" className="flex items-center justify-center text-slate-400"><Shield size={15} /></span>
                                      : <span className="text-blue-600">{isSelected ? <CheckSquare size={17} /> : <Square size={17} />}</span>
                                    }
                                  </td>
                                  <td className="px-3 py-2 font-medium text-gray-900 whitespace-nowrap">{order.merchant_order_id}</td>
                                  <td className="px-3 py-2 text-gray-600 whitespace-nowrap text-xs">{order.sender_name?.substring(0, 24) || '—'}</td>
                                  <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{order.consignee_name?.substring(0, 22)}</td>
                                  <td className="px-3 py-2 text-gray-500 whitespace-nowrap text-xs">{order.consignee_phone || '—'}</td>
                                  <td className="px-3 py-2 text-gray-500 whitespace-nowrap text-xs">{order.destination_city}</td>
                                  <td className="px-3 py-2 text-gray-400 whitespace-nowrap text-xs max-w-[140px] truncate">{order.destination_address}</td>
                                  <td className="px-3 py-2"><span className={`px-1.5 py-0.5 rounded-full text-xs ${order.payment_type === 'cod' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{order.payment_type?.toUpperCase()}</span></td>
                                  <td className="px-3 py-2 text-amber-600 font-medium whitespace-nowrap text-xs">{order.payment_type === 'cod' && order.cod_amount > 0 ? `Rp ${Number(order.cod_amount).toLocaleString('id-ID')}` : '—'}</td>
                                  <td className="px-3 py-2 text-gray-500 whitespace-nowrap text-xs">{order.weight ? `${order.weight} kg` : '—'}</td>
                                  <td className="px-3 py-2 text-gray-700 whitespace-nowrap text-xs">{order.riders || '—'}</td>
                                  <td className="px-3 py-2"><BlitzStatusBadge blitzInfo={blitzInfo} isLoading={isFetchingLocalBlitz && blitzInfo === undefined} /></td>
                                  <td className="px-3 py-2">
                                    {blitzInfo?.batch_id ? (
                                      <span className="px-1.5 py-0.5 rounded-full text-xs font-mono bg-purple-100 text-purple-700">#{blitzInfo.batch_id}</span>
                                    ) : <span className="text-gray-300">—</span>}
                                  </td>
                                  <td className="px-3 py-2">{renderBatchStatus(blitzInfo?.batch_status)}</td>
                                  <td className="px-3 py-2 whitespace-nowrap">
                                    {blitzInfo?.driver_name ? (<div><div className="text-gray-900 text-xs font-medium">{blitzInfo.driver_name}</div><div className="text-xs text-gray-500">{blitzInfo.driver_contact}</div></div>) : order.assigned_to_driver_name ? (<div><div className="text-gray-900 text-xs font-medium">{order.assigned_to_driver_name}</div><div className="text-xs text-gray-500">{order.assigned_to_driver_phone}</div></div>) : (<span className="text-gray-300 text-xs">—</span>)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
              </div>
            </div>
          )}

          {activeTab === 'driver' && (
            <div>
              <div className="flex gap-3 mb-3 flex-wrap items-center">
                <div className="relative flex-1 min-w-48">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input type="text" value={driverSearch} onChange={(e) => setDriverSearch(e.target.value)} placeholder="Cari driver…" className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <span className="text-sm text-gray-400">{filteredDrivers.length} driver</span>
                {orderSenderFilter && (
                  <span className="flex items-center gap-1 text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded-full font-medium whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500 inline-block" />
                    Pickup: {orderSenderFilter.length > 28 ? orderSenderFilter.substring(0, 28) + '…' : orderSenderFilter}
                  </span>
                )}
                {isLoadingPickupPoints && <span className="text-xs text-blue-500 flex items-center gap-1"><Loader2 size={12} className="animate-spin" />Memuat pickup points…</span>}
                {isFetchingDriverStatuses && <span className="text-xs text-green-500 flex items-center gap-1"><Loader2 size={12} className="animate-spin" />Cek status rider…</span>}
                <button onClick={() => fetchDriverStatusesWithNearby(assignments)} disabled={isFetchingDriverStatuses || !assignments.length} className="flex items-center gap-1.5 px-3 py-1.5 bg-green-50 text-green-700 rounded-lg text-xs font-medium hover:bg-green-100 disabled:opacity-50 disabled:cursor-not-allowed">
                  {isFetchingDriverStatuses ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />}Refresh Status
                </button>
              </div>

              {isStrategyReady && (
                <div className={`mb-3 p-3 rounded-lg border text-xs flex items-start gap-2 ${reassignTargetId ? 'bg-blue-50 border-blue-200 text-blue-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                  <ArrowLeftRight size={13} className="flex-shrink-0 mt-0.5" />
                  <div>
                    {reassignTargetId
                      ? <><b>Mode Pindah Aktif</b> — target: <span className="font-semibold">{assignments.find(a => a._id === reassignTargetId)?.driver_name}</span>. Buka tab <b>Peta Drop Points</b> lalu klik titik order.</>
                      : <><b>Pemindahan Order:</b> Klik tombol <b>"Set Tujuan"</b> di samping driver yang ingin menerima order.</>
                    }
                  </div>
                  {reassignTargetId && <button onClick={() => setReassignTargetId(null)} className="ml-auto flex-shrink-0 text-blue-500 hover:text-blue-700"><X size={13} /></button>}
                </div>
              )}

              {lockedDriverIds.size > 0 && (
                <div className="mb-3 p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs flex items-center gap-2 text-slate-600">
                  <Lock size={13} className="flex-shrink-0 text-slate-400" />
                  <span><b>{lockedDriverIds.size} driver</b> terkunci karena memiliki order dalam strategy aktif. Hapus order dari "Hasil Strategy" untuk membuka kunci.</span>
                </div>
              )}

              <div className="overflow-x-auto border border-gray-200 rounded-lg" style={{ maxHeight: 440 }}>
                {isLoading
                  ? <div className="flex justify-center items-center h-40"><Loader2 className="w-6 h-6 text-blue-500 animate-spin" /></div>
                  : filteredDrivers.length === 0
                    ? <div className="text-center py-10 text-gray-400"><FileSpreadsheet className="w-10 h-10 mx-auto mb-2 opacity-30" /><p className="text-sm">Upload file Excel driver terlebih dahulu</p></div>
                    : (
                      <table className="min-w-full text-sm divide-y divide-gray-100">
                        <thead className="bg-gray-50 sticky top-0 z-10">
                          <tr>
                            <th className="px-3 py-2 w-8" />
                            <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase whitespace-nowrap">driver_id</th>
                            <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase whitespace-nowrap">driver_name</th>
                            <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase whitespace-nowrap">driver_phone</th>
                            <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase whitespace-nowrap">driver_status</th>
                            {isStrategyReady && <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase whitespace-nowrap">reassign_order</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 bg-white">
                          {filteredDrivers.map((driver, dIdx) => {
                            const isSelected = selectedDrivers.has(driver._id);
                            const isReassignTarget = reassignTargetId === driver._id;
                            const isDriverLocked = lockedDriverIds.has(driver._id);
                            const color = DRIVER_COLORS[dIdx % DRIVER_COLORS.length];
                            const driverInStrategy = strategyList.find((s) => s.driver._id === driver._id);
                            const riderStatus = driverRiderStatuses[driver._id] || 'unknown';
                            const activeBatchId = driverActiveBatchIds[driver._id] || null;
                            const projectMatch = !orderSenderFilter || !driver.projects?.length || driver.projects.some((p) => p === orderSenderFilter);
                            return (
                              <tr key={driver._id} className={`transition-colors ${isReassignTarget ? 'bg-blue-50 ring-1 ring-inset ring-blue-300' : isDriverLocked ? 'bg-slate-50 opacity-70' : isSelected ? 'bg-indigo-50/60' : 'hover:bg-gray-50'}`}>
                                <td className="px-3 py-3 cursor-pointer" onClick={() => handleToggleDriver(driver._id)}>
                                  {isDriverLocked
                                    ? <span title="Driver terkunci dalam strategy aktif"><Lock size={16} className="text-slate-400" /></span>
                                    : isSelected
                                      ? <div className="w-5 h-5 rounded-full flex items-center justify-center" style={{ backgroundColor: color }}><div className="w-2 h-2 rounded-full bg-white" /></div>
                                      : <div className="w-5 h-5 rounded-full border-2 border-gray-300" />
                                  }
                                </td>
                                <td className="px-3 py-3 font-mono text-gray-600 text-xs whitespace-nowrap cursor-pointer" onClick={() => handleToggleDriver(driver._id)}>{driver.driver_id}</td>
                                <td className="px-3 py-3 cursor-pointer" onClick={() => handleToggleDriver(driver._id)}>
                                  <div className="flex items-center gap-2">
                                    <div className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: isDriverLocked ? '#F1F5F9' : isSelected ? color : '#EFF6FF' }}>
                                      {isDriverLocked
                                        ? <Lock size={13} color="#94A3B8" />
                                        : <User size={13} style={{ color: isSelected ? 'white' : '#2563EB' }} />
                                      }
                                    </div>
                                    <span className={`font-medium text-sm ${isDriverLocked ? 'text-slate-400' : isSelected ? 'text-indigo-900' : 'text-gray-800'}`}>{driver.driver_name}</span>
                                    {driverInStrategy && <span className="text-xs px-1.5 py-0.5 rounded bg-green-100 text-green-700">{driverInStrategy.route.length} orders</span>}
                                    {isDriverLocked && <span className="text-xs px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 flex items-center gap-0.5"><Lock size={9} />Terkunci</span>}
                                    {orderSenderFilter && projectMatch && driver.projects?.length > 0 && !isDriverLocked && <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 flex items-center gap-0.5"><MapPin size={9} />Match</span>}
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-gray-500 text-xs whitespace-nowrap cursor-pointer" onClick={() => handleToggleDriver(driver._id)}>{driver.driver_phone}</td>
                                <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                                  {isFetchingDriverStatuses ? <span className="flex items-center gap-1 text-xs text-gray-400"><Loader2 size={10} className="animate-spin" />…</span> : <RiderStatusDot status={riderStatus} activeBatchId={activeBatchId} />}
                                </td>
                                {isStrategyReady && (
                                  <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                                    {driverInStrategy ? (
                                      <button onClick={() => handleSetReassignTarget(isReassignTarget ? null : driver._id)} className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg font-medium transition-all whitespace-nowrap ${isReassignTarget ? 'bg-blue-600 text-white shadow-sm' : 'bg-gray-100 text-gray-600 hover:bg-blue-100 hover:text-blue-700'}`}>
                                        <ArrowLeftRight size={11} />{isReassignTarget ? '✓ Target Aktif' : 'Set Tujuan'}
                                      </button>
                                    ) : <span className="text-xs text-gray-300 italic">Tidak ada di strategy</span>}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
              </div>

              {selectedDriverList.length > 0 && (
                <div className="mt-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Ringkasan Driver Terpilih</p>
                  <div className="flex flex-wrap gap-2">
                    {selectedDriverList.filter((d) => !orderSenderFilter || !d.projects?.length || d.projects.some((p) => p === orderSenderFilter)).map((d, i) => {
                      const pickup = driverPickupMap[d._id];
                      const globalIdx = assignments.findIndex((a) => a._id === d._id);
                      const color = DRIVER_COLORS[globalIdx % DRIVER_COLORS.length];
                      return (
                        <div key={d._id} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs" style={{ borderColor: color + '60', backgroundColor: color + '10' }}>
                          <div className="w-4 h-4 rounded-full flex items-center justify-center" style={{ backgroundColor: color }}><span className="text-white font-bold" style={{ fontSize: 9 }}>{i + 1}</span></div>
                          <span className="font-semibold" style={{ color }}>{d.driver_name.split(' ')[0]}</span>
                          {pickup?.hasCoords ? (
                            <span className="text-green-600 flex items-center gap-0.5"><MapPin size={9} />{pickup.sender_name.length > 16 ? pickup.sender_name.substring(0, 16) + '…' : pickup.sender_name}{pickup.isFallback && <span className="text-amber-500 ml-0.5" title="Estimasi centroid">⚠</span>}</span>
                          ) : <span className="text-amber-500 flex items-center gap-0.5"><AlertCircle size={9} />belum dipilih</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'strategy' && isStrategyReady && (
            <StrategyResultList
              strategyList={strategyList}
              errors={strategyErrors}
              onClose={handleCloseStrategy}
              onFocusDriver={handleDriverChipClick}
              onReassignOrders={handleBulkReassignOrders}
              onRemoveOrderFromStrategy={handleRemoveOrderFromStrategy}
              onRemoveDriver={handleRemoveDriverFromStrategy}
              selectedProject={selectedProject}
              driverRiderStatuses={driverRiderStatuses}
              driverActiveBatchIds={driverActiveBatchIds}
              blitzData={mergedBlitzData}
              isFetchingBlitz={isFetchingStrategyBlitz}
              onRefreshBlitzOrders={fetchStrategyBlitzAndDriverStatuses}
              onRefreshDriverStatuses={fetchStrategyDriverStatuses}
              onAssignSuccess={fetchStrategyBlitzAndDriverStatuses}
              senderFilter={orderSenderFilter}
              selectedOrders={selectedOrders}
              onOrderSelect={handleSelectOrder}
              onOrderDeselect={handleDeselectOrder}
              reassignTargetId={reassignTargetId}
              onSetReassignTarget={handleSetReassignTarget}
            />
          )}
        </div>
      </div>
    </div>
  );
}