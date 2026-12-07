(() => {
  "use strict";

  const STORE_NAMES = ["settings", "products", "bills", "counters", "customers", "inventoryMovements"];
  const MAX_BACKUP_SIZE = 50 * 1024 * 1024;
  const KEY_FIELDS = {
    settings: "id",
    products: "id",
    bills: "id",
    counters: "id",
    customers: "id",
    inventoryMovements: "id"
  };

  function isSafeNonNegativeInteger(value) {
    return Number.isSafeInteger(value) && value >= 0;
  }

  function hasValidDate(value) {
    return typeof value === "string" && Number.isFinite(Date.parse(value));
  }

  function createBackup(data, profile) {
    return {
      format: "bill-book-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      profile: { id: profile.id, name: profile.name },
      data
    };
  }

  function parseBackup(text) {
    if (typeof text !== "string" || text.length > MAX_BACKUP_SIZE) {
      throw new RangeError("Backup file is too large or could not be read (maximum 50 MB).");
    }

    let backup;
    try {
      backup = JSON.parse(text);
    } catch {
      throw new TypeError("This file is not valid JSON.");
    }

    if (!backup || backup.format !== "bill-book-backup" || backup.version !== 1 ||
        !backup.data || typeof backup.data !== "object" || Array.isArray(backup.data) ||
        !backup.profile || typeof backup.profile.id !== "string" ||
        typeof backup.profile.name !== "string" || typeof backup.exportedAt !== "string" ||
        !Number.isFinite(Date.parse(backup.exportedAt))) {
      throw new TypeError("This is not a supported Bill Book backup.");
    }

    STORE_NAMES.forEach((storeName) => {
      const records = backup.data[storeName];
      if (!Array.isArray(records)) throw new TypeError(`The backup is missing valid ${storeName} data.`);
      const keys = new Set();
      records.forEach((record) => {
        const key = record && record[KEY_FIELDS[storeName]];
        if (!record || typeof record !== "object" || Array.isArray(record) || typeof key !== "string" || !key) {
          throw new TypeError(`The backup contains an invalid ${storeName} record.`);
        }
        if (keys.has(key)) throw new TypeError(`The backup contains duplicate ${storeName} records.`);
        keys.add(key);
      });
    });

    if (backup.data.settings.length > 1 ||
        backup.data.settings.some((settings) => settings.id !== "shop")) {
      throw new TypeError("The backup contains invalid shop settings.");
    }

    const billNumbers = new Set();
    backup.data.bills.forEach((bill) => {
      if (typeof bill.billNumber !== "string" || !bill.billNumber || billNumbers.has(bill.billNumber)) {
        throw new TypeError("The backup contains an invalid or duplicate bill number.");
      }
      billNumbers.add(bill.billNumber);
      if (!hasValidDate(bill.createdAt) || !isSafeNonNegativeInteger(bill.totalPaise) ||
          !Array.isArray(bill.items) || !bill.items.length ||
          (bill.paymentStatus && !["paid", "partial", "unpaid", "credit"].includes(bill.paymentStatus)) ||
          (bill.billType && !["sale", "credit"].includes(bill.billType))) {
        throw new TypeError(`The backup contains an invalid bill (${bill.billNumber}).`);
      }
      bill.items.forEach((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item) ||
            typeof item.name !== "string" || !item.name.trim() ||
            !Number.isFinite(item.quantity) || item.quantity <= 0 ||
            !isSafeNonNegativeInteger(item.unitPricePaise) || item.unitPricePaise === 0 ||
            (item.lineTotalPaise !== undefined && !isSafeNonNegativeInteger(item.lineTotalPaise))) {
          throw new TypeError(`The backup contains an invalid item on bill ${bill.billNumber}.`);
        }
      });
    });

    backup.data.products.forEach((product) => {
      if (typeof product.name !== "string" || !product.name.trim() ||
          !isSafeNonNegativeInteger(product.pricePaise) || product.pricePaise === 0 ||
          (product.unit !== undefined && !["piece", "kg", "litre", "box"].includes(product.unit)) ||
          (product.trackStock !== undefined && typeof product.trackStock !== "boolean") ||
          (product.trackStock && !isSafeNonNegativeInteger(product.stockMilli))) {
        throw new TypeError(`The backup contains an invalid product (${product.id}).`);
      }
    });

    return backup;
  }

  const api = { STORE_NAMES, MAX_BACKUP_SIZE, createBackup, parseBackup };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.BillBookBackup = api;
})();
