import type { Indicators, PlayerDecision, RagMode, RunSnapshot, TurnProposalResponse, TurnResultResponse } from "@imperia/shared";
import "./office.css";

interface OfficeActions {
  onDecision: (decision: PlayerDecision) => Promise<void>;
  onModeChange: () => Promise<void>;
}

const DECISION_LABELS: Record<PlayerDecision, string> = {
  APPROVE: "Aprovado", NEGOTIATE: "Negociado", REJECT: "Rejeitado"
};

const LAW_PAPERS = ["/assets/papel1.png", "/assets/papel2.png", "/assets/papel3.png"];

/** HTML controls stay aligned with Phaser's fitted canvas, including its letterboxing. */
export class OfficeInterface {
  private readonly root = document.createElement("section");
  private readonly resizeObserver: ResizeObserver;
  private readonly lawDialog: HTMLDialogElement;
  private readonly journalDialog: HTMLDialogElement;
  private readonly decisionButtons: HTMLButtonElement[];
  private readonly modeButton: HTMLButtonElement;
  private readonly paperButton: HTMLButtonElement;
  private readonly journalButton: HTMLButtonElement;
  private decreeId = "";
  private lastPaper?: string;

  constructor(canvas: HTMLCanvasElement, actions: OfficeActions) {
    this.root.className = "office-interface";
    this.root.setAttribute("aria-label", "Gabinete do Governante");
    // Only static markup belongs here; all API text is assigned with textContent.
    this.root.innerHTML = `
      <header class="office-heading">
        <p class="office-eyebrow">IMPERIA · AETHELGARD</p>
        <h1>Gabinete do Governante</h1>
        <p data-field="turn">Preparando seu governo...</p>
        <dl class="office-indicators">
          <div><dt>Economia</dt><dd data-field="economy">—</dd></div>
          <div><dt>Bem-estar</dt><dd data-field="wellbeing">—</dd></div>
          <div><dt>Estabilidade</dt><dd data-field="stability">—</dd></div>
          <div><dt>Apoio popular</dt><dd data-field="popularSupport">—</dd></div>
        </dl>
      </header>
      <button type="button" class="office-mode" data-action="mode" title="Alternar modo e iniciar uma nova partida">Memória ativa · RAG</button>
      <button type="button" class="office-paper" aria-label="Examinar decreto sobre a mesa" aria-haspopup="dialog" data-action="paper"></button>
      <span class="office-paper-hint" aria-hidden="true">Examinar decreto</span>
      <footer class="office-footer">
        <p data-field="status" role="status">Preparando o gabinete...</p>
        <button type="button" data-action="journal" aria-haspopup="dialog" disabled>Jornal do reino</button>
      </footer>
      <dialog class="office-dialog" data-dialog="law" aria-labelledby="office-law-title">
        <article class="office-parchment">
          <header class="office-document-header">
            <p class="office-eyebrow" data-field="category">CONSELHO DA COROA</p>
            <button type="button" class="office-close" data-close aria-label="Fechar decreto">✕</button>
            <h2 id="office-law-title" data-field="lawTitle">Preparando decreto</h2>
            <p class="office-document-meta" data-field="lawTurn">Um assunto aguarda sua decisão.</p>
          </header>
          <div class="office-document-body" tabindex="0" aria-label="Texto do decreto">
            <p class="office-law-description" data-field="description">Aguarde enquanto o conselho prepara a proposta.</p>
            <section class="office-briefing" aria-label="Conselho da Coroa">
              <h3>Parecer do conselho</h3><p data-field="summary"></p>
              <p><strong>Risco: </strong><span data-field="risk">—</span></p>
              <p data-field="positions"></p>
            </section>
            <details class="office-guidance"><summary>Como decidir?</summary>
              <p><strong>Aprovar:</strong> executa a medida por completo e assume suas consequências.</p>
              <p><strong>Negociar:</strong> mantém a direção do decreto, buscando reduzir atritos e custos.</p>
              <p><strong>Rejeitar:</strong> evita a medida, abrindo mão dos benefícios que ela promete.</p>
            </details>
          </div>
          <footer class="office-document-footer">
            <p data-field="lawStatus" role="status">Preparando a proposta...</p>
            <div class="office-decisions" aria-label="Responder à lei">
              <button type="button" data-decision="APPROVE" disabled>Aprovar</button>
              <button type="button" data-decision="NEGOTIATE" disabled>Negociar</button>
              <button type="button" data-decision="REJECT" disabled>Rejeitar</button>
            </div>
          </footer>
        </article>
      </dialog>
      <dialog class="office-dialog" data-dialog="journal" aria-labelledby="office-journal-title">
        <article class="office-parchment">
          <header class="office-document-header">
            <p class="office-eyebrow">JORNAL DO REINO</p>
            <button type="button" class="office-close" data-close aria-label="Fechar jornal">✕</button>
            <h2 id="office-journal-title" data-field="headline">Os rumos de Aethelgard</h2>
            <p class="office-document-meta" data-field="decision"></p>
          </header>
          <div class="office-document-body" tabindex="0" aria-label="Consequências da decisão">
            <p class="office-law-description" data-field="narrative"></p>
            <details class="office-guidance"><summary>Auditoria da narrativa</summary>
              <p data-field="audit"></p>
              <meter data-field="auditMeter" min="0" max="100" low="20" high="50" optimum="0" value="0" aria-label="Índice de alucinação"></meter>
              <p data-field="butterfly"></p><p data-field="telemetry"></p>
            </details>
          </div>
          <footer class="office-document-footer">
            <p data-field="journalStatus" role="status"></p>
            <button type="button" class="office-return" data-close>Voltar ao gabinete</button>
          </footer>
        </article>
      </dialog>`;

    const host = canvas.parentElement;
    if (!host) throw new Error("Contêiner do gabinete não encontrado.");
    host.append(this.root);
    this.lawDialog = this.element<HTMLDialogElement>('[data-dialog="law"]');
    this.journalDialog = this.element<HTMLDialogElement>('[data-dialog="journal"]');
    this.modeButton = this.element<HTMLButtonElement>('[data-action="mode"]');
    this.paperButton = this.element<HTMLButtonElement>('[data-action="paper"]');
    this.journalButton = this.element<HTMLButtonElement>('[data-action="journal"]');
    this.decisionButtons = Array.from(this.root.querySelectorAll<HTMLButtonElement>("[data-decision]"));

    // Warm the browser cache so changing the paper does not flash an empty background.
    for (const source of LAW_PAPERS) {
      const image = new Image();
      image.src = source;
    }

    this.element(".office-paper-hint").addEventListener("click", () => this.paperButton.click());
    this.paperButton.addEventListener("click", () => {
      const choices = LAW_PAPERS.filter((source) => source !== this.lastPaper);
      const paper = choices[Math.floor(Math.random() * choices.length)];
      this.lastPaper = paper;
      this.lawDialog.style.setProperty("--law-paper-image", `url("${paper}")`);
      if (this.decisionButtons.some((button) => !button.disabled)) {
        this.text("lawStatus", "Leia o decreto e escolha como responder ao conselho.");
      }
      this.lawDialog.showModal();
    });
    this.journalButton.addEventListener("click", () => this.journalDialog.showModal());
    this.modeButton.addEventListener("click", () => { void actions.onModeChange(); });
    for (const button of this.decisionButtons) {
      button.addEventListener("click", () => { void actions.onDecision(button.dataset.decision as PlayerDecision); });
    }
    for (const dialog of [this.lawDialog, this.journalDialog]) {
      dialog.querySelectorAll<HTMLButtonElement>("[data-close]").forEach((button) => {
        button.addEventListener("click", () => dialog.close());
      });
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
      });
      dialog.addEventListener("close", () => this.paperButton.focus({ preventScroll: true }));
    }

    const align = () => {
      const bounds = canvas.getBoundingClientRect();
      const parentBounds = host.getBoundingClientRect();
      Object.assign(this.root.style, {
        left: `${bounds.left - parentBounds.left}px`, top: `${bounds.top - parentBounds.top}px`,
        width: `${bounds.width}px`, height: `${bounds.height}px`
      });
    };
    this.resizeObserver = new ResizeObserver(align);
    this.resizeObserver.observe(canvas);
    this.resizeObserver.observe(host);
    align();
  }

  private element<T extends HTMLElement>(selector: string): T {
    const element = this.root.querySelector<T>(selector);
    if (!element) throw new Error(`Elemento do gabinete não encontrado: ${selector}`);
    return element;
  }

  private text(field: string, value: string) {
    this.element(`[data-field="${field}"]`).textContent = value;
  }

  reset(mode: RagMode | "DEMO") {
    this.decreeId = "";
    this.lawDialog.close();
    this.journalDialog.close();
    this.journalButton.disabled = true;
    this.paperButton.disabled = false;
    this.text("lawTitle", "Preparando decreto");
    this.text("description", "Aguarde enquanto o conselho prepara a proposta.");
    this.text("lawTurn", "Um assunto aguarda sua decisão.");
    this.text("category", "CONSELHO DA COROA");
    for (const field of ["summary", "risk", "positions"]) this.text(field, "");
    const labels: Record<RagMode, string> = {
      RAG: "Memória + reparo · RAG (G4)", SHAM_RAG: "Placebo · SHAM_RAG", NO_RAG: "Sem memória · NO_RAG"
    };
    this.modeButton.textContent = mode === "DEMO" ? "Demo local · Reiniciar" : labels[mode];
    if (mode === "DEMO") this.modeButton.title = "Reiniciar a demonstração offline, sem IA";
    this.text("turn", "Preparando seu governo...");
    for (const key of ["economy", "wellbeing", "stability", "popularSupport"]) this.text(key, "—");
  }

  setBusy(busy: boolean, proposalReady: boolean) {
    this.modeButton.disabled = busy;
    this.lawDialog.setAttribute("aria-busy", String(busy));
    for (const button of this.decisionButtons) button.disabled = busy || !proposalReady;
  }

  setStatus(message: string) {
    for (const field of ["status", "lawStatus", "journalStatus"]) this.text(field, message);
  }

  renderRun(run: Pick<RunSnapshot, "currentTurn" | "activeMilestones">) {
    this.text("turn", `Turno ${Math.min(run.currentTurn + 1, 15)} de 15 · Termine com pelo menos 50 em cada indicador.`);
    this.element('[data-field="turn"]').title = `Marcos ativos: ${run.activeMilestones.join(", ") || "nenhum"}`;
  }

  renderIndicators(indicators: Indicators) {
    for (const [key, value] of Object.entries(indicators)) {
      this.text(key, String(value));
      this.element(`[data-field="${key}"]`).classList.toggle("is-low", value <= 50);
    }
  }

  renderProposal(proposal: Pick<TurnProposalResponse, "decreeId" | "category" | "turnNumber"> & {
    proposal: Pick<TurnProposalResponse["proposal"], "title" | "description">;
    briefing: Omit<TurnProposalResponse["briefing"], "options">;
  }) {
    if (this.decreeId !== proposal.decreeId) {
      this.element('[aria-label="Texto do decreto"]').scrollTop = 0;
      this.element<HTMLDetailsElement>(".office-guidance").open = false;
      this.decreeId = proposal.decreeId;
    }
    this.text("category", `DECRETO · ${proposal.category}`);
    this.text("lawTitle", proposal.proposal.title);
    this.text("lawTurn", `Conselho da Coroa · Proposta do turno ${proposal.turnNumber}`);
    this.text("description", proposal.proposal.description);
    this.text("summary", proposal.briefing.summary);
    this.text("risk", proposal.briefing.risk);
    this.text("positions", `${proposal.briefing.guildPosition}\n${proposal.briefing.assemblyPosition}`);
  }

  renderResult(result: Pick<TurnResultResponse, "decision" | "turnNumber"> & {
    narrative: Pick<TurnResultResponse["narrative"], "headline" | "narrative">;
    audit?: TurnResultResponse["audit"];
  }) {
    this.journalButton.disabled = false;
    this.text("headline", result.narrative.headline || "Os rumos de Aethelgard");
    this.text("decision", `${DECISION_LABELS[result.decision]} · Turno ${result.turnNumber}`);
    this.text("narrative", result.narrative.narrative);
    this.element('[data-dialog="journal"] details').hidden = !result.audit;
    if (!result.audit) return;
    const score = Math.round(result.audit.total * 10) / 10;
    const label = score > 50 ? "Crítica (violação)" : score > 20 ? "Moderada" : "Baixa (consistente)";
    this.text("audit", `Alucinação: ${score.toFixed(1)}% · ${label}`);
    this.element<HTMLMeterElement>('[data-field="auditMeter"]').value = score;
    const butterfly = result.audit.butterfly;
    this.text("butterfly", butterfly ? `Causalidade: ${butterfly.success ? "preservada" : "violação"} (T${butterfly.causeTurn} → T${butterfly.effectTurn})` : "");
    const telemetry = result.audit.telemetry;
    this.text("telemetry", telemetry ? `${telemetry.totalTokens} tokens · ${telemetry.latencyMs} ms · US$ ${telemetry.estimatedCostUsd.toFixed(4)}` : "");
  }

  showJournal() {
    this.lawDialog.close();
    this.journalDialog.showModal();
  }

  finishRun() {
    this.paperButton.disabled = true;
  }

  destroy() {
    this.resizeObserver.disconnect();
    this.lawDialog.close();
    this.journalDialog.close();
    this.root.remove();
  }
}
