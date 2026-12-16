CREATE TABLE users(id INTEGER PRIMARY KEY AUTOINCREMENT,subject TEXT UNIQUE NOT NULL,name TEXT NOT NULL,email TEXT,role TEXT,skills TEXT DEFAULT '',bio TEXT DEFAULT '',rating REAL DEFAULT 0,verified INTEGER DEFAULT 0,blocked INTEGER DEFAULT 0);
--> statement-breakpoint
CREATE TABLE orders(id INTEGER PRIMARY KEY AUTOINCREMENT,seller INTEGER,title TEXT,description TEXT,budget INTEGER,skills TEXT,phone TEXT);
--> statement-breakpoint
CREATE TABLE applications(job INTEGER,worker INTEGER,applied INTEGER DEFAULT 0,author INTEGER,terms TEXT,guarded INTEGER,version TEXT,PRIMARY KEY(job,worker));
--> statement-breakpoint
CREATE TABLE deals(id INTEGER PRIMARY KEY AUTOINCREMENT,job INTEGER UNIQUE,worker INTEGER,status TEXT,submitted INTEGER DEFAULT 0,guarded INTEGER,terms TEXT,accepted TEXT DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE TABLE messages(id INTEGER PRIMARY KEY AUTOINCREMENT,deal INTEGER,author INTEGER,body TEXT,sent TEXT DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE TABLE notifications(id INTEGER PRIMARY KEY AUTOINCREMENT,recipient INTEGER,title TEXT,body TEXT,href TEXT,seen INTEGER DEFAULT 0,sent TEXT DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE INDEX inbox ON notifications(recipient,id);
