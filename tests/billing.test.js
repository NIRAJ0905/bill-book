const test = require("node:test");
const assert = require("node:assert/strict");
const { calculate, toPaise } = require("../scripts/billing.js");
const { buildUpiUri } = require("../scripts/qr.js");

test("calculates quantities, a rupee discount, and tax on the discounted subtotal", () => {
  const bill = calculate([
    { name: "Rice", quantity: 2, unitPricePaise: 12550 },
    { name: "Tea", quantity: 1, unitPricePaise: 8000 }
  ], "10.10", "5");
  assert.equal(bill.subtotalPaise, 33100);
  assert.equal(bill.discountPaise, 1010);
  assert.equal(bill.taxPaise, 1605);
  assert.equal(bill.totalPaise, 33695);
});

test("rounds decimal rupees to paise without floating point drift", () => {
  assert.equal(toPaise("0.29"), 29);
  assert.equal(calculate([{ quantity: 3, unitPrice: 0.1 }], 0, 0).totalPaise, 30);
});

test("rejects discounts above subtotal, invalid quantities, and excessive tax", () => {
  assert.throws(() => calculate([{ quantity: 1, unitPricePaise: 100 }], 2, 0), /Discount/);
  assert.throws(() => calculate([{ quantity: 1.5, unitPricePaise: 100 }], 0, 0), /whole number/);
  assert.throws(() => calculate([{ quantity: 1, unitPricePaise: 100 }], 0, 101), /between 0% and 100%/);
});

test("builds a UPI URI with the exact total and INR currency", () => {
  const uri = new URL(buildUpiUri({ name: "Sagar Stores", upiId: "sagar@upi" }, { totalPaise: 12345, billNumber: "BB-20261122-002" }));
  assert.equal(uri.protocol, "upi:");
  assert.equal(uri.searchParams.get("pa"), "sagar@upi");
  assert.equal(uri.searchParams.get("pn"), "Sagar Stores");
  assert.equal(uri.searchParams.get("am"), "123.45");
  assert.equal(uri.searchParams.get("cu"), "INR");
  assert.equal(uri.searchParams.get("tr"), "BB-20261122-002");
});

test("does not create a payment URI for an invalid UPI ID or zero total", () => {
  assert.throws(() => buildUpiUri({ upiId: "invalid" }, { totalPaise: 100, billNumber: "BB-1" }), /valid UPI ID/);
  assert.throws(() => buildUpiUri({ upiId: "shop@upi" }, { totalPaise: 0, billNumber: "BB-1" }), /greater than zero/);
});
