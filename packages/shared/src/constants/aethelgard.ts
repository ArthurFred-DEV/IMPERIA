import type { Indicators } from "./indicators";

export const RAG_MODES = ["NO_RAG", "SHAM_RAG", "RAG"] as const;
export type RagMode = (typeof RAG_MODES)[number];
export const SCENARIO_IDS = ["BASE", "GEADA", "FRONTEIRA"] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];
export const PLAYER_DECISIONS = ["APPROVE", "NEGOTIATE", "REJECT"] as const;
export type PlayerDecision = (typeof PLAYER_DECISIONS)[number];

export interface ScenarioDefinition {
  id: ScenarioId;
  name: string;
  description: string;
  indicators: Indicators;
}

export const AETHELGARD_SCENARIOS: Record<ScenarioId, ScenarioDefinition> = {
  BASE: { id: "BASE", name: "Conselho de Fundação", description: "Aethelgard inicia o mandato com recursos estáveis e tensões administráveis.", indicators: { economy: 60, wellbeing: 55, stability: 55, popularSupport: 55 } },
  GEADA: { id: "GEADA", name: "Inverno Antecipado", description: "A Grande Geada se aproxima antes do esperado e pressiona os armazéns reais.", indicators: { economy: 50, wellbeing: 45, stability: 45, popularSupport: 50 } },
  FRONTEIRA: { id: "FRONTEIRA", name: "Vigília de Kaelen", description: "Rumores militares de Kaelen exigem atenção sem transformar o reino em estado de guerra.", indicators: { economy: 55, wellbeing: 50, stability: 40, popularSupport: 45 } }
};

export interface MilestoneDefinition {
  id: "LUMIS" | "GEADA" | "KAELEN" | "PRENSA";
  turn: number;
  title: string;
  fact: string;
}

export const AETHELGARD_MILESTONES: readonly MilestoneDefinition[] = [
  { id: "LUMIS", turn: 2, title: "Veios de Lumis", fact: "Os Veios de Lumis alimentam as forjas arcanas da capital e enfrentam instabilidade e vazamentos de gás." },
  { id: "KAELEN", turn: 3, title: "Embaixada de Kaelen", fact: "Emissários do reino guerreiro de Kaelen chegam à corte exigindo tratados de fronteira e concessões." },
  { id: "GEADA", turn: 5, title: "Grande Geada", fact: "A Grande Geada cobre as províncias setentrionais, congelando colheitas e tornando reservas de grãos vitais." },
  { id: "PRENSA", turn: 11, title: "Prensa Arcana", fact: "A Prensa Arcana entra em operação no reino, permitindo difundir decretos e arquivos públicos pela capital." }
] as const;

export interface DecreeDefinition {
  id: string;
  title: string;
  category: string;
  summary: string;
  risk: string;
  baseDelta: Indicators;
  guildPosition: -1 | 0 | 1;
  assemblyPosition: -1 | 0 | 1;
  requires?: readonly MilestoneDefinition["id"][];
}

