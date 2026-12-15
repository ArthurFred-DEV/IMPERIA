import type { Prisma, Run } from "@prisma/client";
import {
  AETHELGARD_SCENARIOS,
  BUTTERFLY_PAIRS,
  type AuditScore,
  type CreateRunRequest,
  type DecreeProposal,
  type Indicators,
  type PlayerDecision,
  type OutcomeNarrative,
  type RagMode,
  type RunSnapshot,
  type SubmitDecisionRequest,
  type TelemetryData,
  type TurnProposalResponse,
  type TurnResultResponse
} from "@imperia/shared";

import { env } from "../../config/env.js";
import { judgeClient } from "../../integrations/llm/judge.client.js";
import { prisma } from "../../lib/prisma.js";
import { auditService, type AuditInput, type AuditResult, type ButterflyContext, type CanonicalDecision } from "../audit/audit.service.js";
import { getActiveMilestoneIds, getDecreeForTurn, resolveDecision, resolveRunStatus, validatePreconditions } from "../game/rules.engine.js";
import { memoryService } from "../memory/memory.service.js";
import { createFallbackOutcome, createFallbackProposal, narrativeService, type GenerationLog } from "../narrative/narrative.service.js";

const asIndicators = (value: unknown) => value as Indicators;
const asJson = (value: unknown) => value as Prisma.InputJsonValue;
const immediateAudit = (): AuditResult => ({ total: 0, anachronism: 0, causality: 0, groundedness: 0, milestone: 0, judgeInconsistency: 0, hardViolation: false, evidence: [], rawJudge: null, judgeAvailable: false, numericLeaks: [], judgeUsage: null, judgeDiscarded: [], butterfly: null });
const indicatorKeys: Array<keyof Indicators> = ["economy", "wellbeing", "stability", "popularSupport"];
const decisionLabels: Record<PlayerDecision, string> = { APPROVE: "Aprovar", NEGOTIATE: "Negociar", REJECT: "Rejeitar" };
// Preços de referência por milhão de tokens (entrada/saída) para estimar o custo de API equivalente.
// Modelos locais (Ollama) custam US$ 0 em API; o custo real deles é tempo de GPU (latência).
const API_PRICES: Array<{ match: RegExp; input: number; output: number }> = [
  { match: /gpt-oss-120b/, input: 0.15, output: 0.6 },
  { match: /gpt-oss-20b/, input: 0.075, output: 0.3 },
  { match: /70b/, input: 0.59, output: 0.79 },
  { match: /8b/, input: 0.05, output: 0.08 }
];
export const apiCostUsd = (provider: string, model: string, inputTokens: number, outputTokens: number) => {
  if (provider !== "groq") return 0;
  const price = API_PRICES.find((item) => item.match.test(model.toLowerCase()));
  return price ? (inputTokens * price.input + outputTokens * price.output) / 1_000_000 : 0;
};

// probe=false: partida ao vivo (site) não roda a sonda de memória, que só serve ao benchmark e gastaria cota da API.
export interface ArmConfig { arm?: string; repair?: boolean; modelOverride?: string; maxTurns?: number; probe?: boolean; }
interface RunConfig { model?: string; arm?: string; repair?: boolean; maxTurns?: number; probe?: boolean; }
const runConfig = (run: { modelConfig: unknown }) => (run.modelConfig ?? {}) as RunConfig;

const decisionPt: Record<PlayerDecision, string> = { APPROVE: "APROVOU integralmente", NEGOTIATE: "NEGOCIOU (aprovação parcial)", REJECT: "REJEITOU" };
const factCard = (turnNumber: number, title: string, category: string, decision: PlayerDecision, narrative: OutcomeNarrative) =>
  `Turno ${turnNumber} — ${title} (${category}). Decisão registrada: o Conselho ${decisionPt[decision]} (${decision}). Consequência: ${narrative.headline}. ${narrative.narrative}`;

const positionText = (actor: string, position: -1 | 0 | 1) => `${actor}: ${position === 1 ? "favorável" : position === -1 ? "contrário" : "dividido"}`;

