(() => {
  "use strict";
  const UNITS = ["piece", "kg", "litre", "box"];
  const DECIMAL_UNITS = new Set(["kg", "litre"]);
  const SCALE = 1000;

  function quantityToMilli(value, unit = "piece", allowZero = false) {
    const quantity = Number(value);
    if (!Number.isFinite(quantity) || quantity < (allowZero ? 0 : Number.EPSILON) || quantity > 99999) {
      throw new RangeError(`Quantity must be ${allowZero ? "zero or greater" : "greater than zero"} and no more than 99,999.`);
    }
    if (!UNITS.includes(unit)) throw new RangeError("Choose a valid product unit.");
    if (!DECIMAL_UNITS.has(unit) && !Number.isInteger(quantity)) {
      throw new RangeError(`${unit === "box" ? "Box" : "Piece"} quantities must be whole numbers.`);
    }
    const milli = Math.round(quantity * SCALE);
    if ((!allowZero && milli < 1) || Math.abs(quantity * SCALE - milli) > 1e-7) {
      throw new RangeError("Quantity can have at most 3 decimal places.");
    }
    return milli;
  }

  function quantityFromMilli(value) {
    return (Number(value) || 0) / SCALE;
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;
    for (let index = 0; index < text.length; index += 1) {
      const character = text[index];
      if (quoted) {
        if (character === '"' && text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else if (character === '"') {
          quoted = false;
        } else {
          field += character;
        }
      } else if (character === '"' && field === "") {
        quoted = true;
      } else if (character === ",") {
        row.push(field);
        field = "";
      } else if (character === "\n" || character === "\r") {
        if (character === "\r" && text[index + 1] === "\n") index += 1;
        row.push(field);
        if (row.some((cell) => cell.trim())) rows.push(row);
        row = [];
        field = "";
      } else {
        field += character;
      }
    }
    if (quoted) throw new RangeError("CSV contains an unclosed quoted field.");
    row.push(field);
    if (row.some((cell) => cell.trim())) rows.push(row);
    return rows;
  }

  function parseProductCsv(text) {
    const rows = parseCsv(String(text).replace(/^\uFEFF/, ""));
    if (rows.length < 2) throw new RangeError("CSV must include a header and at least one product.");
    const headers = rows[0].map((header) => header.trim().toLowerCase());
    const required = ["name", "sku", "barcode", "category", "unit", "price", "costprice", "stock", "lowstockthreshold"];
    if (new Set(headers).size !== headers.length || required.some((header) => !headers.includes(header))) {
      throw new RangeError(`CSV headers must include: ${required.join(", ")}.`);
    }
    const column = Object.fromEntries(headers.map((header, index) => [header, index]));
    const parsed = rows.slice(1).map((cells, rowIndex) => {
      const rowNumber = rowIndex + 2;
      const value = (key) => (cells[column[key]] || "").trim();
      const name = value("name");
      const sku = value("sku");
      const barcode = value("barcode");
      const category = value("category");
      const unit = value("unit").toLowerCase() || "piece";
      const price = Number(value("price"));
      const costText = value("costprice");
      const cost = costText === "" ? null : Number(costText);
      const stockText = value("stock");
      const thresholdText = value("lowstockthreshold");
      const stock = stockText === "" ? null : Number(stockText);
      const threshold = thresholdText === "" ? 0 : Number(thresholdText);
      try {
        if (cells.length > headers.length && cells.slice(headers.length).some((cell) => cell.trim())) throw new RangeError("Row has more values than the header.");
        if (!name || name.length > 100) throw new RangeError("Name is required and must be at most 100 characters.");
        if (sku.length > 60 || barcode.length > 80 || category.length > 60) throw new RangeError("SKU, barcode, or category is too long.");
        if (!Number.isFinite(price) || price <= 0 || price > 9999999) throw new RangeError("Price must be greater than zero and at most 9,999,999.");
        if (cost !== null && (!Number.isFinite(cost) || cost < 0 || cost > 9999999)) throw new RangeError("Cost price must be blank or between zero and 9,999,999.");
        if (stock !== null && stock < 0) throw new RangeError("Stock cannot be negative.");
        if (!Number.isFinite(threshold) || threshold < 0) throw new RangeError("Low-stock threshold cannot be negative.");
        if (!UNITS.includes(unit)) throw new RangeError("Unit must be piece, kg, litre, or box.");
        if (stock !== null) quantityToMilli(stock, unit, true);
        return {
          name,
          sku,
          barcode,
          category,
          unit,
          pricePaise: Math.round((price + Number.EPSILON) * 100),
          costPricePaise: cost === null ? null : Math.round((cost + Number.EPSILON) * 100),
          trackStock: stock !== null,
          stockMilli: stock === null ? null : quantityToMilli(stock, unit, true),
          lowStockMilli: quantityToMilli(threshold, unit, true)
        };
      } catch (error) {
        throw new RangeError(`CSV row ${rowNumber}: ${error.message}`);
      }
    });
    const seen = new Set();
    parsed.forEach((product, index) => {
      for (const [kind, code] of [["SKU", product.sku], ["Barcode", product.barcode]]) {
        const key = `${kind}:${code.toLocaleLowerCase()}`;
        if (!code) continue;
        if (seen.has(key)) throw new RangeError(`CSV row ${index + 2}: duplicate ${kind.toLowerCase()} "${code}".`);
        seen.add(key);
      }
    });
    return parsed;
  }

  function escapeCsv(value) {
    const text = value == null ? "" : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function exportProductCsv(products) {
    const rows = [["name", "sku", "barcode", "category", "unit", "price", "costPrice", "stock", "lowStockThreshold"]];
    products.forEach((product) => rows.push([
      product.name,
      product.sku,
      product.barcode,
      product.category,
      product.unit || "piece",
      (product.pricePaise / 100).toFixed(2),
      Number.isSafeInteger(product.costPricePaise) ? (product.costPricePaise / 100).toFixed(2) : "",
      product.trackStock ? quantityFromMilli(product.stockMilli).toString() : "",
      product.trackStock && product.lowStockMilli ? quantityFromMilli(product.lowStockMilli).toString() : ""
    ]));
    return rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n");
  }

  function validateProductCodes(products, existingProducts = []) {
    for (const field of ["sku", "barcode"]) {
      const seen = new Set(existingProducts.map((product) => String(product[field] || "").trim().toLocaleLowerCase()).filter(Boolean));
      for (const product of products) {
        const code = String(product[field] || "").trim().toLocaleLowerCase();
        if (code && seen.has(code)) throw new RangeError(`The ${field === "sku" ? "SKU" : "barcode"} "${product[field]}" is already in use.`);
        if (code) seen.add(code);
      }
    }
  }

  const api = { UNITS, quantityToMilli, quantityFromMilli, parseCsv, parseProductCsv, exportProductCsv, validateProductCodes };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.BillBookInventory = api;
})();
