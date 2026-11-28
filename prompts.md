## 2. Bill Book — Section B, Project 7

### Prompt 1 — Plan the billing app
Build an offline-first billing app for a small shop. It needs a shop profile, item list with prices, bill creation, quantity, discount, tax, bill history, and daily sales total. Use sample shop data during development. Explain the architecture before coding.

### Prompt 2 — Shop profile and products
Create screens to edit the shop name and details, add/edit/delete products, and set each product's price. Make product selection quick when creating a bill. Persist data locally so it remains available after closing the app.

### Prompt 3 — Bill calculation
Create a bill with multiple line items and quantities. Calculate subtotal, discount, tax, and final total accurately. Validate quantities and prices. Show the calculation clearly and test at least five bills against hand calculations.

### Prompt 4 — UPI QR and sharing
Generate a UPI payment QR for the exact bill total using the shop owner's configured UPI ID. Do not invent a UPI ID or claim a payment was made. Add a way to share or download the bill as an image. Test that a QR scanner displays the correct payee and amount.

### Prompt 5 — History and daily sales
Save completed bills with unique bill numbers, date/time, items, and totals. Show bill history and a daily sales total. Add search or filtering if practical. Ensure old bills remain available offline.

### Prompt 6 — Final testing
Test quantity changes, discounts, tax, rounding, empty carts, repeated products, bill history, QR amount, image sharing, and offline mode. Fix calculation errors before visual polish.
