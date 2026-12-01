-- Optional billing group on a mission: missions of one provider and month that share
-- a group name get their own invoice. Additive only — safe on the shared database.
ALTER TABLE training_mission ADD COLUMN IF NOT EXISTS invoice_group TEXT;
