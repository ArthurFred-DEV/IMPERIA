import type { LawRequest, LawResponse } from "@imperia/shared";

import { groqClient } from "../../integrations/groq/groq.client.js";
import { createFallbackLaw } from "../../lib/fallback-data.js";

export class LawService {
  async generate(input: LawRequest): Promise<LawResponse> {
    const prompt = [
      "Gere uma proposta de lei em JSON para o jogo IMPERIA.",
      `Era: ${input.era}.`,
      `Contexto: ${input.worldSummary}.`,
      "Campos obrigatorios: id, era, title, summary, category, tone, viceRiskHint."
    ].join(" ");

    const generated = await groqClient.generateLaw(prompt);

    return generated ?? createFallbackLaw(input.era);
  }
}

export const lawService = new LawService();
