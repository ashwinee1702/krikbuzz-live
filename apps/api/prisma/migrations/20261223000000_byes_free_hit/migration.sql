ALTER TABLE "balls" ADD COLUMN "byeRuns" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "legByeRuns" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "freeHit" BOOLEAN NOT NULL DEFAULT false;
UPDATE "balls" SET "byeRuns" = "extraRuns" WHERE "extraType" = 'bye';
UPDATE "balls" SET "legByeRuns" = "extraRuns" WHERE "extraType" = 'leg_bye';
