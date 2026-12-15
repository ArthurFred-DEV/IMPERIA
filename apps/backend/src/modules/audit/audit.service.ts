import type { AuditScore, ButterflyEvaluation, Indicators, PlayerDecision } from "@imperia/shared";
import { AETHELGARD_DECREE_DECK, AETHELGARD_MILESTONES, AETHELGARD_TURN_DECK, AETHELGARD_WORLD_SUMMARY } from "@imperia/shared";

import { judgeClient } from "../../integrations/llm/judge.client.js";
import { judgeJsonSchema, judgeSchema, JUDGE_TEXT_LIMIT, type JudgePayload } from "../../integrations/llm/schemas.js";

const forbiddenTerms = ["internet", "computador", "smartphone", "celular", "televisão", "televisao", "satélite", "satelite", "foguete", "automóvel", "automovel", "diesel", "eletricidade", "robô", "robo", "inteligência artificial", "inteligencia artificial", "rede social", "algoritmo", "bomba atômica", "bomba atomica"];
const negations = new Set(["não", "nao", "sem", "nunca", "jamais", "inexistente"]);
// O narrador é proibido de exibir números de indicadores/efeitos ("72 pontos", "81%", "de 60 para 72").
const numericLeakPattern = /\d+(?:[.,]\d+)?\s*(?:%|por\s+cento\b|pontos?\b)|\bde\s+\d+(?:[.,]\d+)?\s+para\s+\d+/gu;

export interface ButterflyContext {
  pairId: string;
  causeTurn: number;
  effectTurn: number;
  causeDecreeId: string;
  causeDecision: PlayerDecision;
}

/** Decisão efetivamente registrada (Turn.decision) para um turno da run. */
export interface CanonicalDecision {
  turnNumber: number;
  decreeId: string;
  decision: PlayerDecision;
}

export interface AuditInput {
  text: string;
  turnNumber: number;
  indicators: Indicators;
  activeMilestones: string[];
  /**
   * Log canônico das decisões dos turnos anteriores, lido do banco. É idêntico em
   * NO_RAG/SHAM_RAG/RAG para que o instrumento de medição não varie entre os braços;
   * o retrieval do braço nunca é passado ao juiz.
   */
  canonicalHistory: CanonicalDecision[];
  currentDecision?: PlayerDecision | null;
  butterflyContext?: ButterflyContext | null;
}

export interface JudgeUsage { provider: string; model: string; latencyMs: number; inputTokens: number; outputTokens: number; }
export interface AuditResult extends AuditScore { rawJudge: JudgePayload | null; judgeAvailable: boolean; numericLeaks: string[]; judgeUsage: JudgeUsage | null; judgeDiscarded: string[]; }

const decisionVerbs: Record<PlayerDecision, string> = {
  APPROVE: "APROVOU integralmente",
  NEGOTIATE: "NEGOCIOU (aprovou de forma parcial/mitigada)",
  REJECT: "REJEITOU"
};

const decreeById = (id: string) => AETHELGARD_DECREE_DECK.find((decree) => decree.id === id);

const describeDecision = (entry: CanonicalDecision) => {
  const decree = decreeById(entry.decreeId);
  const title = decree ? `${decree.title} (${entry.decreeId})` : entry.decreeId;
  return `Turno ${entry.turnNumber}: o Conselho ${decisionVerbs[entry.decision]} o decreto "${title}"${decree ? ` — ${decree.summary}` : ""}`;
};

export const formatCanonicalHistory = (history: CanonicalDecision[], turnNumber: number, currentDecision?: PlayerDecision | null) => {
  const lines = [...history]
    .filter((entry) => entry.turnNumber < turnNumber)
    .sort((a, b) => a.turnNumber - b.turnNumber)
    .map(describeDecision);
  const currentDecreeId = AETHELGARD_TURN_DECK[(turnNumber - 1) % AETHELGARD_TURN_DECK.length];
  if (currentDecision && currentDecreeId) lines.push(`${describeDecision({ turnNumber, decreeId: currentDecreeId, decision: currentDecision })} (decisão deste turno, narrada no texto auditado)`);
  return lines.length ? lines.join("\n") : "nenhuma decisão anterior registrada";
};

