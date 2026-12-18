import { canonicalBytes } from "@sentropic/diagram-core";
import { ensure, replay, type Journal, type Transaction } from "@sentropic/diagram-core/edit";
import { initial } from "./host.js";

export function browserStorage(): Transaction {
  const database = new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("sentropic-diagram-editor", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("projects");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  // Separate partition. Never interpret the #478 journal or its digests as D2.
  const seed = initial();
  const key = ["ds:edit-project/1", seed.project.documentId, seed.project.viewId, seed.project.generation];
  return async <T>(work: (j: Journal) => T) => {
    const db = await database;
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction("projects", "readwrite");
      const store = tx.objectStore("projects");
      const get = store.get(key);
      let result: T;
      get.onsuccess = () => {
        try {
          const raw: string = get.result ?? canonicalBytes(seed);
          const journal: Journal = JSON.parse(raw);
          ensure(journal.schema === seed.schema, "damaged-journal");
          replay(seed.project, journal);
          result = work(journal);
          const next = canonicalBytes(journal);
          if (raw !== next) store.put(next, key);
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
    });
  };
}
