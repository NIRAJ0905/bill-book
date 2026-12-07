(() => {
  "use strict";
  const DB_NAME = "bill-book";
  const DB_VERSION = 4;
  const PROFILE_LIST_KEY = "bill-book-shop-profiles";
  const ACTIVE_PROFILE_KEY = "bill-book-active-profile";
  const STORE_NAMES = ["settings", "products", "bills", "counters", "customers", "inventoryMovements"];
  let connection;

  function getProfiles() {
    const saved = localStorage.getItem(PROFILE_LIST_KEY);
    if (!saved) {
      const profiles = [{ id: "default", name: "My Shop" }];
      localStorage.setItem(PROFILE_LIST_KEY, JSON.stringify(profiles));
      return profiles;
    }
    let profiles;
    try {
      profiles = JSON.parse(saved);
    } catch {
      throw new Error("Saved shop profiles are invalid. Restore browser site data before continuing.");
    }
    if (!Array.isArray(profiles) || !profiles.some((profile) => profile && profile.id === "default") ||
        profiles.some((profile) => !profile || typeof profile.id !== "string" ||
          !/^[a-zA-Z0-9-]{1,80}$/.test(profile.id) || typeof profile.name !== "string" ||
          !profile.name.trim() || profile.name.length > 80) ||
        new Set(profiles.map((profile) => profile.id)).size !== profiles.length) {
      throw new Error("Saved shop profiles are invalid. Restore browser site data before continuing.");
    }
    return profiles;
  }

  function getActiveProfile() {
    const profiles = getProfiles();
    const activeId = localStorage.getItem(ACTIVE_PROFILE_KEY) || "default";
    return profiles.find((profile) => profile.id === activeId) || profiles.find((profile) => profile.id === "default");
  }

  function databaseName() {
    const profile = getActiveProfile();
    return profile.id === "default" ? DB_NAME : `${DB_NAME}-profile-${profile.id}`;
  }

  function open() {
    if (connection) return Promise.resolve(connection);
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName(), DB_VERSION);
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
        if (!db.objectStoreNames.contains("customers")) {
          const customers = db.createObjectStore("customers", { keyPath: "id" });
          customers.createIndex("name", "name", { unique: false });
        }
        if (!db.objectStoreNames.contains("inventoryMovements")) {
          const movements = db.createObjectStore("inventoryMovements", { keyPath: "id" });
          movements.createIndex("productId", "productId", { unique: false });
          movements.createIndex("createdAt", "createdAt", { unique: false });
        }
        if (!db.objectStoreNames.contains("backups")) db.createObjectStore("backups", { keyPath: "id" });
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

  function movementId() {
    return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function applyMovement(products, movements, product, deltaMilli, bill, reason) {
    const beforeMilli = Number.isSafeInteger(product.stockMilli) ? product.stockMilli : 0;
    const afterMilli = beforeMilli + deltaMilli;
    if (afterMilli < 0) throw new RangeError(`Not enough stock for ${product.name}. Available: ${window.BillBookInventory.quantityFromMilli(beforeMilli)} ${product.unit || "piece"}.`);
    const updated = { ...product, trackStock: true, stockMilli: afterMilli, updatedAt: new Date().toISOString() };
    products.put(updated);
    movements.add({
      id: movementId(),
      productId: product.id,
      billId: bill ? bill.id : null,
      billNumber: bill ? bill.billNumber : null,
      deltaMilli,
      beforeMilli,
      afterMilli,
      reason,
      createdAt: new Date().toISOString()
    });
    return { productId: product.id, deltaMilli };
  }

  function isCreditBill(bill) {
    return bill.billType === "credit" || bill.paymentStatus === "credit";
  }

  function transactionPromise(db, stores, operation) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(stores, "readwrite");
      let result;
      let operationError;
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(operationError || transaction.error || new Error("The local database operation failed."));
      transaction.onabort = () => reject(operationError || transaction.error || new Error("The local database operation was cancelled."));
      try {
        operation(transaction, (value) => { result = value; }, (error) => {
          operationError = error;
          transaction.abort();
        });
      } catch (error) {
        operationError = error;
        transaction.abort();
      }
    });
  }

  function validateRestoreData(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new TypeError("The backup data is invalid.");
    }
    STORE_NAMES.forEach((storeName) => {
      const records = data[storeName];
      if (!Array.isArray(records)) throw new TypeError(`The backup is missing valid ${storeName} data.`);
      const ids = new Set();
      records.forEach((record) => {
        if (!record || typeof record !== "object" || Array.isArray(record) ||
            typeof record.id !== "string" || !record.id || ids.has(record.id)) {
          throw new TypeError(`The backup contains invalid or duplicate ${storeName} records.`);
        }
        ids.add(record.id);
      });
    });
    if (data.settings.length > 1 || data.settings.some((record) => record.id !== "shop")) {
      throw new TypeError("The backup contains invalid shop settings.");
    }
    const billNumbers = new Set();
    data.bills.forEach((bill) => {
      if (typeof bill.billNumber !== "string" || !bill.billNumber || billNumbers.has(bill.billNumber)) {
        throw new TypeError("The backup contains an invalid or duplicate bill number.");
      }
      billNumbers.add(bill.billNumber);
    });
  }

  const api = {
    getProfiles,
    getActiveProfile,
    createProfile(name) {
      const normalized = String(name || "").trim();
      if (!normalized || normalized.length > 80) throw new RangeError("Enter a shop name up to 80 characters.");
      const profiles = getProfiles();
      if (profiles.some((profile) => profile.name.toLocaleLowerCase() === normalized.toLocaleLowerCase())) {
        throw new RangeError("A shop with this name already exists.");
      }
      const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const profile = { id, name: normalized };
      profiles.push(profile);
      localStorage.setItem(PROFILE_LIST_KEY, JSON.stringify(profiles));
      return profile;
    },
    selectProfile(id) {
      const profile = getProfiles().find((item) => item.id === id);
      if (!profile) throw new RangeError("Select an available shop profile.");
      if (profile.id !== getActiveProfile().id) {
        if (connection) connection.close();
        connection = null;
        localStorage.setItem(ACTIVE_PROFILE_KEY, profile.id);
      }
      return profile;
    },
    async exportData() {
      const db = await open();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAMES, "readonly");
        const data = {};
        transaction.oncomplete = () => resolve(data);
        transaction.onerror = () => reject(transaction.error || new Error("Could not read the local database for backup."));
        transaction.onabort = () => reject(transaction.error || new Error("Database backup was cancelled."));
        STORE_NAMES.forEach((storeName) => {
          const request = transaction.objectStore(storeName).getAll();
          request.onsuccess = () => { data[storeName] = request.result; };
        });
      });
    },
    async restoreData(data) {
      validateRestoreData(data);
      const db = await open();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAMES, "readwrite");
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error || new Error("Could not restore the backup."));
        transaction.onabort = () => reject(transaction.error || new Error("Backup restore was cancelled."));
        try {
          STORE_NAMES.forEach((storeName) => {
            const store = transaction.objectStore(storeName);
            store.clear();
            data[storeName].forEach((record) => store.put(record));
          });
        } catch (error) {
          transaction.abort();
          reject(error);
        }
      });
    },
    async saveSnapshot(snapshot, keep = 7) {
      const db = await open();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction("backups", "readwrite");
        const store = transaction.objectStore("backups");
        let result;
        transaction.oncomplete = () => resolve(result);
        transaction.onerror = () => reject(transaction.error || new Error("Could not save an on-device backup."));
        transaction.onabort = () => reject(transaction.error || new Error("On-device backup was cancelled."));
        const request = store.getAll();
        request.onsuccess = () => {
          const records = request.result.filter((record) => record.id !== snapshot.id);
          records.push(snapshot);
          records.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          records.slice(0, Math.max(0, records.length - keep)).forEach((record) => store.delete(record.id));
          store.put(snapshot);
          result = snapshot;
        };
        request.onerror = () => transaction.abort();
      });
    },
    async getSnapshots() {
      const store = (await open()).transaction("backups").objectStore("backups");
      const records = await requestResult(store.getAll());
      return records
        .map(({ id, createdAt, profileName, type }) => ({ id, createdAt, profileName, type }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async getSnapshot(id) {
      const store = (await open()).transaction("backups").objectStore("backups");
      return requestResult(store.get(id));
    },
    async getSettings() {
      const saved = await requestResult((await open()).transaction("settings").objectStore("settings").get("shop"));
      return {
        id: "shop",
        name: "", address: "", phone: "", upiId: "", gstin: "",
        taxFormat: "exclusive", invoiceTemplate: "classic", invoiceColor: "#e87827",
        invoicePrefix: "BB", invoiceNumberFormat: "date", terms: "",
        signatureName: "", stampText: "", logoDataUrl: "", signatureDataUrl: "", stampDataUrl: "",
        ...(saved || {})
      };
    },
    saveSettings(settings) { return run("settings", "readwrite", (store) => store.put({ id: "shop", ...settings })); },
    async getCustomers() { return (await requestResult((await open()).transaction("customers").objectStore("customers").getAll())).sort((a, b) => a.name.localeCompare(b.name)); },
    saveCustomer(customer) { return run("customers", "readwrite", (store) => store.put(customer)); },
    deleteCustomer(customer) {
      return run("customers", "readwrite", (store) => store.put({
        ...customer,
        deleted: true,
        deletedAt: new Date().toISOString()
      }));
    },
    async getProducts() { return (await requestResult((await open()).transaction("products").objectStore("products").getAll())).sort((a, b) => a.name.localeCompare(b.name)); },
    async saveProduct(product) {
      const db = await open();
      return transactionPromise(db, ["products", "inventoryMovements"], (transaction, setResult, fail) => {
        const products = transaction.objectStore("products");
        const movements = transaction.objectStore("inventoryMovements");
        const request = products.getAll();
        request.onsuccess = () => {
          try {
            const allProducts = request.result;
            const existing = allProducts.find((item) => item.id === product.id);
            window.BillBookInventory.validateProductCodes([product], allProducts.filter((item) => item.id !== product.id));
            const savedProduct = existing && existing.trackStock
              ? { ...product, trackStock: true, stockMilli: existing.stockMilli, unit: existing.unit }
              : product;
            products.put(savedProduct);
            if (!existing && savedProduct.trackStock && Number.isSafeInteger(savedProduct.stockMilli)) {
              movements.add({
                id: movementId(), productId: savedProduct.id, billId: null, billNumber: null,
                deltaMilli: savedProduct.stockMilli, beforeMilli: 0, afterMilli: savedProduct.stockMilli,
                reason: "Opening stock", createdAt: new Date().toISOString()
              });
            }
            setResult(savedProduct);
          } catch (error) {
            fail(error);
          }
        };
      });
    },
    async importProducts(importedProducts) {
      const db = await open();
      return transactionPromise(db, ["products", "inventoryMovements"], (transaction, setResult, fail) => {
        const products = transaction.objectStore("products");
        const movements = transaction.objectStore("inventoryMovements");
        const request = products.getAll();
        request.onsuccess = () => {
          try {
            window.BillBookInventory.validateProductCodes(importedProducts, request.result);
            importedProducts.forEach((product) => {
              products.add(product);
              if (product.trackStock && Number.isSafeInteger(product.stockMilli)) {
                movements.add({
                  id: movementId(), productId: product.id, billId: null, billNumber: null,
                  deltaMilli: product.stockMilli, beforeMilli: 0, afterMilli: product.stockMilli,
                  reason: "Opening stock imported", createdAt: new Date().toISOString()
                });
              }
            });
            setResult(importedProducts.length);
          } catch (error) {
            fail(error);
          }
        };
      });
    },
    async adjustStock(id, stockMilli, reason) {
      const db = await open();
      return transactionPromise(db, ["products", "inventoryMovements"], (transaction, setResult, fail) => {
        const products = transaction.objectStore("products");
        const movements = transaction.objectStore("inventoryMovements");
        const request = products.get(id);
        request.onsuccess = () => {
          const product = request.result;
          if (!product) {
            fail(new Error("This product no longer exists."));
            return;
          }
          const beforeMilli = product.trackStock && Number.isSafeInteger(product.stockMilli) ? product.stockMilli : 0;
          const updated = { ...product, trackStock: true, stockMilli, updatedAt: new Date().toISOString() };
          products.put(updated);
          movements.add({
            id: movementId(), productId: id, billId: null, billNumber: null,
            deltaMilli: stockMilli - beforeMilli, beforeMilli, afterMilli: stockMilli,
            reason: reason.trim(), createdAt: new Date().toISOString()
          });
          setResult(updated);
        };
      });
    },
    async getInventoryMovements(productId) {
      const store = (await open()).transaction("inventoryMovements").objectStore("inventoryMovements");
      const records = await requestResult(store.index("productId").getAll(productId));
      return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    deleteProduct(id) { return run("products", "readwrite", (store) => store.delete(id)); },
    async getBills() { return (await requestResult((await open()).transaction("bills").objectStore("bills").getAll())).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },
    async saveBill(bill) {
      const db = await open();
      return transactionPromise(db, ["bills", "products", "inventoryMovements", "customers"], (transaction, setResult, fail) => {
        const bills = transaction.objectStore("bills");
        const products = transaction.objectStore("products");
        const movements = transaction.objectStore("inventoryMovements");
        const customers = transaction.objectStore("customers");
        const requested = new Map();
        (bill.items || []).forEach((item) => {
          if (item.id && item.quantityMilli > 0) requested.set(item.id, (requested.get(item.id) || 0) + item.quantityMilli);
        });
        const productReads = [...requested.keys()].map((id) => requestResult(products.get(id)));
        const customerRead = bill.customerId ? requestResult(customers.get(bill.customerId)) : Promise.resolve(null);
        Promise.all([...productReads, customerRead]).then((records) => {
          try {
            const customer = records.pop();
            if (bill.customerId && bill.customerName && bill.customerPhone) {
              customers.put({
                id: bill.customerId,
                name: bill.customerName,
                phone: bill.customerPhone,
                loyaltyDiscountPercent: customer && !customer.deleted
                  ? customer.loyaltyDiscountPercent
                  : Number(bill.loyaltyDiscountPercent) || 0,
                createdAt: customer && !customer.deleted ? customer.createdAt : bill.createdAt,
                updatedAt: new Date().toISOString()
              });
            }
            const isCredit = bill.billType === "credit" || bill.paymentStatus === "credit";
            const effects = [];
            records.forEach((product) => {
              if (!product || !product.trackStock) return;
              const quantityMilli = requested.get(product.id);
              effects.push(applyMovement(products, movements, product, isCredit ? quantityMilli : -quantityMilli, bill,
                isCredit ? `Credit/return bill ${bill.billNumber}` : `Sale bill ${bill.billNumber}`));
            });
            const savedBill = { ...bill, stockEffects: effects, stockTrackedProductIds: effects.map((effect) => effect.productId) };
            bills.add(savedBill);
            setResult(savedBill);
          } catch (error) {
            fail(error);
          }
        }).catch(fail);
      });
    },
    async updateBill(bill) {
      const db = await open();
      return transactionPromise(db, ["bills", "products", "inventoryMovements"], (transaction, setResult, fail) => {
        const bills = transaction.objectStore("bills");
        const products = transaction.objectStore("products");
        const movements = transaction.objectStore("inventoryMovements");
        const request = bills.get(bill.id);
        request.onsuccess = () => {
          const previous = request.result;
          if (!previous) {
            fail(new Error("This bill no longer exists."));
            return;
          }
          if (isCreditBill(previous) === isCreditBill(bill)) {
            bills.put(bill);
            setResult(bill);
            return;
          }
          const effects = Array.isArray(previous.stockEffects) ? previous.stockEffects : [];
          const trackedIds = Array.isArray(previous.stockTrackedProductIds)
            ? previous.stockTrackedProductIds
            : effects.map((effect) => effect.productId);
          if (!effects.length && !trackedIds.length) {
            bills.put({ ...bill, stockEffects: [], stockTrackedProductIds: [] });
            setResult({ ...bill, stockEffects: [], stockTrackedProductIds: [] });
            return;
          }
          const productIds = [...new Set([...trackedIds, ...effects.map((effect) => effect.productId)])];
          const productReads = productIds.map((id) => requestResult(products.get(id)));
          Promise.all(productReads).then((records) => {
            try {
              const productsById = new Map(records.filter(Boolean).map((product) => [product.id, product]));
              effects.forEach((effect) => {
                const product = productsById.get(effect.productId);
                if (!product || !product.trackStock) return;
                productsById.set(product.id, {
                  ...product,
                  stockMilli: product.stockMilli - effect.deltaMilli
                });
                applyMovement(products, movements, product, -effect.deltaMilli, bill, `Reversed bill ${bill.billNumber}`);
              });
              const becomingSale = !isCreditBill(bill);
              const nextEffects = [];
              if (becomingSale) {
                const requested = new Map();
                (bill.items || []).forEach((item) => {
                  if (item.id && item.quantityMilli > 0) requested.set(item.id, (requested.get(item.id) || 0) + item.quantityMilli);
                });
                trackedIds.forEach((productId) => {
                  const product = productsById.get(productId);
                  const quantityMilli = requested.get(productId) || 0;
                  if (!product || !product.trackStock || !quantityMilli) return;
                  nextEffects.push(applyMovement(products, movements, product, -quantityMilli, bill, `Sale bill ${bill.billNumber}`));
                });
              }
              const updated = { ...bill, stockEffects: nextEffects, stockTrackedProductIds: trackedIds };
              bills.put(updated);
              setResult(updated);
            } catch (error) {
              fail(error);
            }
          }).catch(fail);
        };
      });
    },
    async nextBillNumber(date, settings = {}) {
      const prefix = String(settings.invoicePrefix || "BB").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 20) || "BB";
      const format = ["date", "year", "financial-year", "simple"].includes(settings.invoiceNumberFormat)
        ? settings.invoiceNumberFormat
        : "date";
      const counterId = `${format}:${date}`;
      const db = await open();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction("counters", "readwrite");
        const store = transaction.objectStore("counters");
        const request = store.get(counterId);
        let number;
        request.onsuccess = () => {
          const sequence = (request.result ? request.result.value : 0) + 1;
          store.put({ id: counterId, value: sequence });
          if (format === "simple") number = `${prefix}-${String(sequence).padStart(4, "0")}`;
          else if (format === "year") number = `${prefix}-${date.slice(0, 4)}-${String(sequence).padStart(4, "0")}`;
          else if (format === "financial-year") {
            const year = Number(date.slice(0, 4));
            const month = Number(date.slice(4, 6));
            const startYear = month >= 4 ? year : year - 1;
            number = `${prefix}-FY${startYear}-${String(startYear + 1).slice(-2)}-${String(sequence).padStart(4, "0")}`;
          } else number = `${prefix}-${date}-${String(sequence).padStart(3, "0")}`;
        };
        transaction.oncomplete = () => resolve(number);
        transaction.onerror = () => reject(transaction.error || new Error("Could not generate a bill number."));
        transaction.onabort = () => reject(transaction.error || new Error("Could not generate a bill number."));
      });
    }
  };
  window.BillBookDB = api;
})();
