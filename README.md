# Bill Book

Bill Book is an offline-first, installable billing PWA for small Indian shops. It uses plain HTML, CSS, and JavaScript. Product, shop, and bill records stay on the device in IndexedDB; the app does not connect to a billing server or initiate payments.

## Run locally

PWA service workers require HTTPS or localhost. From this folder, run:

```sh
npm install
npm test
python -m http.server 8000
```

Open `http://localhost:8000` in a browser. The QR library is bundled in `assets/vendor/qrcode.js`, so QR creation does not require the network.

To refresh the vendored library after changing its pinned version:

```sh
npm install
Copy-Item node_modules\qrcode-generator\dist\qrcode.js assets\vendor\qrcode.js
```

## Install on Android

Deploy the folder to a static host with HTTPS, open the URL in Chrome on Android, then choose **Install app** or **Add to Home screen**. Load the app once while online so its service worker can cache the app shell; bills and products remain available offline afterward.

## Features

- Shop profile, searchable and category-filterable product catalogue, and add/edit/delete product actions.
- Product categories, unique SKU/barcode lookup, and barcode-scanner entry during billing.
- Optional stock tracking with opening quantities, low-stock alerts, and reasoned, auditable stock adjustments.
- Product units for pieces, kilograms, litres, and boxes. Weight and volume quantities support up to three decimal places.
- Atomic stock deduction for sales; tracked products cannot be sold below zero. Credit/return bills add returned quantities back to stock.
- Product CSV template, bulk import, and export. Imports validate all rows and identifiers before saving any products.
- Multi-item bills with quantities, rupee discounts, percentage tax on the discounted subtotal, and unique daily bill numbers.
- Bill history search and today/previous sales summaries.
- Customer directory with bill-derived purchase history, per-customer outstanding balances, and saved mobile contacts.
- Customer profiles can be deleted from the directory without deleting their saved bills or payment history.
- Customer loyalty discounts applied automatically to the subtotal when selected on a bill; manual discounts remain available.
- Pending-balance reminders can be prepared in WhatsApp or SMS for the shop owner to review and send.
- JSON database backup export and validated full-profile restore, including bills, products, customers, shop settings, and stock movements.
- Optional daily or weekly on-device snapshots (created while the app is open; the latest seven per shop are retained).
- Separate local shop profiles, each with its own products, customers, bills, stock, and settings.
- Optional PIN screen lock using a salted PBKDF2 hash, plus a manual Lock action.
- Sales reports for day, week, and month, including collected cash, estimated gross profit, tax, payment methods, and top products.
- Low-sales and inactive-product lists based on net units sold in the last 30 days.
- Optional product cost prices for estimated profit reports, plus unit-level profit calculation.
- UPI payment QR with the bill's exact INR total. It only creates a payment URI/QR; payment is completed separately in a UPI app.
- Invoice image download and native file sharing where supported.
- Responsive mobile layout, installable manifest, app icons, and versioned offline app-shell cache.

## Data and calculation notes

Amounts are stored as integer paise; quantities use thousandths to accurately represent kg and litres. A bill saves product name, unit, selling price, and (when entered) cost price snapshots so later catalogue edits cannot alter old invoices or profit reports. Estimated gross profit excludes tax and only includes bill lines with a saved cost price; older bills without cost snapshots are omitted from profit and shown as incomplete cost coverage. Stock is opt-in: products without an opening quantity remain untracked and continue to bill as before. Sales and stock movements are written together, and returns increase stock only for tracked products. Credit notes reduce sales, product units, tax, and collected cash. The default tax calculation is `round((subtotal - discount) × tax rate)` in paise. This is a general bill calculator, not a GST compliance or tax-filing tool; configure tax according to your shop's requirements.

All business data and automatic snapshots are stored locally in the browser profile and device. Automatic snapshots run only while the app is open and are lost if browser/site data is cleared or the device is lost; export backups regularly and store them somewhere safe. Importing a JSON backup replaces all business data in the currently selected shop, after first saving a local safety snapshot. Shop profiles are separate local databases and are not included in each other's backups.

The optional PIN lock is a screen-access barrier for casual use, not encryption: the PIN hash is stored locally, and business records in IndexedDB are not encrypted. Anyone with access to the browser's developer tools or site data can bypass the screen lock. Use the device's operating-system lock and protect exported backup files. Biometric unlock, encrypted cloud sync, user accounts, and multi-device access are not configured; profiles and backups stay on this device unless you manually transfer a backup.

Deleting a customer removes their profile from the directory but leaves bills and payment history intact. Reminders use a user-initiated WhatsApp or SMS link; the app does not send messages automatically. Product CSV export does not back up bills, customers, or shop settings.

## Tests

`npm test` checks paise precision, fractional units, product CSV validation and round-trips, backup validation, customer history and reminders, billing/payment calculations, UPI URI contents, and report totals across returns and date ranges.
