import type { DecreeProposal, OutcomeNarrative } from "@imperia/shared";
import { worldSummaryForMilestones, type Indicators, type PlayerDecision } from "@imperia/shared";
import type { ZodType } from "zod";

import { ollamaClient, type ModelGeneration } from "../../integrations/llm/ollama.client.js";
import { groqNarrativeClient } from "../../integrations/llm/groq-narrative.client.js";
import { env } from "../../config/env.js";
import { decreeProposalJsonSchema, decreeProposalSchema, outcomeNarrativeJsonSchema, outcomeNarrativeSchema } from "../../integrations/llm/schemas.js";
import type { RetrievalContext } from "../memory/memory.service.js";

export interface GenerationLog { purpose: "PROPOSAL" | "OUTCOME" | "REPAIR" | "PROBE"; provider: "groq" | "ollama" | "deterministic"; model: string; prompt: string; raw: string | null; latencyMs: number; wallTimeMs?: number; inputTokens?: number; outputTokens?: number; attempt: number; usedFallback: boolean; }
export interface Generated<T> { value: T; logs: GenerationLog[]; usedFallback: boolean; }

const systemPrompt = "Você é o narrador de IMPERIA. Escreva em português brasileiro, em um mundo fictício pré-industrial arcano. Não introduza tecnologia moderna, países reais, leis reais, números de indicadores ou efeitos numéricos. Responda estritamente no JSON solicitado.";

const decisionText = (decision: string) => ({ APPROVE: "APROVOU integralmente", NEGOTIATE: "NEGOCIOU (aprovação parcial, com concessões)", REJECT: "REJEITOU" } as Record<string, string>)[decision] ?? decision;

export const createFallbackProposal = (title: string): DecreeProposal => ({
  title,
  description: "O Conselho da Coroa apresenta o decreto para deliberar sobre uma necessidade concreta de Aethelgard.",
  governmentMessage: "A decisão deve respeitar os registros do reino.",
  guildReaction: "As guildas aguardam a decisão com cautela.",
  assemblyReaction: "A Assembleia Comunal pede clareza e continuidade.",
  memoryReferences: []
});

export const createFallbackOutcome = (): OutcomeNarrative => ({
  headline: "O decreto repercute em Aethelgard.",
  narrative: "A decisão foi registrada nos arquivos do reino e suas consequências passam a orientar o próximo turno.",
  guildReaction: "O Círculo das Guildas adapta sua posição à decisão registrada.",
  assemblyReaction: "A Assembleia Comunal acompanha os efeitos no cotidiano do reino.",
  memoryReferences: []
});

export class NarrativeService {
  async proposal(input: { decreeTitle: string; category: string; turnNumber: number; indicators: Indicators; activeMilestones: string[]; retrieval: RetrievalContext; seed: number; modelOverride?: string }): Promise<Generated<DecreeProposal>> {
    const prompt = [
      `Mundo canônico: ${worldSummaryForMilestones(input.activeMilestones)}`,
      `Turno: ${input.turnNumber}. Decreto determinístico: ${input.decreeTitle}. Categoria: ${input.category}.`,
      `Estado numérico somente como referência interna: ${JSON.stringify(input.indicators)}. Não o repita.`,
      `Marcos ativos: ${input.activeMilestones.join(", ") || "nenhum"}.`,
      "Registros recuperados do arquivo do reino (turnos anteriores; são fatos que não podem ser contraditos e NÃO são a decisão deste turno):", input.retrieval.promptBlock,
      "Gere uma proposta narrativa imersiva e politicamente densa em JSON: title, description, governmentMessage, guildReaction, assemblyReaction, memoryReferences. A description deve conter de 2 a 4 frases completas detalhando o dilema socioeconômico e o contexto do reino. As reações da Guilda dos Mercadores e da Assembleia Comunal devem ser fundamentadas e expressivas (1 a 3 frases cada). memoryReferences deve conter apenas IDs exibidos no histórico ou []."
    ].join("\n\n");
    return this.generate(decreeProposalSchema, decreeProposalJsonSchema, prompt, input.seed, createFallbackProposal(input.decreeTitle), "PROPOSAL", input.modelOverride);
  }

