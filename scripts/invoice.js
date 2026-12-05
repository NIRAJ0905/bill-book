(() => {
  "use strict";
  const money = (paise) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const escapeXml = (value) => String(value || "").replace(/[<>&'"]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[char]);

  function createSvg(settings, bill, qrDataUrl) {
    const lines = bill.items.map((item, index) => {
      const y = 438 + index * 54;
      const quantity = Number(item.quantity).toLocaleString("en-IN", { maximumFractionDigits: 3 });
      return `<text x="64" y="${y}" font-size="19" fill="#263a31">${escapeXml(item.name)}</text><text x="602" y="${y}" text-anchor="end" font-size="18" fill="#65736c">${quantity} ${escapeXml(item.unit || "piece")} × ${money(item.unitPricePaise)}</text><text x="836" y="${y}" text-anchor="end" font-size="19" font-weight="700" fill="#263a31">${money(item.lineTotalPaise)}</text>`;
    }).join("");
    const rowsEnd = 438 + bill.items.length * 54;
    const totalsStart = rowsEnd + 36;
    const qrMarkup = qrDataUrl ? `<rect x="64" y="${totalsStart + 148}" width="132" height="132" rx="12" fill="#fff" stroke="#e5e9e5"/><image href="${qrDataUrl}" x="72" y="${totalsStart + 156}" width="116" height="116"/><text x="218" y="${totalsStart + 202}" font-size="19" font-weight="700" fill="#263a31">Scan to pay</text><text x="218" y="${totalsStart + 232}" font-size="15" fill="#65736c">${escapeXml(settings.upiId)}</text>` : "";
    const customerLines = [
      bill.customerName ? `Customer: ${bill.customerName}` : "",
      bill.customerPhone ? `Mobile: ${bill.customerPhone}` : "",
      bill.paymentStatus ? `Payment: ${bill.paymentStatus}${bill.paymentMethod ? ` · ${bill.paymentMethod}` : ""}` : "",
      bill.dueDate ? `Due date: ${new Date(`${bill.dueDate}T12:00:00`).toLocaleDateString("en-IN")}` : "",
      bill.notes ? `Note: ${bill.notes}` : ""
    ].filter(Boolean);
    const extraHeight = customerLines.length * 24;
    const height = totalsStart + extraHeight + (qrDataUrl ? 312 : 174);
    const shopName = escapeXml(settings.name || "Your Shop");
    const address = escapeXml(settings.address || "");
    const phone = escapeXml(settings.phone || "");
    const customerMarkup = customerLines.map((line, index) => `<text x="64" y="${totalsStart + 176 + index * 24}" font-size="15" fill="#65736c">${escapeXml(line)}</text>`).join("");
    const paidMarkup = bill.amountPaidPaise > 0 ? `<text x="598" y="${totalsStart + 150}" text-anchor="end" font-size="17" fill="#65736c">Amount paid</text><text x="836" y="${totalsStart + 150}" text-anchor="end" font-size="17" fill="#263a31">${money(bill.amountPaidPaise)}</text>` : "";
    const balanceMarkup = bill.balancePaise > 0 ? `<text x="598" y="${totalsStart + 162}" text-anchor="end" font-size="17" font-weight="700" fill="#a65b18">Balance due</text><text x="836" y="${totalsStart + 162}" text-anchor="end" font-size="17" font-weight="700" fill="#a65b18">${money(bill.balancePaise)}</text>` : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${height}" viewBox="0 0 900 ${height}"><rect width="900" height="${height}" fill="#fff8f3"/><rect x="24" y="24" width="852" height="${height - 48}" rx="24" fill="#fff"/><path d="M48 24h804a24 24 0 0 1 24 24v12H24V48a24 24 0 0 1 24-24" fill="#e87827"/><text x="64" y="128" font-size="38" font-weight="700" fill="#182c23">${shopName}</text>${address ? `<text x="64" y="164" font-size="16" fill="#65736c">${address}</text>` : ""}${phone ? `<text x="64" y="190" font-size="16" fill="#65736c">${phone}</text>` : ""}<text x="64" y="258" font-size="28" font-weight="700" fill="#182c23">${bill.billType === "credit" ? "CREDIT NOTE" : "INVOICE"}</text><text x="836" y="258" text-anchor="end" font-size="17" font-weight="700" fill="#e87827">${escapeXml(bill.billNumber)}</text><text x="64" y="294" font-size="16" fill="#65736c">${new Date(bill.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</text><path d="M64 326h772" stroke="#e5e9e5"/><text x="64" y="372" font-size="14" font-weight="700" fill="#87938c">ITEM</text><text x="602" y="372" text-anchor="end" font-size="14" font-weight="700" fill="#87938c">QTY × PRICE</text><text x="836" y="372" text-anchor="end" font-size="14" font-weight="700" fill="#87938c">AMOUNT</text>${lines}<path d="M64 ${rowsEnd}h772" stroke="#e5e9e5"/><text x="598" y="${totalsStart}" text-anchor="end" font-size="17" fill="#65736c">Subtotal</text><text x="836" y="${totalsStart}" text-anchor="end" font-size="17" fill="#263a31">${money(bill.subtotalPaise)}</text><text x="598" y="${totalsStart + 34}" text-anchor="end" font-size="17" fill="#65736c">Discount</text><text x="836" y="${totalsStart + 34}" text-anchor="end" font-size="17" fill="#263a31">− ${money(bill.discountPaise)}</text><text x="598" y="${totalsStart + 68}" text-anchor="end" font-size="17" fill="#65736c">Tax (${bill.taxRate}%)</text><text x="836" y="${totalsStart + 68}" text-anchor="end" font-size="17" fill="#263a31">${money(bill.taxPaise)}</text><path d="M620 ${totalsStart + 92}h216" stroke="#e5e9e5"/><text x="598" y="${totalsStart + 128}" text-anchor="end" font-size="22" font-weight="700" fill="#182c23">${bill.billType === "credit" ? "CREDIT AMOUNT" : "TOTAL DUE"}</text><text x="836" y="${totalsStart + 128}" text-anchor="end" font-size="26" font-weight="700" fill="#e87827">${money(bill.totalPaise)}</text>${paidMarkup}${balanceMarkup}${customerMarkup}${qrMarkup}<text x="450" y="${height - 46}" text-anchor="middle" font-size="15" fill="#87938c">Thank you for shopping with us!</text></svg>`;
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
    element.replaceChildren(title, details, number, summary, customer, payment, paid, ...(loyalty.textContent ? [loyalty] : []), balance, total);
  }

  window.BillBookInvoice = { createSvg, createBlob, renderPreview, money };
})();
