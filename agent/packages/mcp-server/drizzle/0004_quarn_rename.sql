-- Quarn rename: the per-scan JSON column and recorded tool names follow the new vocabulary.
ALTER TABLE "scores" RENAME COLUMN "verdict" TO "rating";
--> statement-breakpoint
UPDATE "agent_calls" SET "tool" = 'quarn_' || substr("tool", 9) WHERE "tool" LIKE 'verdict\_%' ESCAPE '\';
