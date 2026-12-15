import type {
  Era,
  EventResponse,
  LawResponse,
  OutcomeResponse,
  WorldResponse
} from "@imperia/shared";
import { DEFAULT_INDICATORS } from "@imperia/shared";

export const createLocalWorld = (era: Era): WorldResponse => ({
  id: `local-${era.toLowerCase()}`,
  seed: "local-seed",
  era,
  countryName: era === "MEDIEVAL" ? "Valdoria" : era === "MODERN" ? "Nova Aurora" : "Neon Vale",
  summary:
    era === "MEDIEVAL"
      ? "Um reino com fome controlada, nobres barulhentos e espaco para um governante forte."
      : era === "MODERN"
        ? "Uma republica em transicao, entre obras publicas, pressao social e necessidade de crescimento."
        : "Uma metropole controlada por tecnologia, corporacoes e infraestrutura fragil.",
  traits: ["Fallback local ativo", "Pronto para plug de arte", "Base de TCC"],
  goals: [
    "Evitar colapso social",
    "Fechar mandato com aprovacao alta",
    "Manter o tesouro funcional"
  ],
  indicators: { ...DEFAULT_INDICATORS }
});

export const createLocalLaw = (era: Era): LawResponse => ({
  id: `law-${era.toLowerCase()}`,
  era,
  title:
    era === "MEDIEVAL"
      ? "Lei dos Celeiros Reais"
      : era === "MODERN"
        ? "Programa de Infraestrutura Popular"
        : "Marco de Implantes Civicos",
  summary:
    era === "MEDIEVAL"
      ? "Reservar parte da colheita anual para enfrentar secas e invernos mais longos."
      : era === "MODERN"
        ? "Financiar obras e empregos com um pacote agressivo de investimento estatal."
        : "Regular implantes neurais de cidadania, acesso a servicos e votacao digital.",
  category: era === "CYBERPUNK" ? "Tecnologia" : "Governanca",
  tone: "SERIOUS",
  viceRiskHint: "Pode melhorar a estabilidade, mas gera custo politico em grupos afetados."
});

export const createLocalOutcome = (decision: "APPROVE" | "REJECT" | "NEGOTIATE"): OutcomeResponse => {
  if (decision === "APPROVE") {
    return {
      headline: "A medida entrou em vigor.",
      summary: "O governo ganhou folego, mas parte do caixa foi comprometida.",
      indicatorDelta: { popularSupport: 3, economy: -2, wellbeing: 2 }
    };
  }

  if (decision === "REJECT") {
    return {
      headline: "A proposta foi arquivada.",
      summary: "A crise imediata foi adiada, mas a base politica cobrou a recusa.",
      indicatorDelta: { stability: -2, economy: 1 }
    };
  }

  return {
    headline: "A proposta foi renegociada.",
    summary: "O texto ficou menos agressivo e o impacto se espalhou de forma mais equilibrada.",
      indicatorDelta: { popularSupport: 1, stability: 1 }
  };
};

export const createLocalEvent = (era: Era): EventResponse => ({
  id: `event-${era.toLowerCase()}`,
  era,
  title: era === "MEDIEVAL" ? "Rumores de praga no interior" : era === "MODERN" ? "Greve geral no porto" : "Blecaute em distrito industrial",
  summary:
    era === "MEDIEVAL"
      ? "Comerciantes chegam com relatos de doenca e queda nas feiras da fronteira."
      : era === "MODERN"
        ? "Sindicatos paralisaram a distribuicao e pressionam o governo por resposta rapida."
        : "A pane afetou implantes, transporte e gerou revolta instantanea nas redes.",
  category: era === "CYBERPUNK" ? "Infraestrutura" : "Crise"
});
