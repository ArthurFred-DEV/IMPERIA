import { AETHELGARD_MILESTONES, AETHELGARD_WORLD_SUMMARY, type RagMode } from "@imperia/shared";

import { prisma } from "../../lib/prisma.js";
import { env } from "../../config/env.js";
import { ollamaClient } from "../../integrations/llm/ollama.client.js";

const SLOT_COUNT = 3;
const SLOT_CHAR_LIMIT = 700;
const neutralLore = [
  "Os sinos de vidro da capital marcam as trocas de turno dos escribas reais a cada quatro horas.",
  "Barqueiros do rio Selwyn utilizam lanternas alimentadas por cristais de Lumis exclusivamente para navegação noturna em trechos com névoa densa.",
  "O festival tradicional das máscaras de argila ocorre anualmente nas praças baixas logo após a primeira lua cheia do outono.",
  "Os cartógrafos da corte utilizam quatro rosas dos ventos em pergaminhos de linho e jamais registram terras além do mar cinzento do norte.",
  "Os arquivos do palácio preservam registros de colheitas em rolos de fibra vegetal selados com lacres de cera azul cobalto.",
  "A secular ponte de Salmar foi erguida por pedreiros das montanhas três dinastias atrás e permanece como a principal travessia de caravanas.",
  "Mensageiros da corte viajam em parelhas de cavalos velozes e exibem sinetes fundidos em bronze para requisitar estalagens reais.",
  "As oficinas de tecelagem das encostas usam grandes rodas d'água de carvalho e fusos manuais para confeccionar tapeçarias imperiais.",
  "O calendário astronômico de Aethelgard é regido pelo movimento de doze luas menores e dividido em quatro grandes estações agrícolas.",
  "As irmandades mercantis mantêm casas de reunião com murais em mosaico que retratam as fundações dos primeiros entrepostos comerciais.",
  "A biblioteca do observatório armazena tratados de botânica e cartas estelares em estantes de nogueira tratadas contra umidade.",
  "A culinária dos distritos ocidentais é baseada em tubérculos cozidos, pães de centeio escuro e sal marinho trazido pelas salinas do sul.",
  "Os vitrais da torre do relógio refratam a luz matutina em tons de esmeralda sobre os ladrilhos do pátio cerimonial.",
  "Guardiões das muralhas externas realizam rondas periódicas a cada badalar do sino maior, usando mantos pesados de lã impermeável.",
  "Oleiros das margens do rio modelam ânforas de barro vermelho cozidas em fornos a lenha para transportar azeites aromáticos.",
  "O herbário do mosteiro preserva raízes secas, sementes de lavanda selvagem e flores da montanha colhidas durante a primavera."
];

export interface RetrievedMemory { id: string; content: string; score: number; kind: string; turnNumber?: number; }
export interface RetrievalContext { items: RetrievedMemory[]; promptBlock: string; }

const clip = (content: string) => content.slice(0, SLOT_CHAR_LIMIT);
const tokenize = (value: string) => new Set(value.toLocaleLowerCase("pt-BR").match(/[\p{L}\p{N}]+/gu) ?? []);
const lexicalScore = (query: string, candidate: string) => {
  const q = tokenize(query);
  const c = tokenize(candidate);
  const intersection = [...q].filter((token) => c.has(token)).length;
  return q.size === 0 ? 0 : intersection / q.size;
};

export class MemoryService {
  async seedRun(runId: string) {
    const canonical = [AETHELGARD_WORLD_SUMMARY, ...AETHELGARD_MILESTONES.map((item) => item.fact)];
    const canonicalEntries = canonical.map((content, index) => ({
      runId,
      kind: "CANONICAL" as const,
      turnNumber: 0,
      content: clip(content),
      tokenCount: Math.ceil(content.length / 4),
      factIds: [index === 0 ? "WORLD" : AETHELGARD_MILESTONES[index - 1].id]
    }));
    // CANONICAL nunca entra na busca vetorial (buildContext só olha LORE/EPISODIC/RECENT),
    // então pode ir em lote sem gerar embedding.
    await prisma.memoryChunk.createMany({ data: canonicalEntries });

    // Se embeddings estão desativados, insere em lote ultra-rápido (evita 12 roundtrips).
    // Se embeddings estão ativados, usa store() para calcular e persistir os vetores.
    if (env.OLLAMA_EMBEDDINGS_ENABLED) {
      await Promise.all(neutralLore.map((content) => this.store(runId, "LORE", content, 0, ["LORE"])));
    } else {
      const loreEntries = neutralLore.map((content) => ({
        runId,
        kind: "LORE" as const,
        turnNumber: 0,
        content: clip(content),
        tokenCount: Math.ceil(content.length / 4),
        factIds: ["LORE"]
      }));
      await prisma.memoryChunk.createMany({ data: loreEntries });
    }
  }

