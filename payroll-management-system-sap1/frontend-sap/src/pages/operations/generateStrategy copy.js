/**
 * generateStrategy.js  —  Sector-Harmonic Routing Engine
 * ============================================================
 *
 * Filosofi utama:
 *   Manusia mengantar barang dengan cara maju ke satu arah,
 *   menyelesaikan semua titik di zona itu, baru pindah zona.
 *   Algoritma ini meniru pola tersebut:
 *
 *   1. SPATIAL ZONING     — bagi peta jadi sektor KOHESIF berdasarkan
 *                           sudut arah (bearing) dari depot, bukan hanya jarak.
 *                           Satu driver = satu sektor → tidak ada lagi driver
 *                           yang bolak-balik Utara-Selatan.
 *
 *   2. SECTOR ASSIGNMENT  — pasangkan driver ke zona dengan memprioritaskan
 *                           KESELARASAN ARAH (50%) baru jarak (25%).
 *
 *   3. PROGRESSIVE SWEEP  — dalam zona, urutan stop mengikuti pola membajak:
 *                           band jarak terdekat → band jauh, menyapu kiri-kanan
 *                           per band (boustrophedon). Hasil: rute harmonis,
 *                           tidak melompat-lompat.
 *
 *   4. ROAD VALIDATION    — semua estimasi diverifikasi via Google Directions
 *                           API dengan data traffic aktual (bukan garis lurus).
 *
 *   5. HARMONY REBALANCE  — pindah order HANYA antar zona berbatasan
 *                           (angular diff < 45°), menjaga keselarasan tetap
 *                           terjaga setelah rebalancing beban.
 *
 * ============================================================
 */

import { GOOGLE_MAPS_API_KEY, SLA_THRESHOLDS, DRIVER_COLORS } from './constants';

// ─── Constants ───────────────────────────────────────────────────────────────

const EARTH_R_KM            = 6371;
const AVG_SPEED_KMH         = 28;     // urban Jakarta/Bekasi realita
const STOP_MIN              = SLA_THRESHOLDS?.STOP_TIME_MINUTES ?? 5;
const MAX_ORDERS_PER_DRIVER = 25;
const ROAD_FACTOR           = 1.38;   // Haversine → estimasi jalan kota
const API_DELAY_MS          = 420;    // rate-limit Google Directions

// Bobot assignment: arah LEBIH penting dari beban
const HARMONY_WEIGHT = {
  direction : 0.50,
  distance  : 0.25,
  orders    : 0.15,
  cod       : 0.10,
};

// ─── Math Utilities ───────────────────────────────────────────────────────────

export const hasCoords = (o) =>
  o &&
  typeof o.dropoff_lat  === 'number' && !isNaN(o.dropoff_lat)  && o.dropoff_lat  !== 0 &&
  typeof o.dropoff_long === 'number' && !isNaN(o.dropoff_long) && o.dropoff_long !== 0;

const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;

export const haversineKm = (a, b) => {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const sa   = Math.sin(dLat / 2);
  const so   = Math.sin(dLon / 2);
  const c    = sa * sa + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * so * so;
  return EARTH_R_KM * 2 * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
};

/**
 * Bearing 0–360° dari titik a ke b.
 * 0 = Utara, 90 = Timur, 180 = Selatan, 270 = Barat.
 */
const bearingDeg = (a, b) => {
  const dLon = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const y    = Math.sin(dLon) * Math.cos(lat2);
  const x    = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
};

/** Selisih sudut terpendek antara dua arah (-180 s/d 180) */
const angleDiff = (a, b) => {
  const d = ((b - a) % 360 + 360) % 360;
  return d > 180 ? d - 360 : d;
};

