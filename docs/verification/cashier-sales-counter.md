# Cashier sales counter

**QA status: Implementation complete for the scope below. Independent manual testing by other contributors and requirements-to-test mapping are pending.** The automated tests and implementation smoke run below are development evidence. Contributor acceptance remains open.

## Set up a synthetic demo

Run the latest migrations and the two development seeds on a fresh local database. If you use test mode, give the runtime and migration explicit URLs for the same test database. Keep that database separate from existing workshop data.

```sh
cd backend
npm run migrate
npm run seed
npm run seed:demo
npm run seed:cashier
```

`seed:cashier` is an idempotent acceptance fixture for the Cashier workspace. On a clean demo database it opens Zainab's **Cashier training register** with PKR 2,000, adds four numbered receipts (cash with change, split cash/card, partial bank transfer, and a partially corrected cash receipt), payable invoices, one pending bank confirmation, refund/reversal states, and exact plus discrepancy closing histories. Rerunning it does not duplicate posted financial records. If Zainab already has an open session, its opening cash and posted activity are preserved and the pending bank confirmation is attached to that session so the Pending payments flow remains testable.

Open the frontend using its usual preview. Under **PitPerks Flagship Dealership**, select **Cashier · Zainab Bibi** or sign in as `zainab@autocare.example` with the development demo password. Her landing route is `/cashier`. Other useful cards include **POS Cashier · Nadia Zahid**, **Accounts Manager · Omair Farooq**, **Managing Director · Hassan Ahmed**, **Parts Storekeeper · Bilal Qureshi**, and **Apex Motors Cashier · Anita Bano**.

## Repeat the counter sale

1. At **Open Register**, select **Main register**, enter an opening float of **2,000**, and open the drawer.
2. In **Main Central Parts Warehouse**, select **Oil Filter** twice and **Wiper Set** once. The catalog starts at 10 filters and 5 wiper sets. Search by name, SKU or OEM number, or scan `9900000005000` and `9900000002500`. The two order blocks total **PKR 12,500**. Reducing the filter quantity to one changes the total to **PKR 7,500**.
3. Restore the order to two filters and one wiper set. Choose **Pay**, leave Cash selected, and enter **15,000** as cash tendered. Review **PKR 2,500** change and select **Complete sale**.
4. Print the receipt from the confirmation or from **Receipts**. Choose **Next Sale** for an empty order. The catalog shows 8 filters and 4 wiper sets, and the expected drawer balance is **PKR 14,500**.
5. Open **Daily closing**, enter **14,500** counted cash and select **Close session**. The summary records zero variance. Opening the same demo drawer for another shift requires a new opening float and uses the remaining inventory.

To pay an invoice that already exists, use **Pay Existing Invoice**. Find it by invoice, customer, vehicle registration, counter-sale reference or stable job reference. Selecting a pending external tender reserves the invoice amount. Accounts confirms or rejects it from **Pending payments** before the source shift closes.

## Permissions and posting

- **Cashier** and **POS Cashier** have the explicit `counter_sales.create` grant for sales at configured prices. Payment collection also requires `cashier.create` and `payments.create`. A custom collection role without `counter_sales.create` can use invoice checkout only.
- The **Storekeeper** can create a counter sale and an unpaid invoice through Inventory. Phase 2 deducts stock at sale creation. Checkout on an existing invoice posts tenders and never repeats that deduction.
- The POS uses the same Phase 2 service in its checkout transaction. Invoice lines, stock movements, confirmed tender records, receipt, double-entry journal and audit event commit together. Direct prices come from Inventory. Legacy Inventory overrides require the separate `counter_sale_prices.create` grant or equivalent tenant Director authority.
- A cashier can have one open session per workshop and a register can be used by one cashier at a time. Accounts can add registers and review the journal, closures and requests. Drawer adjustments, refunds and reversals require approval by another authorized employee. Approval and execution are separately recorded. A payment correction does not record a physical part return.
- A close with a discrepancy locks the shift immediately and routes its count to Accounts for review. Approval posts the variance. A rejected count can be resubmitted as a new revision.
- Historical receipts retain the posting-time business and cashier details. Confirmed tenders post one balanced journal entry each. The cashier journal covers settlement, approved drawer variances and executed corrections. Existing invoice and payment history is retained by the upgrade.

Migration `021_cashier_workspace.sql` introduces sessions, approvals links, receipts, idempotency records, the journal and register provisioning. Migration `022_sales_counter.sql` adds the explicit standard Cashier sales grant and optional, tenant-unique barcode storage. Downgrades guard against discarding posted activity or populated barcodes. Apply both migrations before starting the updated backend.

## Current boundaries

- Inventory has optional barcode data but no product-photo field or source. Cards use the part name, SKU, OEM number and unit. Demo seed barcodes are available for scanning.
- External card, transfer and cheque entries record references from another system. Direct POS requires verified tenders and full settlement. Use existing-invoice checkout to reserve balance for an external payment still awaiting verification.
- Direct sales inherit the Phase 2 pricing policy, with configured selling prices and zero sale-level tax and discounts. Existing invoices show their stored tax and discounts. Vehicle deposits, insurance remittance, processor integrations and the wider General Ledger remain outside the cashier posting journal.

## Verification

```sh
TEST_DATABASE_URL=postgresql://.../pitperks_cashier_test npm --prefix backend run test:cashier
npm --prefix backend run test:all
npm test
npm run build
```

The browser smoke uses `agent-browser` against a fresh, seeded loopback preview. It executes the example with the standard Cashier, discards the first successful checkout response, retries after refresh, verifies the receipt and remaining stock, exports a reprint, checks the tablet order shortcut, and closes the drawer.

```sh
PITPERKS_COUNTER_PREVIEW_URL=http://localhost:8443 \
PITPERKS_COUNTER_EVIDENCE_DIR=/tmp/cashier-evidence \
bash frontend/tests/cashier-counter-smoke.sh
```

Set `PITPERKS_CHROME_BINARY` if the browser runner needs an explicit Chromium executable. The API suite covers a simultaneous last-unit sale, concurrent invoice settlement, Storekeeper invoice collection without a second stock movement, price-override denial, tenant isolation, non-cash confirmation, split payment, refunds and closing approval.

The final Chrome run posted `PP-REC-2026-0001` against paid invoice `PP-INV-2026-0001`. Database checks found two invoice lines, two stock movements, one cash tender, one journal entry and one payment-posted audit event. The receipt and reprint showed PKR 2,500 change. Stock remained at 8 Oil Filters and 4 Wiper Sets after the retry and reprint. Closing recorded PKR 14,500 expected and counted, with zero variance.

The isolated API suite passed 12 tests, the existing backend suites passed 49 tests, and the frontend domain suite passed 4 tests. The Vite production build passed. An upgrade from the Phase 2 schema preserved the fingerprints of 4 legacy invoices, 1 legacy payment and 4 location-stock rows. The standalone repository TypeScript check still reports existing errors outside the cashier pages.
