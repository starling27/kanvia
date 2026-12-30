ALTER TABLE "CardEvent" ADD COLUMN "sequence" SERIAL; CREATE UNIQUE INDEX "CardEvent_sequence_key" ON "CardEvent" ("sequence");
