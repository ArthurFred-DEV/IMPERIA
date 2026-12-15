import type { Era } from "../constants/eras";
import type { Indicators } from "../constants/indicators";
import type { PlayerDecision } from "../constants/aethelgard";

export type LawTone = "SERIOUS" | "BIZARRE";
export type VicePersonality = "LOYAL" | "AMBITIOUS" | "POPULIST" | "TECHNOCRAT";

export interface WorldRequest {
  seed: string;
  era: Era;
}

export interface WorldResponse {
  id: string;
  seed: string;
  era: Era;
  countryName: string;
  summary: string;
  traits: string[];
  goals: string[];
  indicators: Indicators;
}

export interface LawRequest {
  era: Era;
  worldSummary: string;
  history?: string[];
}

export interface LawResponse {
  id: string;
  era: Era;
  title: string;
  summary: string;
  category: string;
  tone: LawTone;
  viceRiskHint: string;
}

export interface OutcomeRequest {
  era: Era;
  lawTitle: string;
  decision: PlayerDecision;
  indicators: Indicators;
}

export interface OutcomeResponse {
  headline: string;
  summary: string;
  indicatorDelta: Partial<Indicators>;
}

export interface EventRequest {
  era: Era;
  worldSummary: string;
}

export interface EventResponse {
  id: string;
  era: Era;
  title: string;
  summary: string;
  category: string;
}

export interface ViceProfile {
  name: string;
  personality: VicePersonality;
  mood: number;
  helpsRemaining: number;
  summary: string;
}

export interface ViceHintRequest {
  era: Era;
  lawTitle: string;
  vice: ViceProfile;
}

export interface ViceHintResponse {
  hint: string;
}

export interface ViceProposalRequest {
  era: Era;
  worldSummary: string;
  vice: ViceProfile;
}

export interface ViceProposalResponse {
  proposal: LawResponse;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  service: string;
  postgres: "up" | "down";
  redis: "up" | "down";
  groqConfigured: boolean;
  timestamp: string;
}

export interface TelemetryRequest {
  sessionId: string;
  eventName: string;
  payload?: Record<string, unknown>;
}