export const getSlaStatus = (estimatedMinutes) => {
  const warn = SLA_THRESHOLDS?.WARNING_MINUTES  ?? 240;
  const crit = SLA_THRESHOLDS?.CRITICAL_MINUTES ?? 360;
  if (estimatedMinutes >= crit) return { level: 'critical', label: 'SLA Kritis',  color: '#DC2626' };
  if (estimatedMinutes >= warn) return { level: 'warning',  label: 'Risiko SLA', color: '#D97706' };
  return                               { level: 'ok',       label: 'SLA Aman',   color: '#16A34A' };
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Estimasi total km (Haversine × road factor) untuk satu rute */
const estimateKm = (origin, route) => {
  if (!route.length) return 0;
  let km   = 0;
  let prev = origin ?? { lat: route[0].dropoff_lat, lng: route[0].dropoff_long };
  route.forEach((o) => {
    km  += haversineKm(prev, { lat: o.dropoff_lat, lng: o.dropoff_long }) * ROAD_FACTOR;
    prev = { lat: o.dropoff_lat, lng: o.dropoff_long };
  });
  return km;
};

/** Bearing rata-rata sektor (circular mean) dari depot */
const sectorMeanBearing = (sectorOrders, depot) => {
  if (!sectorOrders.length || !depot) return 0;
  const bs  = sectorOrders.filter(hasCoords).map((o) =>
    bearingDeg(depot, { lat: o.dropoff_lat, lng: o.dropoff_long })
  );
  if (!bs.length) return 0;
  const sin = bs.reduce((s, b) => s + Math.sin(toRad(b)), 0) / bs.length;
  const cos = bs.reduce((s, b) => s + Math.cos(toRad(b)), 0) / bs.length;
  return (toDeg(Math.atan2(sin, cos)) + 360) % 360;
};

// ─── Geocoding ────────────────────────────────────────────────────────────────

const _geoCache = new Map();

const geocodeOne = async (address) => {
  if (!address) return null;
  const key = address.trim().toLowerCase();
  if (_geoCache.has(key)) return _geoCache.get(key);
  try {
    const url  = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${GOOGLE_MAPS_API_KEY}&region=id&language=id`;
    const data = await fetch(url).then((r) => r.json());
    if (data.status === 'OK' && data.results?.[0]) {
      const { lat, lng } = data.results[0].geometry.location;
      _geoCache.set(key, { lat, lng });
      return { lat, lng };
    }
  } catch {}
  _geoCache.set(key, null);
  return null;
};

export const enrichOrdersWithCoords = async (orders, onProgress) => {
  const need  = orders.filter((o) => !hasCoords(o));
  if (!need.length) return orders;

  const BATCH  = 6;
  const result = [...orders];

  for (let i = 0; i < need.length; i += BATCH) {
    const batch = need.slice(i, i + BATCH);
    await Promise.all(batch.map(async (o) => {
      const parts = [o.destination_address, o.destination_district, o.destination_city, o.destination_province, 'Indonesia'].filter(Boolean);
      const coord = await geocodeOne(parts.join(', '));
      if (coord) {
        const idx = result.findIndex((r) => r._id === o._id);
        if (idx !== -1) result[idx] = { ...result[idx], dropoff_lat: coord.lat, dropoff_long: coord.lng };
      }
    }));
    onProgress?.(Math.round(((i + batch.length) / need.length) * 100));
    if (i + BATCH < need.length) await sleep(120);
  }
  return result;
};

// ─── Google Directions API ────────────────────────────────────────────────────

export const fetchDirections = async (origin, stops) => {
  const valid = stops.filter(hasCoords);
  if (!valid.length || !origin) return null;

  const waitGoogle = () => new Promise((res) => {
    if (window.google?.maps?.DirectionsService) { res(); return; }
    let t = 0;
    const iv = setInterval(() => {
      t++;
      if (window.google?.maps?.DirectionsService || t > 60) { clearInterval(iv); res(); }
    }, 300);
  });

  await waitGoogle();
  if (!window.google?.maps?.DirectionsService) return null;

  const svc   = new window.google.maps.DirectionsService();
  const MAXWP = 23;

  // Potong jadi chunk maks 23 waypoint
  const chunks = [];
  let cur = origin;
  for (let i = 0; i < valid.length; i += MAXWP) {
    const sl = valid.slice(i, i + MAXWP);
    chunks.push({ org: cur, stops: sl });
    const last = sl[sl.length - 1];
    cur = { lat: last.dropoff_lat, lng: last.dropoff_long };
  }

  let totalDist = 0, totalDur = 0, firstResult = null;
  const allLegs = [];

  for (let ci = 0; ci < chunks.length; ci++) {
    const { org, stops: cStops } = chunks[ci];
    const wps  = cStops.slice(0, -1).map((o) => ({
      location : new window.google.maps.LatLng(o.dropoff_lat, o.dropoff_long),
      stopover : true,
    }));
    const dest = cStops[cStops.length - 1];

    try {
      const result = await new Promise((resolve, reject) => {
        svc.route({
          origin        : new window.google.maps.LatLng(org.lat, org.lng),
          destination   : new window.google.maps.LatLng(dest.dropoff_lat, dest.dropoff_long),
          waypoints     : wps,
          travelMode    : window.google.maps.TravelMode.DRIVING,
          drivingOptions: { departureTime: new Date(), trafficModel: window.google.maps.TrafficModel.BEST_GUESS },
          optimizeWaypoints: false,
        }, (res, status) => status === 'OK' ? resolve(res) : reject(new Error(status)));
      });

      if (ci === 0) firstResult = result;
      result.routes[0].legs.forEach((leg) => {
        totalDist += leg.distance.value;
        totalDur  += leg.duration_in_traffic?.value ?? leg.duration.value;
        allLegs.push(leg);
      });
    } catch {
      let prev = org;
      cStops.forEach((s) => {
        const d = haversineKm(prev, { lat: s.dropoff_lat, lng: s.dropoff_long });
        totalDist += d * 1000 * ROAD_FACTOR;
        totalDur  += (d * ROAD_FACTOR / AVG_SPEED_KMH) * 3600;
        prev = { lat: s.dropoff_lat, lng: s.dropoff_long };
      });
    }

    if (ci < chunks.length - 1) await sleep(API_DELAY_MS);
  }

  return { totalDistance: totalDist, totalDuration: totalDur, directionsResult: firstResult, legs: allLegs };
};

export const buildMapsUrl = (origin, stops) => {
  const v = stops.filter(hasCoords);
  if (!v.length || !origin) return null;
  const d   = v[v.length - 1];
  const wps = v.slice(0, -1).slice(0, 8).map((s) => `${s.dropoff_lat},${s.dropoff_long}`).join('|');
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${d.dropoff_lat},${d.dropoff_long}${wps ? `&waypoints=${wps}` : ''}&travelmode=driving`;
};

// ─── 1. SPATIAL ZONING — Sector-Harmonic Partition ───────────────────────────
//
//  Algoritma utama: bagi peta berdasarkan sudut dari depot.
//  Prinsip: setiap driver mendapat "irisan kue" dari depot,
//  bukan kumpulan titik acak yang tersebar.
//
//  Langkah:
//   a. Hitung bearing setiap order dari depot
//   b. Cari "gap alami" terbesar dalam distribusi bearing (alam sendiri yang
//      memisahkan sektor — tidak dipaksakan)
//   c. Potong di gap-gap tersebut → k sektor kohesif
//   d. Sesuaikan ukuran sektor jika tidak seimbang (bagi/gabung)

const zonalPartition = (orders, k, depot) => {
  const pts = orders.filter(hasCoords);
  if (!pts.length) return Array.from({ length: k }, () => []);
  if (pts.length <= k) return pts.map((o) => [o]);

  // Tanpa depot → fallback k-Means++
  if (!depot) return kMeansPlusPlus(pts, k);

  // a. Hitung bearing tiap order dari depot
  const polar = pts.map((o) => ({
    order   : o,
    bearing : bearingDeg(depot, { lat: o.dropoff_lat, lng: o.dropoff_long }),
    dist    : haversineKm(depot, { lat: o.dropoff_lat, lng: o.dropoff_long }),
  })).sort((a, b) => a.bearing - b.bearing);

  const bs = polar.map((p) => p.bearing);

  // b. Cari k-1 gap terbesar sebagai batas sektor alami
  const gaps = bs.map((b, i) => {
    const next = i === bs.length - 1 ? bs[0] + 360 : bs[i + 1];
    return { afterIdx: i, size: next - b };
  }).sort((a, b) => b.size - a.size);

  const splitAfter = gaps
    .slice(0, k - 1)
    .map((g) => g.afterIdx)
    .sort((a, b) => a - b);

  // c. Potong di gap → sektor
  const sectors = [];
  let start = 0;
  for (let si = 0; si < splitAfter.length; si++) {
    sectors.push(polar.slice(start, splitAfter[si] + 1).map((p) => p.order));
    start = splitAfter[si] + 1;
  }
  sectors.push(polar.slice(start).map((p) => p.order));

  const filled = sectors.filter((s) => s.length > 0);

  // d. Jika kurang sektor: bagi sektor terbesar berdasarkan jarak
  while (filled.length < k) {
    const li = filled.reduce((b, s, i) => s.length > filled[b].length ? i : b, 0);
    const big = filled[li];
    if (big.length <= 1) break;

    const withDist = big.map((o) => ({
      o, d: haversineKm(depot, { lat: o.dropoff_lat, lng: o.dropoff_long }),
    })).sort((a, b) => a.d - b.d);

    const half = Math.floor(big.length / 2);
    filled.splice(li, 1,
      withDist.slice(0, half).map((x) => x.o),
      withDist.slice(half).map((x) => x.o)
    );
  }

  // d2. Jika lebih sektor: gabung dua sektor dengan bearing centroid terdekat
  while (filled.length > k) {
    let minDiff = Infinity, ma = 0, mb = 1;
    for (let i = 0; i < filled.length; i++) {
      for (let j = i + 1; j < filled.length; j++) {
        const diff = Math.abs(angleDiff(
          sectorMeanBearing(filled[i], depot),
          sectorMeanBearing(filled[j], depot)
        ));
        if (diff < minDiff) { minDiff = diff; ma = i; mb = j; }
      }
    }
    const merged = [...filled[ma], ...filled[mb]];
    filled.splice(Math.max(ma, mb), 1);
    filled.splice(Math.min(ma, mb), 1, merged);
  }

  return filled;
};

// ─── k-Means++ (fallback tanpa depot) ────────────────────────────────────────

const kMeansPlusPlus = (pts, k, maxIter = 80) => {
  if (!pts.length) return Array.from({ length: k }, () => []);
  if (pts.length <= k) return pts.map((o) => [o]);

  const centroids = [{ lat: pts[0].dropoff_lat, lng: pts[0].dropoff_long }];
  for (let ci = 1; ci < k; ci++) {
    let sumD = 0;
    const dists = pts.map((p) => {
      const minD = Math.min(...centroids.map((c) =>
        haversineKm(c, { lat: p.dropoff_lat, lng: p.dropoff_long })
      ));
      sumD += minD * minD;
      return minD * minD;
    });
    let r = Math.random() * sumD, chosen = 0;
    for (let i = 0; i < dists.length; i++) { r -= dists[i]; if (r <= 0) { chosen = i; break; } }
    centroids.push({ lat: pts[chosen].dropoff_lat, lng: pts[chosen].dropoff_long });
  }

  let asgn = new Array(pts.length).fill(0);
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;
    for (let i = 0; i < pts.length; i++) {
      let best = 0, bestD = Infinity;
      for (let ci = 0; ci < k; ci++) {
        const d = haversineKm(centroids[ci], { lat: pts[i].dropoff_lat, lng: pts[i].dropoff_long });
        if (d < bestD) { best = ci; bestD = d; }
      }
      if (asgn[i] !== best) { asgn[i] = best; changed = true; }
    }
    if (!changed) break;
    for (let ci = 0; ci < k; ci++) {
      const cl = pts.filter((_, i) => asgn[i] === ci);
      if (!cl.length) continue;
      centroids[ci] = {
        lat: cl.reduce((s, p) => s + p.dropoff_lat, 0) / cl.length,
        lng: cl.reduce((s, p) => s + p.dropoff_long, 0) / cl.length,
      };
    }
  }

  const clusters = Array.from({ length: k }, () => []);
  pts.forEach((p, i) => clusters[asgn[i]].push(p));
  let empty = clusters.findIndex((c) => !c.length);
  while (empty !== -1) {
    const large = clusters.reduce((b, c, i) => c.length > clusters[b].length ? i : b, 0);
    if (clusters[large].length <= 1) break;
    clusters[empty].push(clusters[large].pop());
    empty = clusters.findIndex((c) => !c.length);
  }
  return clusters;
};

export const kMeansCluster = kMeansPlusPlus; // compat export

// ─── 2. PROGRESSIVE SWEEP Sequencing ─────────────────────────────────────────
//
//  Mengurutkan stop dalam zona mengikuti pola MEMBAJAK SAWAH (boustrophedon):
//
//    DEPOT → [band 1: kiri→kanan] → [band 2: kanan→kiri] → [band 3: kiri→kanan]
//
//  "Band" = kelompok order berdasarkan jarak dari depot (dekat → jauh).
//  Dalam tiap band, urutan berdasarkan bearing (menyapu horizontal).
//  Arah bergantian tiap band agar transisi antar band tidak ada lompatan.
//
//  Hasil: driver bergerak maju ke satu arah umum, tidak lompat-lompat.

const progressiveSweep = (origin, orders) => {
  const valid = orders.filter(hasCoords);
  if (!valid.length) return orders;
  if (!origin || (origin.lat === 0 && origin.lng === 0)) {
    return nearestNeighbour(origin ?? { lat: valid[0].dropoff_lat, lng: valid[0].dropoff_long }, valid);
  }

  // Hitung polar coords
  const polar = valid.map((o) => ({
    order   : o,
    dist    : haversineKm(origin, { lat: o.dropoff_lat, lng: o.dropoff_long }),
    bearing : bearingDeg(origin, { lat: o.dropoff_lat, lng: o.dropoff_long }),
  }));

  // Jumlah band = √n, minimal 2, maksimal 5
  const nBands  = Math.min(5, Math.max(2, Math.round(Math.sqrt(valid.length))));
  const maxDist = Math.max(...polar.map((p) => p.dist));
  const bSize   = maxDist / nBands;

  const bands = Array.from({ length: nBands }, () => []);
  polar.forEach((p) => {
    const bi = Math.min(Math.floor(p.dist / bSize), nBands - 1);
    bands[bi].push(p);
  });

  const ordered = [];
  let ltr = true; // kiri ke kanan

  bands.forEach((band) => {
    if (!band.length) return;
    const sorted = [...band].sort((a, b) => ltr ? a.bearing - b.bearing : b.bearing - a.bearing);
    ordered.push(...sorted.map((p) => p.order));
    ltr = !ltr;
  });

  // Post-process: 2-Opt hilangkan crossing yang tersisa
  return twoOpt(ordered, origin);
};

// ─── 3. Route Local Search ────────────────────────────────────────────────────

const nearestNeighbour = (origin, orders) => {
  const unvisited = [...orders];
  const route     = [];
  let   current   = { lat: origin.lat, lng: origin.lng };
  while (unvisited.length) {
    let nearIdx = 0, nearD = Infinity;
    unvisited.forEach((o, i) => {
      const d = haversineKm(current, { lat: o.dropoff_lat, lng: o.dropoff_long });
      if (d < nearD) { nearD = d; nearIdx = i; }
    });
    const chosen = unvisited.splice(nearIdx, 1)[0];
    route.push(chosen);
    current = { lat: chosen.dropoff_lat, lng: chosen.dropoff_long };
  }
  return route;
};

const twoOpt = (route, origin) => {
  if (route.length <= 2) return route;
  let best = [...route], improved = true;

  const cost = (r) => {
    let d = origin ? haversineKm(origin, { lat: r[0].dropoff_lat, lng: r[0].dropoff_long }) : 0;
    for (let i = 0; i < r.length - 1; i++) {
      d += haversineKm(
        { lat: r[i].dropoff_lat,   lng: r[i].dropoff_long },
        { lat: r[i+1].dropoff_lat, lng: r[i+1].dropoff_long }
      );
    }
    return d;
  };

  while (improved) {
    improved = false;
    const base = cost(best);
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 2; j < best.length; j++) {
        const cand = [
          ...best.slice(0, i + 1),
          ...best.slice(i + 1, j + 1).reverse(),
          ...best.slice(j + 1),
        ];
        if (cost(cand) < base - 1e-6) { best = cand; improved = true; }
      }
    }
  }
  return best;
};

