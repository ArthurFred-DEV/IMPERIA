import Phaser from "phaser";
import type { PlayerDecision, RagMode } from "@imperia/shared";

import { apiClient } from "../services/apiClient";
import { gameStateStore } from "../../modules/game-state/store";
import { OfficeInterface } from "../ui/OfficeInterface";

export class OfficeScene extends Phaser.Scene {
  private ui?: OfficeInterface;
  private busy = false;
  private proposalReady = false;
  private ragMode: RagMode = "RAG";
  private sessionVersion = 0;
  private readonly availableModes: RagMode[] = ["RAG", "SHAM_RAG", "NO_RAG"];

  constructor() {
    super("office");
  }

  preload() {
    this.load.image("officeBackground", "/assets/gabinete.jpg");
  }

  async create() {
    this.add.image(640, 360, "officeBackground").setDisplaySize(1280, 720);
    this.ui = new OfficeInterface(this.game.canvas, {
      onDecision: (decision) => this.handleDecision(decision),
      onModeChange: async () => {
        if (this.busy) return;
        const next = (this.availableModes.indexOf(this.ragMode) + 1) % this.availableModes.length;
        this.ragMode = this.availableModes[next];
        await this.initialiseSession();
      }
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.sessionVersion += 1;
      this.ui?.destroy();
      this.ui = undefined;
    });
    await this.initialiseSession();
  }

  private async initialiseSession() {
    const version = ++this.sessionVersion;
    this.proposalReady = false;
    this.setBusy(true);
    this.ui?.reset(this.ragMode);
    this.ui?.setStatus("Preparando a primeira proposta do conselho...");
    try {
      // Seed aleatória: cada partida ao vivo gera textos diferentes. No benchmark a seed é fixa (reprodutibilidade).
      // No modo RAG o reparo fica ligado, então o jogo roda o G4 (RAG + auditor + reparo) do TCC.
      const seed = Math.floor(Math.random() * 2_000_000_000);
      const run = await apiClient.createRun({ scenarioId: "BASE", ragMode: this.ragMode, seed, repair: this.ragMode === "RAG" });
      if (version !== this.sessionVersion) return;
      gameStateStore.setRun(run);
      gameStateStore.currentProposal = undefined;
      gameStateStore.lastResult = undefined;
      this.ui?.renderRun(run);
      this.ui?.renderIndicators(run.indicators);
      const proposal = await apiClient.getProposal(run.id);
      if (version !== this.sessionVersion) return;
      gameStateStore.setProposal(proposal);
      this.proposalReady = true;
      this.ui?.renderProposal(proposal);
      this.watchProposalRefinement(run.id, proposal.turnNumber, proposal.proposal.description);
      this.ui?.setStatus("Há um decreto à sua espera. Clique no papel sobre a mesa para ler.");
    } catch (error) {
      if (version === this.sessionVersion) this.showApiError("iniciar a partida", error);
    } finally {
      if (version === this.sessionVersion) this.setBusy(false);
    }
  }

  private async handleDecision(decision: PlayerDecision) {
    const run = gameStateStore.run;
    if (this.busy || !this.proposalReady || !run || run.status !== "ACTIVE" || !gameStateStore.currentProposal) return;

    const version = this.sessionVersion;
    this.setBusy(true);
    this.ui?.setStatus("O conselho está registrando sua decisão...");
    let decisionSubmitted = false;
    try {
      const result = await apiClient.submitDecision(run.id, { decision });
      if (version !== this.sessionVersion) return;
      decisionSubmitted = true;
      this.proposalReady = false;
      gameStateStore.setResult(result);
      this.ui?.renderRun(result.snapshot);
      this.ui?.renderIndicators(result.indicators);
      this.ui?.renderResult(result);
      this.ui?.showJournal();
      if (result.snapshot.status === "ACTIVE") {
        const proposal = await apiClient.getProposal(result.snapshot.id);
        if (version !== this.sessionVersion) return;
        gameStateStore.setProposal(proposal);
        this.proposalReady = true;
        this.ui?.renderProposal(proposal);
        this.watchProposalRefinement(result.snapshot.id, proposal.turnNumber, proposal.proposal.description);
        this.ui?.setStatus("Decisão registrada. O próximo decreto está sobre a mesa.");
      } else {
        this.ui?.setStatus(result.snapshot.status === "VICTORY" ? "Seu governo resistiu. Vitória!" : "Esta partida chegou ao fim.");
        this.ui?.finishRun();
      }
    } catch (error) {
      if (version !== this.sessionVersion) return;
      // Do not resubmit an accepted decision if loading the next decree fails.
      this.showApiError(decisionSubmitted ? "carregar o próximo decreto" : "registrar a decisão", error);
    } finally {
      if (version === this.sessionVersion) this.setBusy(false);
    }
  }

  private setBusy(value: boolean) {
    this.busy = value;
    this.ui?.setBusy(value, this.proposalReady);
  }

  private showApiError(action: string, error: unknown) {
    console.error(`Não foi possível ${action}.`, error);
    this.ui?.setStatus(`Não foi possível ${action}. Verifique o backend e recarregue a página.`);
  }

  private watchProposalRefinement(runId: string, turnNumber: number, description: string, attempt = 1) {
    const version = this.sessionVersion;
    this.time.delayedCall(5_000, async () => {
      if (version !== this.sessionVersion || gameStateStore.run?.id !== runId || gameStateStore.currentProposal?.turnNumber !== turnNumber) return;
      try {
        const refined = await apiClient.getProposal(runId);
        if (version !== this.sessionVersion || gameStateStore.run?.id !== runId || gameStateStore.currentProposal?.turnNumber !== turnNumber || refined.turnNumber !== turnNumber) return;
        if (refined.proposal.description !== description) {
          gameStateStore.setProposal(refined);
          this.ui?.renderProposal(refined);
          return;
        }
      } catch {
        // Keep the current decree readable if refinement is unavailable.
      }
      if (attempt < 6) this.watchProposalRefinement(runId, turnNumber, description, attempt + 1);
    });
  }
}
