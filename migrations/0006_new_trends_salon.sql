-- Real sale order for New Trends Salon (11 Dec 2026) with the ₹20,000 UPI advance. Real data, never removed by "Clear demo data".
-- Safe to run on any database: it does nothing if the client already exists.

-- If a demo sale order holds WS-SO-2026-001, give the demo one the next free number.
UPDATE documents SET number = (
  SELECT printf('WS-SO-2026-%03d', COALESCE(MAX(CAST(substr(number, 12) AS INTEGER)), 0) + 1) FROM documents WHERE number LIKE 'WS-SO-2026-%'
) WHERE number = 'WS-SO-2026-001' AND is_demo = 1 AND NOT EXISTS (SELECT 1 FROM clients WHERE name = 'New Trends Salon');

INSERT INTO clients (name, contact_person, phone, address, city, state, pincode, notes, is_demo)
SELECT 'New Trends Salon', 'Mr. Kesavan', '+91 99400 40066', 'Opp. Government Hospital, Pochampalli', 'Krishnagiri', 'Tamil Nadu', '635206',
  'GSTIN to be provided. Sale order WS-SO-2026-001 confirmed on 11 December 2026 with ₹20,000 advance (UPI).', 0
WHERE NOT EXISTS (SELECT 1 FROM clients WHERE name = 'New Trends Salon');

INSERT INTO documents (type, number, client_id, date, due_date, status, attn, items, apply_gst, gst_mode, discount, subtotal,
  tax_total, round_off, total, terms, share_token, sent_at, extra, created_by, is_demo)
SELECT 'sale_order', 'WS-SO-2026-001', (SELECT id FROM clients WHERE name = 'New Trends Salon'), '2026-12-11', NULL, 'confirmed',
  'Mr. Kesavan', '[{"name": "Developer Cost", "description": "Software setup & configuration for the salon", "kind": "one_time", "sac": "", "qty": 1, "market_price": 10000, "rate": 6000, "gst_rate": 18, "amount": 6000}, {"name": "Web Hosting – 4 years (offer)", "description": "4 years from activation", "kind": "one_time", "sac": "", "qty": 1, "market_price": 36800, "rate": 14900, "gst_rate": 18, "amount": 14900}, {"name": "Monitor – Zebronics 24-inch", "description": "White · brand new", "kind": "one_time", "sac": "", "qty": 1, "market_price": 7500, "rate": 6000, "gst_rate": 18, "amount": 6000}, {"name": "CPU – tiny form factor", "description": "Intel i3 4th gen · 8 GB RAM · 120 GB SATA SSD", "kind": "one_time", "sac": "", "qty": 1, "market_price": 13000, "rate": 10000, "gst_rate": 18, "amount": 10000}, {"name": "Keyboard & Mouse – Wireless", "description": "Dell wireless keyboard and mouse set · 3-year warranty", "kind": "one_time", "sac": "", "qty": 1, "market_price": 2300, "rate": 1800, "gst_rate": 18, "amount": 1800}]', 0, 'intra', 0, 38700, 0, 0, 38700, 'Prices above are the final agreed price.
Balance ₹18,700 payable on delivery & installation.
Monitor is brand new with manufacturer warranty.
Keyboard & mouse carry a 3-year warranty.
Hosting is valid for 4 years from activation.',
  lower(hex(randomblob(16))), '2026-12-11', '{"show_savings":true}', (SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1), 0
WHERE NOT EXISTS (SELECT 1 FROM documents WHERE number = 'WS-SO-2026-001')
  AND NOT EXISTS (SELECT 1 FROM documents d JOIN clients c ON c.id = d.client_id WHERE c.name = 'New Trends Salon' AND d.type = 'sale_order');

INSERT INTO payments (direction, number, date, client_id, document_id, amount, mode, notes, share_token, extra, is_demo)
SELECT 'in', (SELECT printf('WS-RCT-2026-%03d', COALESCE(MAX(CAST(substr(number, 13) AS INTEGER)), 0) + 1) FROM payments WHERE number LIKE 'WS-RCT-2026-%'),
  '2026-12-11', d.client_id, d.id, 20000, 'upi', 'Advance for sale order WS-SO-2026-001', lower(hex(randomblob(16))), '{}', 0
FROM documents d JOIN clients c ON c.id = d.client_id
WHERE d.number = 'WS-SO-2026-001' AND c.name = 'New Trends Salon'
  AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.document_id = d.id);
