import { env } from "../../config/env.js";
import { groqJudgeClient } from "./groq-judge.client.js";
import { ollamaClient, type ModelGeneration } from "./ollama.client.js";

export interface JudgeGeneration extends ModelGeneration { provider: "groq" | "ollama"; model: string; }

/**
 * Juiz (LLM-as-a-Judge) com provedor próprio. Por padrão segue o provedor do narrador,
 * mas JUDGE_PROVIDER permite, por exemplo, narrador local pequeno + juiz local de outra família.
 */
export class JudgeClient {
  get provider() { return env.JUDGE_PROVIDER ?? env.AI_PROVIDER; }
  get model() { return this.provider === "GROQ" ? env.GROQ_JUDGE_MODEL : env.OLLAMA_JUDGE_MODEL; }

  async generate(system: string, user: string, schema: object): Promise<JudgeGeneration> {
    if (this.provider === "GROQ") {
      const response = await groqJudgeClient.generate(system, user);
      return { ...response, provider: "groq", model: this.model };
    }
    const response = await ollamaClient.generate(
      [{ role: "system", content: system }, { role: "user", content: user }],
      schema,
      0,
      true,
      { model: this.model, temperature: 0, numCtx: env.OLLAMA_JUDGE_NUM_CTX, numPredict: env.OLLAMA_JUDGE_NUM_PREDICT }
    );
    return { ...response, provider: "ollama", model: this.model };
  }
}

export const judgeClient = new JudgeClient();
