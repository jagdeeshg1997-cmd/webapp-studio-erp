-- Two kinds of lead: an enquiry (they contacted us) and a new lead we found and plan to pitch (outbound).
-- Existing leads are all enquiries. Adding a column changes no existing values.
ALTER TABLE leads ADD COLUMN lead_type TEXT NOT NULL DEFAULT 'enquiry' CHECK (lead_type IN ('enquiry','prospect'));
