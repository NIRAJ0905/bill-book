const test = require("node:test");
const assert = require("node:assert/strict");
const { calculate, toPaise, calculatePayment } = require("../scripts/billing.js");
const { buildUpiUri } = require("../scripts/qr.js");
const { getRange, getReport } = require("../scripts/reports.js");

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

test("supports precise weight quantities and preserves their inventory scale", () => {
  const bill = calculate([{ name: "Rice", quantity: 1.25, unit: "kg", unitPricePaise: 10000 }], 0, 0);
  assert.equal(bill.items[0].quantityMilli, 1250);
  assert.equal(bill.items[0].lineTotalPaise, 12500);
  assert.throws(() => calculate([{ quantity: 1.25, unit: "piece", unitPricePaise: 100 }], 0, 0), /whole numbers/);
  assert.throws(() => calculate([{ quantity: 0.0001, unit: "kg", unitPricePaise: 100 }], 0, 0), /0.001/);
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

test("calculates unpaid, partial, paid, and credit payment balances", () => {
  assert.deepEqual(calculatePayment(10000, "unpaid", 0), { paymentStatus: "unpaid", amountPaidPaise: 0, balancePaise: 10000 });
  assert.deepEqual(calculatePayment(10000, "partial", 40), { paymentStatus: "partial", amountPaidPaise: 4000, balancePaise: 6000 });
  assert.deepEqual(calculatePayment(10000, "paid", 100), { paymentStatus: "paid", amountPaidPaise: 10000, balancePaise: 0 });
  assert.deepEqual(calculatePayment(10000, "credit", 0, "credit"), { paymentStatus: "credit", amountPaidPaise: 0, balancePaise: 0 });
  assert.throws(() => calculatePayment(10000, "paid", 50), /equal the bill total/);
});

test("reports net sales, collected cash, profit, tax, and returns", () => {
  const now = new Date(2026, 11, 3, 10, 30);
  const date = new Date(2026, 11, 3, 9, 0).toISOString();
  const products = [
    { id: "rice", name: "Rice", costPricePaise: 7000 },
    { id: "tea", name: "Tea" }
  ];
  const bills = [
    {
      createdAt: date,
      billType: "sale",
      totalPaise: 27500,
      taxPaise: 2500,
      taxRate: 10,
      discountPaise: 0,
      paymentStatus: "partial",
      amountPaidPaise: 15000,
      paymentMethod: "Cash",
      items: [{ id: "rice", name: "Rice", quantity: 2, unitPricePaise: 12500, lineTotalPaise: 25000, costPricePaise: 7000 }]
    },
    {
      createdAt: date,
      billType: "credit",
      totalPaise: 5500,
      taxPaise: 500,
      taxRate: 10,
      discountPaise: 0,
      paymentStatus: "credit",
      paymentMethod: "Cash",
      items: [{ id: "rice", name: "Rice", quantity: 1, unitPricePaise: 5000, lineTotalPaise: 5000, costPricePaise: 7000 }]
    },
    {
      createdAt: date,
      billType: "sale",
      totalPaise: 1000,
      taxPaise: 0,
      discountPaise: 0,
      paymentStatus: "paid",
      amountPaidPaise: 1000,
      paymentMethod: "UPI",
      items: [{ id: "tea", name: "Tea", quantity: 1, unitPricePaise: 1000, lineTotalPaise: 1000 }]
    }
  ];
  const report = getReport(products, bills, "day", now);
  assert.equal(report.salesPaise, 23000);
  assert.equal(report.collectedPaise, 10500);
  assert.equal(report.taxPaise, 2000);
  assert.deepEqual(report.taxRates.map((row) => [row.rate, row.amountPaise]), [[10, 2000]]);
  assert.equal(report.profitPaise, 13000);
  assert.equal(report.costCoverage, 3 / 4);
  assert.deepEqual(report.paymentMethods.map((row) => [row.method, row.amountPaise]), [["Cash", 9500], ["UPI", 1000]]);
  assert.equal(report.topProducts[0].quantity, 1);
});

test("uses Monday week starts and tracks low-sales and inactive products", () => {
  const now = new Date(2026, 11, 3, 10, 30);
  const range = getRange("week", now);
  assert.equal(range.start.getDay(), 1);
  assert.equal(range.start.getDate(), 30);
  const products = [{ id: "slow", name: "Slow" }, { id: "none", name: "None" }];
  const report = getReport(products, [{
    createdAt: new Date(2026, 11, 2, 12).toISOString(),
    totalPaise: 1000,
    items: [{ id: "slow", name: "Slow", quantity: 2, unitPricePaise: 500, lineTotalPaise: 1000 }]
  }], "week", now);
  assert.deepEqual(report.lowSales.map((product) => product.id), ["slow"]);
  assert.deepEqual(report.inactive.map((product) => product.id), ["none"]);
  assert.equal(report.buckets.length, 7);
});