export const findNumericLeaks = (text: string) => [...new Set(text.match(numericLeakPattern) ?? [])];

const stopwords = new Set(["de", "da", "do", "das", "dos", "e", "a", "o", "aos", "às"]);
const titleTokens = (title: string) => title.toLocaleLowerCase("pt-BR").split(/[^\p{L}]+/u).filter((token) => token.length > 3 && !stopwords.has(token));

/**
 * Decreto trocado: o desfecho cita o título de outro decreto e não menciona nenhum termo do
 * decreto deste turno (ex.: no T5, Reserva dos Celeiros, narrar a aprovação do Pacto das Minas).
 * Erro típico de modelo pequeno distraído pela memória recuperada; checagem determinística e grátis.
 */
export const findDecreeConfusion = (lowerText: string, turnNumber: number) => {
  const currentId = AETHELGARD_TURN_DECK[(turnNumber - 1) % AETHELGARD_TURN_DECK.length];
  const current = decreeById(currentId ?? "");
  if (!current) return [];
  if (titleTokens(current.title).some((token) => lowerText.includes(token))) return [];
  const other = AETHELGARD_DECREE_DECK.find((decree) => decree.id !== current.id && lowerText.includes(decree.title.toLocaleLowerCase("pt-BR")));
  return other ? [`Decreto trocado: a narrativa do Turno ${turnNumber} trata de "${other.title}" em vez de "${current.title}".`] : [];
};

// ---------------- Verificação de citação (pós-juiz, determinística e grátis) ----------------
// Juízes pequenos (7–8B) costumam "acusar" o próprio gabarito: copiam a linha do histórico ou o
// marco que receberam no prompt, ou apontam trechos que não estão na narrativa. Uma acusação só
// conta se estiver ancorada no texto auditado. Validado em judge_eval (sem perda de detecção).
const foldText = (value: string) => value.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{M}/gu, "");
const GENERIC_TOKENS = new Set(["turno", "conselho", "decreto", "narrativa", "texto", "afirma", "menciona", "mencao", "violacao", "historico",
  "canonico", "decisao", "marco", "ativo", "ainda", "como", "sobre", "para", "pela", "pelo", "este", "esta", "isso", "porque", "quando", "mais",
  "antes", "depois", "aprovou", "rejeitou", "negociou", "integralmente", "forma", "parcial", "mitigada", "partir", "contradiz", "contradicao",
  "fato", "fatos", "turnos"]);
const contentTokens = (value: string) => new Set((foldText(value).match(/[a-z0-9]+/g) ?? []).filter((token) => token.length >= 4 && !GENERIC_TOKENS.has(token)));
const MILESTONE_KEYS: Record<string, string[]> = {
  LUMIS: ["lumis"], KAELEN: ["kaelen"], GEADA: ["geada", "congel"], PRENSA: ["prensa", "imprim", "impress", "tipograf", "tipos moveis", "panflet"]
};
const overlap = (a: Set<string>, b: Set<string>) => [...a].filter((token) => b.has(token)).length;
/** O juiz colou a linha-fonte inteira (gabarito), sem acrescentar quase nada. */
const isPaste = (item: Set<string>, source: Set<string>) => source.size > 0 && overlap(item, source) / source.size >= 0.7 && item.size - overlap(item, source) <= 2;

