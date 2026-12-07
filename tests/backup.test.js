const test = require("node:test");
const assert = require("node:assert/strict");
const { STORE_NAMES, createBackup, parseBackup } = require("../scripts/backup.js");

function emptyData() {
  return Object.fromEntries(STORE_NAMES.map((name) => [name, []]));
}

test("exports and validates a complete portable backup", () => {
  const data = emptyData();
  data.settings.push({ id: "shop", name: "Corner Shop" });
  data.products.push({ id: "product-1", name: "Rice", pricePaise: 10000 });
  data.bills.push({
    id: "bill-1",
    billNumber: "BB-20261207-001",
    createdAt: "2026-12-07T10:00:00Z",
    totalPaise: 10000,
    paymentStatus: "paid",
    items: [{ id: "product-1", name: "Rice", quantity: 1, unitPricePaise: 10000, lineTotalPaise: 10000 }]
  });
  const backup = createBackup(data, { id: "default", name: "Corner Shop" });
  const restored = parseBackup(JSON.stringify(backup));

  assert.equal(restored.format, "bill-book-backup");
  assert.equal(restored.profile.name, "Corner Shop");
  assert.deepEqual(restored.data, data);
});

test("rejects malformed, incomplete, duplicate, and unsupported backups", () => {
  const backup = createBackup(emptyData(), { id: "default", name: "My Shop" });
  assert.throws(() => parseBackup("{"), /valid JSON/);
  assert.throws(() => parseBackup(JSON.stringify({ ...backup, version: 2 })), /supported/);
  assert.throws(() => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, products: null } })), /products data/);

  const duplicate = createBackup(emptyData(), { id: "default", name: "My Shop" });
  duplicate.data.bills = [
    { id: "bill-1", billNumber: "BB-1", createdAt: "2026-12-07T10:00:00Z", totalPaise: 100, items: [{ name: "Rice", quantity: 1, unitPricePaise: 100 }] },
    { id: "bill-1", billNumber: "BB-2", createdAt: "2026-12-07T10:00:00Z", totalPaise: 100, items: [{ name: "Rice", quantity: 1, unitPricePaise: 100 }] }
  ];
  assert.throws(() => parseBackup(JSON.stringify(duplicate)), /duplicate bills/);

  duplicate.data.bills = [
    { id: "bill-1", billNumber: "BB-1", createdAt: "2026-12-07T10:00:00Z", totalPaise: 100, items: [{ name: "Rice", quantity: 1, unitPricePaise: 100 }] },
    { id: "bill-2", billNumber: "BB-1", createdAt: "2026-12-07T10:00:00Z", totalPaise: 100, items: [{ name: "Rice", quantity: 1, unitPricePaise: 100 }] }
  ];
  assert.throws(() => parseBackup(JSON.stringify(duplicate)), /duplicate bill number/);

  duplicate.data.bills[0].items = null;
  duplicate.data.bills[1].billNumber = "BB-2";
  assert.throws(() => parseBackup(JSON.stringify(duplicate)), /invalid bill/);

  const invalidProduct = createBackup(emptyData(), { id: "default", name: "My Shop" });
  invalidProduct.data.products.push({ id: "product-1", name: "Rice", pricePaise: -1 });
  assert.throws(() => parseBackup(JSON.stringify(invalidProduct)), /invalid product/);
});