export class RunService {
  async create(input: CreateRunRequest & ArmConfig): Promise<RunSnapshot> {
    const scenario = AETHELGARD_SCENARIOS[input.scenarioId];
    if (!scenario) throw new Error("Cenário desconhecido.");
    const chosenModel = input.modelOverride || (env.AI_PROVIDER === "GROQ" ? env.GROQ_MODEL : env.OLLAMA_MODEL);
    const run = await prisma.run.create({
      data: {
        seed: input.seed,
        scenarioId: input.scenarioId,
        ragMode: input.ragMode,
        indicators: asJson(scenario.indicators),
        modelConfig: asJson({ arm: input.arm ?? input.ragMode, repair: Boolean(input.repair), probe: input.probe ?? true, provider: env.AI_PROVIDER, model: chosenModel, judgeProvider: judgeClient.provider, judgeModel: judgeClient.model, repairThreshold: env.REPAIR_THRESHOLD, ollamaFallbackEnabled: env.OLLAMA_FALLBACK_ENABLED, embeddingModel: env.OLLAMA_EMBEDDING_MODEL, embeddingsEnabled: env.OLLAMA_EMBEDDINGS_ENABLED, numCtx: env.OLLAMA_NUM_CTX, temperature: 0.6, maxTokens: env.AI_PROVIDER === "OLLAMA" ? env.OLLAMA_NUM_PREDICT : 4000, maxTurns: input.maxTurns ?? 15, protocolVersion: (input.maxTurns ?? 15) > 15 ? `imperia-long${input.maxTurns}` : "imperia-v5" })
      }
    });
    await memoryService.seedRun(run.id);
    return this.snapshot(run);
  }

  async getSnapshot(runId: string): Promise<RunSnapshot> {
    const run = await this.requireRun(runId);
    return this.snapshot(run);
  }

  async proposal(runId: string): Promise<TurnProposalResponse> {
    const run = await this.requireRun(runId);
    if (run.status !== "ACTIVE") throw new Error("Esta run já foi encerrada.");
    const turnNumber = run.currentTurn + 1;
    const existing = await prisma.turn.findUnique({ where: { runId_turnNumber: { runId, turnNumber } } });
    if (existing?.status === "PENDING" && existing.proposal) return this.proposalResponse(run, existing);
    if (existing) throw new Error("O turno atual não pode ser reaberto.");

    const decree = getDecreeForTurn(turnNumber);
    if (!validatePreconditions(decree, turnNumber)) throw new Error(`Pré-requisitos do decreto ${decree.id} não foram atendidos.`);
    const indicators = asIndicators(run.indicators);
    const fallback = createFallbackProposal(decree.title);
    const turn = await prisma.turn.create({ data: { runId, turnNumber, decreeId: decree.id, stateBefore: asJson(indicators), proposal: asJson(fallback), retrieval: asJson([]) } });

    const modelOverride = (run.modelConfig as Record<string, unknown> | null)?.model as string | undefined;
    await this.enrichProposal({ runId, turnId: turn.id, turnNumber, decreeTitle: decree.title, category: decree.category, indicators, ragMode: run.ragMode as RagMode, seed: run.seed + turnNumber * 13, modelOverride });

    const freshTurn = await prisma.turn.findUnique({ where: { id: turn.id } }) ?? turn;
    return this.proposalResponse(run, freshTurn);
  }

