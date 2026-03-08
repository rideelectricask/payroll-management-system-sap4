import { ASSIGNABLE_BLITZ_STATUSES } from './constants';

const ASSIGN_TIMEOUT_MS = 180000; // 3 menit — automation + batch flow bisa sampai 2+ menit

const fetchWithTimeout = (url, options, timeout = ASSIGN_TIMEOUT_MS) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
};

export const isBlitzStatusAssignable = (merchantOrderId, blitzData) => {
  const d = blitzData[merchantOrderId];
  if (!d || !d.exists) return true;
  return ASSIGNABLE_BLITZ_STATUSES.includes(d.order_status?.toLowerCase());
};

export const validateInvoiceStatuses = (route, blitzData) => {
  const invalidOrders = route.filter((o) => !isBlitzStatusAssignable(o.merchant_order_id, blitzData));
  if (!invalidOrders.length) return { valid: true };
  const names = invalidOrders
    .map((o) => `${o.merchant_order_id} (${blitzData[o.merchant_order_id]?.order_status || 'unknown'})`)
    .join(', ');
  return { valid: false, message: `Invoice berikut tidak dapat di-assign:\n${names}` };
};

export const checkRiderCondition = (riderStatus) => {
  if (riderStatus === 'offline') return { canDirectAssign: false, modalType: 'offline' };
  if (riderStatus === 'online') return { canDirectAssign: false, modalType: 'outside_pickup' };
  return { canDirectAssign: true, modalType: null };
};

export const buildAssignPayload = (strategy, selectedProject, validationMap, batchOnly) => {
  const senderNames = [...new Set(strategy.route.map((o) => o.sender_name).filter(Boolean))];
  const groupedBySender = {};
  strategy.route.forEach((o) => {
    const sn = o.sender_name || senderNames[0];
    if (!groupedBySender[sn]) groupedBySender[sn] = [];
    groupedBySender[sn].push(o._id);
  });
  return {
    senderNames,
    groupedBySender,
    driverId: strategy.driver.driver_id,
    driverName: strategy.driver.driver_name,
    driverPhone: strategy.driver.driver_phone,
    project: selectedProject,
    batchOnly,
    validationMap,
  };
};

export const executeAssign = async (strategy, selectedProject, validationMap, batchOnly, API_URL) => {
  const payload = buildAssignPayload(strategy, selectedProject, validationMap, batchOnly);
  const entries = Object.entries(payload.groupedBySender);

  const results = await Promise.allSettled(
    entries.map(async ([senderName, senderOrderIds]) => {
      const validationData = payload.validationMap[senderName];
      if (!validationData) throw new Error(`${senderName}: validation data tidak ditemukan`);

      const res = await fetchWithTimeout(
        `${API_URL}/api/merchant-orders/${selectedProject}/assign-with-blitz-admin`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderIds: senderOrderIds,
            driverId: payload.driverId,
            driverName: payload.driverName,
            driverPhone: payload.driverPhone,
            activeBatchId: null,
            validationData,
            batchOnly,
          }),
        },
        ASSIGN_TIMEOUT_MS
      );

      const result = await res.json();
      if (!result.success) throw new Error(`${senderName}: ${result.message || result.error}`);
      return senderOrderIds.length;
    })
  );

  let totalSuccess = 0;
  let totalFail = 0;
  const failMessages = [];

  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      totalSuccess += r.value;
    } else {
      totalFail += entries[i][1].length;
      const msg =
        r.reason?.name === 'AbortError'
          ? `${entries[i][0]}: Timeout (${ASSIGN_TIMEOUT_MS / 1000}s)`
          : r.reason?.message || `${entries[i][0]}: Error`;
      failMessages.push(msg);
    }
  });

  return { totalSuccess, totalFail, failMessages };
};