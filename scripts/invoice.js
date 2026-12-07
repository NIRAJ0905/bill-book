(() => {
  "use strict";
  const money = (paise) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const escapeXml = (value) => String(value || "").replace(/[<>&'"]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[char]);
  const dueDateSafe = (value) => typeof value === "string" ? value : "";

  function createSvg(settings, bill, qrDataUrl) {
    const color = /^#[0-9a-f]{6}$/i.test(settings.invoiceColor) ? settings.invoiceColor : "#e87827";
    const template = ["classic", "minimal", "thermal"].includes(settings.invoiceTemplate) ? settings.invoiceTemplate : "classic";
    const width = template === "thermal" ? 420 : 900;
    const isThermal = template === "thermal";
    const itemHeight = isThermal ? 42 : 54;
    const startY = isThermal ? 210 : 438;
    const lines = bill.items.map((item, index) => {
      const y = startY + index * itemHeight;
      const quantity = Number(item.quantity).toLocaleString("en-IN", { maximumFractionDigits: 3 });
      if (isThermal) return `<text x="24" y="${y}" font-size="13" fill="#263a31">${escapeXml(item.name)}</text><text x="396" y="${y}" text-anchor="end" font-size="12" fill="#263a31">${quantity} × ${money(item.unitPricePaise)} = ${money(item.lineTotalPaise)}</text>`;
      return `<text x="64" y="${y}" font-size="19" fill="#263a31">${escapeXml(item.name)}</text><text x="602" y="${y}" text-anchor="end" font-size="18" fill="#65736c">${quantity} ${escapeXml(item.unit || "piece")} × ${money(item.unitPricePaise)}</text><text x="836" y="${y}" text-anchor="end" font-size="19" font-weight="700" fill="#263a31">${money(item.lineTotalPaise)}</text>`;
    }).join("");
    const rowsEnd = startY + bill.items.length * itemHeight;
    const totalsStart = rowsEnd + (isThermal ? 28 : 36);
    const shopName = escapeXml(settings.name || "Your Shop");
    const address = escapeXml(settings.address || "");
    const phone = escapeXml(settings.phone || "");
    const gstin = escapeXml(settings.gstin || "");
    const terms = escapeXml(settings.terms || "");
    const customerLines = [
      bill.customerName ? `Customer: ${bill.customerName}` : "",
      bill.customerPhone ? `Mobile: ${bill.customerPhone}` : "",
      bill.paymentStatus ? `Payment: ${bill.paymentStatus}${bill.paymentMethod ? ` · ${bill.paymentMethod}` : ""}` : "",
      bill.dueDate ? `Due date: ${new Date(`${dueDateSafe(bill.dueDate)}T12:00:00`).toLocaleDateString("en-IN")}` : "",
      bill.notes ? `Note: ${bill.notes}` : ""
    ].filter(Boolean);
    const taxFormat = settings.taxFormat || "exclusive";
    let taxLines = "";
    if (taxFormat === "cgst-sgst") {
      const half = Math.floor((bill.taxPaise || 0) / 2);
      taxLines = `<text x="${isThermal ? 24 : 598}" y="${totalsStart + (isThermal ? 58 : 68)}" ${isThermal ? "" : 'text-anchor="end"' } font-size="${isThermal ? 12 : 17}" fill="#65736c">CGST (${Number(bill.taxRate || 0) / 2}%)</text><text x="${isThermal ? 396 : 836}" y="${totalsStart + (isThermal ? 58 : 68)}" text-anchor="end" font-size="${isThermal ? 12 : 17}" fill="#263a31">${money(half)}</text><text x="${isThermal ? 24 : 598}" y="${totalsStart + (isThermal ? 76 : 102)}" ${isThermal ? "" : 'text-anchor="end"' } font-size="${isThermal ? 12 : 17}" fill="#65736c">SGST (${Number(bill.taxRate || 0) / 2}%)</text><text x="${isThermal ? 396 : 836}" y="${totalsStart + (isThermal ? 76 : 102)}" text-anchor="end" font-size="${isThermal ? 12 : 17}" fill="#263a31">${money((bill.taxPaise || 0) - half)}</text>`;
    } else if (taxFormat === "igst") {
      taxLines = `<text x="${isThermal ? 24 : 598}" y="${totalsStart + (isThermal ? 58 : 68)}" ${isThermal ? "" : 'text-anchor="end"' } font-size="${isThermal ? 12 : 17}" fill="#65736c">IGST (${bill.taxRate || 0}%)</text><text x="${isThermal ? 396 : 836}" y="${totalsStart + (isThermal ? 58 : 68)}" text-anchor="end" font-size="${isThermal ? 12 : 17}" fill="#263a31">${money(bill.taxPaise || 0)}</text>`;
    } else {
      taxLines = `<text x="${isThermal ? 24 : 598}" y="${totalsStart + (isThermal ? 58 : 68)}" ${isThermal ? "" : 'text-anchor="end"' } font-size="${isThermal ? 12 : 17}" fill="#65736c">${taxFormat === "inclusive" ? "GST (included)" : `Tax (${bill.taxRate || 0}%)`}</text><text x="${isThermal ? 396 : 836}" y="${totalsStart + (isThermal ? 58 : 68)}" text-anchor="end" font-size="${isThermal ? 12 : 17}" fill="#263a31">${money(bill.taxPaise || 0)}</text>`;
    }
    if (isThermal) {
      const height = totalsStart + 240;
      const logo = settings.logoDataUrl ? `<image href="${escapeXml(settings.logoDataUrl)}" x="186" y="20" width="48" height="48" preserveAspectRatio="xMidYMid meet"/>` : "";
      const qr = qrDataUrl ? `<image href="${escapeXml(qrDataUrl)}" x="160" y="${height - 170}" width="100" height="100"/>` : "";
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#fff"/>${logo}<text x="210" y="92" text-anchor="middle" font-size="20" font-weight="700" fill="#263a31">${shopName}</text><text x="210" y="112" text-anchor="middle" font-size="11" fill="#65736c">${address}</text><text x="210" y="128" text-anchor="middle" font-size="11" fill="#65736c">${phone}${gstin ? ` · GSTIN ${gstin}` : ""}</text><text x="24" y="158" font-size="14" font-weight="700" fill="${color}">${bill.billType === "credit" ? "CREDIT NOTE" : "INVOICE"}</text><text x="396" y="158" text-anchor="end" font-size="12" fill="#263a31">${escapeXml(bill.billNumber)}</text><path d="M24 178h372" stroke="#dfe5df"/><text x="24" y="198" font-size="11" fill="#87938c">ITEMS</text>${lines}<path d="M24 ${rowsEnd}h372" stroke="#dfe5df"/><text x="24" y="${totalsStart}" font-size="12" fill="#65736c">Subtotal</text><text x="396" y="${totalsStart}" text-anchor="end" font-size="12" fill="#263a31">${money(bill.subtotalPaise)}</text><text x="24" y="${totalsStart + 28}" font-size="12" fill="#65736c">Discount</text><text x="396" y="${totalsStart + 28}" text-anchor="end" font-size="12" fill="#263a31">− ${money(bill.discountPaise)}</text>${taxLines}<text x="24" y="${totalsStart + 108}" font-size="15" font-weight="700" fill="#263a31">${bill.billType === "credit" ? "CREDIT AMOUNT" : "TOTAL"}</text><text x="396" y="${totalsStart + 108}" text-anchor="end" font-size="16" font-weight="700" fill="${color}">${money(bill.totalPaise)}</text>${qr}${terms ? `<text x="210" y="${height - 54}" text-anchor="middle" font-size="10" fill="#65736c">${terms}</text>` : ""}<text x="210" y="${height - 28}" text-anchor="middle" font-size="11" fill="#87938c">Thank you!</text></svg>`;
    }
    const height = totalsStart + 300 + customerLines.length * 24;
    const logo = settings.logoDataUrl ? `<image href="${escapeXml(settings.logoDataUrl)}" x="64" y="48" width="96" height="96" preserveAspectRatio="xMidYMid meet"/>` : "";
    const titleX = settings.logoDataUrl ? 176 : 64;
    const qr = qrDataUrl ? `<rect x="64" y="${height - 210}" width="132" height="132" rx="12" fill="#fff" stroke="#e5e9e5"/><image href="${escapeXml(qrDataUrl)}" x="72" y="${height - 202}" width="116" height="116"/><text x="218" y="${height - 150}" font-size="19" font-weight="700" fill="#263a31">Scan to pay</text><text x="218" y="${height - 120}" font-size="15" fill="#65736c">${escapeXml(settings.upiId)}</text>` : "";
    const customerMarkup = customerLines.map((line, index) => `<text x="64" y="${totalsStart + 176 + index * 24}" font-size="15" fill="#65736c">${escapeXml(line)}</text>`).join("");
    const signature = settings.signatureDataUrl ? `<image href="${escapeXml(settings.signatureDataUrl)}" x="650" y="${height - 210}" width="160" height="70" preserveAspectRatio="xMidYMid meet"/>` : "";
    const stamp = settings.stampDataUrl ? `<image href="${escapeXml(settings.stampDataUrl)}" x="690" y="${height - 150}" width="110" height="110" opacity=".75"/>` : "";
    const signatureName = escapeXml(settings.signatureName || "");
    const stampText = escapeXml(settings.stampText || "");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${height}" viewBox="0 0 900 ${height}"><rect width="900" height="${height}" fill="${template === "minimal" ? "#fff" : "#fff8f3"}"/><rect x="24" y="24" width="852" height="${height - 48}" rx="${template === "minimal" ? 0 : 24}" fill="#fff"/>${template === "minimal" ? "" : `<path d="M48 24h804a24 24 0 0 1 24 24v12H24V48a24 24 0 0 1 24-24" fill="${color}"/>`}${logo}<text x="${titleX}" y="128" font-size="38" font-weight="700" fill="#182c23">${shopName}</text>${address ? `<text x="${titleX}" y="164" font-size="16" fill="#65736c">${address}</text>` : ""}${phone ? `<text x="${titleX}" y="190" font-size="16" fill="#65736c">${phone}</text>` : ""}${gstin ? `<text x="${titleX}" y="214" font-size="15" font-weight="700" fill="#65736c">GSTIN: ${gstin}</text>` : ""}<text x="64" y="258" font-size="28" font-weight="700" fill="#182c23">${bill.billType === "credit" ? "CREDIT NOTE" : "INVOICE"}</text><text x="836" y="258" text-anchor="end" font-size="17" font-weight="700" fill="${color}">${escapeXml(bill.billNumber)}</text><text x="64" y="294" font-size="16" fill="#65736c">${new Date(bill.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</text><path d="M64 326h772" stroke="#e5e9e5"/><text x="64" y="372" font-size="14" font-weight="700" fill="#87938c">ITEM</text><text x="602" y="372" text-anchor="end" font-size="14" font-weight="700" fill="#87938c">QTY × PRICE</text><text x="836" y="372" text-anchor="end" font-size="14" font-weight="700" fill="#87938c">AMOUNT</text>${lines}<path d="M64 ${rowsEnd}h772" stroke="#e5e9e5"/><text x="598" y="${totalsStart}" text-anchor="end" font-size="17" fill="#65736c">Subtotal</text><text x="836" y="${totalsStart}" text-anchor="end" font-size="17" fill="#263a31">${money(bill.subtotalPaise)}</text><text x="598" y="${totalsStart + 34}" text-anchor="end" font-size="17" fill="#65736c">Discount</text><text x="836" y="${totalsStart + 34}" text-anchor="end" font-size="17" fill="#263a31">− ${money(bill.discountPaise)}</text>${taxLines}<text x="598" y="${totalsStart + 128}" text-anchor="end" font-size="22" font-weight="700" fill="#182c23">${bill.billType === "credit" ? "CREDIT AMOUNT" : "TOTAL DUE"}</text><text x="836" y="${totalsStart + 128}" text-anchor="end" font-size="26" font-weight="700" fill="${color}">${money(bill.totalPaise)}</text>${bill.amountPaidPaise > 0 ? `<text x="598" y="${totalsStart + 162}" text-anchor="end" font-size="17" fill="#65736c">Amount paid</text><text x="836" y="${totalsStart + 162}" text-anchor="end" font-size="17" fill="#263a31">${money(bill.amountPaidPaise)}</text>` : ""}${bill.balancePaise > 0 ? `<text x="598" y="${totalsStart + 196}" text-anchor="end" font-size="17" font-weight="700" fill="${color}">Balance due</text><text x="836" y="${totalsStart + 196}" text-anchor="end" font-size="17" font-weight="700" fill="${color}">${money(bill.balancePaise)}</text>` : ""}${customerMarkup}${qr}${signature}${signatureName ? `<text x="730" y="${height - 128}" text-anchor="middle" font-size="13" fill="#263a31">${signatureName}</text>` : ""}${stamp}${stampText ? `<text x="745" y="${height - 78}" text-anchor="middle" font-size="12" font-weight="700" fill="${color}">${stampText}</text>` : ""}${terms ? `<text x="64" y="${height - 46}" font-size="12" fill="#65736c">Terms: ${terms}</text>` : `<text x="450" y="${height - 46}" text-anchor="middle" font-size="15" fill="#87938c">Thank you for shopping with us!</text>`}</svg>`;
  }

  async function createBlob(settings, bill, qrDataUrl) {
    const svg = createSvg(settings, bill, qrDataUrl);
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    if (typeof Image === "function") {
      const url = URL.createObjectURL(blob);
      const image = new Image();
      try {
        await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = () => reject(new Error("Could not render the bill image."));
          image.src = url;
        });
      } finally {
        URL.revokeObjectURL(url);
      }
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare the bill image.");
      context.drawImage(image, 0, 0);
      return new Promise((resolve, reject) => canvas.toBlob((image) => image ? resolve(image) : reject(new Error("Could not create the bill image.")), "image/png"));
    }
    return blob;
  }

  function renderPreview(element, settings, bill) {
    const title = document.createElement("strong");
    title.textContent = settings.name || "Your Shop";
    const header = [];
    if (settings.logoDataUrl) {
      const logo = document.createElement("img");
      logo.className = "preview-logo";
      logo.src = settings.logoDataUrl;
      logo.alt = "Company logo";
      header.push(logo);
    }
    header.push(title);
    const details = document.createElement("span");
    details.textContent = [settings.address, settings.phone].filter(Boolean).join(" · ");
    const number = document.createElement("span");
    number.className = "preview-bill-number";
    number.textContent = bill.billNumber;
    const total = document.createElement("strong");
    total.className = "preview-total";
    total.textContent = money(bill.totalPaise);
    const summary = document.createElement("span");
    summary.textContent = `${bill.items.length} ${bill.items.length === 1 ? "item" : "items"} · ${new Date(bill.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`;
    const customer = document.createElement("span");
    customer.textContent = [bill.customerName, bill.customerPhone].filter(Boolean).join(" · ") || "Walk-in customer";
    const payment = document.createElement("span");
    const status = bill.paymentStatus || "paid";
    payment.textContent = `${status.toUpperCase()} · ${bill.paymentMethod || "Cash"}${bill.dueDate ? ` · Due ${new Date(`${bill.dueDate}T12:00:00`).toLocaleDateString("en-IN")}` : ""}`;
    const paid = document.createElement("span");
    paid.textContent = `Amount paid: ${money(bill.amountPaidPaise || 0)}`;
    const balance = document.createElement("span");
    balance.textContent = `Balance due: ${money(bill.balancePaise || 0)}`;
    const loyalty = document.createElement("span");
    loyalty.textContent = bill.loyaltyDiscountPaise > 0
      ? `Loyalty discount: ${bill.loyaltyDiscountPercent}% · ${money(bill.loyaltyDiscountPaise)}`
      : "";
    if (settings.gstin) {
      const gstin = document.createElement("span");
      gstin.textContent = `GSTIN: ${settings.gstin}`;
      header.push(gstin);
    }
    element.replaceChildren(...header, details, number, summary, customer, payment, paid, ...(loyalty.textContent ? [loyalty] : []), balance, total);
  }

  const api = { createSvg, createBlob, renderPreview, money };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.BillBookInvoice = api;
})();
