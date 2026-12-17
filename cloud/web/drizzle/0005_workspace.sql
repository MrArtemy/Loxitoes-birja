CREATE TABLE invitations (hash TEXT PRIMARY KEY, owner INTEGER NOT NULL, brief TEXT NOT NULL, expires INTEGER NOT NULL, created INTEGER NOT NULL, revoked INTEGER DEFAULT 0, job INTEGER UNIQUE);
--> statement-breakpoint
CREATE INDEX invite_owner ON invitations(owner,created);
--> statement-breakpoint
CREATE TABLE materials (id TEXT PRIMARY KEY, owner INTEGER NOT NULL, job INTEGER, worker INTEGER, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, content TEXT NOT NULL, stamp INTEGER NOT NULL, caption TEXT, technology TEXT);
--> statement-breakpoint
CREATE INDEX room_files ON materials(job,worker,stamp);
--> statement-breakpoint
CREATE INDEX owner_files ON materials(owner,job);
--> statement-breakpoint
CREATE TABLE bookmarks (owner INTEGER, specialist INTEGER, PRIMARY KEY(owner,specialist));
--> statement-breakpoint
CREATE TABLE auth_codes (hash TEXT PRIMARY KEY, uid INTEGER, purpose TEXT, expires INTEGER);
--> statement-breakpoint
CREATE INDEX inbox_unread ON notifications(recipient,seen,href);
--> statement-breakpoint
CREATE INDEX events_by_actor ON timeline(actor,kind,stamp);
