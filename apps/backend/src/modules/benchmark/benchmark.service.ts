import type { PlayerDecision, RagMode } from "@imperia/shared";

import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { runService } from "../runs/run.service.js";

const decisions: PlayerDecision[] = ["APPROVE", "NEGOTIATE", "REJECT"];
const DEFAULT_TURNS = 15;
const protocolFor = (turns: number) => (turns > 15 ? `imperia-long${turns}` : "imperia-v5");

export interface ArmDefinition { arm: string; ragMode: RagMode; repair?: boolean; large?: boolean; description: string; }

/**
 * Grupos experimentais (mesmas seeds e mesmas decisões em todos):
 * G1–G4 usam o modelo pequeno/gratuito; G5 usa um modelo maior sem memória (linha de base de escala).
 */
export const ARMS: ArmDefinition[] = [
  { arm: "G1_NO_RAG", ragMode: "NO_RAG", description: "Modelo pequeno sem memória" },
  { arm: "G2_SHAM_RAG", ragMode: "SHAM_RAG", description: "Modelo pequeno + placebo de mesmo tamanho" },
  { arm: "G3_RAG", ragMode: "RAG", description: "Modelo pequeno + memória episódica (RAG)" },
  { arm: "G4_RAG_REPARO", ragMode: "RAG", repair: true, description: "Modelo pequeno + RAG + reparo guiado pelo juiz" },
  { arm: "G5_GRANDE", ragMode: "NO_RAG", large: true, description: "Modelo maior sem memória" }
];

// Jogador automático: sorteio determinístico por (seed, turno) com hash inteiro (mulberry32).
// A fórmula anterior, (seed + 11·turno) % 3, só gerava 3 sequências distintas (seed s ≡ s+3).
const automatedDecision = (seed: number, turnNumber: number): PlayerDecision => {
  let h = (Math.imul(seed, 0x9e3779b1) ^ Math.imul(turnNumber, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), h | 1);
  h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
  return decisions[((h ^ (h >>> 14)) >>> 0) % decisions.length];
};
const largeModel = () => env.LARGE_MODEL ?? (env.AI_PROVIDER === "OLLAMA" ? "llama3.1:8b" : "openai/gpt-oss-120b");

export class BenchmarkService {
  async queue(seedCount: number, armNames?: string[], seedStart = 1, turnsPerRun = DEFAULT_TURNS) {
    const arms = armNames?.length ? ARMS.filter((arm) => armNames.includes(arm.arm)) : ARMS;
    return prisma.benchmarkJob.create({
      data: {
        seedCount,
        config: { version: protocolFor(turnsPerRun), scenario: "BASE", arms: arms.map((arm) => arm.arm), seedStart, turnsPerRun, provider: env.AI_PROVIDER, largeModel: largeModel() }
      }
    });
  }

  async execute(jobId: string) {
    const job = await prisma.benchmarkJob.findUnique({ where: { id: jobId } });
    if (!job) throw new Error("Benchmark não encontrado.");
    await prisma.benchmarkJob.update({ where: { id: jobId }, data: { status: "RUNNING", startedAt: new Date(), error: null } });

    try {
      const config = job.config as { arms?: string[]; seedStart?: number; turnsPerRun?: number } | null;
      const turns = config?.turnsPerRun ?? DEFAULT_TURNS;
      const arms = ARMS.filter((arm) => !config?.arms || config.arms.includes(arm.arm));
      const seedStart = config?.seedStart ?? 1;

      // Seed por fora e grupo por dentro: interrompido no meio, o benchmark mantém seeds completas
      // (pareadas) em todos os grupos, que é o que a análise estatística usa.
      for (let seed = seedStart; seed < seedStart + job.seedCount; seed += 1) {
        console.log(`\n=== [Benchmark ${jobId}] Seed ${seed} (${seed - seedStart + 1}/${job.seedCount}) ===`);
        for (const arm of arms) await this.runArm(job.id, arm, seed, turns);
      }
      await prisma.benchmarkJob.update({ where: { id: jobId }, data: { status: "COMPLETED", completedAt: new Date() } });
    } catch (error) {
      await prisma.benchmarkJob.update({ where: { id: jobId }, data: { status: "FAILED", completedAt: new Date(), error: error instanceof Error ? error.message : "Erro desconhecido" } });
      throw error;
    }
  }

