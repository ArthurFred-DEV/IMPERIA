import type {
  Era,
  EventResponse,
  LawResponse,
  OutcomeResponse,
  ViceProfile,
  WorldResponse
} from "@imperia/shared";
import { DEFAULT_INDICATORS } from "@imperia/shared";

const countryNames: Record<Era, string[]> = {
  MEDIEVAL: ["Valdoria", "Eldram", "Torrengard"],
  MODERN: ["Nova Aurora", "Porto Rubro", "Federalia"],
  CYBERPUNK: ["Neon Vale", "Distrito Sigma", "Helix Prime"]
};

const worldSummaries: Record<Era, string[]> = {
  MEDIEVAL: [
    "Seu reino vive entre colheitas instaveis, nobreza desconfiada e uma fe religiosa dominante.",
    "O territorio cresceu rapido demais e agora sofre com impostos mal distribuidos e fronteiras tensas."
  ],
  MODERN: [
    "O pais saiu de uma recessao recente e tenta equilibrar investimento social, industria e estabilidade politica.",
    "A capital concentra riqueza, mas o interior cobra infraestrutura, empregos e seguranca."
  ],
  CYBERPUNK: [
    "Megacorporacoes controlam parte da economia e a populacao debate ate onde a tecnologia pode decidir o futuro.",
    "A cidade-estado avancou em implantes neurais, mas a desigualdade e a dependencia energetica cresceram."
  ]
};

const lawsByEra: Record<Era, LawResponse[]> = {
  MEDIEVAL: [
    {
      id: "law-medieval-1",
      era: "MEDIEVAL",
      title: "Lei de Estocagem de Graos da Coroa",
      summary: "Criar armazens reais obrigatorios para reservar parte da producao agricola e enfrentar futuros invernos rigorosos.",
      category: "Agricultura",
      tone: "SERIOUS",
      viceRiskHint: "Pode irritar nobres que lucram com escassez."
    },
    {
      id: "law-medieval-2",
      era: "MEDIEVAL",
      title: "Lei do Dragao como Patrimonio Nacional",
      summary: "Declarar qualquer dragao avistado como propriedade do reino e instituir um ministerio para domestica-los.",
      category: "Fantasia Politica",
      tone: "BIZARRE",
      viceRiskHint: "Pode virar caos logistico se alguem levar isso a serio demais."
    }
  ],
  MODERN: [
    {
      id: "law-modern-1",
      era: "MODERN",
      title: "Plano Nacional de Reindustrializacao Verde",
      summary: "Criar incentivos fiscais para industrias de energia limpa e cadeias produtivas de alto valor agregado.",
      category: "Economia",
      tone: "SERIOUS",
      viceRiskHint: "Bom para desenvolvimento, mas caro no curto prazo."
    },
    {
      id: "law-modern-2",
      era: "MODERN",
      title: "Lei do Pijama Formal",
      summary: "Oficializar o pijama como traje social aceitavel nas reparticoes publicas para reduzir estresse coletivo.",
      category: "Cultura",
      tone: "BIZARRE",
      viceRiskHint: "Pode aumentar felicidade, mas a oposicao vai transformar em piada nacional."
    }
  ],
  CYBERPUNK: [
    {
      id: "law-cyber-1",
      era: "CYBERPUNK",
      title: "Marco Regulatorio de Implantes Civicos",
      summary: "Regular o uso de implantes neurais para votacao, acesso a servicos e autenticacao social.",
      category: "Tecnologia",
      tone: "SERIOUS",
      viceRiskHint: "Aumenta eficiencia, mas acende o debate sobre vigilancia."
    },
    {
      id: "law-cyber-2",
      era: "CYBERPUNK",
      title: "Licenca Obrigatoria para Sonhar",
      summary: "Registrar sonhos considerados produtivos e aplicar multa em padroes oniricos nao licenciados.",
      category: "Controle Social",
      tone: "BIZARRE",
      viceRiskHint: "Pode explodir nas redes como autoritarismo absurdo."
    }
  ]
};

const eventsByEra: Record<Era, EventResponse[]> = {
  MEDIEVAL: [
    {
      id: "event-medieval-1",
      era: "MEDIEVAL",
      title: "Seca prolongada nas provincias do sul",
      summary: "A escassez de agua ja pressiona colheitas e aumenta o preco do pao.",
      category: "Clima"
    }
  ],
  MODERN: [
    {
      id: "event-modern-1",
      era: "MODERN",
      title: "Grande montadora anuncia nova fabrica",
      summary: "A economia local reage com entusiasmo, mas o pacote de incentivos divide o congresso.",
      category: "Economia"
    }
  ],
  CYBERPUNK: [
    {
      id: "event-cyber-1",
      era: "CYBERPUNK",
      title: "Pane de energia em distrito de baixa renda",
      summary: "Cidadaos com implantes essenciais foram afetados e a pressao politica subiu em minutos.",
      category: "Infraestrutura"
    }
  ]
};

export const createFallbackWorld = (seed: string, era: Era): WorldResponse => ({
  id: `${era.toLowerCase()}-${seed}`,
  seed,
  era,
  countryName: countryNames[era][0],
  summary: worldSummaries[era][0],
  traits: ["Instabilidade controlada", "Alto potencial de replay", "Dependencia de decisoes politicas"],
  goals: [
    "Terminar o mandato sem colapso social",
    "Fechar o ciclo com aprovacao acima de 70",
    "Manter o tesouro fora do vermelho extremo"
  ],
  indicators: { ...DEFAULT_INDICATORS }
});

export const createFallbackLaw = (era: Era): LawResponse => lawsByEra[era][0];

export const createFallbackEvent = (era: Era): EventResponse => eventsByEra[era][0];

export const createFallbackOutcome = (decision: "APPROVE" | "REJECT" | "NEGOTIATE"): OutcomeResponse => {
  if (decision === "APPROVE") {
    return {
      headline: "A decisao foi aceita e o pais reagiu imediatamente.",
      summary: "Aprovacao sobe levemente, mas o caixa sofre pressao para sustentar a medida.",
      indicatorDelta: {
        popularSupport: 4,
        economy: -3,
        wellbeing: 2
      }
    };
  }

  if (decision === "REJECT") {
    return {
      headline: "A proposta foi barrada pelo gabinete.",
      summary: "Parte da base respira aliviada, mas grupos interessados passam a pressionar o governo.",
      indicatorDelta: {
        stability: -2,
        economy: 1,
        popularSupport: -1
      }
    };
  }

  return {
    headline: "A lei foi renegociada antes da decisao final.",
    summary: "O texto ficou mais moderado e o impacto foi distribuido entre grupos rivais.",
      indicatorDelta: {
        popularSupport: 2,
        stability: 1
    }
  };
};

export const createFallbackVice = (): ViceProfile => ({
  name: "Aureliano",
  personality: "LOYAL",
  mood: 68,
  helpsRemaining: 3,
  summary: "Leal, observador e util quando o risco politico nao esta claro."
});
