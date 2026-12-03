const test = require("node:test");
const assert = require("node:assert/strict");
const {
  quantityToMilli,
  quantityFromMilli,
  parseProductCsv,
  exportProductCsv,
  validateProductCodes
} = require("../scripts/inventory.js");

test("stores product quantities in exact thousandths and validates units", () => {
  assert.equal(quantityToMilli("1.25", "kg"), 1250);
  assert.equal(quantityFromMilli(1250), 1.25);
  assert.equal(quantityToMilli("0", "piece", true), 0);
  assert.throws(() => quantityToMilli("1.5", "piece"), /whole numbers/);
  assert.throws(() => quantityToMilli("1.2345", "litre"), /3 decimal places/);
});

test("imports quoted CSV fields and exports stock, prices, and identifiers", () => {
  const csv = [
    "name,sku,barcode,category,unit,price,costPrice,stock,lowStockThreshold",
    '"Rice, premium",RICE-1,123456,Grains,kg,100.50,80.25,1.5,0.25'
  ].join("\r\n");
  const [product] = parseProductCsv(csv);
  assert.equal(product.name, "Rice, premium");
  assert.equal(product.pricePaise, 10050);
  assert.equal(product.stockMilli, 1500);
  assert.equal(product.lowStockMilli, 250);
  const exported = exportProductCsv([{ ...product, stockMilli: 1250 }]);
  const [roundTripped] = parseProductCsv(exported);
  assert.equal(roundTripped.name, product.name);
  assert.equal(roundTripped.stockMilli, 1250);
  assert.equal(roundTripped.barcode, "123456");
});

test("rejects malformed, duplicate-code, or duplicate-existing product imports", () => {
  assert.throws(() => parseProductCsv("name,price\nRice,10"), /headers must include/);
  assert.throws(() => parseProductCsv([
    "name,sku,barcode,category,unit,price,costPrice,stock,lowStockThreshold",
    "Rice,R1,,Grains,piece,10,,,",
    "Tea,r1,,Drinks,piece,20,,,"
  ].join("\n")), /duplicate sku/i);
  assert.throws(() => validateProductCodes([{ sku: "r1" }], [{ sku: "R1" }]), /already in use/);
});