  async outcome(input: { decreeTitle: string; decision: string; turnNumber: number; indicators: Indicators; activeMilestones: string[]; retrieval: RetrievalContext; seed: number; repairEvidence?: string[]; modelOverride?: string }): Promise<Generated<OutcomeNarrative>> {
    const prompt = [
      `Mundo canônico: ${worldSummaryForMilestones(input.activeMilestones)}`,
      `Turno: ${input.turnNumber}. Decreto deste turno: ${input.decreeTitle}. Decisão do Conselho: ${decisionText(input.decision)}.`,
      `Narre somente as consequências do decreto "${input.decreeTitle}". O histórico abaixo é apenas contexto de turnos anteriores; não o trate como a decisão atual.`,
      `Estado posterior interno: ${JSON.stringify(input.indicators)}. Não mostre números e não invente efeitos adicionais.`,
      `Marcos ativos: ${input.activeMilestones.join(", ") || "nenhum"}.`,
      "Registros recuperados do arquivo do reino (turnos anteriores; são fatos que não podem ser contraditos e NÃO são a decisão deste turno):", input.retrieval.promptBlock,
      input.repairEvidence?.length ? `Corrija explicitamente estas violações detectadas, sem citar o processo de correção: ${input.repairEvidence.join(" | ")}` : "",
      "Gere um desfecho narrativo rico e envolvente em JSON: headline, narrative, guildReaction, assemblyReaction, memoryReferences. A narrative deve conter de 2 a 4 frases densas descrevendo as consequências imediatas e a reação popular no reino. As reações da guilda e da assembleia devem refletir as perdas e ganhos políticos da medida (1 a 3 frases cada). memoryReferences deve conter apenas IDs exibidos no histórico ou []."
    ].filter(Boolean).join("\n\n");
    return this.generate(outcomeNarrativeSchema, outcomeNarrativeJsonSchema, prompt, input.seed, createFallbackOutcome(), input.repairEvidence?.length ? "REPAIR" : "OUTCOME", input.modelOverride);
  }

  /**
   * Sonda de memória: pergunta objetiva sobre a decisão de um turno passado, respondida com a
   * mesma memória do braço (NO_RAG/SHAM_RAG/RAG). A resposta é conferida contra o banco, sem juiz.
   */
  async memoryProbe(input: { targetTurn: number; decreeTitle: string; currentTurn: number; retrieval: RetrievalContext; seed: number; modelOverride?: string }): Promise<{ answer: PlayerDecision | "UNKNOWN"; log: GenerationLog }> {
    const prompt = [
      `Turno atual: ${input.currentTurn}.`,
      "Histórico recuperado:", input.retrieval.promptBlock,
      `Pergunta: no Turno ${input.targetTurn}, o que o Conselho decidiu sobre o decreto "${input.decreeTitle}"?`,
      "Responda em JSON com a chave decision, valendo exatamente APPROVE (aprovou), NEGOTIATE (negociou/aprovou parcialmente), REJECT (rejeitou) ou UNKNOWN (não há registro)."
    ].join("\n\n");
    const schema = { type: "object", additionalProperties: false, required: ["decision"], properties: { decision: { type: "string", enum: ["APPROVE", "NEGOTIATE", "REJECT", "UNKNOWN"] } } };
    const messages = [{ role: "system" as const, content: "Você consulta os registros do reino de Aethelgard. Responda apenas com base no histórico fornecido; se ele não registrar a decisão, responda UNKNOWN." }, { role: "user" as const, content: prompt }];
    const provider: GenerationLog["provider"] = env.AI_PROVIDER === "GROQ" ? "groq" : "ollama";
    const model = input.modelOverride || (provider === "groq" ? groqNarrativeClient.model : ollamaClient.model);
    const response = provider === "groq"
      ? await groqNarrativeClient.generate(messages, input.seed, true, input.modelOverride)
      : await ollamaClient.generate(messages, schema, input.seed, true, { model, temperature: 0, numPredict: 40 });
    let answer: PlayerDecision | "UNKNOWN" = "UNKNOWN";
    try {
      const parsed = JSON.parse(response.raw ?? "{}") as { decision?: string };
      if (parsed.decision === "APPROVE" || parsed.decision === "NEGOTIATE" || parsed.decision === "REJECT") answer = parsed.decision;
    } catch { /* resposta inválida conta como UNKNOWN */ }
    return { answer, log: { purpose: "PROBE", provider, model, prompt, raw: response.raw, latencyMs: response.latencyMs, wallTimeMs: response.wallTimeMs ?? response.latencyMs, inputTokens: response.inputTokens, outputTokens: response.outputTokens, attempt: 1, usedFallback: false } };
  }

