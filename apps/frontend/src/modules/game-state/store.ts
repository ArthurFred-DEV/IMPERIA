import type { Indicators, RunSnapshot, TurnProposalResponse, TurnResultResponse } from "@imperia/shared";

class GameStateStore {
  run?: RunSnapshot;
  currentProposal?: TurnProposalResponse;
  lastResult?: TurnResultResponse;
  indicators?: Indicators;

  setRun(run: RunSnapshot) {
    this.run = run;
    this.indicators = { ...run.indicators };
  }

  setProposal(proposal: TurnProposalResponse) {
    this.currentProposal = proposal;
  }

  setResult(result: TurnResultResponse) {
    this.lastResult = result;
    this.run = result.snapshot;
    this.indicators = { ...result.indicators };
    this.currentProposal = undefined;
  }
}

export const gameStateStore = new GameStateStore();
