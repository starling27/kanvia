CREATE TYPE "PersonKind" AS ENUM ('REAL', 'VIRTUAL');
ALTER TABLE "Person" ADD COLUMN "kind" "PersonKind" NOT NULL DEFAULT 'REAL';
ALTER TABLE "Column" ADD COLUMN "allowVirtualAssignees" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Person" ADD CONSTRAINT "virtual_person_no_capacity"
  CHECK ("kind" <> 'VIRTUAL' OR "weeklyHours" IS NULL);
ALTER TABLE "Column" ADD CONSTRAINT "development_no_virtual_assignees"
  CHECK ("stageType" <> 'IN_PROGRESS' OR NOT "allowVirtualAssignees");
