import { query as defaultQuery, checkConnection } from '../../shared/db.js';

export async function seedInvoiceLines(customQuery = null) {
  const q = customQuery || defaultQuery;
  const { rows } = await q('SELECT id, reference, total FROM invoices');
  for (const inv of rows) {
    const { rows: lines } = await q('SELECT count(*) as c FROM invoice_line_items WHERE invoice_id = $1', [inv.id]);
    if (parseInt(lines[0]?.c || '0', 10) === 0) {
      if (inv.reference === 'INV-3021') {
        await q(
          `INSERT INTO invoice_line_items (invoice_id, item_type, description, quantity, unit_price, line_total, sort_order) VALUES
           ($1, 'labor', 'Engine oil & filter service labor', 1, 2500, 2500, 1),
           ($1, 'part', '5W-30 Synthetic Engine Oil (4L)', 1, 6000, 6000, 2)`,
          [inv.id]
        );
      } else if (inv.reference === 'INV-3022') {
        await q(
          `INSERT INTO invoice_line_items (invoice_id, item_type, description, quantity, unit_price, line_total, sort_order) VALUES
           ($1, 'labor', 'Brake pads & rotor resurfacing labor', 1, 7500, 7500, 1),
           ($1, 'part', 'Ceramic Front Brake Pads Set', 1, 17000, 17000, 2)`,
          [inv.id]
        );
      } else if (inv.reference === 'INV-3023') {
        await q(
          `INSERT INTO invoice_line_items (invoice_id, item_type, description, quantity, unit_price, line_total, sort_order) VALUES
           ($1, 'labor', 'Suspension inspection & wheel alignment', 1, 6500, 6500, 1),
           ($1, 'part', 'Tie rod end & stabilizer links', 1, 12000, 12000, 2)`,
          [inv.id]
        );
      } else if (inv.reference === 'INV-3024') {
        await q(
          `INSERT INTO invoice_line_items (invoice_id, item_type, description, quantity, unit_price, line_total, sort_order) VALUES
           ($1, 'labor', 'AC compressor replacement labor', 1, 12000, 12000, 1),
           ($1, 'part', 'OEM AC Compressor unit', 1, 30000, 30000, 2)`,
          [inv.id]
        );
      }
    }
  }
}

// If executed directly
if (process.argv[1]?.endsWith('seed_invoice_lines.js')) {
  checkConnection()
    .then(() => seedInvoiceLines())
    .then(() => console.log('Invoice lines seeded successfully'))
    .catch(console.error);
}
