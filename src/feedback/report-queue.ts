// IndexedDB implementation of ReportStore (reports with photos are too big for
// localStorage's ~5 MB).
import type { Report, ReportStore } from './report';

const DB_NAME = 'billetes-hn';
const STORE = 'report-queue';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        t.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        t.onerror = () => {
          db.close();
          reject(t.error);
        };
      }),
  );
}

export const idbReportStore: ReportStore = {
  async add(report) {
    await tx('readwrite', (s) => s.add({ report }));
  },
  async list() {
    const rows = await tx('readonly', (s) => s.getAll() as IDBRequest<{ id: number; report: Report }[]>);
    return rows.sort((a, b) => a.id - b.id);
  },
  async remove(id) {
    await tx('readwrite', (s) => s.delete(id));
  },
};