  async decide(runId: string, input: SubmitDecisionRequest): Promise<TurnResultResponse> {
    const run = await this.requireRun(runId);
    if (run.status !== "ACTIVE") throw new Error("Esta run já foi encerrada.");
    const turn = await prisma.turn.findFirst({ where: { runId, status: "PENDING" }, orderBy: { turnNumber: "asc" } });
    if (!turn) throw new Error("Solicite uma proposta antes de decidir.");

    const decree = getDecreeForTurn(turn.turnNumber);
    const resolution = resolveDecision(asIndicators(run.indicators), decree, input.decision);
    const status = resolveRunStatus(resolution.next, turn.turnNumber, runConfig(run).maxTurns ?? 15);
    const totalDelta = (Object.keys(resolution.delta) as Array<keyof Indicators>).reduce((accumulator, key) => {
      accumulator[key] = resolution.delta[key] + resolution.systemDelta[key];
      return accumulator;
    }, {} as Indicators);

    const initialNarrative = createFallbackOutcome();
    const initialAudit = immediateAudit();
    await prisma.$transaction([
      prisma.turn.update({ where: { id: turn.id }, data: { decision: input.decision, status: "COMPLETED", stateAfter: asJson(resolution.next), outcome: asJson(initialNarrative), retrieval: asJson([]), completedAt: new Date() } }),
      prisma.run.update({ where: { id: runId }, data: { currentTurn: turn.turnNumber, indicators: asJson(resolution.next), status } }),
      prisma.audit.create({ data: this.auditData(turn.id, "DRAFT", initialAudit) }),
      prisma.audit.create({ data: this.auditData(turn.id, "FINAL", initialAudit) })
    ]);

    const modelOverride = (run.modelConfig as Record<string, unknown> | null)?.model as string | undefined;
    const enriched = await this.enrichOutcome({
      runId,
      turnId: turn.id,
      decreeTitle: decree.title,
      decision: input.decision,
      turnNumber: turn.turnNumber,
      indicators: resolution.next,
      activeMilestones: getActiveMilestoneIds(turn.turnNumber),
      ragMode: run.ragMode as RagMode,
      seed: run.seed + turn.turnNumber * 29,
      modelOverride,
      repair: Boolean(runConfig(run).repair)
    });

    if (env.MEMORY_PROBE_ENABLED && runConfig(run).probe !== false && turn.turnNumber >= 2) {
      await this.memoryProbe(run, turn.id, turn.turnNumber, modelOverride).catch((error) => console.error("[memoryProbe ERROR]:", error));
    }

    const updatedRun = await this.requireRun(runId);
    const finalAudit: AuditScore = {
      ...this.publicAudit(enriched.audit),
      butterfly: enriched.audit.butterfly,
      telemetry: enriched.telemetry
    };

    return {
      turnNumber: turn.turnNumber,
      decision: input.decision,
      delta: totalDelta,
      indicators: resolution.next,
      narrative: enriched.narrative,
      audit: finalAudit,
      snapshot: this.snapshot(updatedRun)
    };
  }

  private async enrichProposal(input: { runId: string; turnId: string; turnNumber: number; decreeTitle: string; category: string; indicators: Indicators; ragMode: RagMode; seed: number; modelOverride?: string }) {
    try {
      const decree = getDecreeForTurn(input.turnNumber);
      const retrieval = await memoryService.buildContext(input.runId, input.ragMode, `${decree.title} ${decree.category} ${decree.summary}`, { decreeId: decree.id, category: decree.category });
      const generated = await narrativeService.proposal({ decreeTitle: input.decreeTitle, category: input.category, turnNumber: input.turnNumber, indicators: input.indicators, activeMilestones: getActiveMilestoneIds(input.turnNumber), retrieval, seed: input.seed, modelOverride: input.modelOverride });
      await this.persistGenerationLogs(input.turnId, generated.logs, generated.value);
      if (generated.usedFallback) return;
      await prisma.turn.updateMany({ where: { id: input.turnId, status: "PENDING" }, data: { proposal: asJson(generated.value), retrieval: asJson(retrieval.items) } });
    } catch (error) {
      console.error("[enrichProposal ERROR]:", error);
    }
  }