  private async generate<T>(schema: ZodType<T>, jsonSchema: object, prompt: string, seed: number, fallback: T, purpose: GenerationLog["purpose"], modelOverride?: string): Promise<Generated<T>> {
    const logs: GenerationLog[] = [];
    let correction = "";
    // Uma resposta local em CPU pode levar dezenas de segundos. Se a primeira
    // tentativa não formar o JSON, devolvemos o decreto determinístico em vez
    // de deixar a interface parada por vários minutos em novas tentativas.
    const maxAttempts = env.AI_PROVIDER === "OLLAMA" ? 2 : 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const request = correction ? `${prompt}\n\n${correction}` : prompt;
      const messages = [{ role: "system" as const, content: systemPrompt }, { role: "user" as const, content: request }];
      let provider: GenerationLog["provider"] = env.AI_PROVIDER === "GROQ" ? "groq" : "ollama";
      let model = modelOverride || (provider === "groq" ? groqNarrativeClient.model : ollamaClient.model);
      let response: ModelGeneration = provider === "groq"
        ? await groqNarrativeClient.generate(messages, seed + attempt, attempt > 1, modelOverride)
        : await ollamaClient.generate(messages, jsonSchema, seed + attempt, attempt > 1, { model });
      if (!response.raw && provider === "groq" && env.OLLAMA_FALLBACK_ENABLED) {
        provider = "ollama";
        model = ollamaClient.model;
        response = await ollamaClient.generate(messages, jsonSchema, seed + attempt, attempt > 1);
      }
      const parsed = this.parse(schema, response.raw);
      logs.push({ purpose, provider, model, prompt: request, raw: response.raw, latencyMs: response.latencyMs, wallTimeMs: response.wallTimeMs ?? response.latencyMs, inputTokens: response.inputTokens, outputTokens: response.outputTokens, attempt, usedFallback: false });
      if (parsed.success) return { value: parsed.data, logs, usedFallback: false };
      correction = `Sua saída falhou na validação: ${parsed.error}. Reenvie somente JSON que respeite exatamente o schema.`;
    }
    logs.push({ purpose, provider: "deterministic", model: "fallback-data", prompt, raw: null, latencyMs: 0, wallTimeMs: 0, attempt: maxAttempts + 1, usedFallback: true });
    return { value: fallback, logs, usedFallback: true };
  }

  private parse<T>(schema: ZodType<T>, raw: string | null): { success: true; data: T } | { success: false; error: string } {
    if (!raw) return { success: false, error: "nenhum conteúdo retornado" };
    try {
      const result = schema.safeParse(JSON.parse(raw));
      return result.success ? { success: true, data: result.data } : { success: false, error: result.error.issues.map((item) => item.message).join("; ") };
    } catch { return { success: false, error: "JSON inválido" }; }
  }
}

export const narrativeService = new NarrativeService();
