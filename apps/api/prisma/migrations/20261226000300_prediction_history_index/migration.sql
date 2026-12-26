-- IF NOT EXISTS: a database that applied this under its former name (...000200_) already has the index.
CREATE INDEX IF NOT EXISTS "predictions_userId_createdAt_id_idx" ON "predictions"("userId", "createdAt", "id");
