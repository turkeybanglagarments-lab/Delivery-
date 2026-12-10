import { DeliveryOrder } from './types';
import { TbgDatabase } from './sample-seed';

export function buildPerformanceSeries(
  orders: DeliveryOrder[],
  range: string
): Array<{ label: string; delivered: number; failed: number }> {
  const now = new Date();

  if (range === 'today') {
    const slots = [
      { label: '09:00', startH: 0, endH: 10 },
      { label: '11:00', startH: 10, endH: 12 },
      { label: '13:00', startH: 12, endH: 14 },
      { label: '15:00', startH: 14, endH: 16 },
      { label: '17:00', startH: 16, endH: 24 },
    ];
    const todayKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);

    return slots.map((slot) => {
      let delivered = 0;
      let failed = 0;
      for (const o of orders) {
        const d = new Date(o.updatedAt || o.createdAt);
        if (Number.isNaN(d.getTime())) continue;
        const dayKey = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Dhaka',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(d);
        if (dayKey !== todayKey) continue;
        const hourStr = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Dhaka',
          hour: '2-digit',
          hour12: false,
        }).format(d);
        const h = Number(hourStr);
        if (h >= slot.startH && h < slot.endH) {
          if (o.status === 'Delivered' || o.status === 'Partial Delivery') delivered += 1;
          else if (o.status === 'Delivery Failed' || o.status === 'Cancelled') failed += 1;
        }
      }
      return { label: slot.label, delivered, failed };
    });
  }

  if (range === '30d') {
    const weeks = [
      { label: 'Wk 1', minDays: 21, maxDays: 30 },
      { label: 'Wk 2', minDays: 14, maxDays: 21 },
      { label: 'Wk 3', minDays: 7, maxDays: 14 },
      { label: 'Wk 4', minDays: 0, maxDays: 7 },
    ];
    return weeks.map((w) => {
      let delivered = 0;
      let failed = 0;
      for (const o of orders) {
        const d = new Date(o.updatedAt || o.createdAt);
        if (Number.isNaN(d.getTime())) continue;
        const ageDays = (now.getTime() - d.getTime()) / (24 * 3600 * 1000);
        if (ageDays >= w.minDays && ageDays < w.maxDays) {
          if (o.status === 'Delivered' || o.status === 'Partial Delivery') delivered += 1;
          else if (o.status === 'Delivery Failed' || o.status === 'Cancelled') failed += 1;
        }
      }
      return { label: w.label, delivered, failed };
    });
  }

  // Default 7d: last 6 days ending today in Asia/Dhaka
  const days: Array<{ key: string; label: string }> = [];
  for (let i = 5; i >= 0; i -= 1) {
    const dt = new Date(now.getTime() - i * 24 * 3600 * 1000);
    const key = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dt);
    const label = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Dhaka',
      weekday: 'short',
    }).format(dt);
    days.push({ key, label });
  }

  return days.map((day) => {
    let delivered = 0;
    let failed = 0;
    for (const o of orders) {
      const d = new Date(o.updatedAt || o.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const dayKey = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
      if (dayKey === day.key) {
        if (o.status === 'Delivered' || o.status === 'Partial Delivery') delivered += 1;
        else if (o.status === 'Delivery Failed' || o.status === 'Cancelled') failed += 1;
      }
    }
    return { label: day.label, delivered, failed };
  });
}

export function computeReportsPayload(
  db: TbgDatabase,
  range: string,
  branchId: string
) {
  let orders = db.orders;
  if (branchId !== 'all') {
    orders = orders.filter((o) => o.branchId === branchId);
  }

  const deliveredCount = orders.filter(
    (o) => o.status === 'Delivered' || o.status === 'Partial Delivery'
  ).length;
  const failedCount = orders.filter(
    (o) => o.status === 'Delivery Failed' || o.status === 'Cancelled'
  ).length;

  const branchObj = branchId !== 'all' ? db.branches.find((b) => b.id === branchId) : null;
  const scopedCod = branchObj
    ? db.codCollections.filter((c) => c.branchName === branchObj.name)
    : db.codCollections;
  const codTotal = scopedCod.reduce((sum, c) => sum + c.collectedAmount, 0);

  const courierMap = new Map<string, number>();
  for (const o of orders) {
    const label = o.courierName.includes('Own Rider') ? 'Own Fleet' : o.courierName;
    courierMap.set(label, (courierMap.get(label) || 0) + 1);
  }

  const totalForPct = Math.max(1, orders.length);
  const courierBreakdown = Array.from(courierMap.entries()).map(([name, count]) => ({
    name,
    count,
    percentage: Math.round((count / totalForPct) * 100),
  }));

  const performanceSeries = buildPerformanceSeries(orders, range);

  return {
    range,
    sampleDataMode: false,
    summary: {
      totalOrders: orders.length,
      deliveredCount,
      failedCount,
      codTotal,
    },
    courierBreakdown,
    performanceSeries,
    riderPerformance: db.riders.map((r) => ({
      name: r.name,
      branch: r.branchName,
      delivered: r.totalDelivered,
      codToday: r.codCollectedToday,
    })),
  };
}
