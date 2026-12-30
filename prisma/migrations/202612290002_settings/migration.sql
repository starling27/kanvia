CREATE TABLE "Installation" ("id" TEXT PRIMARY KEY DEFAULT 'main', "importedAt" TIMESTAMP(3));
CREATE TABLE "AiBudget" ("id" TEXT PRIMARY KEY DEFAULT 'main', "enabled" BOOLEAN NOT NULL DEFAULT false, "provider" TEXT NOT NULL DEFAULT 'openai', "model" TEXT NOT NULL DEFAULT '', "remainingCalls" INTEGER NOT NULL DEFAULT 0, "maxOutputTokens" INTEGER NOT NULL DEFAULT 600);
INSERT INTO "Installation" ("id") VALUES ('main');
INSERT INTO "AiBudget" ("id") VALUES ('main');
ALTER TABLE "Assignment" ADD COLUMN "completedAt" TIMESTAMP(3);
ALTER TABLE "Assignment" ADD COLUMN "completedBy" TEXT;
