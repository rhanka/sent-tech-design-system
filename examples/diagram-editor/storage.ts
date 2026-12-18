import type { EditorStorage } from "@sentropic/diagram-canvas/editor";

/** One record per project. IndexedDB serialises the comparison and write across tabs. */
export function browserStorage(): EditorStorage {
  const database = new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("sentropic-diagram-editor", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("projects");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  const key = "document:loans/view:cooperation";
  return {
    async load() {
      const db = await database;
      return new Promise((resolve, reject) => {
        const get = db.transaction("projects").objectStore("projects").get(key);
        get.onsuccess = () => resolve(get.result ?? null);
        get.onerror = () => reject(get.error);
      });
    },
    async compareAndSwap(expected, next) {
      const db = await database;
      return new Promise((resolve, reject) => {
        const tx = db.transaction("projects", "readwrite");
        const store = tx.objectStore("projects");
        const get = store.get(key);
        let matches = false;
        get.onsuccess = () => {
          matches = (get.result ?? null) === expected;
          if (matches) store.put(next, key);
        };
        tx.oncomplete = () => resolve(matches);
        tx.onabort = () => reject(tx.error);
      });
    },
  };
}