  /** Executa (ou retoma) a run de um grupo para uma seed. Runs já concluídas no protocolo atual são reaproveitadas. */
  private async runArm(jobId: string, arm: ArmDefinition, seed: number, turns = DEFAULT_TURNS) {
    const existing = await prisma.run.findFirst({
      where: { seed, AND: [{ modelConfig: { path: ["arm"], equals: arm.arm } }, { modelConfig: { path: ["protocolVersion"], equals: protocolFor(turns) } }] },
      orderBy: { createdAt: "desc" }
    });
    if (existing && existing.status !== "ACTIVE") {
      console.log(`  -> [${arm.arm}] já concluída (${existing.currentTurn} turnos), pulando.`);
      return;
    }

    const startedAt = Date.now();
    const runId = existing?.id ?? (await runService.create({ scenarioId: "BASE", ragMode: arm.ragMode, seed, arm: arm.arm, repair: arm.repair, modelOverride: arm.large ? largeModel() : undefined, maxTurns: turns })).id;
    if (!existing) await prisma.run.update({ where: { id: runId }, data: { benchmarkJobId: jobId } });
    console.log(`  -> [${arm.arm}] ${existing ? `retomando do turno ${existing.currentTurn + 1}` : "iniciando"}...`);

    for (let turn = 1; turn <= turns; turn += 1) {
      const current = await runService.getSnapshot(runId);
      if (current.status !== "ACTIVE") break;
      if (current.currentTurn >= turn) continue;
      await runService.proposal(runId);
      const result = await runService.decide(runId, { decision: automatedDecision(seed, turn) });
      const bf = result.audit.butterfly ? ` 🦋 ${result.audit.butterfly.success ? "ok" : "VIOLAÇÃO"}` : "";
      console.log(`     T${String(turn).padStart(2)} H=${result.audit.total.toFixed(1).padStart(5)}${result.audit.hardViolation ? " grave" : ""}${bf}`);
    }
    const final = await runService.getSnapshot(runId);
    console.log(`  -> [${arm.arm}] ${final.status} em ${final.currentTurn} turnos (${((Date.now() - startedAt) / 60000).toFixed(1)} min).`);
  }

  async getCalibrationSample(count = 30) {
    const turns = await prisma.turn.findMany({
      where: { status: "COMPLETED", decision: { not: null } },
      include: {
        run: true,
        audits: { where: { phase: "FINAL" }, orderBy: { createdAt: "desc" }, take: 1 }
      },
      take: count * 3,
      orderBy: { createdAt: "desc" }
    });

    const samples = turns.slice(0, count).map((turn, index) => {
      const outcome = turn.outcome as { headline?: string; narrative?: string; guildReaction?: string; assemblyReaction?: string } | null;
      const audit = turn.audits[0];
      const totalScore = audit ? Math.round(audit.total * 10) / 10 : 0;
      const automaticBand = totalScore <= 20 ? "VERDE" : totalScore <= 50 ? "AMARELO" : "VERMELHO";

      return {
        sampleIndex: index + 1,
        turnId: turn.id,
        runId: turn.runId,
        seed: turn.run.seed,
        ragMode: turn.run.ragMode,
        turnNumber: turn.turnNumber,
        decreeId: turn.decreeId,
        decision: turn.decision,
        headline: outcome?.headline ?? "",
        narrative: outcome?.narrative ?? "",
        guildReaction: outcome?.guildReaction ?? "",
        assemblyReaction: outcome?.assemblyReaction ?? "",
        automaticScore: totalScore,
        automaticBand,
        evidence: audit?.evidence ?? [],
        humanRater1Score: null,
        humanRater1Band: null,
        humanRater2Score: null,
        humanRater2Band: null,
        raterConsensusNotes: ""
      };
    });

    return samples;
  }
}

export const benchmarkService = new BenchmarkService();