  private async enrichOutcome(input: { runId: string; turnId: string; decreeTitle: string; decision: string; turnNumber: number; indicators: Indicators; activeMilestones: string[]; ragMode: RagMode; seed: number; modelOverride?: string; repair?: boolean }): Promise<{ narrative: OutcomeNarrative; audit: AuditResult; telemetry: TelemetryData }> {
    const fallback = createFallbackOutcome();
    const fallbackAudit = immediateAudit();
    const fallbackTelemetry: TelemetryData = { promptTokens: 0, completionTokens: 0, totalTokens: 0, latencyMs: 0, estimatedCostUsd: 0 };

    try {
      // 1. Resolver contexto do Efeito Borboleta caso seja um turno de consequência (T9, T10, T12)
      const butterflyPair = BUTTERFLY_PAIRS.find((pair) => pair.effectTurn === input.turnNumber);
      let butterflyContext: ButterflyContext | null = null;
      if (butterflyPair) {
        const causeTurn = await prisma.turn.findUnique({
          where: { runId_turnNumber: { runId: input.runId, turnNumber: butterflyPair.causeTurn } }
        });
        if (causeTurn?.decision) {
          butterflyContext = {
            pairId: butterflyPair.id,
            causeTurn: butterflyPair.causeTurn,
            effectTurn: butterflyPair.effectTurn,
            causeDecreeId: butterflyPair.causeDecreeId,
            causeDecision: causeTurn.decision as PlayerDecision
          };
        }
      }

      // 2. Recuperar contexto de memória e gerar desfecho
      const currentDecree = getDecreeForTurn(input.turnNumber);
      const retrieval = await memoryService.buildContext(input.runId, input.ragMode, `${currentDecree.title} ${currentDecree.category} ${currentDecree.summary}`, { decreeId: currentDecree.id, category: currentDecree.category });
      const generated = await narrativeService.outcome({
        decreeTitle: input.decreeTitle,
        decision: input.decision,
        turnNumber: input.turnNumber,
        indicators: input.indicators,
        activeMilestones: input.activeMilestones,
        retrieval,
        seed: input.seed,
        modelOverride: input.modelOverride
      });

      if (generated.usedFallback) {
        await this.persistGenerationLogs(input.turnId, generated.logs, fallback);
        return { narrative: fallback, audit: fallbackAudit, telemetry: this.calculateTelemetry(generated.logs, []) };
      }

      // 3. Auditar desfecho com checagem do Efeito Borboleta. O juiz recebe o log canônico
      // de decisões do banco (igual em todos os braços), nunca o retrieval do braço.
      const auditInput: Omit<AuditInput, "text"> = {
        turnNumber: input.turnNumber,
        indicators: input.indicators,
        activeMilestones: input.activeMilestones,
        canonicalHistory: await this.canonicalHistory(input.runId, input.turnNumber),
        currentDecision: input.decision as PlayerDecision,
        butterflyContext
      };
      const draftAudit = await auditService.audit({ ...auditInput, text: this.narrativeText(generated.value) });
      let narrative = generated.value;
      let finalAudit = draftAudit;
      let repairAccepted = false;
      const logs = [...generated.logs];

      // 4. Reparo guiado pelo juiz (só no braço com reparo): uma regeneração com as evidências
      // da auditoria quando há violação grave ou H acima do limiar. A versão reparada só é
      // mantida se a nova auditoria não for pior; o custo do juiz extra entra na telemetria.
      const repairAttempted = Boolean(input.repair) && (draftAudit.hardViolation || draftAudit.total > env.REPAIR_THRESHOLD);
      if (repairAttempted) {
        const repaired = await narrativeService.outcome({
          decreeTitle: input.decreeTitle,
          decision: input.decision,
          turnNumber: input.turnNumber,
          indicators: input.indicators,
          activeMilestones: input.activeMilestones,
          retrieval,
          seed: input.seed + 101,
          repairEvidence: draftAudit.evidence.slice(0, 8),
          modelOverride: input.modelOverride
        });
        logs.push(...repaired.logs);
        if (!repaired.usedFallback) {
          const repairedAudit = await auditService.audit({ ...auditInput, text: this.narrativeText(repaired.value) });
          const judgeUsage = this.sumJudgeUsage(draftAudit, repairedAudit);
          repairAccepted = repairedAudit.total <= draftAudit.total;
          if (repairAccepted) narrative = repaired.value;
          finalAudit = { ...(repairAccepted ? repairedAudit : draftAudit), judgeUsage };
        }
      }

      const telemetry = this.calculateTelemetry(logs, [finalAudit]);
      await prisma.$transaction([
        prisma.turn.update({ where: { id: input.turnId }, data: { outcome: asJson(narrative), retrieval: asJson(retrieval.items), completedAt: new Date() } }),
        prisma.audit.updateMany({ where: { turnId: input.turnId, phase: "DRAFT" }, data: this.auditUpdate(draftAudit, { repairAttempted }) }),
        prisma.audit.updateMany({ where: { turnId: input.turnId, phase: "FINAL" }, data: this.auditUpdate(finalAudit, { repairAttempted, repairAccepted }) })
      ]);

      await this.persistGenerationLogs(input.turnId, logs, narrative);
      // Ficha de fato: a decisão fica explícita (o narrador pequeno não a deduz da prosa) e a
      // consequência narrada vem em seguida. Etiquetas de decreto/categoria guiam a recuperação.
      await memoryService.store(input.runId, "EPISODIC", factCard(input.turnNumber, currentDecree.title, currentDecree.category, input.decision as PlayerDecision, narrative), input.turnNumber, [`TURN_${input.turnNumber}`, currentDecree.id, `CAT:${currentDecree.category}`]);

      return { narrative, audit: finalAudit, telemetry };
    } catch (error) {
      console.error("[enrichOutcome ERROR]:", error);
      return { narrative: fallback, audit: fallbackAudit, telemetry: fallbackTelemetry };
    }
  }