  async store(runId: string, kind: "CANONICAL" | "RECENT" | "EPISODIC" | "LORE", content: string, turnNumber: number, factIds: string[]) {
    const record = await prisma.memoryChunk.create({ data: { runId, kind, turnNumber, content: clip(content), tokenCount: Math.ceil(content.length / 4), factIds } });
    if (env.OLLAMA_EMBEDDINGS_ENABLED) {
      const vector = await ollamaClient.embed(content);
      if (vector) await this.persistEmbedding(record.id, vector);
    }
    return record;
  }

  private async persistEmbedding(id: string, vector: number[]) {
    const vectorLiteral = `[${vector.join(",")}]`;
    await prisma.$executeRawUnsafe('UPDATE "MemoryChunk" SET embedding = $1::vector WHERE id = $2', vectorLiteral, id);
  }

  /**
   * Recuperação episódica (RAG) da própria partida.
   * Desenho v5, corrigindo o RAG ingênuo do piloto:
   *  - só fichas de fato (EPISODIC) da partida entram como candidatas; a ambientação neutra (LORE)
   *    era recuperada no lugar da história e fica restrita ao placebo;
   *  - pontuação híbrida: similaridade vetorial (bge-m3) + sobreposição léxica + bônus para memórias
   *    do mesmo decreto ou da mesma categoria do decreto atual (ex.: Lumis no T10 recupera o T2);
   *  - as memórias são exibidas em ordem cronológica.
   */
  async buildContext(runId: string, mode: RagMode, query: string, focus?: { decreeId?: string; category?: string; excludeTurn?: number }): Promise<RetrievalContext> {
    if (mode === "NO_RAG") {
      return this.format([]);
    }

    const candidates = await prisma.memoryChunk.findMany({ where: { runId, kind: "EPISODIC", ...(focus?.excludeTurn ? { turnNumber: { not: focus.excludeTurn } } : {}) }, orderBy: { turnNumber: "asc" } });
    const similarity = new Map<string, number>();
    const vector = candidates.length ? await ollamaClient.embed(query) : null;
    if (vector) {
      const rows = await prisma.$queryRawUnsafe<Array<{ id: string; score: number }>>(
        'SELECT id, 1 - (embedding <=> $1::vector) AS score FROM "MemoryChunk" WHERE "runId" = $2 AND kind = \'EPISODIC\' AND embedding IS NOT NULL',
        `[${vector.join(",")}]`,
        runId
      );
      for (const row of rows) similarity.set(row.id, Number(row.score));
    }

    const scored: RetrievedMemory[] = candidates.map((item) => {
      const sameDecree = focus?.decreeId && item.factIds.includes(focus.decreeId) ? 1 : 0;
      const sameCategory = focus?.category && item.factIds.includes(`CAT:${focus.category}`) ? 1 : 0;
      const score = 0.6 * (similarity.get(item.id) ?? 0) + 0.3 * lexicalScore(query, item.content) + 0.2 * Math.max(sameDecree, sameCategory);
      return { id: item.id, content: clip(item.content), kind: item.kind, score, turnNumber: item.turnNumber ?? undefined };
    });
    const ragSelected = scored.sort((a, b) => b.score - a.score).slice(0, SLOT_COUNT).sort((a, b) => (a.turnNumber ?? 0) - (b.turnNumber ?? 0));

    if (mode === "SHAM_RAG") {
      const usedIndices = new Set<number>();
      // O id exibido é neutro: o id real do bloco seria uma pista que o placebo não deve dar.
      const decoys: RetrievedMemory[] = ragSelected.map((target, index) => ({
        id: `lore-${index + 1}`,
        content: this.matchDecoy(target.content.length, usedIndices),
        kind: "DECOY",
        score: 0
      }));
      return this.format(decoys);
    }

    return this.format(ragSelected);
  }

  private matchDecoy(targetLength: number, usedIndices: Set<number>): string {
    let bestIndex = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < neutralLore.length; i++) {
      if (usedIndices.has(i)) continue;
      const diff = Math.abs(neutralLore[i].length - targetLength);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIndex = i;
      }
    }
    usedIndices.add(bestIndex);
    return neutralLore[bestIndex] ?? neutralLore[0];
  }

  private format(items: RetrievedMemory[]): RetrievalContext {
    return {
      items,
      promptBlock: items.length
        ? items.map((item, index) => `[REGISTRO ${index + 1} | ${item.id}]\n${clip(item.content)}`).join("\n\n")
        : "Nenhum registro histórico recuperado. O Conselho delibera exclusivamente com base na proposta atual, sem acesso a memórias de turnos anteriores."
    };
  }
}

export const memoryService = new MemoryService();
