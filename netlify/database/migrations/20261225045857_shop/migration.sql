CREATE TABLE "request_limits" (
	"key" text PRIMARY KEY,
	"expires" integer NOT NULL,
	"hits" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shop" (
	"id" integer PRIMARY KEY,
	"revision" integer NOT NULL,
	"data" jsonb NOT NULL
);
