(() => {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const money = BillBookInvoice.money;
  const dateKey = (date = new Date()) => `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const state = { products: [], bills: [], settings: null, activeBill: null, activeQr: null, activeStockProduct: null, toastTimer: null };
  const productDialog = $("#product-dialog");
  const billDialog = $("#bill-dialog");
  const invoiceDialog = $("#invoice-dialog");
  const paymentDialog = $("#payment-dialog");
  const stockDialog = $("#stock-dialog");
  const productForm = $("#product-form");
  const billForm = $("#bill-form");
  const stockForm = $("#stock-form");

  function showError(error) {
    console.error(error);
    showToast(error.message || "Something went wrong. Please try again.");
  }

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove("visible"), 3200);
  }

  function showView(name) {
    $$(".view").forEach((view) => view.classList.toggle("active", view.id === `view-${name}`));
    $$(".nav-link[data-view]").forEach((button) => button.classList.toggle("active", button.dataset.view === name));
    $("#page-title").textContent = ({ dashboard: "Overview", products: "Products", history: "Bill history", reports: "Reports", settings: "Shop settings" })[name] || "Overview";
    if (name === "products") renderProducts();
    if (name === "history") renderBills();
    if (name === "reports") renderReports();
    if (name === "dashboard") renderDashboard();
    if (window.location.hash !== `#${name}`) window.history.replaceState(null, "", `#${name}`);
    document.title = `${({ dashboard: "Overview", products: "Products", history: "Bill history", reports: "Reports", settings: "Shop settings" })[name] || "Bill Book"} — Bill Book`;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setNetworkStatus() {
    const card = $(".offline-card");
    if (!card) return;
    const online = navigator.onLine;
    card.classList.toggle("is-offline", !online);
    $("strong", card).textContent = online ? "Works offline" : "Working offline";
    $("small", card).textContent = online ? "Your data stays on this device" : "Your saved data is still available";
  }

  function setGreeting() {
    const hour = new Date().getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    const heading = $("#view-dashboard h1");
    if (heading) {
      heading.replaceChildren(document.createTextNode(greeting), Object.assign(document.createElement("span"), { className: "title-period", textContent: "." }));
    }
  }

  function formatQuantity(quantity, unit) {
    return `${Number(quantity).toLocaleString("en-IN", { maximumFractionDigits: 3 })} ${unit || "piece"}`;
  }

  function openProduct(product) {
    productForm.reset();
    $("#product-error").textContent = "";
    productForm.elements.id.value = product ? product.id : "";
    productForm.elements.name.value = product ? product.name : "";
    productForm.elements.price.value = product ? (product.pricePaise / 100).toFixed(2) : "";
    productForm.elements.costPrice.value = product && Number.isSafeInteger(product.costPricePaise) ? (product.costPricePaise / 100).toFixed(2) : "";
    productForm.elements.category.value = product ? product.category || "" : "";
    productForm.elements.sku.value = product ? product.sku || "" : "";
    productForm.elements.barcode.value = product ? product.barcode || "" : "";
    productForm.elements.unit.value = product ? product.unit || "piece" : "piece";
    productForm.elements.unit.disabled = Boolean(product && product.trackStock);
    const quantityStep = ["kg", "litre"].includes(productForm.elements.unit.value) ? "0.001" : "1";
    productForm.elements.openingStock.step = quantityStep;
    productForm.elements.lowStock.step = quantityStep;
    productForm.elements.openingStock.value = product && product.trackStock ? String(BillBookInventory.quantityFromMilli(product.stockMilli)) : "";
    productForm.elements.openingStock.disabled = Boolean(product);
    productForm.elements.openingStock.placeholder = product ? (product.trackStock ? "Manage in Adjust stock" : "Manage in Adjust stock") : "Optional";
    productForm.elements.lowStock.value = product ? String(BillBookInventory.quantityFromMilli(product.lowStockMilli || 0)) : "0";
    $("#stock-form-hint").textContent = product
      ? "Use Adjust stock in the product list to set opening stock or record a stock change."
      : "Stock is optional. Tracked products cannot be sold below zero; use Adjust stock to record later changes.";
    $("#product-dialog-title").textContent = product ? "Edit product" : "Add a product";
    productDialog.showModal();
  }

  function renderProducts() {
    const query = $("#product-search").value.trim().toLocaleLowerCase();
    const categoryFilter = $("#category-filter").value;
    const categories = [...new Set(state.products.map((product) => product.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const currentCategory = categoryFilter;
    $("#category-filter").replaceChildren(new Option("All categories", ""), ...categories.map((category) => new Option(category, category)));
    $("#category-filter").value = categories.includes(currentCategory) ? currentCategory : "";
    const products = state.products.filter((product) => {
      const searchText = [product.name, product.sku, product.barcode, product.category].filter(Boolean).join(" ").toLocaleLowerCase();
      return searchText.includes(query) && (!$("#category-filter").value || product.category === $("#category-filter").value);
    });
    productForm.elements.unit.addEventListener("change", () => {
      const step = ["kg", "litre"].includes(productForm.elements.unit.value) ? "0.001" : "1";
      productForm.elements.openingStock.step = step;
      productForm.elements.lowStock.step = step;
    });
    $("#products-count-pill").textContent = String(products.length);
    $("#product-count").textContent = String(state.products.length);
    const lowStockProducts = state.products.filter((product) => product.trackStock && product.stockMilli <= (product.lowStockMilli || 0));
    $("#stock-alert-summary").textContent = lowStockProducts.length
      ? `${lowStockProducts.length} low-stock ${lowStockProducts.length === 1 ? "alert" : "alerts"} · stock is shown in product units`
      : "Prices are shown in Indian Rupees";
    const tbody = $("#products-table");
    tbody.replaceChildren(...products.map((product) => {
      const row = document.createElement("tr");
      const name = document.createElement("td");
      name.className = "product-name-cell";
      const productName = document.createElement("strong");
      productName.textContent = product.name;
      const productCode = document.createElement("small");
      productCode.textContent = [product.sku && `SKU ${product.sku}`, product.barcode && `Barcode ${product.barcode}`].filter(Boolean).join(" · ");
      name.append(productName);
      if (productCode.textContent) name.append(productCode);
      const category = document.createElement("td");
      category.className = "muted-cell";
      category.textContent = product.category || "Uncategorised";
      const price = document.createElement("td");
      price.className = "amount-cell";
      price.textContent = money(product.pricePaise);
      const cost = document.createElement("td");
      cost.className = "muted-cell";
      cost.textContent = Number.isSafeInteger(product.costPricePaise) ? money(product.costPricePaise) : "Not set";
      const stock = document.createElement("td");
      stock.className = "muted-cell";
      if (product.trackStock) {
        stock.textContent = formatQuantity(BillBookInventory.quantityFromMilli(product.stockMilli), product.unit);
        if (product.stockMilli <= (product.lowStockMilli || 0)) {
          const alert = document.createElement("small");
          alert.className = "stock-low";
          alert.textContent = "Low stock";
          stock.append(alert);
        }
      } else {
        stock.textContent = "Not tracked";
      }
      const actions = document.createElement("td");
      actions.className = "row-actions";
      const adjust = document.createElement("button");
      adjust.className = "row-action";
      adjust.type = "button";
      adjust.textContent = "Adjust stock";
      adjust.addEventListener("click", () => openStockAdjustment(product).catch(showError));
      const edit = document.createElement("button");
      edit.className = "row-action";
      edit.type = "button";
      edit.textContent = "Edit";
      edit.addEventListener("click", () => openProduct(product));
      const remove = document.createElement("button");
      remove.className = "row-action danger-action";
      remove.type = "button";
      remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        if (!window.confirm(`Delete “${product.name}” from your products? Existing bills will not change.`)) return;
        try {
          await BillBookDB.deleteProduct(product.id);
          await refresh();
          showToast("Product deleted.");
        } catch (error) { showError(error); }
      });
      actions.append(adjust, edit, remove);
      row.append(name, category, price, cost, stock, actions);
      return row;
    }));
    const empty = $("#products-empty");
    empty.classList.toggle("hidden", products.length > 0);
    if (!products.length && (query || $("#category-filter").value)) {
      $("strong", empty).textContent = "No matching products";
      $("p", empty).textContent = "Try another search term.";
      $("#empty-add-product").classList.add("hidden");
    } else {
      $("strong", empty).textContent = "No products yet";
      $("p", empty).textContent = "Add your first product to start making bills.";
      $("#empty-add-product").classList.remove("hidden");
    }
  }

  async function openStockAdjustment(product) {
    state.activeStockProduct = product;
    stockForm.reset();
    $("#stock-error").textContent = "";
    $("#stock-dialog-title").textContent = `Adjust ${product.name}`;
    $("#stock-current").textContent = product.trackStock
      ? `Current stock: ${formatQuantity(BillBookInventory.quantityFromMilli(product.stockMilli), product.unit)}`
      : `Stock is not tracked yet. Enter an opening quantity in ${product.unit || "piece"}.`;
    stockForm.elements.stock.value = product.trackStock ? String(BillBookInventory.quantityFromMilli(product.stockMilli)) : "0";
    stockForm.elements.stock.step = ["kg", "litre"].includes(product.unit) ? "0.001" : "1";
    stockForm.elements.stock.min = "0";
    const movements = await BillBookDB.getInventoryMovements(product.id);
    const container = $("#stock-movements");
    if (!movements.length) {
      container.textContent = "No stock activity recorded yet.";
    } else {
      container.replaceChildren(...movements.slice(0, 10).map((movement) => {
        const row = document.createElement("div");
        row.className = "movement-row";
        const details = document.createElement("span");
        const reason = document.createElement("strong");
        reason.textContent = movement.reason;
        const date = document.createElement("small");
        date.textContent = new Date(movement.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
        details.append(reason, date);
        const amount = document.createElement("b");
        amount.textContent = `${movement.deltaMilli > 0 ? "+" : ""}${formatQuantity(BillBookInventory.quantityFromMilli(movement.deltaMilli), product.unit)}`;
        row.append(details, amount);
        return row;
      }));
    }
    stockDialog.showModal();
  }

  function getSales() {
    const todayKey = dateKey();
    const today = state.bills.filter((bill) => dateKey(new Date(bill.createdAt)) === todayKey);
    const todayIds = new Set(today.map((bill) => bill.id));
    const effectiveTotal = (bill) => {
      if (bill.billType === "credit" || bill.paymentStatus === "credit") return 0;
      if (bill.paymentStatus === "paid") return bill.totalPaise;
      if (bill.paymentStatus === "partial") return bill.amountPaidPaise || 0;
      return 0;
    };
    return {
      today,
      todayTotal: today.reduce((sum, bill) => sum + effectiveTotal(bill), 0),
      previousTotal: state.bills.filter((bill) => !todayIds.has(bill.id)).reduce((sum, bill) => sum + effectiveTotal(bill), 0)
    };
  }

  function renderDashboard() {
    const { today, todayTotal } = getSales();
    $("#today-sales").textContent = money(todayTotal);
    $("#today-bill-count").textContent = `${today.length} ${today.length === 1 ? "bill" : "bills"}`;
    $("#total-bills").textContent = String(state.bills.length);
    $("#product-count").textContent = String(state.products.length);
    const recent = $("#recent-bills");
    const bills = state.bills.slice(0, 5);
    if (!bills.length) {
      recent.innerHTML = '<div class="recent-empty"><span class="recent-empty-icon">◷</span><span><strong>No bills just yet</strong><small>Your first sale is only a bill away.</small></span><button class="text-button" data-create-first>Make a bill ↗</button></div>';
      $("[data-create-first]", recent).addEventListener("click", openBill);
      return;
    }
    recent.replaceChildren(...bills.map((bill) => {
      const row = document.createElement("button");
      row.className = "recent-row";
      row.type = "button";
      const mark = document.createElement("span");
      mark.className = "recent-mark";
      mark.textContent = "▤";
      const info = document.createElement("span");
      info.className = "recent-info";
      const number = document.createElement("strong");
      number.textContent = bill.billNumber;
      const sub = document.createElement("small");
      sub.textContent = new Date(bill.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
      info.append(number, sub);
      const amount = document.createElement("strong");
      amount.className = "recent-amount";
      amount.textContent = money(bill.totalPaise);
      row.append(mark, info, amount);
      row.addEventListener("click", () => openSavedBill(bill));
      return row;
    }));
  }

  function renderBills() {
    const query = $("#bill-search").value.trim().toLocaleLowerCase();
    const bills = state.bills.filter((bill) => bill.billNumber.toLocaleLowerCase().includes(query));
    const { todayTotal, previousTotal } = getSales();
    $("#history-today-sales").textContent = money(todayTotal);
    $("#previous-sales").textContent = money(previousTotal);
    $("#history-bill-count").textContent = String(state.bills.length);
    $("#history-outstanding").textContent = money(state.bills.reduce((sum, bill) => sum + (bill.balancePaise || 0), 0));
    $("#bills-count-pill").textContent = String(bills.length);
    const tbody = $("#bills-table");
    tbody.replaceChildren(...bills.map((bill) => {
      const row = document.createElement("tr");
      const number = document.createElement("td");
      number.className = "bill-number-cell";
      number.textContent = bill.billNumber;
      const date = document.createElement("td");
      date.className = "muted-cell";
      date.textContent = new Date(bill.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
      const items = document.createElement("td");
      items.className = "muted-cell";
      const count = bill.items.reduce((sum, item) => sum + item.quantity, 0);
      items.textContent = `${count} ${count === 1 ? "item" : "items"}`;
      const amount = document.createElement("td");
      amount.className = "amount-cell";
      amount.textContent = money(bill.totalPaise);
      const status = bill.paymentStatus || "paid";
      const statusBadge = document.createElement("span");
      statusBadge.className = `bill-status bill-status-${status}`;
      statusBadge.textContent = status === "paid" ? "Paid" : status === "partial" ? "Partial" : status === "credit" ? "Credit" : "Unpaid";
      amount.append(document.createElement("br"), statusBadge);
      const actions = document.createElement("td");
      actions.className = "row-actions";
      const view = document.createElement("button");
      view.className = "row-action";
      view.type = "button";
      view.textContent = "View ↗";
      view.addEventListener("click", () => openSavedBill(bill));
      const duplicate = document.createElement("button");
      duplicate.className = "row-action";
      duplicate.type = "button";
      duplicate.textContent = "Duplicate";
      duplicate.addEventListener("click", () => openBill(bill));
      actions.append(view, duplicate);
      row.append(number, date, items, amount, actions);
      return row;
    }));
    $("#bills-empty").classList.toggle("hidden", bills.length > 0);
  }

  function renderReportList(selector, rows, emptyMessage, formatter) {
    const container = $(selector);
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "report-empty";
      empty.textContent = emptyMessage;
      container.replaceChildren(empty);
      return;
    }
    container.replaceChildren(...rows.map((row) => {
      const item = document.createElement("div");
      item.className = "report-list-row";
      const label = document.createElement("strong");
      label.textContent = row.name || row.method;
      const value = document.createElement("span");
      value.textContent = formatter(row);
      item.append(label, value);
      return item;
    }));
  }

  function renderReports() {
    if (!window.BillBookReports) return;
    const period = $("#report-period").value;
    const report = BillBookReports.getReport(state.products, state.bills, period);
    $("#report-sales").textContent = money(report.salesPaise);
    $("#report-sales-count").textContent = `${report.saleCount} ${report.saleCount === 1 ? "bill" : "bills"} · ${period === "day" ? "today" : period === "week" ? "this week" : "this month"}`;
    $("#report-collected").textContent = money(report.collectedPaise);
    $("#report-profit").textContent = report.costCoverage ? money(report.profitPaise) : "—";
    $("#report-cost-coverage").textContent = report.topProducts.length === 0
      ? "No sales in this period"
      : report.costCoverage === 1
        ? "Cost prices recorded for all sales"
        : `${Math.round(report.costCoverage * 100)}% of units have cost prices`;
    $("#report-tax").textContent = money(report.taxPaise);
    $("#report-trend-caption").textContent = period === "day" ? "Net sales by hour today" : period === "week" ? "Net sales by day this week" : "Net sales by day this month";

    const chart = $("#report-chart");
    const maxValue = Math.max(0, ...report.buckets.map((bucket) => Math.abs(bucket.valuePaise)));
    chart.replaceChildren(...report.buckets.map((bucket) => {
      const column = document.createElement("div");
      column.className = "report-chart-column";
      const bar = document.createElement("span");
      bar.className = `report-chart-bar${bucket.valuePaise < 0 ? " is-negative" : ""}`;
      bar.style.height = `${maxValue ? Math.max(3, Math.abs(bucket.valuePaise) / maxValue * 100) : 3}%`;
      bar.title = `${bucket.label || "Hour"}: ${money(bucket.valuePaise)}`;
      const label = document.createElement("small");
      label.textContent = bucket.label;
      column.append(bar, label);
      return column;
    }));
    chart.setAttribute("aria-label", `${period} sales trend, peak ${money(maxValue)}`);

    renderReportList("#report-top-products", report.topProducts, "No product sales in this period.", (row) => `${formatQuantity(row.quantity, row.unit)} · ${money(row.revenuePaise)}`);
    renderReportList("#report-payment-methods", report.paymentMethods, "No payments recorded in this period.", (row) => money(row.amountPaise));
    renderReportList("#report-tax-rates", report.taxRates, "No tax recorded in this period.", (row) => money(row.amountPaise));
    renderReportList("#report-low-sales", report.lowSales, "No products with low sales.", (row) => formatQuantity(row.units30, row.unit));
    renderReportList("#report-inactive", report.inactive, "Every product sold in the last 30 days.", () => "0 units");
  }

  async function refresh() {
    const results = await Promise.all([BillBookDB.getProducts(), BillBookDB.getBills(), BillBookDB.getSettings()]);
    [state.products, state.bills, state.settings] = results;
    renderDashboard();
    if ($("#view-products").classList.contains("active")) renderProducts();
    if ($("#view-history").classList.contains("active")) renderBills();
    if ($("#view-reports").classList.contains("active")) renderReports();
  }

  function addBillLine() {
    const line = $("#bill-line-template").content.firstElementChild.cloneNode(true);
    const select = $("select", line);
    state.products.forEach((product) => {
      const option = document.createElement("option");
      option.value = product.id;
      const code = product.sku || product.barcode;
      const stock = product.trackStock ? ` · ${formatQuantity(BillBookInventory.quantityFromMilli(product.stockMilli), product.unit)}` : "";
      option.textContent = `${product.name}${code ? ` · ${code}` : ""} · ${money(product.pricePaise)}${stock}`;
      select.append(option);
    });
    select.addEventListener("change", () => {
      const product = state.products.find((item) => item.id === select.value);
      const quantityInput = $('input[type="number"]', line);
      quantityInput.step = product && ["kg", "litre"].includes(product.unit) ? "0.001" : "1";
      quantityInput.min = product && ["kg", "litre"].includes(product.unit) ? "0.001" : "1";
      updateBillTotals();
    });
    $('input[type="number"]', line).addEventListener("input", updateBillTotals);
    $(".remove-line", line).addEventListener("click", () => {
      line.remove();
      if (!$("#bill-lines").children.length) addBillLine();
      updateBillTotals();
    });
    $("#bill-lines").append(line);
    return line;
  }

  function currentBillLines() {
    return $$(".bill-line", $("#bill-lines")).flatMap((line) => {
      const product = state.products.find((item) => item.id === $("select", line).value);
      if (!product) return [];
      return [{
        id: product.id,
        name: product.name,
        quantity: Number($('input[type="number"]', line).value),
        unit: product.unit || "piece",
        unitPricePaise: product.pricePaise,
        costPricePaise: Number.isSafeInteger(product.costPricePaise) ? product.costPricePaise : null
      }];
    });
  }

  function updateBillTotals() {
    let result;
    try {
      result = BillBookBilling.calculate(currentBillLines(), billForm.elements.discount.value || 0, billForm.elements.taxRate.value || 0);
    } catch (error) {
      if (error.message.includes("at least one")) result = { subtotalPaise: 0, discountPaise: 0, taxPaise: 0, totalPaise: 0, items: [] };
      else {
        $("#bill-error").textContent = error.message;
        return;
      }
    }
    $("#bill-error").textContent = "";
    $$(".bill-line", $("#bill-lines")).forEach((line) => {
      const product = state.products.find((item) => item.id === $("select", line).value);
      $(".line-price", line).textContent = product ? money(Math.round(product.pricePaise * (Number($('input[type="number"]', line).value) || 0))) : money(0);
    });
    $("#bill-subtotal").textContent = money(result.subtotalPaise);
    $("#bill-discount").textContent = `− ${money(result.discountPaise)}`;
    $("#bill-tax").textContent = money(result.taxPaise);
    $("#bill-total").textContent = money(result.totalPaise);
    const status = billForm.elements.paymentStatus.value;
    if (status === "paid") billForm.elements.amountPaid.value = (result.totalPaise / 100).toFixed(2);
    if (status === "unpaid") billForm.elements.amountPaid.value = "0";
    if (status === "credit") billForm.elements.amountPaid.value = "0";
    const paidPaise = BillBookBilling.toPaise(billForm.elements.amountPaid.value || 0);
    const balancePaise = status === "credit" ? 0 : Math.max(0, result.totalPaise - paidPaise);
    $("#bill-paid").textContent = money(status === "credit" ? 0 : paidPaise);
    $("#bill-total-label").textContent = billForm.elements.billType.value === "credit"
      ? "Credit amount"
      : status === "partial"
        ? "Balance due"
        : "Total due";
    if (status === "partial") $("#bill-total").textContent = money(balancePaise);
  }

  function updatePaymentStatus() {
    const status = billForm.elements.paymentStatus.value;
    if (status === "paid") {
      const total = BillBookBilling.calculate(currentBillLines(), billForm.elements.discount.value || 0, billForm.elements.taxRate.value || 0).totalPaise;
      billForm.elements.amountPaid.value = (total / 100).toFixed(2);
    } else if (status === "unpaid") {
      billForm.elements.amountPaid.value = "0";
    } else if (status === "credit") {
      billForm.elements.amountPaid.value = "0";
    } else if (status === "partial") {
      const total = BillBookBilling.calculate(currentBillLines(), billForm.elements.discount.value || 0, billForm.elements.taxRate.value || 0).totalPaise;
      billForm.elements.amountPaid.value = total ? (total / 200).toFixed(2) : "0";
    }
    updateBillTotals();
  }

  function updateBillType() {
    if (billForm.elements.billType.value === "credit") {
      billForm.elements.paymentStatus.value = "credit";
      billForm.elements.amountPaid.value = "0";
    } else if (billForm.elements.paymentStatus.value === "credit") {
      billForm.elements.paymentStatus.value = "paid";
    }
    updateBillTotals();
  }

  function openBill(sourceBill, billType = "sale") {
    if (sourceBill && sourceBill instanceof Event) sourceBill = null;
    if (!sourceBill || !Array.isArray(sourceBill.items)) sourceBill = null;
    if (!state.products.length) {
      showToast("Add a product before creating a bill.");
      showView("products");
      openProduct();
      return;
    }
    billForm.reset();
    $("#bill-barcode-entry").value = "";
    $("#bill-lines").replaceChildren();
    $("#bill-error").textContent = "";
    $("#bill-dialog-title").textContent = sourceBill ? "Duplicate bill" : "Create a bill";
    $("#bill-shop-note").textContent = state.settings.name ? `Billing for ${state.settings.name}` : "Set up your shop name in Shop settings.";
    if (sourceBill) {
      billForm.elements.customerName.value = sourceBill.customerName || "";
      billForm.elements.customerPhone.value = sourceBill.customerPhone || "";
      billForm.elements.discount.value = (sourceBill.discountPaise / 100).toFixed(2);
      billForm.elements.taxRate.value = String(sourceBill.taxRate || 0);
      billForm.elements.paymentMethod.value = sourceBill.paymentMethod || "Cash";
      billForm.elements.paymentStatus.value = billType === "credit" ? "credit" : "paid";
      billForm.elements.billType.value = billType;
      billForm.elements.notes.value = sourceBill.notes || "";
      sourceBill.items.forEach((item) => {
        const line = addBillLine();
        const select = $("select", line);
        const matchingOption = [...select.options].find((option) => option.textContent.startsWith(item.name));
        if (matchingOption) select.value = matchingOption.value;
        $('input[type="number"]', line).value = String(item.quantity);
      });
    } else {
      billForm.elements.paymentStatus.value = "paid";
      billForm.elements.amountPaid.value = "0";
      addBillLine();
    }
    if (billForm.elements.billType.value === "credit") {
      billForm.elements.paymentStatus.value = "credit";
      billForm.elements.amountPaid.value = "0";
    } else if (!sourceBill) {
      billForm.elements.paymentStatus.value = "paid";
    }
    updateBillTotals();
    billDialog.showModal();
  }

  async function openSavedBill(bill) {
    try {
      state.activeBill = bill;
      state.activeQr = null;
      BillBookInvoice.renderPreview($("#invoice-preview"), state.settings, bill);
      $("#invoice-qr-wrap").classList.add("hidden");
      $("#invoice-note").classList.remove("hidden");
      if (bill.billType === "credit" || bill.paymentStatus === "credit") {
        $("#invoice-note").textContent = "This is a credit or return bill. No payment is due.";
      } else if (bill.paymentStatus === "unpaid" || bill.paymentStatus === "partial") {
        $("#invoice-note").textContent = `Balance due: ${money(bill.balancePaise || bill.totalPaise)}. Payment is completed separately in your UPI app.`;
      } else {
        $("#invoice-note").textContent = "Payment is completed separately in your UPI app.";
      }
      if (state.settings.upiId && bill.billType !== "credit" && !["paid", "credit"].includes(bill.paymentStatus)) {
        const payableBill = { ...bill, totalPaise: bill.balancePaise || bill.totalPaise };
        state.activeQr = BillBookQR.createDataUrl(state.settings, payableBill);
        $("#invoice-qr").src = state.activeQr;
        $("#invoice-qr-caption").textContent = `${money(bill.balancePaise || bill.totalPaise)} · ${state.settings.upiId}`;
        $("#invoice-qr-wrap").classList.remove("hidden");
      }
      invoiceDialog.showModal();
    } catch (error) { showError(error); }
  }

  function openPaymentUpdate() {
    if (!state.activeBill) return;
    const form = $("#payment-form");
    form.reset();
    $("#payment-error").textContent = "";
    form.elements.paymentStatus.value = state.activeBill.paymentStatus || "paid";
    form.elements.amountPaid.value = ((state.activeBill.amountPaidPaise || 0) / 100).toFixed(2);
    form.elements.paymentMethod.value = state.activeBill.paymentMethod || "Cash";
    form.elements.dueDate.value = state.activeBill.dueDate || "";
    form.elements.paymentStatus.onchange = () => {
      if (form.elements.paymentStatus.value === "paid") form.elements.amountPaid.value = (state.activeBill.totalPaise / 100).toFixed(2);
      if (["unpaid", "credit"].includes(form.elements.paymentStatus.value)) form.elements.amountPaid.value = "0";
      if (form.elements.paymentStatus.value === "partial" && (!form.elements.amountPaid.value || Number(form.elements.amountPaid.value) <= 0)) {
        form.elements.amountPaid.value = (state.activeBill.totalPaise / 200).toFixed(2);
      }
    };
    paymentDialog.showModal();
  }

  async function savePaymentUpdate(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const error = $("#payment-error");
    error.textContent = "";
    try {
      const totalPaise = state.activeBill.totalPaise;
      const status = form.elements.paymentStatus.value;
      const billType = status === "credit" ? "credit" : "sale";
      const payment = BillBookBilling.calculatePayment(totalPaise, status, form.elements.amountPaid.value || 0, billType);
      if (status === "credit") {
        const updated = {
          ...state.activeBill,
          billType: "credit",
          paymentStatus: "credit",
          amountPaidPaise: payment.amountPaidPaise,
          balancePaise: payment.balancePaise,
          paymentMethod: form.elements.paymentMethod.value,
          dueDate: form.elements.dueDate.value
        };
        const saved = await BillBookDB.updateBill(updated);
        state.activeBill = saved;
        paymentDialog.close();
        await refresh();
        await openSavedBill(saved);
        showToast("Bill converted to credit.");
        return;
      }
      const updated = {
        ...state.activeBill,
        billType,
        paymentStatus: billType === "credit" ? "credit" : payment.paymentStatus,
        amountPaidPaise: payment.amountPaidPaise,
        balancePaise: payment.balancePaise,
        paymentMethod: form.elements.paymentMethod.value,
        dueDate: form.elements.dueDate.value
      };
      const saved = await BillBookDB.updateBill(updated);
      state.activeBill = saved;
      paymentDialog.close();
      await refresh();
      await openSavedBill(saved);
      showToast("Payment details updated.");
    } catch (saveError) {
      error.textContent = saveError.message || "Could not update payment.";
    }
  }

  async function saveBill(event) {
    event.preventDefault();
    $("#bill-error").textContent = "";
    try {
      const result = BillBookBilling.calculate(currentBillLines(), billForm.elements.discount.value || 0, billForm.elements.taxRate.value || 0);
      if (!result.totalPaise) throw new RangeError("Bill total must be greater than zero.");
      const billType = billForm.elements.billType.value === "credit" ? "credit" : "sale";
      const paymentStatus = billForm.elements.paymentStatus.value;
      const payment = BillBookBilling.calculatePayment(result.totalPaise, paymentStatus, billForm.elements.amountPaid.value || 0, billType);
      const billDate = new Date();
      let bill = {
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        billNumber: await BillBookDB.nextBillNumber(dateKey(billDate)),
        createdAt: billDate.toISOString(),
        items: result.items,
        subtotalPaise: result.subtotalPaise,
        discountPaise: result.discountPaise,
        taxRate: result.taxRate,
        taxPaise: result.taxPaise,
        totalPaise: result.totalPaise,
        billType,
        customerName: billForm.elements.customerName.value.trim(),
        customerPhone: billForm.elements.customerPhone.value.trim(),
        paymentMethod: billForm.elements.paymentMethod.value,
        paymentStatus: payment.paymentStatus,
        amountPaidPaise: payment.amountPaidPaise,
        balancePaise: payment.balancePaise,
        dueDate: billForm.elements.dueDate.value,
        notes: billForm.elements.notes.value.trim()
      };
      bill = await BillBookDB.saveBill(bill);
      billDialog.close();
      await refresh();
      await openSavedBill(bill);
    } catch (error) {
      $("#bill-error").textContent = error.message || "Could not save this bill.";
    }
  }

  function renderSettings() {
    const form = $("#settings-form");
    form.elements.name.value = state.settings.name || "";
    form.elements.address.value = state.settings.address || "";
    form.elements.phone.value = state.settings.phone || "";
    form.elements.upiId.value = state.settings.upiId || "";
    $("#shop-avatar").textContent = (state.settings.name || "S").trim().charAt(0).toUpperCase();
  }

  async function saveSettings(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const upiId = form.elements.upiId.value.trim();
    if (upiId && !/^[\w.-]+@[\w.-]+$/.test(upiId)) {
      form.elements.upiId.setCustomValidity("Enter a valid UPI ID, for example shopname@upi.");
      form.elements.upiId.reportValidity();
      return;
    }
    form.elements.upiId.setCustomValidity("");
    try {
      await BillBookDB.saveSettings({ name: form.elements.name.value.trim(), address: form.elements.address.value.trim(), phone: form.elements.phone.value.trim(), upiId });
      await refresh();
      renderSettings();
      $("#settings-feedback").textContent = "Saved on this device.";
      setTimeout(() => { $("#settings-feedback").textContent = ""; }, 3000);
    } catch (error) { showError(error); }
  }

  async function downloadInvoice() {
    try {
      const blob = await BillBookInvoice.createBlob(state.settings, state.activeBill, state.activeQr);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${state.activeBill.billNumber}.png`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("Bill image downloaded.");
    } catch (error) { showError(error); }
  }

  function downloadProductCsv(contents, filename) {
    const url = URL.createObjectURL(new Blob([contents], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(filename.includes("template") ? "CSV template downloaded." : "Products exported.");
  }

  async function shareInvoice() {
    try {
      const blob = await BillBookInvoice.createBlob(state.settings, state.activeBill, state.activeQr);
      const file = new File([blob], `${state.activeBill.billNumber}.${blob.type === "image/png" ? "png" : "svg"}`, { type: blob.type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: `Bill ${state.activeBill.billNumber}`, text: `${state.settings.name || "Your shop"} · ${money(state.activeBill.totalPaise)}` });
      } else {
        await downloadInvoice();
        showToast("Image downloaded. You can now share it from your device.");
      }
    } catch (error) {
      if (error.name !== "AbortError") showError(error);
    }
  }

  async function initialize() {
    try {
      await refresh();
      renderSettings();
      setGreeting();
      setNetworkStatus();
      $("#today-label").textContent = new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
      $$(".nav-link[data-view]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));
      $(".brand").addEventListener("click", (event) => { event.preventDefault(); showView("dashboard"); });
      $("#shop-avatar").addEventListener("click", () => showView("settings"));
      $("#new-bill-top").addEventListener("click", openBill);
      $("#quick-new-bill").addEventListener("click", openBill);
      $("#quick-add-product").addEventListener("click", () => openProduct());
      $("#add-product-button").addEventListener("click", () => openProduct());
      $("#empty-add-product").addEventListener("click", () => openProduct());
      $("#history-new-bill").addEventListener("click", openBill);
      $("#empty-create-bill").addEventListener("click", openBill);
      $$("[data-go]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.go)));
      $("#product-search").addEventListener("input", renderProducts);
      $("#category-filter").addEventListener("change", renderProducts);
      $("#bill-search").addEventListener("input", renderBills);
      $("#report-period").addEventListener("change", renderReports);
      $("#settings-form").addEventListener("submit", saveSettings);
      $("#product-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const name = form.elements.name.value.trim();
        const price = Number(form.elements.price.value);
        const costPriceInput = form.elements.costPrice.value.trim();
        const costPrice = costPriceInput === "" ? null : Number(costPriceInput);
        const openingStockInput = form.elements.openingStock.value.trim();
        const lowStockInput = form.elements.lowStock.value.trim();
        const openingStock = openingStockInput === "" ? null : Number(openingStockInput);
        const lowStock = lowStockInput === "" ? 0 : Number(lowStockInput);
        const unit = form.elements.unit.value;
        const error = $("#product-error");
        if (!name || !Number.isFinite(price) || price <= 0 || price > 9999999 || (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0 || costPrice > 9999999)) ||
            (openingStock !== null && (!Number.isFinite(openingStock) || openingStock < 0)) || !Number.isFinite(lowStock) || lowStock < 0) {
          error.textContent = "Enter a product name, valid prices, and non-negative stock quantities.";
          return;
        }
        try {
          const existing = state.products.find((product) => product.id === form.elements.id.value);
          const product = {
            id: existing ? existing.id : (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`),
            name,
            sku: form.elements.sku.value.trim(),
            barcode: form.elements.barcode.value.trim(),
            category: form.elements.category.value.trim(),
            unit: existing && existing.trackStock ? existing.unit : unit,
            pricePaise: BillBookBilling.toPaise(price),
            costPricePaise: costPrice === null ? null : BillBookBilling.toPaise(costPrice),
            trackStock: existing ? Boolean(existing.trackStock) : openingStock !== null,
            stockMilli: existing ? existing.stockMilli : openingStock === null ? null : BillBookInventory.quantityToMilli(openingStock, unit, true),
            lowStockMilli: BillBookInventory.quantityToMilli(lowStock, existing && existing.trackStock ? existing.unit : unit, true),
            createdAt: existing ? existing.createdAt : new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
          BillBookInventory.validateProductCodes([product], state.products.filter((item) => item.id !== product.id));
          await BillBookDB.saveProduct(product);
          productDialog.close();
          await refresh();
          renderProducts();
          showToast(existing ? "Product updated." : "Product added.");
        } catch (saveError) { error.textContent = saveError.message || "Could not save this product."; }
      });
      $("#bill-form").addEventListener("submit", saveBill);
      stockForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        $("#stock-error").textContent = "";
        try {
          const product = state.activeStockProduct;
          if (!product) throw new Error("Choose a product to adjust.");
          const unit = product.unit || "piece";
          const stockMilli = BillBookInventory.quantityToMilli(stockForm.elements.stock.value, unit, true);
          const reason = stockForm.elements.reason.value.trim();
          if (!reason) throw new RangeError("Enter a reason for this stock adjustment.");
          await BillBookDB.adjustStock(product.id, stockMilli, reason);
          stockDialog.close();
          await refresh();
          renderProducts();
          showToast("Stock adjusted and recorded.");
        } catch (error) {
          $("#stock-error").textContent = error.message || "Could not adjust stock.";
        }
      });
      $("#import-products").addEventListener("click", () => $("#product-import-file").click());
      $("#product-import-file").addEventListener("change", async (event) => {
        const input = event.currentTarget;
        const file = input.files[0];
        if (!file) return;
        try {
          const imported = BillBookInventory.parseProductCsv(await file.text());
          BillBookInventory.validateProductCodes(imported, state.products);
          const now = new Date().toISOString();
          const records = imported.map((product) => ({
            ...product,
            id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
            createdAt: now,
            updatedAt: now
          }));
          await BillBookDB.importProducts(records);
          await refresh();
          showToast(`${records.length} ${records.length === 1 ? "product" : "products"} imported.`);
        } catch (error) {
          console.error(error);
          showToast(error.message || "Could not import products.");
        } finally {
          input.value = "";
        }
      });
      $("#export-products").addEventListener("click", () => downloadProductCsv(BillBookInventory.exportProductCsv(state.products), "bill-book-products.csv"));
      $("#download-product-template").addEventListener("click", () => downloadProductCsv(BillBookInventory.exportProductCsv([]), "bill-book-products-template.csv"));
      $("#bill-barcode-entry").addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        const code = event.currentTarget.value.trim().toLocaleLowerCase();
        const product = state.products.find((item) => [item.sku, item.barcode].some((value) => value && value.toLocaleLowerCase() === code));
        if (!product) {
          showToast("No product matches that SKU or barcode.");
          return;
        }
        let line = [...$$(".bill-line", $("#bill-lines"))].find((item) => !$("select", item).value);
        if (!line) line = addBillLine();
        $("select", line).value = product.id;
        $("select", line).dispatchEvent(new Event("change"));
        event.currentTarget.value = "";
      });
      $("#add-bill-line").addEventListener("click", addBillLine);
      billForm.elements.discount.addEventListener("input", updateBillTotals);
      billForm.elements.taxRate.addEventListener("input", updateBillTotals);
      billForm.elements.amountPaid.addEventListener("input", updateBillTotals);
      $("#download-invoice").addEventListener("click", downloadInvoice);
      $("#share-invoice").addEventListener("click", shareInvoice);
      $("#update-payment").addEventListener("click", openPaymentUpdate);
      $("#payment-form").addEventListener("submit", savePaymentUpdate);
      billForm.elements.paymentStatus.addEventListener("change", updatePaymentStatus);
      billForm.elements.billType.addEventListener("change", updateBillType);
      $("#duplicate-invoice").addEventListener("click", () => {
        if (!state.activeBill) return;
        invoiceDialog.close();
        openBill(state.activeBill, "sale");
      });
      $("#credit-invoice").addEventListener("click", () => {
        if (!state.activeBill) return;
        invoiceDialog.close();
        openBill(state.activeBill, "credit");
      });
      $$("[data-close-dialog]").forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));
      [productDialog, billDialog, invoiceDialog, paymentDialog, stockDialog].forEach((dialog) => dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); }));
      window.addEventListener("online", setNetworkStatus);
      window.addEventListener("offline", setNetworkStatus);
      window.addEventListener("popstate", () => {
        const name = window.location.hash.slice(1);
        if (["dashboard", "products", "history", "reports", "settings"].includes(name)) showView(name);
      });
      const initialView = window.location.hash.slice(1);
      if (["dashboard", "products", "history", "reports", "settings"].includes(initialView)) showView(initialView);
      if ("serviceWorker" in navigator && location.protocol !== "file:") {
        navigator.serviceWorker.register("./service-worker.js").catch(showError);
      }
      if ("ResizeObserver" in window) {
        const observer = new ResizeObserver(() => document.documentElement.style.setProperty("--app-height", `${window.innerHeight}px`));
        observer.observe(document.documentElement);
      }
    } catch (error) {
      console.error(error);
      document.body.innerHTML = `<main class="fatal-error"><h1>Bill Book could not start</h1><p>${String(error.message || error)} Please open this app from a local web server or HTTPS.</p></main>`;
    }
  }

  initialize();
})();
