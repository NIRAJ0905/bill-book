(() => {
  "use strict";
  const money = (paise) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const escapeXml = (value) => String(value || "").replace(/[<>&'"]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[char]);

  function createSvg(settings, bill, qrDataUrl) {
    const lines = bill.items.map((item, index) => {
      const y = 438 + index * 54;
      return `<text x="64" y="${y}" font-size="19" fill="#263a31">${escapeXml(item.name)}</text><text x="602" y="${y}" text-anchor="end" font-size="18" fill="#65736c">${item.quantity} × ${money(item.unitPricePaise)}</text><text x="836" y="${y}" text-anchor="end" font-size="19" font-weight="700" fill="#263a31">${money(item.lineTotalPaise)}</text>`;
    }).join("");
    const rowsEnd = 438 + bill.items.length * 54;
    const totalsStart = rowsEnd + 36;
    const qrMarkup = qrDataUrl ? `<rect x="64" y="${totalsStart + 148}" width="132" height="132" rx="12" fill="#fff" stroke="#e5e9e5"/><image href="${qrDataUrl}" x="72" y="${totalsStart + 156}" width="116" height="116"/><text x="218" y="${totalsStart + 202}" font-size="19" font-weight="700" fill="#263a31">Scan to pay</text><text x="218" y="${totalsStart + 232}" font-size="15" fill="#65736c">${escapeXml(settings.upiId)}</text>` : "";
    const height = totalsStart + (qrDataUrl ? 312 : 174);
    const shopName = escapeXml(settings.name || "Your Shop");
    const address = escapeXml(settings.address || "");
    const phone = escapeXml(settings.phone || "");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${height}" viewBox="0 0 900 ${height}"><rect width="900" height="${height}" fill="#f3f5f2"/><rect x="24" y="24" width="852" height="${height - 48}" rx="24" fill="#fff"/><path d="M48 24h804a24 24 0 0 1 24 24v12H24V48a24 24 0 0 1 24-24" fill="#126647"/><text x="64" y="128" font-size="38" font-weight="700" fill="#182c23">${shopName}</text>${address ? `<text x="64" y="164" font-size="16" fill="#65736c">${address}</text>` : ""}${phone ? `<text x="64" y="190" font-size="16" fill="#65736c">${phone}</text>` : ""}<text x="64" y="258" font-size="28" font-weight="700" fill="#182c23">INVOICE</text><text x="836" y="258" text-anchor="end" font-size="17" font-weight="700" fill="#126647">${escapeXml(bill.billNumber)}</text><text x="64" y="294" font-size="16" fill="#65736c">${new Date(bill.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</text><path d="M64 326h772" stroke="#e5e9e5"/><text x="64" y="372" font-size="14" font-weight="700" fill="#87938c">ITEM</text><text x="602" y="372" text-anchor="end" font-size="14" font-weight="700" fill="#87938c">QTY × PRICE</text><text x="836" y="372" text-anchor="end" font-size="14" font-weight="700" fill="#87938c">AMOUNT</text>${lines}<path d="M64 ${rowsEnd}h772" stroke="#e5e9e5"/><text x="598" y="${totalsStart}" text-anchor="end" font-size="17" fill="#65736c">Subtotal</text><text x="836" y="${totalsStart}" text-anchor="end" font-size="17" fill="#263a31">${money(bill.subtotalPaise)}</text><text x="598" y="${totalsStart + 34}" text-anchor="end" font-size="17" fill="#65736c">Discount</text><text x="836" y="${totalsStart + 34}" text-anchor="end" font-size="17" fill="#263a31">− ${money(bill.discountPaise)}</text><text x="598" y="${totalsStart + 68}" text-anchor="end" font-size="17" fill="#65736c">Tax (${bill.taxRate}%)</text><text x="836" y="${totalsStart + 68}" text-anchor="end" font-size="17" fill="#263a31">${money(bill.taxPaise)}</text><path d="M620 ${totalsStart + 92}h216" stroke="#e5e9e5"/><text x="598" y="${totalsStart + 128}" text-anchor="end" font-size="22" font-weight="700" fill="#182c23">TOTAL DUE</text><text x="836" y="${totalsStart + 128}" text-anchor="end" font-size="26" font-weight="700" fill="#126647">${money(bill.totalPaise)}</text>${qrMarkup}<text x="450" y="${height - 46}" text-anchor="middle" font-size="15" fill="#87938c">Thank you for shopping with us!</text></svg>`;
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
    element.replaceChildren(title, details, number, summary, total);
  }

  window.BillBookInvoice = { createSvg, createBlob, renderPreview, money };
})();
