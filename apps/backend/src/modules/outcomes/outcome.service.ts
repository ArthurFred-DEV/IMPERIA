import type { OutcomeRequest, OutcomeResponse } from "@imperia/shared";

import { createFallbackOutcome } from "../../lib/fallback-data.js";

export class OutcomeService {
  async resolve(input: OutcomeRequest): Promise<OutcomeResponse> {
    // Endpoint legado mantido apenas por compatibilidade visual. Nenhuma LLM
    // calcula efeitos numéricos: o fluxo acadêmico usa rules.engine.ts.
    void input.era;
    void input.lawTitle;
    void input.indicators;
    return createFallbackOutcome(input.decision);
  }
}

export const outcomeService = new OutcomeService();
