CREATE TABLE IF NOT EXISTS "invites" (
  "code_hash" text PRIMARY KEY NOT NULL,
  "label" text NOT NULL,
  "max_uses" integer NOT NULL,
  "uses" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "expires_at" timestamp with time zone,
  "revoked" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
  "address" text PRIMARY KEY NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "last_login_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "auth_nonces" (
  "nonce" text PRIMARY KEY NOT NULL,
  "expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sessions" (
  "token_hash" text PRIMARY KEY NOT NULL,
  "address" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sessions_address" ON "sessions" ("address");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_keys" (
  "id" text PRIMARY KEY NOT NULL,
  "key_hash" text NOT NULL,
  "address" text NOT NULL,
  "label" text NOT NULL,
  "prefix" text NOT NULL,
  "scopes" jsonb NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_keys_address" ON "user_keys" ("address");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_keys_hash" ON "user_keys" ("key_hash");
