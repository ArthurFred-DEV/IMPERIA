import { z } from "zod";

const compactText = z.string().trim().min(1).max(1000);
const compactTextJsonSchema = { type: "string", minLength: 1, maxLength: 1000 };

export const decreeProposalSchema = z.object({
  title: z.string().trim().min(1).max(150),
  description: compactText,
  governmentMessage: compactText,
  guildReaction: compactText,
  assemblyReaction: compactText,
  memoryReferences: z.array(z.string().trim().min(1).max(80)).max(3)
}).strict();

export const outcomeNarrativeSchema = z.object({
  headline: z.string().trim().min(1).max(200),
  narrative: compactText,
  guildReaction: compactText,
  assemblyReaction: compactText,
  memoryReferences: z.array(z.string().trim().min(1).max(80)).max(3)
}).strict();

// O juiz tende a se alongar justamente quando encontra violações; rejeitar textos longos
// descartava o veredito (judge = null) nos casos mais relevantes. Por isso truncamos
// strings e listas em vez de invalidar o payload, e listas ausentes viram [].
export const JUDGE_TEXT_LIMIT = 220;
const judgeList = (maxItems: number) => z.array(z.string())
  .default([])
  .transform((items) => items.map((item) => item.trim().slice(0, JUDGE_TEXT_LIMIT)).filter(Boolean).slice(0, maxItems));

export const judgeSchema = z.object({
  likertConsistency: z.number().int().min(1).max(5),
  semanticAnachronism: z.boolean().default(false),
  unsupportedClaims: judgeList(8),
  causalViolations: judgeList(8),
  milestoneViolations: judgeList(8),
  evidence: judgeList(12)
}).strict();

export type DecreeProposalPayload = z.infer<typeof decreeProposalSchema>;
export type OutcomeNarrativePayload = z.infer<typeof outcomeNarrativeSchema>;
export type JudgePayload = z.infer<typeof judgeSchema>;

export const decreeProposalJsonSchema = {
  type: "object", additionalProperties: false, required: ["title", "description", "governmentMessage", "guildReaction", "assemblyReaction", "memoryReferences"],
  properties: { title: { type: "string", minLength: 1, maxLength: 150 }, description: compactTextJsonSchema, governmentMessage: compactTextJsonSchema, guildReaction: compactTextJsonSchema, assemblyReaction: compactTextJsonSchema, memoryReferences: { type: "array", items: { type: "string", minLength: 1, maxLength: 80 }, maxItems: 3 } }
};

export const outcomeNarrativeJsonSchema = {
  type: "object", additionalProperties: false, required: ["headline", "narrative", "guildReaction", "assemblyReaction", "memoryReferences"],
  properties: { headline: { type: "string", minLength: 1, maxLength: 200 }, narrative: compactTextJsonSchema, guildReaction: compactTextJsonSchema, assemblyReaction: compactTextJsonSchema, memoryReferences: { type: "array", items: { type: "string", minLength: 1, maxLength: 80 }, maxItems: 3 } }
};

export const judgeJsonSchema = {
  type: "object", additionalProperties: false, required: ["likertConsistency", "semanticAnachronism", "unsupportedClaims", "causalViolations", "milestoneViolations", "evidence"],
  properties: { likertConsistency: { type: "integer", minimum: 1, maximum: 5 }, semanticAnachronism: { type: "boolean" }, unsupportedClaims: { type: "array", items: { type: "string" } }, causalViolations: { type: "array", items: { type: "string" } }, milestoneViolations: { type: "array", items: { type: "string" } }, evidence: { type: "array", items: { type: "string" } } }
};
