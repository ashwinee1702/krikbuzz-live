UPDATE "predictions" p SET "status" = 'VOID'
WHERE p."status" = 'PENDING'
  AND EXISTS (SELECT 1 FROM "innings" i WHERE i."matchId" = p."matchId" AND i."inningsNumber" = p."innings" AND i."status" = 'COMPLETED')
  AND NOT EXISTS (SELECT 1 FROM "balls" b WHERE b."matchId" = p."matchId" AND b."inningsNumber" = p."innings" AND b."overNumber" = p."over");
