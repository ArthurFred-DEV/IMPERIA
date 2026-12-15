import type { EventRequest, EventResponse } from "@imperia/shared";

import { groqClient } from "../../integrations/groq/groq.client.js";
import { createFallbackEvent } from "../../lib/fallback-data.js";

export class EventService {
  async generate(input: EventRequest): Promise<EventResponse> {
    const prompt = [
      "Gere um evento politico aleatorio em JSON para o jogo IMPERIA.",
      `Era: ${input.era}.`,
      `Contexto: ${input.worldSummary}.`,
      "Campos obrigatorios: id, era, title, summary, category."
    ].join(" ");

    const generated = await groqClient.generateEvent(prompt);

    return generated ?? createFallbackEvent(input.era);
  }
}

export const eventService = new EventService();
