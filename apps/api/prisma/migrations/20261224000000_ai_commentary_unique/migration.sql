DROP INDEX IF EXISTS "ai_commentary_ballId_idx";
CREATE UNIQUE INDEX "ai_commentary_ballId_key" ON "ai_commentary"("ballId");