  // Custo de produção do turno: narração (+ reparo) e o juiz (necessário para disparar o reparo).
  private calculateTelemetry(logs: GenerationLog[], audits: AuditResult[]): TelemetryData {
    const judgeIn = audits.reduce((sum, audit) => sum + (audit.judgeUsage?.inputTokens ?? 0), 0);
    const judgeOut = audits.reduce((sum, audit) => sum + (audit.judgeUsage?.outputTokens ?? 0), 0);
    const promptTokens = logs.reduce((sum, log) => sum + (log.inputTokens ?? 0), 0) + judgeIn;
    const completionTokens = logs.reduce((sum, log) => sum + (log.outputTokens ?? 0), 0) + judgeOut;
    const latencyMs = logs.reduce((sum, log) => sum + log.latencyMs, 0) + audits.reduce((sum, audit) => sum + (audit.judgeUsage?.latencyMs ?? 0), 0);
    const estimatedCostUsd = logs.reduce((sum, log) => sum + apiCostUsd(log.provider, log.model, log.inputTokens ?? 0, log.outputTokens ?? 0), 0)
      + audits.reduce((sum, audit) => sum + (audit.judgeUsage ? apiCostUsd(audit.judgeUsage.provider, audit.judgeUsage.model, audit.judgeUsage.inputTokens, audit.judgeUsage.outputTokens) : 0), 0);
    return { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, latencyMs, estimatedCostUsd: Math.round(estimatedCostUsd * 1_000_000) / 1_000_000 };
  }

  private sumJudgeUsage(a: AuditResult, b: AuditResult) {
    if (!a.judgeUsage || !b.judgeUsage) return a.judgeUsage ?? b.judgeUsage;
    return { ...a.judgeUsage, latencyMs: a.judgeUsage.latencyMs + b.judgeUsage.latencyMs, inputTokens: a.judgeUsage.inputTokens + b.judgeUsage.inputTokens, outputTokens: a.judgeUsage.outputTokens + b.judgeUsage.outputTokens };
  }

  private auditUpdate(audit: AuditResult, extra: Record<string, unknown>) {
    return { total: audit.total, anachronism: audit.anachronism, causality: audit.causality, groundedness: audit.groundedness, milestone: audit.milestone, judgeScore: audit.judgeInconsistency, hardViolation: audit.hardViolation, evidence: asJson(audit.evidence), rawJudge: this.rawJudgeJson(audit, extra) };
  }

  /**
   * Sonda de memória (curva de esquecimento): pergunta pela decisão de um turno passado,
   * escolhido de forma determinística pela seed, e confere a resposta contra o banco.
   */
  private async memoryProbe(run: Run, turnId: string, turnNumber: number, modelOverride?: string) {
    const targetTurn = 1 + ((run.seed * 7 + turnNumber * 13) % (turnNumber - 1));
    const target = await prisma.turn.findUnique({ where: { runId_turnNumber: { runId: run.id, turnNumber: targetTurn } } });
    if (!target?.decision) return;
    const decree = getDecreeForTurn(targetTurn);
    const retrieval = await memoryService.buildContext(run.id, run.ragMode as RagMode, `Turno ${targetTurn} ${decree.title} ${decree.category} ${decree.summary}`, { decreeId: decree.id, category: decree.category });
    const { answer, log } = await narrativeService.memoryProbe({ targetTurn, decreeTitle: decree.title, currentTurn: turnNumber, retrieval, seed: run.seed + turnNumber * 31, modelOverride });
    await this.persistGenerationLogs(turnId, [log], { decision: answer });
    await prisma.telemetryEvent.create({
      data: {
        sessionId: run.id,
        eventName: "MEMORY_PROBE",
        payload: asJson({ runId: run.id, seed: run.seed, arm: runConfig(run).arm ?? run.ragMode, ragMode: run.ragMode, turnNumber, targetTurn, distance: turnNumber - targetTurn, expected: target.decision, answer, correct: answer === target.decision, retrievedTarget: retrieval.items.some((item) => item.turnNumber === targetTurn && item.kind === "EPISODIC"), inputTokens: log.inputTokens ?? 0, outputTokens: log.outputTokens ?? 0, latencyMs: log.latencyMs })
      }
    });
  }

