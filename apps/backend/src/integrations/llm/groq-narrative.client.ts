import { env } from "../../config/env.js";
import type { ModelGeneration } from "./ollama.client.js";

export class GroqNarrativeClient {
  get isConfigured() { return Boolean(env.GROQ_API_KEY); }
  get model() { return env.GROQ_MODEL; }

  async generate(messages: Array<{ role: "system" | "user"; content: string }>, seed: number, repair = false, modelOverride?: string): Promise<ModelGeneration> {
    const startedAt = Date.now();
    if (!this.isConfigured) return { raw: null, latencyMs: 0, wallTimeMs: 0 };
    const model = modelOverride || env.GROQ_MODEL;
    const maxRetries = 10;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 35_000);
      try {
        const attemptStartedAt = Date.now();
        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            messages,
            temperature: repair ? 0 : 0.6,
            max_tokens: 4000,
            reasoning_effort: "low",
            seed: seed + (attempt - 1) * 7,
            response_format: { type: "json_object" }
          }),
          signal: controller.signal
        });

        if (response.status === 429) {
          const errText = await response.text();
          let waitSeconds = 6;
          const retryHeader = response.headers.get("retry-after");
          if (retryHeader) {
            const parsed = Number.parseFloat(retryHeader);
            if (!Number.isNaN(parsed) && parsed > 0) waitSeconds = Math.ceil(parsed);
          } else {
            const resetHeader = response.headers.get("x-ratelimit-reset-tokens");
            if (resetHeader) {
              if (resetHeader.endsWith("ms")) {
                const ms = Number.parseFloat(resetHeader);
                if (!Number.isNaN(ms)) waitSeconds = Math.ceil(ms / 1000);
              } else if (resetHeader.endsWith("s")) {
                const s = Number.parseFloat(resetHeader);
                if (!Number.isNaN(s)) waitSeconds = Math.ceil(s);
              }
            } else {
              const match = errText.match(/try again in ([\d.]+)s/i);
              if (match) {
                const s = Number.parseFloat(match[1]);
                if (!Number.isNaN(s)) waitSeconds = Math.ceil(s);
              }
            }
          }
          console.warn(`[Groq Narrative 429] Rate limit atingido. Aguardando ${waitSeconds + 1}s (tentativa ${attempt}/${maxRetries})...`);
          await new Promise((resolve) => setTimeout(resolve, (waitSeconds + 1) * 1000));
          continue;
        }

        const attemptLatencyMs = Date.now() - attemptStartedAt;
        const totalWallTimeMs = Date.now() - startedAt;

        if (!response.ok) {
          const errText = await response.text();
          console.error(`[Groq Narrative Error ${response.status}]:`, errText);
          return { raw: null, latencyMs: attemptLatencyMs, wallTimeMs: totalWallTimeMs };
        }

        const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } };
        return {
          raw: payload.choices?.[0]?.message?.content ?? null,
          latencyMs: attemptLatencyMs,
          wallTimeMs: totalWallTimeMs,
          inputTokens: payload.usage?.prompt_tokens,
          outputTokens: payload.usage?.completion_tokens
        };
      } catch (err) {
        console.error(`[Groq Narrative Exception tentativa ${attempt}]:`, err);
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          continue;
        }
        return { raw: null, latencyMs: 0, wallTimeMs: Date.now() - startedAt };
      } finally {
        clearTimeout(timeout);
      }
    }
    return { raw: null, latencyMs: 0, wallTimeMs: Date.now() - startedAt };
  }
}

export const groqNarrativeClient = new GroqNarrativeClient();
