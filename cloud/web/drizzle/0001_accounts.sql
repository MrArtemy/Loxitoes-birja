ALTER TABLE users ADD COLUMN passhash TEXT;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN salt TEXT;
--> statement-breakpoint
CREATE TABLE sessions (token TEXT PRIMARY KEY, uid INTEGER NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE limits (key TEXT PRIMARY KEY, hits INTEGER NOT NULL, until_time INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE saved (uid INTEGER,job INTEGER,PRIMARY KEY(uid,job));
--> statement-breakpoint
CREATE TABLE alerts (uid INTEGER,term TEXT,min_budget INTEGER,PRIMARY KEY(uid,term));
--> statement-breakpoint
CREATE INDEX users_by_email ON users(email);
