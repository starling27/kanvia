-- Existing boards have no creation timestamp. Freeze their first recorded activity.
ALTER TABLE "Board" ADD COLUMN "orderSince" TIMESTAMP(3);
UPDATE "Board" AS b SET "orderSince" = first_card.created
FROM (
  SELECT "boardId", MIN("createdAt") AS created FROM "Card" GROUP BY "boardId"
) AS first_card
WHERE b.id = first_card."boardId";
ALTER TABLE "Board" ALTER COLUMN "orderSince" SET DEFAULT CURRENT_TIMESTAMP;
