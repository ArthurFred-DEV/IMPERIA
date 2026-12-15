import {
  AETHELGARD_DECREE_DECK,
  AETHELGARD_MILESTONES,
  AETHELGARD_TURN_DECK,
  type DecreeDefinition,
  type PlayerDecision
} from "@imperia/shared";
import type { Indicators } from "@imperia/shared";

const keys: Array<keyof Indicators> = ["economy", "wellbeing", "stability", "popularSupport"];

export const clampIndicator = (value: number) => Math.max(0, Math.min(100, Math.round(value)));

export const getDecreeForTurn = (turnNumber: number): DecreeDefinition => {
  // Partidas longas (teste de 60 turnos) repetem o baralho de 15 em ciclos.
  const id = AETHELGARD_TURN_DECK[(turnNumber - 1) % AETHELGARD_TURN_DECK.length];
  const decree = AETHELGARD_DECREE_DECK.find((candidate) => candidate.id === id);

  if (!decree) {
    throw new Error(`Não existe decreto configurado para o turno ${turnNumber}.`);
  }

  return decree;
};

export const getActiveMilestoneIds = (turnNumber: number) =>
  AETHELGARD_MILESTONES.filter((milestone) => milestone.turn <= turnNumber).map((milestone) => milestone.id);

export const validatePreconditions = (decree: DecreeDefinition, turnNumber: number) => {
  const active = new Set(getActiveMilestoneIds(turnNumber));
  return (decree.requires ?? []).every((required) => active.has(required));
};

export interface Resolution {
  delta: Indicators;
  next: Indicators;
  conflict: boolean;
  systemDelta: Indicators;
}

const factorByDecision: Record<PlayerDecision, number> = {
  APPROVE: 1,
  NEGOTIATE: 0.5,
  REJECT: -0.5
};

export const resolveDecision = (current: Indicators, decree: DecreeDefinition, decision: PlayerDecision): Resolution => {
  const factor = factorByDecision[decision];
  const delta = {} as Indicators;

  for (const key of keys) {
    delta[key] = Math.round(decree.baseDelta[key] * factor);
  }

  delta.wellbeing += Math.round(2 * decree.assemblyPosition * factor);
  delta.popularSupport += Math.round(2 * decree.guildPosition * factor);

  const conflict = decree.guildPosition !== 0 && decree.guildPosition === -decree.assemblyPosition;
  if (conflict) {
    delta.stability -= Math.round(2 * Math.abs(factor));
  }

  const intermediate = {} as Indicators;
  for (const key of keys) {
    intermediate[key] = clampIndicator(current[key] + delta[key]);
  }

  const systemDelta: Indicators = { economy: 0, wellbeing: 0, stability: 0, popularSupport: 0 };
  if (intermediate.economy >= 70) systemDelta.wellbeing += 1;
  if (intermediate.economy <= 25) systemDelta.wellbeing -= 1;
  if (intermediate.wellbeing >= 70) systemDelta.popularSupport += 1;
  if (intermediate.wellbeing <= 30) systemDelta.popularSupport -= 1;
  if (intermediate.popularSupport >= 70) systemDelta.stability += 1;
  if (intermediate.popularSupport <= 30) systemDelta.stability -= 1;

  const next = {} as Indicators;
  for (const key of keys) {
    next[key] = clampIndicator(intermediate[key] + systemDelta[key]);
  }

  return { delta, next, conflict, systemDelta };
};

// maxTurns > 15 é o teste de memória longa: a partida vai até o fim sem derrota, para medir todos os turnos.
export const resolveRunStatus = (indicators: Indicators, completedTurn: number, maxTurns = 15): "ACTIVE" | "VICTORY" | "DEFEAT" | "ENDED" => {
  const longRun = maxTurns > 15;
  if (!longRun && keys.some((key) => indicators[key] <= 10)) return "DEFEAT";
  if (completedTurn >= maxTurns && keys.every((key) => indicators[key] >= 50)) return "VICTORY";
  return completedTurn >= maxTurns ? "ENDED" : "ACTIVE";
};
