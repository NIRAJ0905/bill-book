(() => {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const money = BillBookInvoice.money;
  const dateKey = (date = new Date()) => `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const BACKUP_FREQUENCY_KEY = "bill-book-backup-frequency-";
  const state = { products: [], bills: [], customers: [], settings: null, activeBill: null, activeQr: null, activeStockProduct: null, activeCustomer: null, billLoyaltyOverride: null, toastTimer: null, deferredInstallPrompt: null, waitingWorker: null };
  let unlockResolver = null;
  const productDialog = $("#product-dialog");
  const billDialog = $("#bill-dialog");
  const invoiceDialog = $("#invoice-dialog");
  const paymentDialog = $("#payment-dialog");
  const stockDialog = $("#stock-dialog");
  const customerDialog = $("#customer-dialog");
  const customerDetailDialog = $("#customer-detail-dialog");
  const productForm = $("#product-form");
  const billForm = $("#bill-form");
  const stockForm = $("#stock-form");
  const customerForm = $("#customer-form");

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

  function haptic(pattern = 20) {
    if (localStorage.getItem("bill-book-haptics") !== "on") return;
    if ("vibrate" in navigator) navigator.vibrate(pattern);
  }

  const translations = {
    hi: {
      "Overview": "अवलोकन", "Products": "उत्पाद", "Customers": "ग्राहक", "Bill history": "बिल इतिहास",
      "Reports": "रिपोर्ट", "Shop settings": "दुकान सेटिंग", "Create new bill": "नया बिल बनाएँ",
      "Add product": "उत्पाद जोड़ें", "Add customer": "ग्राहक जोड़ें", "Online": "ऑनलाइन",
      "Offline": "ऑफ़लाइन", "Works offline": "ऑफ़लाइन काम करता है", "Working offline": "ऑफ़लाइन मोड",
      "Install app": "ऐप इंस्टॉल करें", "Setup instructions": "इंस्टॉल निर्देश"
    },
    mr: {
      "Overview": "आढावा", "Products": "उत्पादने", "Customers": "ग्राहक", "Bill history": "बिल इतिहास",
      "Reports": "अहवाल", "Shop settings": "दुकान सेटिंग्ज", "Create new bill": "नवीन बिल तयार करा",
      "Add product": "उत्पादन जोडा", "Add customer": "ग्राहक जोडा", "Online": "ऑनलाइन",
      "Offline": "ऑफलाइन", "Works offline": "ऑफलाइन चालते", "Working offline": "ऑफलाइन मोड",
      "Install app": "अ‍ॅप इंस्टॉल करा", "Setup instructions": "इंस्टॉल सूचना"
    }
  };

  function applyLanguage(language) {
    document.documentElement.lang = language === "hi" ? "hi-IN" : language === "mr" ? "mr-IN" : "en-IN";
    const dict = translations[language] || {};
    const navLabels = {
      dashboard: "Overview", products: "Products", customers: "Customers",
      history: "Bill history", reports: "Reports", settings: "Shop settings"
    };
    $$(".nav-link[data-view]").forEach((button) => {
      const view = button.dataset.view;
      const icon = $(".nav-icon", button);
      if (icon) button.replaceChildren(icon, document.createTextNode(dict[navLabels[view]] || navLabels[view]));
    });
    $$("#new-bill-top, #add-product-button, #add-customer-button").forEach((button) => {
      const key = button.id === "new-bill-top" ? "Create new bill" : button.id === "add-product-button" ? "Add product" : "Add customer";
      button.lastChild.textContent = ` ${dict[key] || key}`;
    });
    if ($("#install-app-button")) $("#install-app-button").textContent = dict["Install app"] || "Install app";
    if ($("#pwa-instructions-button")) $("#pwa-instructions-button").textContent = dict["Setup instructions"] || "Setup instructions";
    setNetworkStatus();
    $("#language-select").value = language;
  }

  function setTheme(theme) {
    let resolved = theme;
    if (theme === "system") {
      resolved = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    document.documentElement.dataset.theme = resolved;
    localStorage.setItem("bill-book-theme", theme);
    $("#theme-select").value = theme;
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", resolved === "dark" ? "#111612" : "#e87827");
  }

  function requestInstall() {
    if (state.deferredInstallPrompt) {
      state.deferredInstallPrompt.prompt();
      state.deferredInstallPrompt.userChoice.finally(() => { state.deferredInstallPrompt = null; });
      haptic(30);
      return;
    }
    const dialog = $("#pwa-instructions-dialog");
    if (dialog && !dialog.open) dialog.showModal();
  }

  async function showLockScreen() {
    const appShell = $(".app-shell");
    const lockScreen = $("#lock-screen");
    if (!BillBookSecurity.isConfigured()) {
      lockScreen.classList.add("hidden");
      appShell.classList.remove("hidden");
      $("#lock-app-button").classList.add("hidden");
      return;
    }
    appShell.classList.add("hidden");
    lockScreen.classList.remove("hidden");
    $("#lock-title").textContent = "Bill Book is locked";
    $("#unlock-button").textContent = "Unlock Bill Book";
    $("#unlock-error").textContent = "";
    $("#unlock-pin").value = "";
    setTimeout(() => $("#unlock-pin").focus(), 0);
    return new Promise((resolve) => { unlockResolver = resolve; });
  }

  function backupFrequencyKey() {
    return `${BACKUP_FREQUENCY_KEY}${BillBookDB.getActiveProfile().id}`;
  }

  function renderShopProfiles() {
    const profiles = BillBookDB.getProfiles();
    const active = BillBookDB.getActiveProfile();
    const select = $("#shop-profile-select");
    select.replaceChildren(...profiles.map((profile) => new Option(profile.name, profile.id)));
    select.value = active.id;
  }

  function renderSecuritySettings() {
    const configured = BillBookSecurity.isConfigured();
    $("#remove-pin-button").classList.toggle("hidden", !configured);
    $("#lock-app-button").classList.toggle("hidden", !configured);
  }

  function renderInvoiceImagePreview(name, dataUrl) {
    const preview = $(`#invoice-${name}-preview`);
    if (!preview) return;
    preview.replaceChildren();
    if (!dataUrl) {
      preview.textContent = "No image selected";
      return;
    }
    const image = document.createElement("img");
    image.src = dataUrl;
    image.alt = `${name} preview`;
    preview.append(image);
  }

  async function readInvoiceImage(file) {
    if (!file) return "";
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      throw new TypeError("Choose a PNG, JPG, or WebP image.");
    }
    if (file.size > 2 * 1024 * 1024) {
      throw new RangeError("Choose an invoice image smaller than 2 MB.");
    }
    const sourceUrl = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = sourceUrl;
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error("Could not read this image."));
      });
      const maxSize = 500;
      const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png");
    } finally {
      URL.revokeObjectURL(sourceUrl);
    }
  }

  function renderSettings() {
    const form = $("#settings-form");
    form.elements.name.value = state.settings.name || "";
    form.elements.address.value = state.settings.address || "";
    form.elements.phone.value = state.settings.phone || "";
    form.elements.upiId.value = state.settings.upiId || "";
    form.elements.gstin.value = state.settings.gstin || "";
    form.elements.taxFormat.value = state.settings.taxFormat || "exclusive";
    form.elements.invoiceTemplate.value = state.settings.invoiceTemplate || "classic";
    form.elements.invoiceColor.value = /^#[0-9a-f]{6}$/i.test(state.settings.invoiceColor) ? state.settings.invoiceColor : "#e87827";
    form.elements.invoicePrefix.value = state.settings.invoicePrefix || "BB";
    form.elements.invoiceNumberFormat.value = state.settings.invoiceNumberFormat || "date";
    form.elements.terms.value = state.settings.terms || "";
    form.elements.signatureName.value = state.settings.signatureName || "";
    form.elements.stampText.value = state.settings.stampText || "";
    form.elements.logoDataUrl.value = state.settings.logoDataUrl || "";
    form.elements.signatureDataUrl.value = state.settings.signatureDataUrl || "";
    form.elements.stampDataUrl.value = state.settings.stampDataUrl || "";
    renderInvoiceImagePreview("logo", state.settings.logoDataUrl);
    renderInvoiceImagePreview("signature", state.settings.signatureDataUrl);
    renderInvoiceImagePreview("stamp", state.settings.stampDataUrl);
    $("#shop-avatar").textContent = (state.settings.name || "S").trim().charAt(0).toUpperCase();
    renderShopProfiles();
    renderSecuritySettings();
    $("#backup-frequency").value = localStorage.getItem(backupFrequencyKey()) || "daily";
  }

  function snapshotId() {
    return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  async function createLocalSnapshot(type) {
    const profile = BillBookDB.getActiveProfile();
    const snapshot = {
      id: snapshotId(),
      createdAt: new Date().toISOString(),
      profileId: profile.id,
      profileName: profile.name,
      type,
      data: await BillBookDB.exportData()
    };
    await BillBookDB.saveSnapshot(snapshot, 7);
    await renderBackups();
    return snapshot;
  }

  async function downloadBackup() {
    const profile = BillBookDB.getActiveProfile();
    const data = await BillBookDB.exportData();
    const backup = BillBookBackup.createBackup(data, profile);
    const contents = JSON.stringify(backup);
    if (contents.length > BillBookBackup.MAX_BACKUP_SIZE) {
      throw new RangeError("This backup is larger than the 50 MB import limit.");
    }
    const blob = new Blob([contents], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const safeName = profile.name.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "shop";
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `bill-book-${safeName}-${dateKey()}.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("Backup exported. Keep the file somewhere safe.");
  }

  async function restoreBackup(backup, description) {
    if (!window.confirm(`Restore ${description}? This replaces all bills, products, customers, and shop settings in the active profile. A safety snapshot will be saved first.`)) return;
    await createLocalSnapshot("before-restore");
    await BillBookDB.restoreData(backup.data);
    await refresh();
    renderSettings();
    await renderBackups();
    showToast("Backup restored to the active shop profile.");
  }

  async function restoreSnapshot(id) {
    const snapshot = await BillBookDB.getSnapshot(id);
    if (!snapshot) throw new Error("This on-device snapshot is no longer available.");
    const backup = BillBookBackup.createBackup(snapshot.data, {
      id: snapshot.profileId,
      name: snapshot.profileName
    });
    await restoreBackup(backup, `the on-device snapshot from ${new Date(snapshot.createdAt).toLocaleString("en-IN")}`);
  }

  async function renderBackups() {
    const container = $("#backup-list");
    if (!container) return;
    const snapshots = await BillBookDB.getSnapshots();
    if (!snapshots.length) {
      container.textContent = "No on-device snapshots yet.";
      return;
    }
    container.replaceChildren(...snapshots.map((snapshot) => {
      const row = document.createElement("div");
      row.className = "backup-row";
      const detail = document.createElement("span");
      const title = document.createElement("strong");
      title.textContent = new Date(snapshot.createdAt).toLocaleString("en-IN");
      const kind = document.createElement("small");
      kind.textContent = `${snapshot.type === "scheduled" ? "Automatic" : snapshot.type === "before-restore" ? "Before restore" : "Manual"} snapshot · ${snapshot.profileName}`;
      detail.append(title, kind);
      const restore = document.createElement("button");
      restore.className = "row-action";
      restore.type = "button";
      restore.textContent = "Restore";
      restore.addEventListener("click", async () => {
        $("#backup-error").textContent = "";
        try {
          await restoreSnapshot(snapshot.id);
        } catch (error) {
          $("#backup-error").textContent = error.message || "Could not restore this snapshot.";
        }
      });
      row.append(detail, restore);
      return row;
    }));
  }

  async function maybeCreateScheduledBackup() {
    const frequency = localStorage.getItem(backupFrequencyKey()) || "daily";
    if (frequency === "off") return;
    const interval = frequency === "weekly" ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const snapshots = await BillBookDB.getSnapshots();
    const lastScheduled = snapshots.find((snapshot) => snapshot.type === "scheduled");
    if (!lastScheduled || Date.now() - Date.parse(lastScheduled.createdAt) >= interval) {
      await createLocalSnapshot("scheduled");
    }
  }

  function showView(name) {
    $$(".view").forEach((view) => view.classList.toggle("active", view.id === `view-${name}`));
    $$(".nav-link[data-view]").forEach((button) => button.classList.toggle("active", button.dataset.view === name));
    $("#page-title").textContent = ({ dashboard: "Overview", products: "Products", customers: "Customers", history: "Bill history", reports: "Reports", settings: "Shop settings" })[name] || "Overview";
    if (name === "products") renderProducts();
    if (name === "customers") renderCustomers();
    if (name === "history") renderBills();
    if (name === "reports") renderReports();
    if (name === "dashboard") renderDashboard();
    if (window.location.hash !== `#${name}`) window.history.replaceState(null, "", `#${name}`);
    document.title = `${({ dashboard: "Overview", products: "Products", customers: "Customers", history: "Bill history", reports: "Reports", settings: "Shop settings" })[name] || "Bill Book"} — Bill Book`;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setNetworkStatus() {
    const card = $(".offline-card");
    const online = navigator.onLine;
    const language = localStorage.getItem("bill-book-language") || "en";
    const dict = translations[language] || {};
    if (card) {
      card.classList.toggle("is-offline", !online);
      $("strong", card).textContent = online ? (dict["Works offline"] || "Works offline") : (dict["Working offline"] || "Working offline");
      $("small", card).textContent = online ? "Local data stays on this device" : "Saved data is still available";
    }
    const indicator = $("#network-indicator");
    if (indicator) {
      indicator.classList.toggle("offline", !online);
      $("b", indicator).textContent = online ? (dict["Online"] || "Online") : (dict["Offline"] || "Offline");
      indicator.title = online ? "Connected. Saved locally on this device." : "Offline. Saved data remains available.";
    }
    haptic(online ? [20, 40, 20] : 35);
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
    productForm.elements.openingStock.placeholder = product ? "Manage in Adjust stock" : "Optional";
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

  function customerBills(customer) {
    const phone = BillBookCustomers.normalizePhone(customer.phone);
    return state.bills.filter((bill) => {
      if (bill.customerId === customer.id) return true;
      if (phone) return BillBookCustomers.normalizePhone(bill.customerPhone) === phone;
      return !BillBookCustomers.normalizePhone(bill.customerPhone) &&
        String(bill.customerName || "").trim().toLocaleLowerCase() === customer.name.trim().toLocaleLowerCase();
    });
  }

  function customerPendingBills(customer) {
    return customerBills(customer).filter((bill) =>
      Number(bill.balancePaise) > 0 && bill.billType !== "credit" && bill.paymentStatus !== "credit"
    );
  }

  function openShareUrl(url) {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.append(link);
    link.click();
    link.remove();
  }

  function renderCustomers() {
    const directory = BillBookCustomers.summarizeCustomers(state.customers, state.bills);
    const query = $("#customer-search").value.trim().toLocaleLowerCase();
    const filtered = directory.filter((customer) => `${customer.name} ${customer.phone}`.toLocaleLowerCase().includes(query));
    const pendingBills = directory.flatMap(customerPendingBills);
    $("#customer-count").textContent = String(directory.length);
    $("#customer-outstanding").textContent = money(pendingBills.reduce((sum, bill) => sum + bill.balancePaise, 0));
    $("#customer-pending-count").textContent = String(pendingBills.length);
    $("#customers-count-pill").textContent = String(filtered.length);
    const table = $("#customers-table");
    table.replaceChildren(...filtered.map((customer) => {
      const row = document.createElement("tr");
      const name = document.createElement("td");
      name.className = "product-name-cell";
      const customerName = document.createElement("strong");
      customerName.textContent = customer.name;
      const phone = document.createElement("small");
      phone.textContent = customer.phone || "No mobile saved";
      name.append(customerName, phone);
      const purchases = document.createElement("td");
      purchases.className = "muted-cell";
      purchases.textContent = String(customer.bills.length);
      const spent = document.createElement("td");
      spent.className = "amount-cell";
      spent.textContent = money(customer.purchaseTotalPaise);
      const outstanding = document.createElement("td");
      outstanding.className = "amount-cell";
      const duePaise = customerPendingBills(customer).reduce((sum, bill) => sum + bill.balancePaise, 0);
      outstanding.textContent = money(duePaise);
      if (duePaise) outstanding.classList.add("customer-balance-due");
      const loyalty = document.createElement("td");
      loyalty.className = "muted-cell";
      loyalty.textContent = `${Number(customer.loyaltyDiscountPercent) || 0}%`;
      const actions = document.createElement("td");
      actions.className = "row-actions customer-actions";
      const view = document.createElement("button");
      view.className = "row-action";
      view.type = "button";
      view.textContent = "History";
      view.addEventListener("click", () => openCustomerDetails(customer));
      const edit = document.createElement("button");
      edit.className = "row-action";
      edit.type = "button";
      edit.textContent = "Edit";
      edit.addEventListener("click", () => openCustomerEditor(customer));
      actions.append(view, edit);
      if (duePaise && customer.phone) {
        const message = BillBookCustomers.buildReminder(customer, state.bills, state.settings.name || "Your shop");
        const urls = BillBookCustomers.shareUrls(customer.phone, message);
        const whatsapp = document.createElement("button");
        whatsapp.className = "row-action";
        whatsapp.type = "button";
        whatsapp.textContent = "WhatsApp";
        whatsapp.addEventListener("click", () => openShareUrl(urls.whatsapp));
        const sms = document.createElement("button");
        sms.className = "row-action";
        sms.type = "button";
        sms.textContent = "SMS";
        sms.addEventListener("click", () => openShareUrl(urls.sms));
        actions.append(whatsapp, sms);
      }
      row.append(name, purchases, spent, outstanding, loyalty, actions);
      return row;
    }));
    const empty = $("#customers-empty");
    empty.classList.toggle("hidden", filtered.length > 0);
    if (!filtered.length && query) {
      $("strong", empty).textContent = "No matching customers";
      $("p", empty).textContent = "Try another name or mobile number.";
      $("#empty-add-customer").classList.add("hidden");
    } else {
      $("strong", empty).textContent = "No customers yet";
      $("p", empty).textContent = "Customer details saved on bills will appear here.";
      $("#empty-add-customer").classList.remove("hidden");
    }
  }

  function openCustomerEditor(customer) {
    customerForm.reset();
    $("#customer-error").textContent = "";
    customerForm.elements.id.value = customer ? customer.id : "";
    customerForm.elements.name.value = customer ? customer.name : "";
    customerForm.elements.phone.value = customer ? customer.phone || "" : "";
    customerForm.elements.loyaltyDiscountPercent.value = String(Number(customer && customer.loyaltyDiscountPercent) || 0);
    $("#customer-dialog-title").textContent = customer ? "Edit customer" : "Add a customer";
    $("#delete-customer-button").classList.toggle("hidden", !customer);
    customerDialog.showModal();
  }

  function openCustomerDetails(customer) {
    state.activeCustomer = customer;
    const bills = customerBills(customer).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const duePaise = customerPendingBills(customer).reduce((sum, bill) => sum + bill.balancePaise, 0);
    $("#customer-detail-title").textContent = customer.name;
    const summary = $("#customer-detail-summary");
    const info = document.createElement("span");
    info.textContent = customer.phone || "No mobile saved";
    const spent = document.createElement("strong");
    spent.textContent = `${money(customer.purchaseTotalPaise)} net purchases`;
    const due = document.createElement("strong");
    due.className = duePaise ? "customer-balance-due" : "";
    due.textContent = `${money(duePaise)} outstanding`;
    const loyalty = document.createElement("span");
    loyalty.textContent = `${Number(customer.loyaltyDiscountPercent) || 0}% loyalty discount`;
    summary.replaceChildren(info, spent, due, loyalty);

    const actions = $("#customer-reminder-actions");
    actions.replaceChildren();
    if (duePaise && customer.phone) {
      const message = BillBookCustomers.buildReminder(customer, state.bills, state.settings.name || "Your shop");
      const urls = BillBookCustomers.shareUrls(customer.phone, message);
      [["WhatsApp reminder", urls.whatsapp], ["SMS reminder", urls.sms]].forEach(([label, url]) => {
        const button = document.createElement("button");
        button.className = "button button-secondary";
        button.type = "button";
        button.textContent = label;
        button.addEventListener("click", () => openShareUrl(url));
        actions.append(button);
      });
    } else if (duePaise) {
      const note = document.createElement("p");
      note.className = "form-hint";
      note.textContent = "Add a mobile number to share payment reminders.";
      actions.append(note);
    }
    const createBill = document.createElement("button");
    createBill.className = "button button-primary";
    createBill.type = "button";
    createBill.textContent = "Create bill for customer";
    createBill.addEventListener("click", () => {
      customerDetailDialog.close();
      openBillForCustomer(customer);
    });
    actions.append(createBill);

    const history = $("#customer-bills");
    if (!bills.length) {
      history.textContent = "No purchases recorded yet.";
    } else {
      history.replaceChildren(...bills.map((bill) => {
        const row = document.createElement("div");
        row.className = "customer-bill-row";
        const details = document.createElement("span");
        const number = document.createElement("strong");
        number.textContent = bill.billNumber;
        const date = document.createElement("small");
        date.textContent = new Date(bill.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
        details.append(number, date);
        const amount = document.createElement("span");
        const total = document.createElement("strong");
        total.textContent = money(bill.totalPaise);
        const status = document.createElement("small");
        status.textContent = bill.balancePaise > 0
          ? `${bill.paymentStatus} · ${money(bill.balancePaise)} due`
          : bill.paymentStatus || "paid";
        amount.append(total, status);
        const view = document.createElement("button");
        view.className = "row-action";
        view.type = "button";
        view.textContent = "View bill";
        view.addEventListener("click", () => {
          customerDetailDialog.close();
          openSavedBill(bill);
        });
        row.append(details, amount, view);
        return row;
      }));
    }
    customerDetailDialog.showModal();
  }

  function renderBillCustomerOptions(selectedId = "") {
    const directory = BillBookCustomers.summarizeCustomers(state.customers, state.bills);
    const select = $("#bill-customer-select");
    select.replaceChildren(new Option("Walk-in / enter customer details", ""));
    directory.forEach((customer) => {
      const option = new Option(`${customer.name}${customer.phone ? ` · ${customer.phone}` : ""}${customer.loyaltyDiscountPercent ? ` · ${customer.loyaltyDiscountPercent}% loyalty` : ""}`, customer.id);
      select.append(option);
    });
    select.value = directory.some((customer) => customer.id === selectedId) ? selectedId : "";
  }

  function getBillCustomer() {
    const phone = BillBookCustomers.normalizePhone(billForm.elements.customerPhone.value);
    if (!phone) return null;
    return BillBookCustomers.summarizeCustomers(state.customers, state.bills)
      .find((customer) => BillBookCustomers.normalizePhone(customer.phone) === phone) || null;
  }

  function billLoyaltyPercent() {
    if (state.billLoyaltyOverride !== null) return state.billLoyaltyOverride;
    const customer = getBillCustomer();
    return Number(customer && customer.loyaltyDiscountPercent) || 0;
  }

  function openBillForCustomer(customer) {
    openBill();
    if (!billDialog.open) return;
    renderBillCustomerOptions(customer.id);
    $("#bill-customer-select").value = customer.id;
    $("#bill-customer-select").dispatchEvent(new Event("change"));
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
    const results = await Promise.all([BillBookDB.getProducts(), BillBookDB.getBills(), BillBookDB.getSettings(), BillBookDB.getCustomers()]);
    [state.products, state.bills, state.settings, state.customers] = results;
    renderDashboard();
    if ($("#view-products").classList.contains("active")) renderProducts();
    if ($("#view-customers").classList.contains("active")) renderCustomers();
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
    let loyaltyDiscountPaise = 0;
    const loyaltyPercent = billLoyaltyPercent();
    try {
      const lines = currentBillLines();
      let subtotalPaise = 0;
      if (lines.length) subtotalPaise = BillBookBilling.calculate(lines, 0, 0).subtotalPaise;
      loyaltyDiscountPaise = BillBookCustomers.loyaltyDiscountPaise(subtotalPaise, loyaltyPercent);
      const manualDiscountPaise = BillBookBilling.toPaise(billForm.elements.discount.value || 0);
      result = BillBookBilling.calculate(lines, (manualDiscountPaise + loyaltyDiscountPaise) / 100, billForm.elements.taxRate.value || 0);
    } catch (error) {
      if (error.message.includes("at least one")) {
        result = { subtotalPaise: 0, discountPaise: 0, taxPaise: 0, totalPaise: 0, items: [] };
        loyaltyDiscountPaise = 0;
      }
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
    $("#bill-loyalty-row").classList.toggle("hidden", loyaltyDiscountPaise <= 0);
    $("#bill-loyalty-label").textContent = `Loyalty discount (${loyaltyPercent}%)`;
    $("#bill-loyalty").textContent = `− ${money(loyaltyDiscountPaise)}`;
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
      const lines = currentBillLines();
      const subtotalPaise = lines.length ? BillBookBilling.calculate(lines, 0, 0).subtotalPaise : 0;
      const loyaltyDiscountPaise = BillBookCustomers.loyaltyDiscountPaise(subtotalPaise, billLoyaltyPercent());
      const manualDiscountPaise = BillBookBilling.toPaise(billForm.elements.discount.value || 0);
      const total = lines.length
        ? BillBookBilling.calculate(
          lines,
          (manualDiscountPaise + loyaltyDiscountPaise) / 100,
          billForm.elements.taxRate.value || 0
        ).totalPaise
        : 0;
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
    state.billLoyaltyOverride = sourceBill && Object.prototype.hasOwnProperty.call(sourceBill, "loyaltyDiscountPercent")
      ? Number(sourceBill.loyaltyDiscountPercent) || 0
      : null;
    $("#bill-barcode-entry").value = "";
    $("#bill-lines").replaceChildren();
    $("#bill-error").textContent = "";
    $("#bill-dialog-title").textContent = sourceBill ? "Duplicate bill" : "Create a bill";
    $("#bill-shop-note").textContent = state.settings.name ? `Billing for ${state.settings.name}` : "Set up your shop name in Shop settings.";
    const directory = BillBookCustomers.summarizeCustomers(state.customers, state.bills);
    const sourceCustomer = sourceBill && BillBookCustomers.normalizePhone(sourceBill.customerPhone)
      ? directory.find((customer) => BillBookCustomers.normalizePhone(customer.phone) === BillBookCustomers.normalizePhone(sourceBill.customerPhone))
      : null;
    renderBillCustomerOptions(sourceBill && sourceBill.customerId || sourceCustomer && sourceCustomer.id || "");
    if (sourceBill) {
      billForm.elements.customerName.value = sourceBill.customerName || "";
      billForm.elements.customerPhone.value = sourceBill.customerPhone || "";
      billForm.elements.discount.value = ((Number.isSafeInteger(sourceBill.manualDiscountPaise) ? sourceBill.manualDiscountPaise : sourceBill.discountPaise) / 100).toFixed(2);
      billForm.elements.taxRate.value = String(sourceBill.taxRate || 0);
      billForm.elements.paymentMethod.value = sourceBill.paymentMethod || "Cash";
      billForm.elements.paymentStatus.value = billType === "credit" ? "credit" : "paid";
      billForm.elements.billType.value = billType;
      billForm.elements.notes.value = sourceBill.notes || "";
      sourceBill.items.forEach((item) => {
        const line = addBillLine();
        const select = $("select", line);
        const matchingProduct = state.products.find((product) => product.id === item.id) ||
          state.products.find((product) => product.name === item.name);
        if (matchingProduct) select.value = matchingProduct.id;
        $('input[type="number"]', line).value = String(item.quantity);
      });
    } else {
      billForm.elements.customerId.value = "";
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
      const lines = currentBillLines();
      const subtotalPaise = BillBookBilling.calculate(lines, 0, 0).subtotalPaise;
      const manualDiscountPaise = BillBookBilling.toPaise(billForm.elements.discount.value || 0);
      const loyaltyDiscountPercent = billLoyaltyPercent();
      const loyaltyDiscountPaise = BillBookCustomers.loyaltyDiscountPaise(subtotalPaise, loyaltyDiscountPercent);
      const result = BillBookBilling.calculate(lines, (manualDiscountPaise + loyaltyDiscountPaise) / 100, billForm.elements.taxRate.value || 0);
      if (!result.totalPaise) throw new RangeError("Bill total must be greater than zero.");
      const billType = billForm.elements.billType.value === "credit" ? "credit" : "sale";
      const paymentStatus = billForm.elements.paymentStatus.value;
      const payment = BillBookBilling.calculatePayment(result.totalPaise, paymentStatus, billForm.elements.amountPaid.value || 0, billType);
      const billDate = new Date();
      const customer = getBillCustomer();
      const customerPhone = billForm.elements.customerPhone.value.trim();
      let bill = {
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        billNumber: await BillBookDB.nextBillNumber(dateKey(billDate), state.settings),
        createdAt: billDate.toISOString(),
        items: result.items,
        subtotalPaise: result.subtotalPaise,
        discountPaise: result.discountPaise,
        manualDiscountPaise,
        loyaltyDiscountPercent,
        loyaltyDiscountPaise,
        taxRate: result.taxRate,
        taxPaise: result.taxPaise,
        totalPaise: result.totalPaise,
        billType,
        customerName: billForm.elements.customerName.value.trim(),
        customerPhone,
        customerId: customer ? customer.id : BillBookCustomers.customerId(customerPhone),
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

  async function saveSettings(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const upiId = form.elements.upiId.value.trim();
    const gstin = form.elements.gstin.value.trim().toUpperCase();
    if (upiId && !/^[\w.-]+@[\w.-]+$/.test(upiId)) {
      form.elements.upiId.setCustomValidity("Enter a valid UPI ID, for example shopname@upi.");
      form.elements.upiId.reportValidity();
      return;
    }
    if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z][Z][0-9A-Z]$/.test(gstin)) {
      form.elements.gstin.setCustomValidity("Enter a valid 15-character GSTIN.");
      form.elements.gstin.reportValidity();
      return;
    }
    form.elements.upiId.setCustomValidity("");
    form.elements.gstin.setCustomValidity("");
    try {
      await BillBookDB.saveSettings({
        name: form.elements.name.value.trim(),
        address: form.elements.address.value.trim(),
        phone: form.elements.phone.value.trim(),
        upiId,
        gstin,
        taxFormat: form.elements.taxFormat.value,
        invoiceTemplate: form.elements.invoiceTemplate.value,
        invoiceColor: form.elements.invoiceColor.value,
        invoicePrefix: form.elements.invoicePrefix.value.trim().toUpperCase(),
        invoiceNumberFormat: form.elements.invoiceNumberFormat.value,
        terms: form.elements.terms.value.trim(),
        signatureName: form.elements.signatureName.value.trim(),
        stampText: form.elements.stampText.value.trim(),
        logoDataUrl: form.elements.logoDataUrl.value,
        signatureDataUrl: form.elements.signatureDataUrl.value,
        stampDataUrl: form.elements.stampDataUrl.value
      });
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

  async function printInvoice() {
    try {
      const blob = await BillBookInvoice.createBlob(state.settings, state.activeBill, state.activeQr);
      const url = URL.createObjectURL(blob);
      const printWindow = window.open("", "_blank");
      if (!printWindow) {
        URL.revokeObjectURL(url);
        throw new Error("Allow pop-ups to print or preview the invoice.");
      }
      printWindow.document.write(`<!doctype html><html><head><title>${escapeHtml(state.activeBill.billNumber)}</title><style>@page{margin:${state.settings.invoiceTemplate === "thermal" ? "2mm" : "12mm"}}html,body{margin:0;background:#fff}img{display:block;width:${state.settings.invoiceTemplate === "thermal" ? "80mm" : "210mm"};max-width:100%;margin:auto}.actions{padding:12px;text-align:center}@media print{.actions{display:none}}</style></head><body><div class="actions"><button onclick="print()">Print invoice</button></div><img src="${url}" alt="Invoice"></body></html>`);
      printWindow.document.close();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) { showError(error); }
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }

  async function shareInvoiceOnWhatsApp() {
    if (!state.activeBill) return;
    const text = `${state.settings.name || "Your shop"} — Invoice ${state.activeBill.billNumber}\nTotal: ${money(state.activeBill.totalPaise)}\n${state.settings.phone ? `Contact: ${state.settings.phone}` : ""}`;
    try {
      const blob = await BillBookInvoice.createBlob(state.settings, state.activeBill, state.activeQr);
      const file = new File([blob], `${state.activeBill.billNumber}.png`, { type: blob.type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: `Invoice ${state.activeBill.billNumber}`, text });
        return;
      }
      const phone = BillBookCustomers.normalizePhone(state.activeBill.customerPhone).replace(/\D/g, "");
      const whatsappNumber = phone.length >= 10 ? (phone.startsWith("91") ? phone : `91${phone}`) : "";
      openShareUrl(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(text)}`);
    } catch (error) {
      if (error.name !== "AbortError") showError(error);
    }
  }

  async function initialize() {
    try {
      $("#unlock-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        const button = $("#unlock-button");
        button.disabled = true;
        $("#unlock-error").textContent = "";
        try {
          if (!await BillBookSecurity.verifyPin($("#unlock-pin").value)) {
            $("#unlock-error").textContent = "That PIN is incorrect. Try again.";
            $("#unlock-pin").select();
            return;
          }
          const resolveUnlock = unlockResolver;
          unlockResolver = null;
          $("#lock-screen").classList.add("hidden");
          $(".app-shell").classList.remove("hidden");
          renderSecuritySettings();
          if (resolveUnlock) resolveUnlock(true);
        } catch (error) {
          $("#unlock-error").textContent = error.message || "Could not verify the PIN.";
        } finally {
          button.disabled = false;
        }
      });
      await showLockScreen();
      await refresh();
      renderSettings();
      try {
        await renderBackups();
      } catch (error) {
        $("#backup-error").textContent = error.message || "Could not load on-device snapshots.";
      }
      setGreeting();
      setNetworkStatus();
      const savedTheme = localStorage.getItem("bill-book-theme") || "system";
      const savedLanguage = localStorage.getItem("bill-book-language") || "en";
      setTheme(savedTheme);
      applyLanguage(savedLanguage);
      $("#haptic-toggle").checked = localStorage.getItem("bill-book-haptics") === "on";
      $("#theme-select").addEventListener("change", (event) => {
        setTheme(event.currentTarget.value);
        haptic(20);
      });
      window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
        if ((localStorage.getItem("bill-book-theme") || "system") === "system") setTheme("system");
      });
      $("#language-select").addEventListener("change", (event) => {
        localStorage.setItem("bill-book-language", event.currentTarget.value);
        applyLanguage(event.currentTarget.value);
        haptic(20);
        showToast(event.currentTarget.value === "en" ? "Language changed to English." : "Language preference saved.");
      });
      $("#haptic-toggle").addEventListener("change", (event) => {
        localStorage.setItem("bill-book-haptics", event.currentTarget.checked ? "on" : "off");
        if (event.currentTarget.checked && "vibrate" in navigator) navigator.vibrate(25);
      });
      $("#install-app-button").addEventListener("click", requestInstall);
      $("#dialog-install-button").addEventListener("click", requestInstall);
      $("#pwa-instructions-button").addEventListener("click", () => {
        const dialog = $("#pwa-instructions-dialog");
        if (!dialog.open) dialog.showModal();
      });
      window.addEventListener("beforeinstallprompt", (event) => {
        event.preventDefault();
        state.deferredInstallPrompt = event;
        $("#pwa-status").textContent = "Bill Book is ready to install on this device.";
        $("#install-app-button").textContent = "Install now";
      });
      window.addEventListener("appinstalled", () => {
        state.deferredInstallPrompt = null;
        $("#pwa-status").textContent = "Bill Book is installed.";
        showToast("Bill Book installed.");
      });
      $("#today-label").textContent = new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
      $$(".nav-link[data-view]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));
      $(".brand").addEventListener("click", (event) => { event.preventDefault(); showView("dashboard"); });
      $("#shop-avatar").addEventListener("click", () => showView("settings"));
      $("#lock-app-button").addEventListener("click", async () => { await showLockScreen(); });
      $("#new-bill-top").addEventListener("click", openBill);
      $("#quick-new-bill").addEventListener("click", openBill);
      $("#quick-add-product").addEventListener("click", () => openProduct());
      $("#add-product-button").addEventListener("click", () => openProduct());
      $("#empty-add-product").addEventListener("click", () => openProduct());
      $("#add-customer-button").addEventListener("click", () => openCustomerEditor());
      $("#empty-add-customer").addEventListener("click", () => openCustomerEditor());
      $("#history-new-bill").addEventListener("click", openBill);
      $("#empty-create-bill").addEventListener("click", openBill);
      $$("[data-go]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.go)));
      $("#product-search").addEventListener("input", renderProducts);
      $("#category-filter").addEventListener("change", renderProducts);
      $("#customer-search").addEventListener("input", renderCustomers);
      $("#bill-search").addEventListener("input", renderBills);
      $("#report-period").addEventListener("change", renderReports);
      $("#settings-form").addEventListener("submit", saveSettings);
      [
        ["logoFile", "logoDataUrl", "logo"],
        ["signatureFile", "signatureDataUrl", "signature"],
        ["stampFile", "stampDataUrl", "stamp"]
      ].forEach(([fileName, dataName, previewName]) => {
        const fileInput = document.querySelector(`#settings-form [name="${fileName}"]`);
        if (!fileInput) return;
        fileInput.addEventListener("change", async (event) => {
          try {
            const dataUrl = await readInvoiceImage(event.currentTarget.files[0]);
            const form = $("#settings-form");
            form.elements[dataName].value = dataUrl;
            renderInvoiceImagePreview(previewName, dataUrl);
          } catch (error) {
            showToast(error.message || "Could not add this invoice image.");
            event.currentTarget.value = "";
          }
        });
      });
      $("#shop-profile-select").addEventListener("change", async (event) => {
        const select = event.currentTarget;
        const nextId = select.value;
        const current = BillBookDB.getActiveProfile();
        if (nextId === current.id) return;
        if (!window.confirm("Switch to this shop profile? Each profile has separate bills and products.")) {
          select.value = current.id;
          return;
        }
        try {
          BillBookDB.selectProfile(nextId);
          await refresh();
          renderSettings();
          await renderBackups();
        } catch (error) {
          select.value = current.id;
          showError(error);
        }
      });
      $("#create-profile-button").addEventListener("click", async () => {
        try {
          const profile = BillBookDB.createProfile($("#new-profile-name").value);
          BillBookDB.selectProfile(profile.id);
          await BillBookDB.saveSettings({
            name: profile.name, address: "", phone: "", upiId: "", gstin: "",
            taxFormat: "exclusive", invoiceTemplate: "classic", invoiceColor: "#e87827",
            invoicePrefix: "BB", invoiceNumberFormat: "date", terms: "",
            signatureName: "", stampText: "", logoDataUrl: "", signatureDataUrl: "", stampDataUrl: ""
          });
          $("#new-profile-name").value = "";
          await refresh();
          renderSettings();
          await renderBackups();
          showToast(`Switched to ${profile.name}.`);
          maybeCreateScheduledBackup().catch(showError);
        } catch (error) {
          showToast(error.message || "Could not create shop profile.");
        }
      });
      $("#export-backup-button").addEventListener("click", async () => {
        $("#backup-error").textContent = "";
        try {
          await downloadBackup();
        } catch (error) {
          $("#backup-error").textContent = error.message || "Could not export a backup.";
        }
      });
      $("#create-backup-button").addEventListener("click", async () => {
        $("#backup-error").textContent = "";
        try {
          await createLocalSnapshot("manual");
          showToast("On-device snapshot saved.");
        } catch (error) {
          $("#backup-error").textContent = error.message || "Could not save an on-device snapshot.";
        }
      });
      $("#import-backup-button").addEventListener("click", () => $("#backup-import-file").click());
      $("#backup-import-file").addEventListener("change", async (event) => {
        const input = event.currentTarget;
        const file = input.files[0];
        if (!file) return;
        $("#backup-error").textContent = "";
        try {
          if (file.size > BillBookBackup.MAX_BACKUP_SIZE) {
            throw new RangeError("Backup file is too large (maximum 50 MB).");
          }
          const backup = BillBookBackup.parseBackup(await file.text());
          BillBookInventory.validateProductCodes(backup.data.products, []);
          await restoreBackup(backup, `backup "${backup.profile && backup.profile.name || "Unnamed shop"}" from ${new Date(backup.exportedAt).toLocaleString("en-IN")}`);
        } catch (error) {
          $("#backup-error").textContent = error.message || "Could not import this backup.";
        } finally {
          input.value = "";
        }
      });
      $("#backup-frequency").addEventListener("change", async (event) => {
        try {
          localStorage.setItem(backupFrequencyKey(), event.currentTarget.value);
          if (event.currentTarget.value !== "off") {
            await maybeCreateScheduledBackup();
          }
        } catch (error) {
          $("#backup-error").textContent = error.message || "Could not update the snapshot schedule.";
        }
      });
      $("#pin-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        $("#pin-error").textContent = "";
        $("#pin-feedback").textContent = "";
        const pin = form.elements.pin.value;
        if (pin !== form.elements.confirmPin.value) {
          $("#pin-error").textContent = "The PINs do not match.";
          return;
        }
        try {
          await BillBookSecurity.setPin(pin);
          form.reset();
          renderSecuritySettings();
          $("#pin-feedback").textContent = "PIN lock enabled on this device.";
        } catch (error) {
          $("#pin-error").textContent = error.message || "Could not save the PIN.";
        }
      });
      $("#remove-pin-button").addEventListener("click", () => {
        if (!window.confirm("Remove the PIN lock for this browser?")) return;
        BillBookSecurity.removePin();
        renderSecuritySettings();
        $("#pin-feedback").textContent = "PIN lock removed.";
      });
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
      productForm.elements.unit.addEventListener("change", () => {
        const step = ["kg", "litre"].includes(productForm.elements.unit.value) ? "0.001" : "1";
        productForm.elements.openingStock.step = step;
        productForm.elements.lowStock.step = step;
      });
      customerForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const error = $("#customer-error");
        error.textContent = "";
        try {
          const existingId = customerForm.elements.id.value;
          const customer = BillBookCustomers.validateCustomer(
            customerForm.elements.name.value,
            customerForm.elements.phone.value,
            customerForm.elements.loyaltyDiscountPercent.value || 0
          );
          if (state.customers.some((item) =>
            !item.deleted && item.id !== existingId &&
            BillBookCustomers.normalizePhone(item.phone) === BillBookCustomers.normalizePhone(customer.phone)
          )) {
            throw new RangeError("A customer with this mobile number already exists.");
          }
          const existing = state.customers.find((item) => item.id === existingId);
          customer.id = existing ? existing.id : customer.id;
          customer.createdAt = existing ? existing.createdAt : new Date().toISOString();
          customer.updatedAt = new Date().toISOString();
          await BillBookDB.saveCustomer(customer);
          customerDialog.close();
          await refresh();
          renderCustomers();
          showToast(existing ? "Customer updated." : "Customer added.");
        } catch (error) {
          $("#customer-error").textContent = error.message || "Could not save this customer.";
        }
      });
      $("#delete-customer-button").addEventListener("click", async () => {
        const customer = state.customers.find((item) => item.id === customerForm.elements.id.value);
        if (!customer) {
          customerDialog.close();
          return;
        }
        if (!window.confirm(`Delete ${customer.name} from your customer directory? Existing bills and payment history will be kept.`)) return;
        try {
          await BillBookDB.deleteCustomer(customer);
          customerDialog.close();
          await refresh();
          renderCustomers();
          showToast("Customer deleted. Existing bills and payment history were kept.");
        } catch (error) {
          $("#customer-error").textContent = error.message || "Could not delete this customer.";
        }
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
      $("#bill-customer-select").addEventListener("change", (event) => {
        state.billLoyaltyOverride = null;
        const customer = BillBookCustomers.summarizeCustomers(state.customers, state.bills)
          .find((item) => item.id === event.currentTarget.value);
        billForm.elements.customerName.value = customer ? customer.name : "";
        billForm.elements.customerPhone.value = customer ? customer.phone || "" : "";
        updateBillTotals();
      });
      billForm.elements.customerPhone.addEventListener("input", () => {
        state.billLoyaltyOverride = null;
        const customer = getBillCustomer();
        $("#bill-customer-select").value = customer ? customer.id : "";
        updateBillTotals();
      });
      billForm.elements.customerName.addEventListener("input", updateBillTotals);
      billForm.elements.discount.addEventListener("input", updateBillTotals);
      $("#add-bill-line").addEventListener("click", addBillLine);
      billForm.elements.taxRate.addEventListener("input", updateBillTotals);
      billForm.elements.amountPaid.addEventListener("input", updateBillTotals);
      $("#download-invoice").addEventListener("click", downloadInvoice);
      $("#share-invoice").addEventListener("click", shareInvoice);
      $("#print-invoice").addEventListener("click", printInvoice);
      $("#whatsapp-invoice").addEventListener("click", shareInvoiceOnWhatsApp);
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
      [productDialog, billDialog, invoiceDialog, paymentDialog, stockDialog, customerDialog, customerDetailDialog].forEach((dialog) => dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); }));
      document.addEventListener("click", (event) => {
        if (event.target.closest("button, .setting-toggle")) haptic(12);
      });
      window.addEventListener("online", setNetworkStatus);
      window.addEventListener("offline", setNetworkStatus);
      window.addEventListener("popstate", () => {
        const name = window.location.hash.slice(1);
        if (["dashboard", "products", "customers", "history", "reports", "settings"].includes(name)) showView(name);
      });
      const initialView = window.location.hash.slice(1);
      if (["dashboard", "products", "customers", "history", "reports", "settings"].includes(initialView)) showView(initialView);
      maybeCreateScheduledBackup().catch(showError);
      setInterval(() => {
        if (document.visibilityState === "visible") maybeCreateScheduledBackup().catch(showError);
      }, 60 * 60 * 1000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") maybeCreateScheduledBackup().catch(showError);
      });
      if ("serviceWorker" in navigator && location.protocol !== "file:") {
        navigator.serviceWorker.register("./service-worker.js").then((registration) => {
          const showUpdate = (worker) => {
            state.waitingWorker = worker;
            $("#app-update-banner").classList.remove("hidden");
          };
          if (registration.waiting) showUpdate(registration.waiting);
          registration.addEventListener("updatefound", () => {
            const worker = registration.installing;
            if (!worker) return;
            worker.addEventListener("statechange", () => {
              if (worker.state === "installed" && navigator.serviceWorker.controller) showUpdate(worker);
            });
          });
          $("#update-app-button").addEventListener("click", () => {
            if (state.waitingWorker) state.waitingWorker.postMessage({ type: "SKIP_WAITING" });
          });
          navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload());
        }).catch(showError);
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
