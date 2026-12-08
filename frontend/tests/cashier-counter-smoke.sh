#!/usr/bin/env bash
set -euo pipefail

# Run against a fresh, seeded synthetic database. This script posts a real sale and closes its register.
preview=${PITPERKS_COUNTER_PREVIEW_URL:?Set PITPERKS_COUNTER_PREVIEW_URL to the isolated preview}
evidence=${PITPERKS_COUNTER_EVIDENCE_DIR:?Set PITPERKS_COUNTER_EVIDENCE_DIR to an output directory}
case "$preview" in http://localhost:*|http://127.0.0.1:*) ;; *) echo "Use a loopback test preview." >&2; exit 1;; esac
mkdir -p "$evidence"
session=${PITPERKS_COUNTER_BROWSER_SESSION:-pitperks-counter-smoke-$$}
browser() { agent-browser --session "$session" "$@"; }
if [[ -n "${PITPERKS_CHROME_BINARY:-}" ]]; then
  browser --executable-path "$PITPERKS_CHROME_BINARY" open "$preview/login"
else
  browser open "$preview/login"
fi
browser set viewport 1440 1200
browser wait --text 'Zainab Bibi'
browser find role button click --name 'Sign in as Cashier' --exact
browser wait --url '**/cashier'
browser wait --text 'Open Register'
browser screenshot "$evidence/01-cashier-landing.png"
browser find role spinbutton fill --name 'Opening cash (PKR)' 2000
browser find role button click --name 'Open Register' --exact
browser wait 'button[aria-label="Add Oil Filter"]'
browser click 'button[aria-label="Add Oil Filter"]'
browser click 'button[aria-label="Add Oil Filter"]'
browser click 'button[aria-label="Add Wiper Set"]'
browser wait --text '12,500'
browser click 'button[aria-label="Decrease Oil Filter"]'
browser wait --text '7,500'
browser click 'button[aria-label="Remove Wiper Set"]'
browser wait --text '1 distinct parts'
browser click 'button[aria-label="Add Wiper Set"]'
browser click 'button[aria-label="Increase Oil Filter"]'
browser wait --text '12,500'
browser screenshot "$evidence/02-two-item-order.png"
browser click '.cash-order button.cash-primary'
browser wait --text 'Payment tenders'
browser find role spinbutton fill --name 'Cash tendered' 15000
browser wait --fn 'document.querySelector(".cash-tender").innerText.includes("2,500")'
browser screenshot "$evidence/03-cash-change.png"

# Let the real API commit, then discard only the reply that the browser would have received.
browser eval '(() => {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const response = await realFetch(...args);
    if (String(args[0]).endsWith("/cashier/workspace/pos/checkout") && response.status === 201) {
      window.fetch = realFetch;
      throw new TypeError("Synthetic lost checkout response");
    }
    return response;
  };
})()'
browser find role button click --name 'Complete sale' --exact
browser wait --text 'Retry saved checkout'
browser reload
browser wait --text 'Retry saved checkout'
browser find role button click --name 'Retry saved checkout' --exact
browser wait --text 'Payment receipt'
browser wait --fn 'document.querySelector(".cash-voucher-paper").innerText.includes("2,500") && document.querySelector(".cash-metrics").innerText.includes("14,500")'
browser screenshot "$evidence/04-payment-receipt.png"
receipt_url=$(browser get url)
browser reload
browser wait --text 'Payment receipt'
test "$(browser get url)" = "$receipt_url"
browser pdf "$evidence/receipt-reprint.pdf"
browser find role link click --name 'Next Sale' --exact
browser wait --text 'Scan a barcode or select a part to start the order.'
browser wait --fn 'document.querySelector("[aria-label=\"Add Oil Filter\"]")?.innerText.includes("8 available") && document.querySelector("[aria-label=\"Add Wiper Set\"]")?.innerText.includes("4 available")'
browser set viewport 900 900
browser click 'button[aria-label="Add Wiper Set"]'
browser wait --text 'View Order'
browser click 'button[aria-label="Remove Wiper Set"]'
browser set viewport 1440 1200
browser find role link click --name 'Daily closing' --exact
browser wait --text 'Count the drawer'
browser find role spinbutton fill --name 'Counted cash (PKR)' 14500
browser find role button click --name 'Close session' --exact
browser wait --text 'Session closed and reconciled.'
browser screenshot "$evidence/05-reconciled-shift.png"
browser errors