const orOpt = (route, origin) => {
  if (route.length <= 2) return route;
  let best = [...route], improved = true;

  const d2  = (a, b) => haversineKm({ lat: a.dropoff_lat, lng: a.dropoff_long }, { lat: b.dropoff_lat, lng: b.dropoff_long });
  const dO  = (o)    => origin ? haversineKm(origin, { lat: o.dropoff_lat, lng: o.dropoff_long }) : 0;
  const tot = (r)    => { let c = dO(r[0]); for (let i = 0; i < r.length - 1; i++) c += d2(r[i], r[i + 1]); return c; };

  while (improved) {
    improved = false;
    for (let i = 0; i < best.length; i++) {
      const node    = best[i];
      const without = [...best.slice(0, i), ...best.slice(i + 1)];
      let bestCost  = tot(best), bestJ = i;
      for (let j = 0; j <= without.length; j++) {
        const c = tot([...without.slice(0, j), node, ...without.slice(j)]);
        if (c < bestCost - 1e-6) { bestCost = c; bestJ = j; }
      }
      if (bestJ !== i) {
        best = [...without.slice(0, bestJ), node, ...without.slice(bestJ)];
        improved = true;
        break;
      }
    }
  }
  return best;
};

/** Pipeline lengkap: Progressive Sweep → 2-Opt → Or-Opt */
const routeOptimise = (origin, orders) => {
  if (!orders.length) return [];
  let route = progressiveSweep(origin, orders);
  route     = orOpt(route, origin);
  return route;
};

