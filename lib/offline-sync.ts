import { DeliveryOrder, SyncQueueItem } from './types';

const DB_NAME = 'tb_delivery_offline_db';
const DB_VERSION = 1;
const STORE_QUEUE = 'sync_queue';
const STORE_ORDERS = 'cached_orders';

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ORDERS)) {
        db.createObjectStore(STORE_ORDERS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheOrdersOffline(orders: DeliveryOrder[]): Promise<void> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORE_ORDERS, 'readwrite');
    const store = tx.objectStore(STORE_ORDERS);
    store.clear();
    for (const ord of orders) {
      store.put(ord);
    }
  } catch {
    // Graceful no-op if IndexedDB restricted
  }
}

export async function clearCachedOrdersOffline(): Promise<void> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORE_ORDERS, 'readwrite');
    tx.objectStore(STORE_ORDERS).clear();
  } catch {
    // Graceful no-op
  }
}

export async function getCachedOrdersOffline(): Promise<DeliveryOrder[]> {
  try {
    const db = await openOfflineDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_ORDERS, 'readonly');
      const req = tx.objectStore(STORE_ORDERS).getAll();
      req.onsuccess = () => resolve((req.result as DeliveryOrder[]) || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function getSyncQueue(): Promise<SyncQueueItem[]> {
  try {
    const db = await openOfflineDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => {
        const items = (req.result as SyncQueueItem[]) || [];
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        resolve(items);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function enqueueOfflineTransaction(
  type: SyncQueueItem['type'],
  payload: Record<string, unknown>
): Promise<SyncQueueItem> {
  const item: SyncQueueItem = {
    id: `sq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    transactionId: `TX-${Date.now()}-${Math.random().toString(36).slice(2, 9).toUpperCase()}`,
    type,
    payload,
    status: 'Pending',
    attempts: 0,
    createdAt: new Date().toISOString(),
  };
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(item);
  } catch {
    // Fallback ignored
  }
  return item;
}

export async function updateSyncQueueItem(item: SyncQueueItem): Promise<void> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(item);
  } catch {
    // Fallback ignored
  }
}

export async function clearSyncedItems(): Promise<void> {
  try {
    const items = await getSyncQueue();
    const db = await openOfflineDb();
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_QUEUE);
    for (const item of items) {
      if (item.status === 'Synced') {
        store.delete(item.id);
      }
    }
  } catch {
    // Fallback ignored
  }
}

export async function runAutoSync(accessToken: string): Promise<{
  synced: number;
  failed: number;
}> {
  const queue = await getSyncQueue();
  const pending = queue.filter(
    (item) => item.status === 'Pending' || item.status === 'Failed'
  );
  if (pending.length === 0) return { synced: 0, failed: 0 };

  let synced = 0;
  let failed = 0;

  for (const item of pending) {
    await updateSyncQueueItem({ ...item, status: 'Syncing' });
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          transactionId: item.transactionId,
          type: item.type,
          payload: item.payload,
        }),
      });
      if (res.ok) {
        await updateSyncQueueItem({
          ...item,
          status: 'Synced',
          attempts: item.attempts + 1,
          lastError: undefined,
        });
        synced += 1;
      } else {
        const data = await res.json().catch(() => ({}));
        await updateSyncQueueItem({
          ...item,
          status: 'Failed',
          attempts: item.attempts + 1,
          lastError: data.error || `HTTP ${res.status}`,
        });
        failed += 1;
      }
    } catch (err) {
      await updateSyncQueueItem({
        ...item,
        status: 'Failed',
        attempts: item.attempts + 1,
        lastError: err instanceof Error ? err.message : 'Network error',
      });
      failed += 1;
    }
  }

  return { synced, failed };
}
