-- NOT VALID: enforced for new writes without rejecting existing rows
ALTER TABLE "balls" ADD CONSTRAINT "balls_runs_check" CHECK ("batterRuns" >= 0 AND "extraRuns" >= 0 AND "totalRuns" = "batterRuns" + "extraRuns") NOT VALID;
ALTER TABLE "innings" ADD CONSTRAINT "innings_score_check" CHECK ("totalRuns" >= 0 AND "wickets" BETWEEN 0 AND 10 AND "legalBalls" >= 0) NOT VALID;
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_points_check" CHECK ("points" >= 0 AND "over" >= 0) NOT VALID;