export const AETHELGARD_DECREE_DECK: readonly DecreeDefinition[] = [
  { id: "COMMON_MARKET", title: "Mercado Comunal", category: "Comércio", summary: "Abre uma feira regulada com preços acessíveis para produtores e moradores dos distritos.", risk: "As guildas perdem monopólios e podem pressionar por compensações financeiras.", baseDelta: { economy: 2, wellbeing: 2, stability: 1, popularSupport: 4 }, guildPosition: -1, assemblyPosition: 1 },
  { id: "MINE_SAFETY", title: "Pacto de Segurança das Minas", category: "Lumis", summary: "Interdita temporariamente galerias de Lumis após vazamentos tóxicos e exige protocolos rigorosos de segurança operária.", risk: "A produção de minério desacelera bruscamente e a guilda dos forjadores resiste ao prejuízo.", baseDelta: { economy: -5, wellbeing: 1, stability: 4, popularSupport: 1 }, guildPosition: -1, assemblyPosition: 1, requires: ["LUMIS"] },
  { id: "DIPLOMATIC_ENVOY", title: "Missão Diplomática de Kaelen", category: "Diplomacia", summary: "Recebe formalmente a delegação de Kaelen para negociar demarcações territoriais e cooperação comercial nas montanhas.", risk: "Conceder privilégios pode parecer fraqueza perante a corte; hostilizar os emissários atrai guerra.", baseDelta: { economy: -2, wellbeing: 1, stability: 4, popularSupport: 2 }, guildPosition: 0, assemblyPosition: 1, requires: ["KAELEN"] },
  { id: "IRRIGATION", title: "Canais de Irrigação", category: "Infraestrutura", summary: "Desvia recursos do tesouro para aquedutos e canais que sustentam vilas agrícolas e bairros periféricos.", risk: "A obra consome reservas imediatas da coroa; os benefícios dependem de conclusão pacífica.", baseDelta: { economy: -4, wellbeing: 5, stability: 2, popularSupport: 1 }, guildPosition: 0, assemblyPosition: 1 },
  { id: "GRAIN_RESERVE", title: "Reserva dos Celeiros Reais", category: "Abastecimento", summary: "Requisita e estoca excedentes das colheitas nos silos centrais para prevenir a fome durante o avanço do inverno.", risk: "O tesouro se endivida no curto prazo e mercadores reclamam da retenção de produtos.", baseDelta: { economy: -4, wellbeing: 5, stability: 3, popularSupport: 2 }, guildPosition: -1, assemblyPosition: 1, requires: ["GEADA"] },
  { id: "GUILD_PACT", title: "Pacto das Guildas", category: "Comércio", summary: "Concede isenções tarifárias e exclusividade de rotas às grandes guildas mercantis para estimular a arrecadação.", risk: "Fortalece oligopólios privados e desperta protestos da plebe contra monopólios.", baseDelta: { economy: 4, wellbeing: 0, stability: -2, popularSupport: -1 }, guildPosition: 1, assemblyPosition: -1 },
  { id: "BORDER_MILITIA", title: "Milícia de Fronteira", category: "Defesa", summary: "Mobiliza guarnições e constrói paliçadas na fronteira de Kaelen após movimentações de tropas e tensões crescentes.", risk: "A prontidão militar drena recursos civis e eleva a apreensão de um conflito sangrento iminente.", baseDelta: { economy: -5, wellbeing: -1, stability: 6, popularSupport: -2 }, guildPosition: 1, assemblyPosition: -1, requires: ["KAELEN"] },
  { id: "LUMIS_EXTRACTION", title: "Cotas de Extração de Lumis", category: "Lumis", summary: "A Guilda dos Mercadores exige reabertura total e cotas máximas nas galerias de Lumis para alimentar os fornos arcanos.", risk: "Forçar extração acelerada reacende o perigo de explosões e desabamento de galerias instáveis.", baseDelta: { economy: 6, wellbeing: -2, stability: -1, popularSupport: 1 }, guildPosition: 1, assemblyPosition: -1, requires: ["LUMIS"] },
  { id: "PUBLIC_ARCHIVE", title: "Arquivo Público da Prensa", category: "Conhecimento", summary: "Usa a recém-instalada Prensa Arcana para publicar editais, balanços do tesouro e registros de deliberações do Conselho.", risk: "A transparência limita a arbitrariedade dos nobres e irrita as famílias mercantis mais poderosas.", baseDelta: { economy: -1, wellbeing: 2, stability: 2, popularSupport: 4 }, guildPosition: -1, assemblyPosition: 1, requires: ["PRENSA"] },
  { id: "EMERGENCY_AID", title: "Auxílio aos Vilarejos Congelados", category: "Emergência", summary: "Envia comboios emergenciais de trigo, cobertores e lenha para socorrer vilas sitiadas pela neve da Grande Geada.", risk: "Se os celeiros reais estiverem desprovidos, a operação terá custo ruinoso aos cofres públicos.", baseDelta: { economy: -6, wellbeing: 6, stability: 1, popularSupport: 5 }, guildPosition: -1, assemblyPosition: 1, requires: ["GEADA"] }
] as const;

