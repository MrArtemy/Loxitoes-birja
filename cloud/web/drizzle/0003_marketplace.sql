ALTER TABLE users ADD COLUMN profile TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN details TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE applications ADD COLUMN reply TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE deals ADD COLUMN agreement TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
CREATE TABLE timeline(id INTEGER PRIMARY KEY AUTOINCREMENT, job INTEGER, worker INTEGER, actor INTEGER, kind TEXT, payload TEXT, stamp INTEGER);
--> statement-breakpoint
CREATE INDEX conversation ON timeline(job,worker,id);
--> statement-breakpoint
CREATE INDEX activity ON timeline(actor,kind,stamp);
--> statement-breakpoint
CREATE TABLE reviews(deal INTEGER, writer INTEGER, target INTEGER, body TEXT, stamp INTEGER, PRIMARY KEY(deal,writer));
--> statement-breakpoint
CREATE TABLE ledger(deal INTEGER, uid INTEGER, kind TEXT, cents INTEGER, stamp INTEGER, PRIMARY KEY(deal,uid,kind));
--> statement-breakpoint
CREATE TABLE reports(id INTEGER PRIMARY KEY, actor INTEGER, job INTEGER, worker INTEGER, reason TEXT, decision TEXT, stamp INTEGER);
--> statement-breakpoint
CREATE TABLE private_items(owner INTEGER, kind TEXT, label TEXT, body TEXT, PRIMARY KEY(owner,kind,label));
--> statement-breakpoint
CREATE TABLE receipts(uid INTEGER, nonce TEXT, result TEXT, stamp INTEGER, PRIMARY KEY(uid,nonce));
--> statement-breakpoint
CREATE TABLE revision(value INTEGER NOT NULL CHECK(value>=0));
