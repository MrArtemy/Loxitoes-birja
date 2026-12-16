CREATE TABLE visits(day TEXT PRIMARY KEY, views INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
ALTER TABLE applications ADD COLUMN fee_rate INTEGER;
--> statement-breakpoint
ALTER TABLE deals ADD COLUMN fee_rate INTEGER;
