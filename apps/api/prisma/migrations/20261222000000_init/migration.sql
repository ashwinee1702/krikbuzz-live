-- Hand-written to match prisma/schema.prisma (no database was available to generate it).
-- If `prisma migrate dev` reports drift, run `prisma migrate diff` and see DATABASE.md.

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('FAN', 'ADMIN');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('SCHEDULED', 'LIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "InningsStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ExtraType" AS ENUM ('wide', 'no_ball', 'bye', 'leg_bye');

-- CreateEnum
CREATE TYPE "WicketType" AS ENUM ('bowled', 'caught', 'lbw', 'run_out', 'stumped');

-- CreateEnum
CREATE TYPE "PredictionStatus" AS ENUM ('PENDING', 'WON', 'LOST');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'FAN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matches" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'SCHEDULED',
    "currentInnings" INTEGER NOT NULL DEFAULT 0,
    "oversPerInnings" INTEGER NOT NULL DEFAULT 20,
    "lastSeq" INTEGER NOT NULL DEFAULT 0,
    "engineState" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "innings" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "inningsNumber" INTEGER NOT NULL,
    "battingTeam" TEXT NOT NULL,
    "bowlingTeam" TEXT NOT NULL,
    "totalRuns" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "legalBalls" INTEGER NOT NULL DEFAULT 0,
    "target" INTEGER,
    "status" "InningsStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "innings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "balls" (
    "id" SERIAL NOT NULL,
    "matchId" TEXT NOT NULL,
    "inningsId" TEXT NOT NULL,
    "inningsNumber" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "overNumber" INTEGER NOT NULL,
    "ballNumber" INTEGER NOT NULL,
    "batter" TEXT NOT NULL,
    "nonStriker" TEXT NOT NULL,
    "bowler" TEXT NOT NULL,
    "batterRuns" INTEGER NOT NULL,
    "extraRuns" INTEGER NOT NULL DEFAULT 0,
    "extraType" "ExtraType",
    "totalRuns" INTEGER NOT NULL,
    "wicket" BOOLEAN NOT NULL DEFAULT false,
    "wicketType" "WicketType",
    "playerOut" TEXT,
    "isLegal" BOOLEAN NOT NULL,
    "isBoundary" BOOLEAN NOT NULL DEFAULT false,
    "commentary" TEXT NOT NULL,
    "battingTeam" TEXT NOT NULL,
    "scoreRuns" INTEGER NOT NULL,
    "scoreWickets" INTEGER NOT NULL,
    "scoreLegalBalls" INTEGER NOT NULL,
    "target" INTEGER,
    "inningsEnded" BOOLEAN NOT NULL DEFAULT false,
    "result" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "balls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "predictions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "innings" INTEGER NOT NULL,
    "over" INTEGER NOT NULL,
    "bucket" TEXT NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "status" "PredictionStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "predictions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "predictions_bucket_check" CHECK ("bucket" IN ('0-5', '6-10', '11+'))
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_commentary" (
    "id" TEXT NOT NULL,
    "ballId" INTEGER NOT NULL,
    "commentary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_commentary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "matches_status_idx" ON "matches"("status");

-- CreateIndex
CREATE UNIQUE INDEX "innings_matchId_inningsNumber_key" ON "innings"("matchId", "inningsNumber");

-- CreateIndex
CREATE UNIQUE INDEX "balls_matchId_seq_key" ON "balls"("matchId", "seq");

-- CreateIndex
CREATE INDEX "balls_matchId_inningsNumber_overNumber_idx" ON "balls"("matchId", "inningsNumber", "overNumber");

-- CreateIndex
CREATE INDEX "balls_inningsId_idx" ON "balls"("inningsId");

-- CreateIndex
CREATE UNIQUE INDEX "predictions_userId_matchId_innings_over_key" ON "predictions"("userId", "matchId", "innings", "over");

-- CreateIndex
CREATE INDEX "predictions_matchId_innings_over_status_idx" ON "predictions"("matchId", "innings", "over", "status");

-- CreateIndex
CREATE INDEX "predictions_matchId_userId_idx" ON "predictions"("matchId", "userId");

-- CreateIndex
CREATE INDEX "chat_messages_matchId_createdAt_idx" ON "chat_messages"("matchId", "createdAt");

-- CreateIndex
CREATE INDEX "chat_messages_userId_idx" ON "chat_messages"("userId");

-- CreateIndex
CREATE INDEX "ai_commentary_ballId_idx" ON "ai_commentary"("ballId");

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_inningsId_fkey" FOREIGN KEY ("inningsId") REFERENCES "innings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_commentary" ADD CONSTRAINT "ai_commentary_ballId_fkey" FOREIGN KEY ("ballId") REFERENCES "balls"("id") ON DELETE CASCADE ON UPDATE CASCADE;