export const buildOptimalRoute    = routeOptimise;
export const buildReassignedRoute = (orders, origin) =>
  origin ? routeOptimise(origin, orders) : nearestNeighbour({ lat: 0, lng: 0 }, orders);

// ─── 4. Driver–Zona Assignment ────────────────────────────────────────────────
//
//  Pasangkan driver ke zona dengan cost matrix:
//    cost(driver_i, zone_j) = 0.50 * alignment_cost + 0.25 * distance_cost
//
//  alignment_cost = seberapa "selaras" arah driver ke centroid zona
//  distance_cost  = seberapa jauh depot driver dari centroid zona

const assignZonesToDrivers = (zones, drivers, driverOrigins, depot) => {
  const k = Math.min(drivers.length, zones.length);

  const costMatrix = Array.from({ length: k }, (_, di) => {
    const origin = driverOrigins[di];
    return zones.slice(0, k).map((zone) => {
      const centroid = {
        lat: zone.reduce((s, o) => s + o.dropoff_lat, 0) / zone.length,
        lng: zone.reduce((s, o) => s + o.dropoff_long, 0) / zone.length,
      };

      const distCost = origin ? haversineKm(origin, centroid) : 99;

      const alignCost = (depot && origin)
        ? Math.abs(angleDiff(
            bearingDeg(depot, origin),
            sectorMeanBearing(zone, depot)
          )) / 180
        : 0;

      return HARMONY_WEIGHT.direction * alignCost * 10 + HARMONY_WEIGHT.distance * distCost;
    });
  });

  // Greedy Hungarian: tiap driver ambil zona minimum cost yang belum terpakai
  const assigned  = new Array(k).fill(-1);
  const usedZones = new Set();

  for (let di = 0; di < k; di++) {
    let best = -1, bestCost = Infinity;
    costMatrix[di].forEach((cost, zi) => {
      if (!usedZones.has(zi) && cost < bestCost) { bestCost = cost; best = zi; }
    });
    if (best !== -1) { assigned[di] = best; usedZones.add(best); }
  }

  const result = assigned.map((zi) => zi !== -1 ? zones[zi] : []);

  // Zona tidak terassign → merge ke driver terdekat secara spasial
  zones.forEach((zone, zi) => {
    if (usedZones.has(zi)) return;
    let bestDi = 0, bestCost = Infinity;
    result.forEach((driverZone, di) => {
      if (!driverZone.length) return;
      const dc = { lat: driverZone.reduce((s, o) => s + o.dropoff_lat, 0) / driverZone.length, lng: driverZone.reduce((s, o) => s + o.dropoff_long, 0) / driverZone.length };
      const zc = { lat: zone.reduce((s, o) => s + o.dropoff_lat, 0) / zone.length, lng: zone.reduce((s, o) => s + o.dropoff_long, 0) / zone.length };
      const d  = haversineKm(dc, zc);
      if (d < bestCost) { bestCost = d; bestDi = di; }
    });
    result[bestDi] = [...result[bestDi], ...zone];
  });

  return result;
};

