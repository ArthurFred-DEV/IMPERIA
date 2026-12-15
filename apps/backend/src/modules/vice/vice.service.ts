import type {
  ViceHintRequest,
  ViceHintResponse,
  ViceProposalRequest,
  ViceProposalResponse
} from "@imperia/shared";

import { groqClient } from "../../integrations/groq/groq.client.js";
import { createFallbackLaw } from "../../lib/fallback-data.js";

export class ViceService {
  async hint(input: ViceHintRequest): Promise<ViceHintResponse> {
    const prompt = [
      "Gere uma dica curta do vice-presidente em JSON para o jogo IMPERIA.",
      `Era: ${input.era}.`,
      `Lei: ${input.lawTitle}.`,
      `Personalidade: ${input.vice.personality}.`,
      "Campo obrigatorio: hint."
    ].join(" ");

    const generated = await groqClient.generateViceHint(prompt);

    return (
      generated ?? {
        hint: "Essa medida pode render ganhos imediatos, mas cuidado com a reacao dos grupos que perderem privilegios."
      }
    );
  }

  async proposal(input: ViceProposalRequest): Promise<ViceProposalResponse> {
    const prompt = [
      "Gere uma proposta de lei do vice-presidente em JSON para o jogo IMPERIA.",
      `Era: ${input.era}.`,
      `Contexto: ${input.worldSummary}.`,
      `Personalidade: ${input.vice.personality}.`,
      "Campo obrigatorio: proposal."
    ].join(" ");

    const generated = await groqClient.generateViceProposal(prompt);

    return generated ?? { proposal: createFallbackLaw(input.era) };
  }
}

export const viceService = new ViceService();
