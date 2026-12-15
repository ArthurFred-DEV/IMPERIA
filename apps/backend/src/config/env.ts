import { z } from "zod";

const booleanFromString = (defaultValue = false) =>
  z.preprocess(
    (val) => {
      if (typeof val === "string") return ["true", "1", "yes"].includes(val.trim().toLowerCase());
      if (typeof val === "boolean") return val;
      return defaultValue;
    },
    z.boolean()
  );

const envSchema = z.object({
  API_PORT: z.coerce.number().default(3000),
  FRONTEND_ORIGIN: z.string().default("http://localhost:5173"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  LOG_LEVEL: z.string().default("info"),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default("openai/gpt-oss-20b"),
  GROQ_JUDGE_MODEL: z.string().default("openai/gpt-oss-20b"),
  AI_PROVIDER: z.enum(["GROQ", "OLLAMA"]).default("GROQ"),
  OLLAMA_FALLBACK_ENABLED: booleanFromString(false),
  OLLAMA_EMBEDDINGS_ENABLED: booleanFromString(false),
  OLLAMA_BASE_URL: z.string().url().default("http://localhost:11434"),
  OLLAMA_MODEL: z.string().default("llama3.2:3b"),
  OLLAMA_EMBEDDING_MODEL: z.string().default("bge-m3:latest"),
  OLLAMA_NUM_CTX: z.coerce.number().int().positive().default(4096),
  OLLAMA_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(180_000),
  // 120 tokens truncava o JSON do desfecho (4 campos de 1 a 4 frases) e forçava fallback.
  OLLAMA_NUM_PREDICT: z.coerce.number().int().positive().default(700),
  // Modelo "grande" do grupo de comparação de escala (G5). Local: llama3.1:8b; Groq: openai/gpt-oss-120b.
  LARGE_MODEL: z.string().optional(),
  // Juiz: provedor e modelo independentes do narrador (evita viés de autoavaliação).
  JUDGE_PROVIDER: z.enum(["GROQ", "OLLAMA"]).optional(),
  OLLAMA_JUDGE_MODEL: z.string().default("qwen2.5:7b"),
  // 4096 cabe o prompt do juiz no T15 (~2,3k tokens) + resposta; 8192 não deixava narrador e juiz juntos na GPU de 8 GB.
  OLLAMA_JUDGE_NUM_CTX: z.coerce.number().int().positive().default(4096),
  // Embeddings (bge-m3) na CPU: textos curtos, e libera ~1,2 GB de VRAM para narrador + juiz.
  OLLAMA_EMBEDDINGS_ON_CPU: booleanFromString(true),
  // Minutos que o juiz da Groq pode esperar por limite (429) antes de desistir. 0 = comportamento do jogo ao vivo.
  JUDGE_RATE_LIMIT_MAX_WAIT_MIN: z.coerce.number().min(0).default(0),
  OLLAMA_JUDGE_NUM_PREDICT: z.coerce.number().int().positive().default(900),
  // Reparo guiado pelo juiz: regenera o desfecho uma vez quando a auditoria sinaliza.
  REPAIR_THRESHOLD: z.coerce.number().min(0).max(100).default(20),
  // Sonda de memória: pergunta ao narrador, a cada turno, o que foi decidido num turno passado.
  MEMORY_PROBE_ENABLED: booleanFromString(true)
});

export const env = envSchema.parse(process.env);
