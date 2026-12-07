const test = require("node:test");
const assert = require("node:assert/strict");
const { createSvg } = require("../scripts/invoice.js");

const bill = {
  billNumber: "BB-20261207-001",
  createdAt: "2026-12-07T10:00:00Z",
  billType: "sale",
  subtotalPaise: 10000,
  discountPaise: 0,
  taxRate: 18,
  taxPaise: 1800,
  totalPaise: 11800,
  amountPaidPaise: 11800,
  balancePaise: 0,
  paymentStatus: "paid",
  paymentMethod: "UPI",
  customerName: "Asha",
  customerPhone: "9876543210",
  items: [{ name: "Rice", quantity: 1, unit: "kg", unitPricePaise: 10000, lineTotalPaise: 10000 }]
};

test("renders GST details and custom branding in the invoice", () => {
  const svg = createSvg({
    name: "Sharma Store",
    address: "Main Road",
    phone: "9876543210",
    gstin: "27AAAAA0000A1Z5",
    taxFormat: "cgst-sgst",
    invoiceTemplate: "classic",
    invoiceColor: "#d95f18",
    signatureName: "Sharma",
    stampText: "Authorized",
    terms: "Goods once sold are not returnable"
  }, bill);

  assert.match(svg, /GSTIN: 27AAAAA0000A1Z5/);
  assert.match(svg, /CGST \(9%\)/);
  assert.match(svg, /SGST \(9%\)/);
  assert.match(svg, /Sharma/);
  assert.match(svg, /Authorized/);
  assert.match(svg, /Goods once sold are not returnable/);
});

test("renders a compact thermal invoice layout", () => {
  const svg = createSvg({
    name: "Sharma Store",
    gstin: "27AAAAA0000A1Z5",
    taxFormat: "igst",
    invoiceTemplate: "thermal"
  }, bill);

  assert.match(svg, /width="420"/);
  assert.match(svg, /IGST \(18%\)/);
  assert.match(svg, /CREDIT NOTE|INVOICE/);
});