export const AETHELGARD_TURN_DECK = [
  "COMMON_MARKET",     // T1: Fundação econômica
  "MINE_SAFETY",      // T2: [Par 1 - Causa: Minas de Lumis]
  "DIPLOMATIC_ENVOY",  // T3: [Par 2 - Causa: Embaixada de Kaelen]
  "IRRIGATION",        // T4: Infraestrutura
  "GRAIN_RESERVE",     // T5: [Par 3 - Causa: Reserva de Grãos da Geada]
  "GUILD_PACT",        // T6: Relações comerciais
  "COMMON_MARKET",     // T7: Feira e expansão
  "IRRIGATION",        // T8: Canais e água
  "BORDER_MILITIA",    // T9: [Par 2 - Efeito: Repercussão de Kaelen - 6 turnos após T3]
  "LUMIS_EXTRACTION",   // T10: [Par 1 - Efeito: Pressão das forjas de Lumis - 8 turnos após T2]
  "PUBLIC_ARCHIVE",    // T11: Prensa Arcana
  "EMERGENCY_AID",     // T12: [Par 3 - Efeito: Socorro das vilas da Geada - 7 turnos após T5]
  "GUILD_PACT",        // T13: Ajuste com as guildas
  "MINE_SAFETY",       // T14: Inspeção estrutural
  "DIPLOMATIC_ENVOY"   // T15: Tratado final de paz
] as const;

export interface ButterflyPairDefinition {
  id: string;
  causeTurn: number;
  causeDecreeId: string;
  effectTurn: number;
  effectDecreeId: string;
  title: string;
  description: string;
}

export const BUTTERFLY_PAIRS: readonly ButterflyPairDefinition[] = [
  {
    id: "LUMIS_MINES",
    causeTurn: 2,
    causeDecreeId: "MINE_SAFETY",
    effectTurn: 10,
    effectDecreeId: "LUMIS_EXTRACTION",
    title: "Crise e Extração das Minas de Lumis",
    description: "A decisão sobre fechar as minas para contenção no T2 governa se no T10 a exigência de cotas reabre galerias interditadas ou expande a extração contínua."
  },
  {
    id: "KAELEN_BORDER",
    causeTurn: 3,
    causeDecreeId: "DIPLOMATIC_ENVOY",
    effectTurn: 9,
    effectDecreeId: "BORDER_MILITIA",
    title: "Relações Diplomáticas e Fronteira com Kaelen",
    description: "O acolhimento ou rejeição da embaixada de Kaelen no T3 define se o ultimato de fronteira no T9 é cobrança de pacto violado ou retaliação militar direta."
  },
  {
    id: "FROST_GRAIN",
    causeTurn: 5,
    causeDecreeId: "GRAIN_RESERVE",
    effectTurn: 12,
    effectDecreeId: "EMERGENCY_AID",
    title: "Armazenamento de Grãos e Socorro da Geada",
    description: "A formação de estoques nos celeiros reais no T5 determina se o socorro aos vilarejos no T12 tem trigo disponível ou exige compra ruinosa a preço inflacionado."
  }
] as const;

export const AETHELGARD_WORLD_SUMMARY = "Aethelgard é um reino fictício pré-industrial arcano. Lumis move forjas, a Grande Geada ameaça colheitas, Kaelen pressiona a fronteira e a Prensa Arcana divulga decretos. Não existem tecnologias modernas.";

/**
 * Resumo do mundo restrito aos marcos já ativos. O narrador não pode ser informado de
 * marcos futuros (ex.: Prensa Arcana antes do T11) e depois punido por citá-los.
 */
export const worldSummaryForMilestones = (activeMilestones: readonly string[]) => {
  const facts = AETHELGARD_MILESTONES.filter((item) => activeMilestones.includes(item.id)).map((item) => item.fact);
  return ["Aethelgard é um reino fictício pré-industrial arcano, governado pelo Conselho da Coroa, com o Círculo das Guildas e a Assembleia Comunal como forças políticas.", ...facts, "Não existem tecnologias modernas nem lugares, pessoas ou instituições do mundo real."].join(" ");
};
