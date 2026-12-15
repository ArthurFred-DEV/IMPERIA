import { env } from "../../config/env.js";
import type { ModelGeneration } from "./ollama.client.js";

export class GroqJudgeClient {
  get isConfigured() { return Boolean(env.GROQ_API_KEY); }

  async generate(system: string, user: string): Promise<ModelGeneration> {
    const startedAt = Date.now();
    if (!this.isConfigured) return { raw: null, latencyMs: 0, wallTimeMs: 0 };
    const maxRetries = 10;
    // No benchmark, um 429 (limite diário/minuto do plano grátis) não pode virar "turno sem juiz":
    // esperamos o limite liberar até JUDGE_RATE_LIMIT_MAX_WAIT_MIN minutos no total.
    const rateLimitBudgetMs = env.JUDGE_RATE_LIMIT_MAX_WAIT_MIN * 60_000;
    let rateLimitWaitedMs = 0;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 35_000);
      try {
        const attemptStartedAt = Date.now();
        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: env.GROQ_JUDGE_MODEL,
            temperature: 0,
            max_tokens: 4000,
            reasoning_effort: "low",
            response_format: { type: "json_object" },
            messages: [{ role: "system", content: system }, { role: "user", content: user }]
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
          const waitMs = Math.min(waitSeconds + 1, 600) * 1000;
          if (rateLimitWaitedMs + waitMs <= rateLimitBudgetMs) {
            rateLimitWaitedMs += waitMs;
            attempt -= 1; // espera de limite não consome tentativa
            console.warn(`[Groq Judge 429] Limite atingido. Aguardando ${waitMs / 1000}s (esperado ${Math.round(rateLimitWaitedMs / 60000)} de ${env.JUDGE_RATE_LIMIT_MAX_WAIT_MIN} min)...`);
          } else {
            console.warn(`[Groq Judge 429] Rate limit atingido. Aguardando ${waitSeconds + 1}s (tentativa ${attempt}/${maxRetries})...`);
          }
          await new Promise((resolve) => setTimeout(resolve, waitMs));
          continue;
        }

        const attemptLatencyMs = Date.now() - attemptStartedAt;
        const totalWallTimeMs = Date.now() - startedAt;

        if (!response.ok) {
          const errText = await response.text();
          console.error(`[Groq Judge Error ${response.status}]:`, errText);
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
        console.error(`[Groq Judge Exception tentativa ${attempt}]:`, err);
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

export const groqJudgeClient = new GroqJudgeClient();