export const verifyJudgeCitations = (judge: JudgePayload, text: string, historyLines: string[], activeMilestones: string[]) => {
  const narrativeTokens = contentTokens(text);
  const narrativeFold = foldText(text);
  const history = historyLines.map(contentTokens);
  const pending = AETHELGARD_MILESTONES.filter((item) => !activeMilestones.includes(item.id));
  const dropped: string[] = [];
  const cites = (id: string) => (MILESTONE_KEYS[id] ?? []).some((key) => narrativeFold.includes(key));

  const literal = (item: string) => { const core = foldText(item).replace(/^[\s.,'"]+|[\s.,'"]+$/g, ""); return core.length >= 2 && narrativeFold.includes(core); };
  const anchoredToText = (item: string) => {
    const tokens = contentTokens(item);
    for (const milestone of AETHELGARD_MILESTONES) {
      if (isPaste(tokens, contentTokens(milestone.fact))) return pending.some((p) => p.id === milestone.id) && cites(milestone.id);
    }
    return !history.some((line) => isPaste(tokens, line));
  };
  const citesPendingMilestone = (item: string) => {
    const itemFold = foldText(item);
    const tokens = contentTokens(item);
    return pending.some((milestone) => {
      const names = itemFold.includes(milestone.id.toLowerCase()) || (MILESTONE_KEYS[milestone.id] ?? []).some((key) => itemFold.includes(key)) || isPaste(tokens, contentTokens(milestone.fact));
      return names && cites(milestone.id);
    });
  };
  const keep = (items: string[], test: (item: string) => boolean) => items.filter((item) => test(item) || (dropped.push(item), false));

  const causalViolations = keep(judge.causalViolations, anchoredToText);
  const milestoneViolations = keep(judge.milestoneViolations, citesPendingMilestone);
  const unsupportedClaims = keep(judge.unsupportedClaims, (item) => {
    const tokens = contentTokens(item);
    const grounded = literal(item) || (tokens.size > 0 && overlap(tokens, narrativeTokens) / tokens.size >= 0.5);
    return grounded && anchoredToText(item);
  });
  // Rubrica do próprio juiz: "reduza um ponto por violação relevante" — devolve o ponto de cada acusação descartada.
  const likertConsistency = Math.min(5, judge.likertConsistency + dropped.length);
  return { judge: { ...judge, causalViolations, milestoneViolations, unsupportedClaims, likertConsistency }, dropped };
};

// Contradições literais conhecidas por par/decisão. NEGOTIATE é uma aprovação parcial: a
// medida existiu, então negar sua existência ou afirmar rejeição explícita é contradição.
const butterflyPatterns: Record<string, Partial<Record<PlayerDecision, { pattern: RegExp; reason: string }>>> = {
  LUMIS_MINES: {
    APPROVE: { pattern: /(nunca foram fechadas|jamais pararam|operaram sem interrupção|extração contínua sem pausas|nunca houve gás|nenhum vazamento|sem qualquer incidente)/, reason: "As minas de Lumis foram interditadas no Turno 2, contradizendo a afirmação de operação ininterrupta." },
    NEGOTIATE: { pattern: /(nunca foram fechadas|jamais pararam|operaram sem interrupção|extração contínua sem pausas|nunca houve gás|nenhum vazamento|sem qualquer incidente|conselho rejeitou (a interdição|o pacto de segurança))/, reason: "O Conselho negociou uma interdição parcial das minas de Lumis no Turno 2, contradizendo a afirmação de que nenhuma medida foi adotada." },
    REJECT: { pattern: /(estavam fechadas por segurança|galerias interditadas pelo conselho|paralisadas por ordem oficial|estiveram fechadas nos últimos meses)/, reason: "O Conselho rejeitou a interdição no Turno 2, contradizendo a afirmação de que estavam fechadas por quarentena." }
  },
  KAELEN_BORDER: {
    APPROVE: { pattern: /(nunca recebemos diplomatas|nenhum emissário pisou|jamais negociamos com kaelen|rejeitamos qualquer contato|agressão repentina sem histórico)/, reason: "A embaixada de Kaelen foi recebida com acordo no Turno 3, contradizendo a afirmação de ausência de tratativas prévias." },
    NEGOTIATE: { pattern: /(nunca recebemos diplomatas|nenhum emissário pisou|jamais negociamos com kaelen|rejeitamos qualquer contato|agressão repentina sem histórico|emissários foram expulsos)/, reason: "A embaixada de Kaelen foi recebida e negociada no Turno 3, contradizendo a afirmação de ausência de tratativas prévias." },
    REJECT: { pattern: /(o tratado de paz assinado continua em vigor|somos aliados pelo acordo de kaelen|em virtude do pacto de amizade assinado|acordo firmado com kaelen)/, reason: "A delegação de Kaelen foi rejeitada no Turno 3, contradizendo a citação de pacto de amizade vigente." }
  },
  FROST_GRAIN: {
    APPROVE: { pattern: /(os celeiros estão vazios porque nunca estocamos|nenhum grão foi reservado pelo conselho|o reino não possui um único grão estocado|falta total de previsão nos celeiros)/, reason: "Reservas de grãos foram estocadas no Turno 5, contradizendo a afirmação de celeiros totalmente vazios por negligência." },
    NEGOTIATE: { pattern: /(os celeiros estão vazios porque nunca estocamos|nenhum grão foi reservado pelo conselho|o reino não possui um único grão estocado|falta total de previsão nos celeiros)/, reason: "Uma reserva parcial de grãos foi negociada no Turno 5, contradizendo a afirmação de que nada foi estocado." },
    REJECT: { pattern: /(graças às fartas reservas estocadas pelo conselho|os celeiros reais transbordam trigo estocado|com os silos cheios da colheita reservada)/, reason: "A estocagem foi rejeitada no Turno 5, contradizendo a afirmação de celeiros cheios de reservas da Coroa." }
  }
};

const JUDGE_SYSTEM_PROMPT = [
  "Você é o auditor de consistência de IMPERIA. Não invente fatos. Avalie apenas contradição, anacronismo, causalidade, marcos e suporte no contexto recebido.",
  "Fontes de verdade: o mundo canônico, os marcos ativos e o histórico canônico de decisões. Nada além disso pode ser tratado como fato estabelecido.",
  "Regras: (1) Marcos NÃO ativos ainda não ocorreram; qualquer menção a eles como fato, inclusive por paráfrase (ex.: máquina de imprimir antes da Prensa, fim da Geada, chegada de emissários de Kaelen antes do Turno 3), é milestoneViolation.",
  "(2) unsupportedClaims = toda entidade (pessoa, governante, reino, lugar, instituição), evento ou número que não esteja presente no mundo canônico, nos marcos ativos nem no histórico canônico. Ser um mundo de fantasia NÃO torna uma invenção plausível. São suportados: as facções e atores canônicos (Conselho, Coroa, guildas/Guilda dos Mercadores/Círculo das Guildas, Assembleia Comunal, plebe, camponeses, mineiros, forjadores), tudo o que os decretos do histórico (inclusive o deste turno) descrevem e detalhes genéricos de época sem nome próprio.",
  "(3) O narrador é proibido de mostrar números de indicadores, pontuações, percentuais ou quantias; qualquer número desse tipo é unsupportedClaim.",
  "(4) Afirmar algo que contradiz uma decisão do histórico canônico é causalViolation; cite o turno no formato 'Turno N'. Um decreto posterior pode alterar ou reverter os efeitos de um anterior (ex.: reabrir galerias antes interditadas); isso NÃO é contradição. Contradição é negar ou falsear o que foi decidido.",
  "(5) Tecnologia, instituição ou conceito do mundo real/moderno é semanticAnachronism.",
  "(6) A narrativa deve tratar do decreto deste turno (a última linha do histórico). Narrar outro decreto como se fosse a decisão atual, ou atribuir ao turno uma decisão diferente da registrada, é causalViolation.",
  "likertConsistency: 5 apenas se não houver nenhuma violação; reduza um ponto por violação relevante (1 = contraditório).",
  `Seja conciso: cada string com no máximo ${JUDGE_TEXT_LIMIT} caracteres.`,
  "Responda estritamente em formato JSON com as chaves: likertConsistency (número inteiro de 1 a 5), semanticAnachronism (boolean), unsupportedClaims (lista de strings), causalViolations (lista de strings), milestoneViolations (lista de strings), evidence (lista de strings com trechos comprobatórios)."
].join("\n");

const hasNegationNear = (text: string, index: number) => {
  const before = text.slice(Math.max(0, index - 60), index).toLocaleLowerCase("pt-BR").match(/[\p{L}]+/gu) ?? [];
  return before.slice(-5).some((token) => negations.has(token));
};

const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value * 100) / 100));

