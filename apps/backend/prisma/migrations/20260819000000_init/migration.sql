-- Baseline do schema inicial do IMPERIA.
-- Esta migration deve ser aplicada em bancos novos. Bancos já criados pelo
-- `prisma db push` devem ser baselinados conforme docs/database-migrations.md.

CREATE SCHEMA IF NOT EXISTS "public";
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TYPE "Era" AS ENUM ('MEDIEVAL', 'MODERN', 'CYBERPUNK');
CREATE TYPE "RunMode" AS ENUM ('NO_RAG', 'SHAM_RAG', 'RAG');
CREATE TYPE "RunStatus" AS ENUM ('ACTIVE', 'VICTORY', 'DEFEAT', 'ENDED');
CREATE TYPE "TurnStatus" AS ENUM ('PENDING', 'COMPLETED');
CREATE TYPE "MemoryKind" AS ENUM ('CANONICAL', 'RECENT', 'EPISODIC', 'LORE');

CREATE TABLE "Run" (
    "id" TEXT NOT NULL,
    "seed" INTEGER NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "ragMode" "RunMode" NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'ACTIVE',
    "currentTurn" INTEGER NOT NULL DEFAULT 0,
    "indicators" JSONB NOT NULL,
    "modelConfig" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "benchmarkJobId" TEXT,
    CONSTRAINT "Run_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Turn" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "turnNumber" INTEGER NOT NULL,
    "decreeId" TEXT NOT NULL,
    "decision" TEXT,
    "status" "TurnStatus" NOT NULL DEFAULT 'PENDING',
    "stateBefore" JSONB NOT NULL,
    "stateAfter" JSONB,
    "proposal" JSONB,
    "outcome" JSONB,
    "retrieval" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    CONSTRAINT "Turn_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MemoryChunk" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "kind" "MemoryKind" NOT NULL,
    "turnNumber" INTEGER,
    "content" TEXT NOT NULL,
    "tokenCount" INTEGER NOT NULL,
    "factIds" TEXT[],
    "embedding" vector(1024),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MemoryChunk_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GenerationAttempt" (
    "id" TEXT NOT NULL,
    "turnId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "rawResponse" TEXT,
    "parsedResponse" JSONB,
    "latencyMs" INTEGER NOT NULL,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "attempt" INTEGER NOT NULL,
    "usedFallback" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GenerationAttempt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Audit" (
    "id" TEXT NOT NULL,
    "turnId" TEXT NOT NULL,
    "phase" TEXT NOT NULL,
    "total" DOUBLE PRECISION NOT NULL,
    "anachronism" DOUBLE PRECISION NOT NULL,
    "causality" DOUBLE PRECISION NOT NULL,
    "groundedness" DOUBLE PRECISION NOT NULL,
    "milestone" DOUBLE PRECISION NOT NULL,
    "judgeScore" DOUBLE PRECISION NOT NULL,
    "hardViolation" BOOLEAN NOT NULL,
    "evidence" JSONB NOT NULL,
    "rawJudge" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Audit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BenchmarkJob" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "seedCount" INTEGER NOT NULL,
    "config" JSONB NOT NULL,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BenchmarkJob_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TelemetryEvent" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "eventName" TEXT NOT NULL,
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TelemetryEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Turn_runId_turnNumber_key" ON "Turn"("runId", "turnNumber");
CREATE INDEX "MemoryChunk_runId_kind_turnNumber_idx" ON "MemoryChunk"("runId", "kind", "turnNumber");
CREATE INDEX "MemoryChunk_embedding_cosine_idx" ON "MemoryChunk" USING ivfflat ("embedding" vector_cosine_ops) WITH (lists = 10);

ALTER TABLE "Run" ADD CONSTRAINT "Run_benchmarkJobId_fkey" FOREIGN KEY ("benchmarkJobId") REFERENCES "BenchmarkJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Turn" ADD CONSTRAINT "Turn_runId_fkey" FOREIGN KEY ("runId") REFERENCES "Run"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MemoryChunk" ADD CONSTRAINT "MemoryChunk_runId_fkey" FOREIGN KEY ("runId") REFERENCES "Run"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GenerationAttempt" ADD CONSTRAINT "GenerationAttempt_turnId_fkey" FOREIGN KEY ("turnId") REFERENCES "Turn"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Audit" ADD CONSTRAINT "Audit_turnId_fkey" FOREIGN KEY ("turnId") REFERENCES "Turn"("id") ON DELETE CASCADE ON UPDATE CASCADE;
