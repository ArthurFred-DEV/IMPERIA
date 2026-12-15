import { env } from "../../config/env.js";

export interface ModelGeneration {
  raw: string | null;
  latencyMs: number;
  wallTimeMs?: number;
  inputTokens?: number;
  outputTokens?: number;
}

export interface OllamaOptions {
  model?: string;
  temperature?: number;
  numCtx?: number;
  numPredict?: number;
}

export class OllamaClient {
  get model() { return env.OLLAMA_MODEL; }

  async generate(messages: Array<{ role: "system" | "user"; content: string }>, schema: object | "json" | null, seed: number, repair = false, options: OllamaOptions = {}): Promise<ModelGeneration> {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), env.OLLAMA_REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(`${env.OLLAMA_BASE_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: options.model ?? env.OLLAMA_MODEL,
          stream: false,
          ...(schema ? { format: schema } : {}),
          messages,
          // Mantém o modelo carregado entre turnos do benchmark (evita recarregar da VRAM/disco).
          keep_alive: "30m",
          options: {
            temperature: options.temperature ?? (repair ? 0 : 0.6),
            num_ctx: options.numCtx ?? env.OLLAMA_NUM_CTX,
            num_predict: options.numPredict ?? env.OLLAMA_NUM_PREDICT,
            seed
          }
        }),
        signal: controller.signal
      });
      const totalWall = Date.now() - startedAt;
      if (!response.ok) {
        console.error(`[Ollama ${response.status}] ${(await response.text()).slice(0, 200)}`);
        return { raw: null, latencyMs: totalWall, wallTimeMs: totalWall };
      }
      const payload = (await response.json()) as { message?: { content?: string }; prompt_eval_count?: number; eval_count?: number };
      return { raw: payload.message?.content ?? null, latencyMs: totalWall, wallTimeMs: totalWall, inputTokens: payload.prompt_eval_count, outputTokens: payload.eval_count };
    } catch (error) {
      console.error("[Ollama exception]", (error as Error).message);
      const totalWall = Date.now() - startedAt;
      return { raw: null, latencyMs: totalWall, wallTimeMs: totalWall };
    } finally {
      clearTimeout(timeout);
    }
  }

  async embed(text: string): Promise<number[] | null> {
    if (!env.OLLAMA_EMBEDDINGS_ENABLED) return null;
    try {
      const response = await fetch(`${env.OLLAMA_BASE_URL}/api/embed`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: env.OLLAMA_EMBEDDING_MODEL, input: text, keep_alive: "30m", ...(env.OLLAMA_EMBEDDINGS_ON_CPU ? { options: { num_gpu: 0 } } : {}) }) });
      if (!response.ok) return null;
      const payload = (await response.json()) as { embeddings?: number[][] };
      const vector = payload.embeddings?.[0];
      return vector?.length === 1024 && vector.every(Number.isFinite) ? vector : null;
    } catch { return null; }
  }
}

export const ollamaClient = new OllamaClient();