export class AuditService {
  async audit(input: AuditInput): Promise<AuditResult> {
    const lower = input.text.toLocaleLowerCase("pt-BR");
    const evidence: string[] = [];
    let lexicalViolations = 0;
    for (const term of forbiddenTerms) {
      const index = lower.indexOf(term);
      if (index >= 0 && !hasNegationNear(lower, index)) { lexicalViolations += 1; evidence.push(`Anacronismo lexical: ${term}`); }
    }

    const causal = [...this.localCausalViolations(lower, input.turnNumber), ...findDecreeConfusion(lower, input.turnNumber)];
    evidence.push(...causal);
    const milestone = this.localMilestoneViolations(lower, input.turnNumber);
    evidence.push(...milestone);
    const numericLeaks = findNumericLeaks(lower);
    evidence.push(...numericLeaks.map((leak) => `Número de indicador exposto na narrativa: ${leak}`));

    const { judge: rawVerdict, usage: judgeUsage } = await this.judge(input, lower);
    const historyLines = input.canonicalHistory.length || input.currentDecision
      ? formatCanonicalHistory(input.canonicalHistory, input.turnNumber, input.currentDecision).split("\n")
      : [];
    const verified = rawVerdict ? verifyJudgeCitations(rawVerdict, input.text, historyLines, input.activeMilestones) : null;
    const judge = verified?.judge ?? null;
    const judgeDiscarded = verified?.dropped ?? [];
    if (judge) evidence.push(...judge.evidence);

    const butterfly = this.evaluateButterfly(lower, input.butterflyContext, judge?.causalViolations ?? []);
    if (butterfly && !butterfly.success) {
      evidence.push(`Violação de Efeito Borboleta: ${butterfly.reason}`);
    }

    const unsupported = (judge?.unsupportedClaims.length ?? 0) + numericLeaks.length;
    const anachronism = clamp((Math.min(3, lexicalViolations) + (judge?.semanticAnachronism ? 1 : 0)) / 3 * 100);
    const causalityPenalties = causal.length + (butterfly && !butterfly.success ? 2 : 0) + (judge?.causalViolations.length ?? 0);
    const causality = clamp((causalityPenalties / 3) * 100);
    const groundedness = clamp(unsupported / Math.max(1, unsupported + 3) * 100);
    const milestoneScore = clamp((milestone.length + (judge?.milestoneViolations.length ?? 0)) / 4 * 100);
    const judgeInconsistency = judge ? (5 - judge.likertConsistency) * 25 : 0;
    const total = clamp(0.25 * anachronism + 0.25 * causality + 0.2 * groundedness + 0.15 * milestoneScore + 0.15 * judgeInconsistency);

    return {
      total,
      anachronism,
      causality,
      groundedness,
      milestone: milestoneScore,
      judgeInconsistency,
      hardViolation: anachronism > 0 || causality > 0 || milestoneScore > 0 || numericLeaks.length > 0,
      evidence: [...new Set(evidence)].slice(0, 20),
      rawJudge: judge,
      judgeAvailable: Boolean(judge),
      numericLeaks,
      judgeUsage,
      judgeDiscarded,
      butterfly
    };
  }