// ─── 5. HARMONY REBALANCE — perbatasan zona saja ─────────────────────────────
//
//  Rebalancing normal memindah order sembarangan → merusak keselarasan.
//  Harmony rebalance hanya memindah order yang ada di PERBATASAN dua zona
//  (angular diff dari batas sektor < 45°) sehingga keselarasan tetap terjaga.

const harmonyRebalance = (strategies, depot) => {
  if (strategies.length <= 1) return strategies;

  const current  = strategies.map((s) => ({ ...s, route: [...s.route] }));
  const MAX_PASS = 20;
  const THRESH   = 0.18; // 18% imbalance boleh

  const updateEst = (s) => {
    const km  = estimateKm(s.originCoords, s.route);
    const min = Math.round((km / AVG_SPEED_KMH) * 60 + s.route.length * STOP_MIN);
    return {
      ...s,
      totalDistance: km.toFixed(1),
      estimatedTime: min,
      totalCOD     : s.route.reduce((sum, o) => sum + (o.payment_type === 'cod' ? Number(o.cod_amount) || 0 : 0), 0),
      slaStatus    : getSlaStatus(min),
      etaFinish    : new Date(Date.now() + min * 60_000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    };
  };

  for (let pass = 0; pass < MAX_PASS; pass++) {
    const scores = current.map((s) => estimateKm(s.originCoords, s.route) / AVG_SPEED_KMH * 60 + s.route.length * STOP_MIN);
    const maxS   = Math.max(...scores);
    const minS   = Math.min(...scores);
    if (maxS <= 0 || (maxS - minS) / maxS < THRESH) break;

    const maxIdx = scores.indexOf(maxS);
    const minIdx = scores.indexOf(minS);

    const minBearing = depot ? sectorMeanBearing(current[minIdx].route, depot) : 0;

    // Cari order di tepi zona maxIdx yang paling dekat ke zona minIdx
    const candidates = current[maxIdx].route
      .filter(hasCoords)
      .map((o) => ({
        o,
        angDiff: depot
          ? Math.abs(angleDiff(bearingDeg(depot, { lat: o.dropoff_lat, lng: o.dropoff_long }), minBearing))
          : haversineKm(
              {
                lat: current[minIdx].route.reduce((s, r) => s + r.dropoff_lat, 0) / Math.max(current[minIdx].route.length, 1),
                lng: current[minIdx].route.reduce((s, r) => s + r.dropoff_long, 0) / Math.max(current[minIdx].route.length, 1),
              },
              { lat: o.dropoff_lat, lng: o.dropoff_long }
            ) * 10,
      }))
      .sort((a, b) => a.angDiff - b.angDiff);

    // Hanya pindah jika benar-benar di perbatasan (< 45°)
    const border = candidates.find((c) => c.angDiff < 45);
    if (!border) break;

    current[maxIdx].route = current[maxIdx].route.filter((o) => o._id !== border.o._id);
    current[minIdx].route = [...current[minIdx].route, border.o];

    // Re-sequence kedua driver
    if (current[maxIdx].originCoords) current[maxIdx].route = routeOptimise(current[maxIdx].originCoords, current[maxIdx].route);
    if (current[minIdx].originCoords) current[minIdx].route = routeOptimise(current[minIdx].originCoords, current[minIdx].route);

    current[maxIdx] = updateEst(current[maxIdx]);
    current[minIdx] = updateEst(current[minIdx]);
  }

  return current;
};

// ─── Main: generateDeliveryStrategy ──────────────────────────────────────────

export const generateDeliveryStrategy = async (
  selectedOrderIds,
  allOrders,
  drivers,
  driverPickupMap,
  _allDrivers,
  setGenStage
) => {
  const progress = (stage, pct) => setGenStage?.({ stage, pct });

  // ── 1. Kumpulkan order terpilih ───────────────────────────────────────────
  progress('geocoding', 0);
  const orderMap  = new Map(allOrders.map((o) => [o._id, o]));
  const rawOrders = [...selectedOrderIds].map((id) => orderMap.get(id)).filter(Boolean);
  if (!rawOrders.length) return [];

  // ── 2. Geocode ─────────────────────────────────────────────────────────────
  const enriched  = await enrichOrdersWithCoords(rawOrders, (pct) => progress('geocoding', pct));
  const geoOrders = enriched.filter(hasCoords);
  if (!geoOrders.length) return [];
  progress('geocoding', 100);

  // ── 3. Depot bersama (rata-rata pickup point) ─────────────────────────────
  const k = drivers.length;
  const driverOrigins = drivers.map((d) => {
    const pp = driverPickupMap[d._id];
    return pp?.hasCoords ? { lat: pp.coords.lat, lng: pp.coords.lng } : null;
  });

  const validOrigins = driverOrigins.filter(Boolean);
  const depot = validOrigins.length
    ? { lat: validOrigins.reduce((s, o) => s + o.lat, 0) / validOrigins.length,
        lng: validOrigins.reduce((s, o) => s + o.lng, 0) / validOrigins.length }
    : null;

  // ── 4. Sector-Harmonic Zonal Partition ───────────────────────────────────
  progress('clustering', 0);
  const zones    = zonalPartition(geoOrders, k, depot);
  const nonEmpty = zones.filter((z) => z.length > 0);
  if (!nonEmpty.length) return [];
  progress('clustering', 100);

  // ── 5. Assign zona ke driver ──────────────────────────────────────────────
  progress('assigning', 0);
  const assignedZones = assignZonesToDrivers(nonEmpty, drivers, driverOrigins, depot);
  progress('assigning', 100);

  // ── 6. Progressive Sweep sequencing ──────────────────────────────────────
  progress('routing', 0);
  const assignments = assignedZones.map((zone, di) => {
    if (!zone?.length) return { driver: drivers[di], route: [], origin: driverOrigins[di] };
    const origin = driverOrigins[di] ?? { lat: zone[0].dropoff_lat, lng: zone[0].dropoff_long };
    return { driver: drivers[di], route: routeOptimise(origin, zone), origin };
  }).filter((a) => a.route.length > 0);
  progress('routing', 80);

  // ── 7. Preliminary metrics ────────────────────────────────────────────────
  let strategies = assignments.map((a, di) => {
    const pp       = driverPickupMap[a.driver._id];
    const km       = estimateKm(a.origin, a.route);
    const stopMin  = a.route.length * STOP_MIN;
    const estMin   = Math.round((km / AVG_SPEED_KMH) * 60 + stopMin);
    const totalCOD = a.route.reduce((s, o) => s + (o.payment_type === 'cod' ? Number(o.cod_amount) || 0 : 0), 0);

    return {
      driver          : a.driver,
      route           : a.route,
      originCoords    : a.origin,
      pickupPoint     : pp,
      totalDistance   : km.toFixed(1),
      estimatedTime   : estMin,
      totalCOD,
      slaStatus       : getSlaStatus(estMin),
      etaFinish       : new Date(Date.now() + estMin * 60_000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      color           : DRIVER_COLORS[di % DRIVER_COLORS.length],
      isRoadBased     : false,
      insight         : {
        method: 'SectorHarmonic + ProgressiveSweep + 2Opt + OrOpt',
        stage : 'local_search',
      },
      directionsResult: null,
      mapsUrl         : buildMapsUrl(a.origin, a.route),
    };
  });
  progress('routing', 100);

  // ── 8. Harmony Rebalance ──────────────────────────────────────────────────
  progress('balancing', 0);
  strategies = harmonyRebalance(strategies, depot);
  strategies = strategies.map((s) => ({ ...s, mapsUrl: buildMapsUrl(s.originCoords, s.route) }));
  progress('balancing', 100);

  // ── 9. Road Directions via Google ─────────────────────────────────────────
  progress('directions', 0);
  for (let i = 0; i < strategies.length; i++) {
    const s = strategies[i];
    if (!s.route.length || !s.originCoords) {
      progress('directions', Math.round(((i + 1) / strategies.length) * 100));
      continue;
    }
    try {
      const road = await fetchDirections(s.originCoords, s.route);
      if (road) {
        const stopSec  = s.route.length * STOP_MIN * 60;
        const totalSec = road.totalDuration + stopSec;
        const estMin   = Math.round(totalSec / 60);
        strategies[i]  = {
          ...s,
          totalDistance   : (road.totalDistance / 1000).toFixed(1),
          estimatedTime   : estMin,
          slaStatus       : getSlaStatus(estMin),
          etaFinish       : new Date(Date.now() + totalSec * 1000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
          directionsResult: road.directionsResult,
          isRoadBased     : true,
          insight         : { ...s.insight, stage: 'road_verified' },
          mapsUrl         : buildMapsUrl(s.originCoords, s.route),
        };
      }
    } catch {}
    progress('directions', Math.round(((i + 1) / strategies.length) * 100));
    if (i < strategies.length - 1) await sleep(API_DELAY_MS);
  }

  // ── 10. SLA Final Check ───────────────────────────────────────────────────
  const CRIT = SLA_THRESHOLDS?.CRITICAL_MINUTES ?? 360;
  strategies.forEach((s, si) => {
    if (s.estimatedTime < CRIT) return;
    const target = strategies
      .map((t, ti) => ({ ti, t }))
      .filter(({ ti, t }) => ti !== si && t.route.length < MAX_ORDERS_PER_DRIVER && t.estimatedTime < CRIT - 30)
      .sort((a, b) => a.t.estimatedTime - b.t.estimatedTime)[0];
    if (!target) return;
    const moved = strategies[si].route.pop();
    if (!moved) return;
    strategies[target.ti].route.push(moved);
    if (strategies[target.ti].originCoords) {
      strategies[target.ti].route = routeOptimise(strategies[target.ti].originCoords, strategies[target.ti].route);
    }
  });

  progress('done', 100);
  return strategies.filter((s) => s.route.length > 0);
};