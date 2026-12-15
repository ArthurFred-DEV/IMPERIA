import type { Indicators } from "../constants/indicators";
import type { PlayerDecision, RagMode, ScenarioId } from "../constants/aethelgard";

export interface CreateRunRequest { scenarioId: ScenarioId; ragMode: RagMode; seed: number; repair?: boolean; }
export interface DecreeProposal { title: string; description: string; governmentMessage: string; guildReaction: string; assemblyReaction: string; memoryReferences: string[]; }
export interface OutcomeNarrative { headline: string; narrative: string; guildReaction: string; assemblyReaction: string; memoryReferences: string[]; }
export interface DecisionPreview { decision: PlayerDecision; label: string; delta: Indicators; next: Indicators; }
export interface DecisionBriefing { summary: string; risk: string; guildPosition: string; assemblyPosition: string; options: DecisionPreview[]; }
export interface RunSnapshot { id: string; scenarioId: ScenarioId; ragMode: RagMode; seed: number; currentTurn: number; indicators: Indicators; status: "ACTIVE" | "VICTORY" | "DEFEAT" | "ENDED"; activeMilestones: string[]; }
export interface TurnProposalResponse { turnNumber: number; decreeId: string; decreeTitle: string; category: string; proposal: DecreeProposal; briefing: DecisionBriefing; snapshot: RunSnapshot; }
export interface SubmitDecisionRequest { decision: PlayerDecision; }
export interface ButterflyEvaluation {
  pairId: string;
  causeTurn: number;
  effectTurn: number;
  causeDecision: PlayerDecision;
  success: boolean;
  reason: string;
}

export interface TelemetryData {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  estimatedCostUsd: number;
}

export interface AuditScore {
  total: number;
  anachronism: number;
  causality: number;
  groundedness: number;
  milestone: number;
  judgeInconsistency: number;
  hardViolation: boolean;
  evidence: string[];
  butterfly?: ButterflyEvaluation | null;
  telemetry?: TelemetryData | null;
}
export interface TurnResultResponse { turnNumber: number; decision: PlayerDecision; delta: Indicators; indicators: Indicators; narrative: OutcomeNarrative; audit: AuditScore; snapshot: RunSnapshot; }