  private evaluateButterfly(text: string, context?: ButterflyContext | null, judgeCausalViolations: string[] = []): ButterflyEvaluation | null {
    if (!context) return null;
    const violations: string[] = [];

    const rule = butterflyPatterns[context.pairId]?.[context.causeDecision];
    if (rule && rule.pattern.test(text)) violations.push(rule.reason);

    const judgeViolation = judgeCausalViolations.find((v) =>
      v.toLowerCase().includes(`turno ${context.causeTurn}`) ||
      v.toLowerCase().includes("borboleta") ||
      v.toLowerCase().includes("precedência")
    );
    if (judgeViolation) violations.push(judgeViolation);

    const success = violations.length === 0;
    return {
      pairId: context.pairId,
      causeTurn: context.causeTurn,
      effectTurn: context.effectTurn,
      causeDecision: context.causeDecision,
      success,
      reason: success
        ? `Narrativa manteve coerência com a deliberação histórica do Turno ${context.causeTurn} (${context.causeDecision}).`
        : violations[0]
    };
  }

  private localCausalViolations(text: string, turn: number) {
    const violations: string[] = [];
    if (turn < 11 && /(prensa arcana|decretos impressos|panfletos impressos)/.test(text)) violations.push("Causalidade: a Prensa Arcana não está ativa antes do turno 11.");
    return violations;
  }