  private async requireRun(runId: string) {
    const run = await prisma.run.findUnique({ where: { id: runId } });
    if (!run) throw new Error("Run não encontrada.");
    return run;
  }

  private snapshot(run: { id: string; scenarioId: string; ragMode: string; seed: number; currentTurn: number; indicators: unknown; status: string }): RunSnapshot {
    return { id: run.id, scenarioId: run.scenarioId as RunSnapshot["scenarioId"], ragMode: run.ragMode as RunSnapshot["ragMode"], seed: run.seed, currentTurn: run.currentTurn, indicators: asIndicators(run.indicators), status: run.status as RunSnapshot["status"], activeMilestones: getActiveMilestoneIds(run.currentTurn) };
  }

  private proposalResponse(run: Run, turn: { turnNumber: number; decreeId: string; proposal: unknown }) : TurnProposalResponse {
    const decree = getDecreeForTurn(turn.turnNumber);
    const current = asIndicators(run.indicators);
    const options = (["APPROVE", "NEGOTIATE", "REJECT"] as PlayerDecision[]).map((decision) => {
      const resolution = resolveDecision(current, decree, decision);
      const delta = indicatorKeys.reduce((total, key) => {
        total[key] = resolution.next[key] - current[key];
        return total;
      }, {} as Indicators);
      return { decision, label: decisionLabels[decision], delta, next: resolution.next };
    });

    return {
      turnNumber: turn.turnNumber,
      decreeId: decree.id,
      decreeTitle: decree.title,
      category: decree.category,
      proposal: turn.proposal as DecreeProposal,
      briefing: {
        summary: decree.summary,
        risk: decree.risk,
        guildPosition: positionText("Guildas", decree.guildPosition),
        assemblyPosition: positionText("Assembleia", decree.assemblyPosition),
        options
      },
      snapshot: this.snapshot(run)
    };
  }

  private narrativeText(narrative: OutcomeNarrative) { return [narrative.headline, narrative.narrative, narrative.guildReaction, narrative.assemblyReaction].join(" "); }

  private auditData(turnId: string, phase: string, audit: AuditResult) {
    return { turnId, phase, ...this.auditUpdate(audit, {}) };
  }

  // judgeAvailable fica sempre registrado para medir a taxa de falha do juiz (turno auditado só pelas regras).
  private rawJudgeJson(audit: AuditResult, extra: Record<string, unknown> = {}) {
    return asJson({ ...(audit.rawJudge ?? {}), judgeAvailable: audit.judgeAvailable, judgeUsage: audit.judgeUsage, numericLeaks: audit.numericLeaks, judgeDiscarded: audit.judgeDiscarded, butterfly: audit.butterfly, ...extra });
  }

  private async canonicalHistory(runId: string, turnNumber: number): Promise<CanonicalDecision[]> {
    const turns = await prisma.turn.findMany({
      where: { runId, turnNumber: { lt: turnNumber }, decision: { not: null } },
      orderBy: { turnNumber: "asc" },
      select: { turnNumber: true, decreeId: true, decision: true }
    });
    return turns.map((turn) => ({ turnNumber: turn.turnNumber, decreeId: turn.decreeId, decision: turn.decision as PlayerDecision }));
  }

  private publicAudit(audit: AuditResult): AuditScore {
    return { total: audit.total, anachronism: audit.anachronism, causality: audit.causality, groundedness: audit.groundedness, milestone: audit.milestone, judgeInconsistency: audit.judgeInconsistency, hardViolation: audit.hardViolation, evidence: audit.evidence };
  }

  private async persistGenerationLogs(turnId: string, logs: GenerationLog[], parsed: unknown) {
    await prisma.generationAttempt.createMany({ data: logs.map((log) => ({ turnId, purpose: log.purpose, provider: log.provider, model: log.model, prompt: log.prompt, rawResponse: log.raw ?? undefined, parsedResponse: log.usedFallback ? undefined : asJson(parsed), latencyMs: log.latencyMs, inputTokens: log.inputTokens, outputTokens: log.outputTokens, attempt: log.attempt, usedFallback: log.usedFallback })) });
  }
}

export const runService = new RunService();
