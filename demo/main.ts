import {
  AETHELGARD_SCENARIOS, type PlayerDecision, type Indicators
} from "@imperia/shared";
import {
  getActiveMilestoneIds, getDecreeForTurn, resolveDecision, resolveRunStatus
} from "../apps/backend/src/modules/game/rules.engine";
import { OfficeInterface } from "../apps/frontend/src/game/ui/OfficeInterface";
import "./demo.css";

const messages = {
  APPROVE: "A Coroa sancionou o texto integral. O conselho já começou a aplicar a medida.",
  NEGOTIATE: "O conselho chegou a um acordo. Apenas parte da proposta entrará em vigor.",
  REJECT: "A proposta foi arquivada. Os setores que contavam com a medida terão de rever seus planos."
};
const endings = {
  ACTIVE: "O próximo decreto já está sobre a mesa.",
  VICTORY: "Vitória! Você terminou os 15 turnos com todos os indicadores em 50 ou mais.",
  DEFEAT: "Fim de governo. Um dos indicadores caiu para 10 ou menos.",
  ENDED: "Mandato encerrado. Pelo menos um indicador ficou abaixo de 50."
};
const position = (vote: number) => vote === 0 ? "neutra" : vote > 0 ? "favorável" : "contra";
const indicatorNames: Record<keyof Indicators, string> = {
  economy: "Economia", wellbeing: "Bem-estar", stability: "Estabilidade", popularSupport: "Apoio popular"
};
const canvas = document.querySelector("canvas");
if (!canvas) throw new Error("O gabinete não foi encontrado.");
let turn = 0;
let indicators = { ...AETHELGARD_SCENARIOS.BASE.indicators };
const office = new OfficeInterface(canvas, {
  onModeChange: async () => restart(),
  onDecision: async (decision) => decide(decision)
});

function present() {
  const decree = getDecreeForTurn(turn + 1);
  office.renderRun({currentTurn: turn, activeMilestones: getActiveMilestoneIds(turn + 1)});
  office.renderIndicators(indicators);
  office.renderProposal({
    decreeId: decree.id, turnNumber: turn + 1, category: decree.category,
    proposal: {title: decree.title, description: decree.summary},
    briefing: {
      summary: "A decisão afeta os quatro indicadores do reino. Uma divergência entre as facções também pesa na estabilidade.",
      risk: decree.risk, guildPosition: "Guilda dos Mercadores — " + position(decree.guildPosition),
      assemblyPosition: "Assembleia — " + position(decree.assemblyPosition)
    }
  });
  office.setBusy(false, true);
}

function decide(decision: PlayerDecision) {
  if (resolveRunStatus(indicators, turn) !== "ACTIVE") return;
  const decree = getDecreeForTurn(turn + 1);
  const { next } = resolveDecision(indicators, decree, decision);
  const changes = (Object.keys(indicatorNames) as (keyof Indicators)[]).map(key => {
    const diff = next[key] - indicators[key];
    return `${indicatorNames[key]}    ${indicators[key]} → ${next[key]}  (${diff > 0 ? "+" : ""}${diff})`;
  });
  indicators = next;
  turn++;
  const status = resolveRunStatus(indicators, turn);
  office.renderResult({
    decision, turnNumber: turn,
    narrative: {headline: decree.title, narrative: [messages[decision], "", ...changes].join("\n")}
  });
  office.renderIndicators(indicators);
  if (status === "ACTIVE") {
    present();
  } else {
    office.finishRun();
    office.setBusy(false, false);
  }
  office.setStatus(endings[status]);
  office.showJournal();
}

function restart() {
  turn = 0;
  indicators = { ...AETHELGARD_SCENARIOS.BASE.indicators };
  office.reset("DEMO");
  present();
  office.setStatus("Demo sem IA · Clique no papel sobre a mesa para examinar o primeiro decreto.");
}

restart();
