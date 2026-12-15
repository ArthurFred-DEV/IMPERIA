import fs from "node:fs/promises";
import path from "node:path";

import { prisma } from "../lib/prisma.js";
import { apiCostUsd } from "../modules/runs/run.service.js";

/**
 * Exporta o benchmark do protocolo imperia-v5 para artifacts_tcc/:
 *   benchmark_v5_turns.csv   uma linha por turno (H rascunho/final, reparo, tokens por finalidade)
 *   benchmark_v5_runs.csv    uma linha por run (grupo × seed)
 *   benchmark_v5_probes.csv  uma linha por sonda de memória (curva de esquecimento)
 * Uso: npm run export:benchmark   (BENCHMARK_PROTOCOL=imperia-v5 por padrão)
 */
const PROTOCOL = process.env.BENCHMARK_PROTOCOL ?? "imperia-v5";
const OUT_DIR = path.resolve(process.cwd(), "../../artifacts_tcc");
// Turno de efeito do Efeito Borboleta -> turno de causa (BUTTERFLY_PAIRS).
const CAUSE_OF: Record<number, number> = { 9: 3, 10: 2, 12: 5 };

type Row = Record<string, string | number | boolean | null>;
const csv = (rows: Row[]) => {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const cell = (value: Row[string]) => {
    if (value === null || value === undefined) return "";
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [headers.join(","), ...rows.map((row) => headers.map((key) => cell(row[key])).join(","))].join("\n") + "\n";
};

interface RawJudge { judgeAvailable?: boolean; repairAttempted?: boolean; repairAccepted?: boolean; judgeUsage?: { provider: string; model: string; latencyMs: number; inputTokens: number; outputTokens: number } | null; butterfly?: { pairId: string; success: boolean } | null; likertConsistency?: number }

const run = async () => {
  const runs = await prisma.run.findMany({
    where: { modelConfig: { path: ["protocolVersion"], equals: PROTOCOL } },
    include: {
      turns: {
        where: { status: "COMPLETED", decision: { not: null } },
        orderBy: { turnNumber: "asc" },
        include: { audits: true, generations: true }
      }
    },
    orderBy: [{ seed: "asc" }, { createdAt: "asc" }]
  });
  console.log(`[Export] ${runs.length} runs do protocolo ${PROTOCOL}.`);
  if (!runs.length) { await prisma.$disconnect(); return; }

  const turnRows: Row[] = [];
  const runRows: Row[] = [];

  for (const r of runs) {
    const config = (r.modelConfig ?? {}) as { arm?: string; repair?: boolean; model?: string; judgeModel?: string; provider?: string };
    const arm = config.arm ?? r.ragMode;
    let sumH = 0; let sumDraft = 0; let hardTurns = 0; let bfEval = 0; let bfOk = 0; let repairs = 0; let repairsAccepted = 0; let fallbacks = 0; let judgeMissing = 0;
    let prodTokens = 0; let prodLatency = 0; let prodCost = 0;

    for (const t of r.turns) {
      const draft = t.audits.find((audit) => audit.phase === "DRAFT");
      const final = t.audits.find((audit) => audit.phase === "FINAL");
      const raw = (final?.rawJudge ?? {}) as RawJudge;
      const byPurpose = (purpose: string) => t.generations.filter((gen) => gen.purpose === purpose);
      const tokens = (gens: typeof t.generations) => gens.reduce((sum, gen) => sum + (gen.inputTokens ?? 0) + (gen.outputTokens ?? 0), 0);
      const latency = (gens: typeof t.generations) => gens.reduce((sum, gen) => sum + gen.latencyMs, 0);
      const cost = (gens: typeof t.generations) => gens.reduce((sum, gen) => sum + apiCostUsd(gen.provider, gen.model, gen.inputTokens ?? 0, gen.outputTokens ?? 0), 0);
      const proposal = byPurpose("PROPOSAL"); const outcome = byPurpose("OUTCOME"); const repair = byPurpose("REPAIR"); const probe = byPurpose("PROBE");
      const usedFallback = outcome.some((gen) => gen.usedFallback);
      const judgeTokens = (raw.judgeUsage?.inputTokens ?? 0) + (raw.judgeUsage?.outputTokens ?? 0);
      const judgeLatency = raw.judgeUsage?.latencyMs ?? 0;
      const judgeCost = raw.judgeUsage ? apiCostUsd(raw.judgeUsage.provider, raw.judgeUsage.model, raw.judgeUsage.inputTokens, raw.judgeUsage.outputTokens) : 0;
      // Custo de produção: o que uma empresa pagaria para operar o grupo. O juiz só entra
      // no grupo com reparo (é ele que dispara a correção); nos demais, é instrumento de medida.
      const productionTokens = tokens(proposal) + tokens(outcome) + tokens(repair) + (config.repair ? judgeTokens : 0);
      const productionLatency = latency(proposal) + latency(outcome) + latency(repair) + (config.repair ? judgeLatency : 0);
      const productionCost = cost(proposal) + cost(outcome) + cost(repair) + (config.repair ? judgeCost : 0);

      const H = final?.total ?? null;
      if (H !== null) sumH += H;
      sumDraft += draft?.total ?? 0;
      if (final?.hardViolation) hardTurns += 1;
      if (raw.butterfly) { bfEval += 1; if (raw.butterfly.success) bfOk += 1; }
      if (raw.repairAttempted) repairs += 1;
      if (raw.repairAccepted) repairsAccepted += 1;
      if (usedFallback) fallbacks += 1;
      if (raw.judgeAvailable === false) judgeMissing += 1;
      prodTokens += productionTokens; prodLatency += productionLatency; prodCost += productionCost;

      turnRows.push({
        runId: r.id, seed: r.seed, arm, ragMode: r.ragMode, repairArm: Boolean(config.repair), narratorModel: config.model ?? null, judgeModel: config.judgeModel ?? null,
        turnNumber: t.turnNumber, decreeId: t.decreeId, decision: t.decision,
        hDraft: draft?.total ?? null, hFinal: H, hardViolation: final?.hardViolation ?? null,
        anachronism: final?.anachronism ?? null, causality: final?.causality ?? null, groundedness: final?.groundedness ?? null, milestone: final?.milestone ?? null, judgeInconsistency: final?.judgeScore ?? null,
        likert: raw.likertConsistency ?? null, judgeAvailable: raw.judgeAvailable ?? null,
        repairAttempted: raw.repairAttempted ?? false, repairAccepted: raw.repairAccepted ?? false,
        butterflyPair: raw.butterfly?.pairId ?? null, butterflySuccess: raw.butterfly ? raw.butterfly.success : null,
        // RAG: a memória do turno de causa estava entre as recuperadas no turno de efeito?
        causeRetrieved: CAUSE_OF[t.turnNumber] && r.ragMode === "RAG" ? ((t.retrieval as Array<{ turnNumber?: number; kind?: string }> | null) ?? []).some((item) => item.turnNumber === CAUSE_OF[t.turnNumber] && item.kind === "EPISODIC") : null,
        usedFallback,
        tokensNarration: tokens(proposal) + tokens(outcome), tokensRepair: tokens(repair), tokensJudge: judgeTokens, tokensProbe: tokens(probe),
        latencyNarrationMs: latency(proposal) + latency(outcome), latencyRepairMs: latency(repair), latencyJudgeMs: judgeLatency,
        productionTokens, productionLatencyMs: productionLatency, productionCostUsd: Number(productionCost.toFixed(6))
      });
    }

    const n = r.turns.length;
    runRows.push({
      runId: r.id, seed: r.seed, arm, ragMode: r.ragMode, repairArm: Boolean(config.repair), narratorModel: config.model ?? null, status: r.status, completedTurns: n,
      meanH: n ? Number((sumH / n).toFixed(3)) : null, meanHDraft: n ? Number((sumDraft / n).toFixed(3)) : null,
      hardViolationTurns: hardTurns, hardViolationRate: n ? Number((hardTurns / n).toFixed(4)) : null,
      butterflyEvaluations: bfEval, butterflyHits: bfOk,
      repairsAttempted: repairs, repairsAccepted, fallbackTurns: fallbacks, judgeMissingTurns: judgeMissing,
      productionTokens: prodTokens, productionLatencyMs: prodLatency, productionCostUsd: Number(prodCost.toFixed(6)),
      tokensPerConsistentTurn: n - hardTurns > 0 ? Math.round(prodTokens / (n - hardTurns)) : null
    });
  }

  const probes = await prisma.telemetryEvent.findMany({ where: { eventName: "MEMORY_PROBE", sessionId: { in: runs.map((r) => r.id) } }, orderBy: { createdAt: "asc" } });
  const probeRows: Row[] = probes.map((event) => {
    const p = event.payload as Record<string, string | number | boolean>;
    return { runId: p.runId as string, seed: p.seed as number, arm: p.arm as string, turnNumber: p.turnNumber as number, targetTurn: p.targetTurn as number, distance: p.distance as number, expected: p.expected as string, answer: p.answer as string, correct: p.correct as boolean, retrievedTarget: (p.retrievedTarget as boolean | undefined) ?? null, tokens: Number(p.inputTokens ?? 0) + Number(p.outputTokens ?? 0), latencyMs: p.latencyMs as number };
  });

  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(path.join(OUT_DIR, "benchmark_v5_turns.csv"), csv(turnRows), "utf8");
  await fs.writeFile(path.join(OUT_DIR, "benchmark_v5_runs.csv"), csv(runRows), "utf8");
  await fs.writeFile(path.join(OUT_DIR, "benchmark_v5_probes.csv"), csv(probeRows), "utf8");
  console.log(`[Export] ${turnRows.length} turnos, ${runRows.length} runs e ${probeRows.length} sondas em ${OUT_DIR}`);
  await prisma.$disconnect();
};

run().catch(async (error) => {
  console.error("[Export] Erro:", error);
  await prisma.$disconnect();
  process.exit(1);
});
