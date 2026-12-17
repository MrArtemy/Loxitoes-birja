CREATE TABLE subscriptions(uid INTEGER PRIMARY KEY, until_ms INTEGER NOT NULL DEFAULT 0, method TEXT, consent_ms INTEGER, canceled_ms INTEGER, last_charge TEXT);
--> statement-breakpoint
CREATE TABLE charges(ref TEXT PRIMARY KEY, uid INTEGER NOT NULL, provider_id TEXT UNIQUE, state TEXT NOT NULL, created_ms INTEGER NOT NULL, updated_ms INTEGER NOT NULL, recurring INTEGER NOT NULL, renewal INTEGER NOT NULL, amount INTEGER NOT NULL, paid_ms INTEGER, refunded INTEGER NOT NULL DEFAULT 0, consent_version TEXT);
--> statement-breakpoint
CREATE UNIQUE INDEX one_open_charge ON charges(uid) WHERE state IN ('creating','pending');
--> statement-breakpoint
CREATE INDEX charge_history ON charges(uid,created_ms);
--> statement-breakpoint
CREATE INDEX next_renewal ON subscriptions(until_ms) WHERE method IS NOT NULL;
