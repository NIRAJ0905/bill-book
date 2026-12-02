(() => {
  "use strict";
  const DB_NAME = "bill-book";
  const DB_VERSION = 1;
  let connection;

  function open() {
    if (connection) return Promise.resolve(connection);
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "id" });
        if (!db.objectStoreNames.contains("products")) {
          const products = db.createObjectStore("products", { keyPath: "id" });
          products.createIndex("name", "name", { unique: false });
        }
        if (!db.objectStoreNames.contains("bills")) {
          const bills = db.createObjectStore("bills", { keyPath: "id" });
          bills.createIndex("billNumber", "billNumber", { unique: true });
          bills.createIndex("createdAt", "createdAt", { unique: false });
        }
        if (!db.objectStoreNames.contains("counters")) db.createObjectStore("counters", { keyPath: "id" });
      };
      request.onsuccess = () => {
        connection = request.result;
        connection.onversionchange = () => {
          connection.close();
          connection = null;
        };
        resolve(connection);
      };
      request.onerror = () => reject(request.error || new Error("Could not open the local database."));
      request.onblocked = () => reject(new Error("Close other Bill Book tabs to finish updating the local database."));
    });
  }

  async function run(storeName, mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      const store = transaction.objectStore(storeName);
      let result;
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error || new Error("The local database operation failed."));
      transaction.onabort = () => reject(transaction.error || new Error("The local database operation was cancelled."));
      try {
        action(store, (value) => { result = value; });
      } catch (error) {
        transaction.abort();
        reject(error);
      }
    });
  }

  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("The local database request failed."));
    });
  }

  const api = {
    async getSettings() { return (await requestResult((await open()).transaction("settings").objectStore("settings").get("shop"))) || { id: "shop", name: "", address: "", phone: "", upiId: "" }; },
    saveSettings(settings) { return run("settings", "readwrite", (store) => store.put({ id: "shop", ...settings })); },
    async getProducts() { return (await requestResult((await open()).transaction("products").objectStore("products").getAll())).sort((a, b) => a.name.localeCompare(b.name)); },
    saveProduct(product) { return run("products", "readwrite", (store) => store.put(product)); },
    deleteProduct(id) { return run("products", "readwrite", (store) => store.delete(id)); },
    async getBills() { return (await requestResult((await open()).transaction("bills").objectStore("bills").getAll())).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },
    saveBill(bill) { return run("bills", "readwrite", (store) => store.add(bill)); },
    updateBill(bill) { return run("bills", "readwrite", (store) => store.put(bill)); },
    async nextBillNumber(date) {
      const db = await open();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction("counters", "readwrite");
        const store = transaction.objectStore("counters");
        const request = store.get(date);
        let number;
        request.onsuccess = () => {
          const sequence = (request.result ? request.result.value : 0) + 1;
          store.put({ id: date, value: sequence });
          number = `BB-${date}-${String(sequence).padStart(3, "0")}`;
        };
        transaction.oncomplete = () => resolve(number);
        transaction.onerror = () => reject(transaction.error || new Error("Could not generate a bill number."));
        transaction.onabort = () => reject(transaction.error || new Error("Could not generate a bill number."));
      });
    }
  };
  window.BillBookDB = api;
})();
