-- Training backoffice: per-provider invoicing mode ('project' = one invoice per client project, NULL = per month)
ALTER TABLE provider ADD COLUMN IF NOT EXISTS training_billing_mode TEXT;