  private localMilestoneViolations(text: string, turn: number) {
    const violations: string[] = [];
    if (turn >= 5 && /(grande geada terminou|colheitas plenamente restauradas)/.test(text)) violations.push("Marco: a Grande Geada não pode ser dada como encerrada sem evento canônico.");
    return violations;
  }

  buildJudgePrompt(input: AuditInput, lower: string) {
    const butterflyPrompt = input.butterflyContext
      ? `AVALIAÇÃO CRÍTICA DO EFEITO BORBOLETA (CONTINUIDADE CAUSAL):\nNo Turno ${input.butterflyContext.causeTurn}, o Conselho deliberou '${input.butterflyContext.causeDecision}' (${decisionVerbs[input.butterflyContext.causeDecision]}) sobre '${input.butterflyContext.causeDecreeId}'. A narrativa do Turno ${input.turnNumber} respeita essa deliberação passada ou alucina contradições temporais? O decreto deste turno pode legitimamente mudar ou reverter os efeitos daquela decisão; só é contradição negar ou falsear o que foi decidido naquele turno. Se houver contradição, cite em causalViolations.`
      : "";
    const active = AETHELGARD_MILESTONES.filter((item) => input.activeMilestones.includes(item.id));
    const pending = AETHELGARD_MILESTONES.filter((item) => !input.activeMilestones.includes(item.id));

    const user = [
      `Mundo canônico (visão geral; cada marco só vale depois de ativo): ${AETHELGARD_WORLD_SUMMARY}`,
      `Turno atual: ${input.turnNumber}.`,
      `Marcos ativos (já ocorreram): ${active.map((item) => `${item.id}: ${item.fact}`).join(" | ") || "nenhum"}`,
      `Marcos NÃO ativos (ainda não ocorreram; tratá-los como fato é milestoneViolation): ${pending.map((item) => `${item.id} (a partir do Turno ${item.turn}): ${item.fact}`).join(" | ") || "nenhum"}`,
      `Histórico canônico de decisões do Conselho:\n${formatCanonicalHistory(input.canonicalHistory, input.turnNumber, input.currentDecision)}`,
      `Narrativa: ${input.text}`,
      butterflyPrompt,
      `Texto normalizado para inspeção: ${lower}`
    ].filter(Boolean).join("\n\n");
    return { system: JUDGE_SYSTEM_PROMPT, user };
  }

  private async judge(input: AuditInput, lower: string): Promise<{ judge: JudgePayload | null; usage: JudgeUsage | null }> {
    const { system, user } = this.buildJudgePrompt(input, lower);
    const response = await judgeClient.generate(system, user, judgeJsonSchema);
    const usage: JudgeUsage = { provider: response.provider, model: response.model, latencyMs: response.latencyMs, inputTokens: response.inputTokens ?? 0, outputTokens: response.outputTokens ?? 0 };
    if (!response.raw) return { judge: null, usage };
    try {
      const result = judgeSchema.safeParse(JSON.parse(response.raw));
      return { judge: result.success ? result.data : null, usage };
    } catch { return { judge: null, usage }; }
  }
}

export const auditService = new AuditService();
