(() => {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const money = BillBookInvoice.money;
  const dateKey = (date = new Date()) => `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const state = { products: [], bills: [], settings: null, activeBill: null, activeQr: null, toastTimer: null };
  const productDialog = $("#product-dialog");
  const billDialog = $("#bill-dialog");
  const invoiceDialog = $("#invoice-dialog");
  const productForm = $("#product-form");
  const billForm = $("#bill-form");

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
    $("#page-title").textContent = ({ dashboard: "Overview", products: "Products", history: "Bill history", settings: "Shop settings" })[name] || "Overview";
    if (name === "products") renderProducts();
    if (name === "history") renderBills();
    if (name === "dashboard") renderDashboard();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openProduct(product) {
    productForm.reset();
    $("#product-error").textContent = "";
    productForm.elements.id.value = product ? product.id : "";
    productForm.elements.name.value = product ? product.name : "";
    productForm.elements.price.value = product ? (product.pricePaise / 100).toFixed(2) : "";
    $("#product-dialog-title").textContent = product ? "Edit product" : "Add a product";
    productDialog.showModal();
  }

  function renderProducts() {
    const query = $("#product-search").value.trim().toLocaleLowerCase();
    const products = state.products.filter((product) => product.name.toLocaleLowerCase().includes(query));
    $("#products-count-pill").textContent = String(products.length);
    $("#product-count").textContent = String(state.products.length);
    const tbody = $("#products-table");
    tbody.replaceChildren(...products.map((product) => {
      const row = document.createElement("tr");
      const name = document.createElement("td");
      name.className = "product-name-cell";
      name.textContent = product.name;
      const price = document.createElement("td");
      price.className = "amount-cell";
      price.textContent = money(product.pricePaise);
      const created = document.createElement("td");
      created.className = "muted-cell";
      created.textContent = new Date(product.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
      const actions = document.createElement("td");
      actions.className = "row-actions";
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
      actions.append(edit, remove);
      row.append(name, price, created, actions);
      return row;
    }));
    const empty = $("#products-empty");
    empty.classList.toggle("hidden", products.length > 0);
    if (!products.length && query) {
      $("strong", empty).textContent = "No matching products";
      $("p", empty).textContent = "Try another search term.";
      $("#empty-add-product").classList.add("hidden");
    } else {
      $("strong", empty).textContent = "No products yet";
      $("p", empty).textContent = "Add your first product to start making bills.";
      $("#empty-add-product").classList.remove("hidden");
    }
  }

  function getSales() {
    const todayKey = dateKey();
    const today = state.bills.filter((bill) => dateKey(new Date(bill.createdAt)) === todayKey);
    const todayIds = new Set(today.map((bill) => bill.id));
    return {
      today,
      todayTotal: today.reduce((sum, bill) => sum + bill.totalPaise, 0),
      previousTotal: state.bills.filter((bill) => !todayIds.has(bill.id)).reduce((sum, bill) => sum + bill.totalPaise, 0)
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
      const actions = document.createElement("td");
      actions.className = "row-actions";
      const view = document.createElement("button");
      view.className = "row-action";
      view.type = "button";
      view.textContent = "View bill ↗";
      view.addEventListener("click", () => openSavedBill(bill));
      actions.append(view);
      row.append(number, date, items, amount, actions);
      return row;
    }));
    $("#bills-empty").classList.toggle("hidden", bills.length > 0);
  }

  async function refresh() {
    const results = await Promise.all([BillBookDB.getProducts(), BillBookDB.getBills(), BillBookDB.getSettings()]);
    [state.products, state.bills, state.settings] = results;
    renderDashboard();
    if ($("#view-products").classList.contains("active")) renderProducts();
    if ($("#view-history").classList.contains("active")) renderBills();
  }

  function addBillLine() {
    const line = $("#bill-line-template").content.firstElementChild.cloneNode(true);
    const select = $("select", line);
    state.products.forEach((product) => {
      const option = document.createElement("option");
      option.value = product.id;
      option.textContent = `${product.name} · ${money(product.pricePaise)}`;
      select.append(option);
    });
    select.addEventListener("change", updateBillTotals);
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
      return [{ id: product.id, name: product.name, quantity: $('input[type="number"]', line).value, unitPricePaise: product.pricePaise }];
    });
  }

  function updateBillTotals() {
    let result;
    try {
      result = BillBookBilling.calculate(currentBillLines().map((line) => ({ ...line, quantity: Math.max(1, Number(line.quantity) || 1) })), billForm.elements.discount.value || 0, billForm.elements.taxRate.value || 0);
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
      $(".line-price", line).textContent = product ? money(product.pricePaise * (Number($('input[type="number"]', line).value) || 0)) : money(0);
    });
    $("#bill-subtotal").textContent = money(result.subtotalPaise);
    $("#bill-discount").textContent = `− ${money(result.discountPaise)}`;
    $("#bill-tax").textContent = money(result.taxPaise);
    $("#bill-total").textContent = money(result.totalPaise);
  }

  function openBill() {
    if (!state.products.length) {
      showToast("Add a product before creating a bill.");
      showView("products");
      openProduct();
      return;
    }
    billForm.reset();
    $("#bill-lines").replaceChildren();
    $("#bill-error").textContent = "";
    $("#bill-shop-note").textContent = state.settings.name ? `Billing for ${state.settings.name}` : "Set up your shop name in Shop settings.";
    addBillLine();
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
      if (state.settings.upiId) {
        state.activeQr = BillBookQR.createDataUrl(state.settings, bill);
        $("#invoice-qr").src = state.activeQr;
        $("#invoice-qr-caption").textContent = `${money(bill.totalPaise)} · ${state.settings.upiId}`;
        $("#invoice-qr-wrap").classList.remove("hidden");
      }
      invoiceDialog.showModal();
    } catch (error) { showError(error); }
  }

  async function saveBill(event) {
    event.preventDefault();
    $("#bill-error").textContent = "";
    try {
      const result = BillBookBilling.calculate(currentBillLines(), billForm.elements.discount.value || 0, billForm.elements.taxRate.value || 0);
      if (!result.totalPaise) throw new RangeError("Bill total must be greater than zero.");
      const billDate = new Date();
      const bill = {
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        billNumber: await BillBookDB.nextBillNumber(dateKey(billDate)),
        createdAt: billDate.toISOString(),
        items: result.items,
        subtotalPaise: result.subtotalPaise,
        discountPaise: result.discountPaise,
        taxRate: result.taxRate,
        taxPaise: result.taxPaise,
        totalPaise: result.totalPaise
      };
      await BillBookDB.saveBill(bill);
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
      $("#today-label").textContent = new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
      $$(".nav-link[data-view]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));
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
      $("#bill-search").addEventListener("input", renderBills);
      $("#settings-form").addEventListener("submit", saveSettings);
      $("#product-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const name = form.elements.name.value.trim();
        const price = Number(form.elements.price.value);
        const error = $("#product-error");
        if (!name || !Number.isFinite(price) || price <= 0) {
          error.textContent = "Enter a product name and a price greater than ₹0.";
          return;
        }
        try {
          const existing = state.products.find((product) => product.id === form.elements.id.value);
          await BillBookDB.saveProduct({ id: existing ? existing.id : (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`), name, pricePaise: BillBookBilling.toPaise(price), createdAt: existing ? existing.createdAt : new Date().toISOString(), updatedAt: new Date().toISOString() });
          productDialog.close();
          await refresh();
          renderProducts();
          showToast(existing ? "Product updated." : "Product added.");
        } catch (saveError) { error.textContent = saveError.message || "Could not save this product."; }
      });
      $("#bill-form").addEventListener("submit", saveBill);
      $("#add-bill-line").addEventListener("click", addBillLine);
      billForm.elements.discount.addEventListener("input", updateBillTotals);
      billForm.elements.taxRate.addEventListener("input", updateBillTotals);
      $("#download-invoice").addEventListener("click", downloadInvoice);
      $("#share-invoice").addEventListener("click", shareInvoice);
      $$("[data-close-dialog]").forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));
      [productDialog, billDialog, invoiceDialog].forEach((dialog) => dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); }));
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
