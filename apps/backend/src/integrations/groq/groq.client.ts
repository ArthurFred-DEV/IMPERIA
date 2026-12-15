import type {
  EventResponse,
  LawResponse,
  OutcomeResponse,
  ViceHintResponse,
  ViceProposalResponse,
  WorldResponse
} from "@imperia/shared";

import { env } from "../../config/env.js";

export class GroqClient {
  readonly #baseUrl = "https://api.groq.com/openai/v1/chat/completions";

  get isConfigured() {
    return Boolean(env.GROQ_API_KEY);
  }

  async generateWorld(prompt: string): Promise<WorldResponse | null> {
    return this.generateJson<WorldResponse>(prompt);
  }

  async generateLaw(prompt: string): Promise<LawResponse | null> {
    return this.generateJson<LawResponse>(prompt);
  }

  async generateOutcome(prompt: string): Promise<OutcomeResponse | null> {
    return this.generateJson<OutcomeResponse>(prompt);
  }

  async generateEvent(prompt: string): Promise<EventResponse | null> {
    return this.generateJson<EventResponse>(prompt);
  }

  async generateViceHint(prompt: string): Promise<ViceHintResponse | null> {
    return this.generateJson<ViceHintResponse>(prompt);
  }

  async generateViceProposal(prompt: string): Promise<ViceProposalResponse | null> {
    return this.generateJson<ViceProposalResponse>(prompt);
  }

  private async generateJson<T>(prompt: string): Promise<T | null> {
    if (!this.isConfigured) {
      return null;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(this.#baseUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.GROQ_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: env.GROQ_MODEL,
          temperature: 0.8,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content: "Responda apenas com JSON valido, sem markdown."
            },
            {
              role: "user",
              content: prompt
            }
          ]
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        return null;
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };

      const content = payload.choices?.[0]?.message?.content;

      if (!content) {
        return null;
      }

      return JSON.parse(content) as T;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
}

export const groqClient = new GroqClient();
