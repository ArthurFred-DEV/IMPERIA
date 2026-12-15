import type { WorldRequest, WorldResponse } from "@imperia/shared";

import { createFallbackWorld } from "../../lib/fallback-data.js";

export class WorldService {
  async generate(input: WorldRequest): Promise<WorldResponse> {
    // O mundo de pesquisa é fixo; este endpoint legado não cria indicadores por IA.
    return createFallbackWorld(input.seed, input.era);
  }
}

export const worldService = new WorldService();
