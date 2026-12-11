-- Show the New Trends Salon order in the leads pipeline as a won deal (₹38,700). Does nothing if it already has a lead.
INSERT INTO leads (name, company, phone, city, status, value, client_id, owner_id, notes, is_demo, updated_at)
SELECT 'Mr. Kesavan', 'New Trends Salon', c.phone, c.city, 'won', 38700, c.id,
  (SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1), 'Sale order WS-SO-2026-001 confirmed with ₹20,000 advance.', 0, '2026-12-11 17:17:24'
FROM clients c WHERE c.name = 'New Trends Salon' AND NOT EXISTS (SELECT 1 FROM leads l WHERE l.client_id = c.id);

INSERT INTO lead_activities (lead_id, kind, body, user_id, is_demo)
SELECT l.id, 'status', 'Won: WS-SO-2026-001 (₹38,700)', l.owner_id, 0
FROM leads l JOIN clients c ON c.id = l.client_id
WHERE c.name = 'New Trends Salon' AND NOT EXISTS (SELECT 1 FROM lead_activities a WHERE a.lead_id = l.id);
