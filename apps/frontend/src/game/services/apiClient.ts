import type {
  Era,
  EventRequest,
  EventResponse,
  HealthResponse,
  LawRequest,
  LawResponse,
  OutcomeRequest,
  OutcomeResponse,
  WorldRequest,
  WorldResponse,
  CreateRunRequest,
  RunSnapshot,
  SubmitDecisionRequest,
  TurnProposalResponse,
  TurnResultResponse
} from "@imperia/shared";

import {
  createLocalEvent,
  createLocalLaw,
  createLocalOutcome,
  createLocalWorld
} from "./localFallback";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const headers = new Headers(init?.headers);
  // Fastify rejeita POST com Content-Type JSON e corpo vazio. A primeira
  // proposta é justamente um POST sem body, portanto o header só deve existir
  // em chamadas que realmente serializam JSON.
  if (init?.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers
  });

  if (!response.ok) {
    const responseBody = await response.text();
    const detail = responseBody ? ` — ${responseBody.slice(0, 180)}` : "";
    throw new Error(`Falha ao acessar ${path} (HTTP ${response.status})${detail}`);
  }

  return (await response.json()) as T;
};

export const apiClient = {
  getHealth: () => request<HealthResponse>("/api/health"),
  async createWorld(input: WorldRequest): Promise<WorldResponse> {
    try {
      return await request<WorldResponse>("/api/world", {
        method: "POST",
        body: JSON.stringify(input)
      });
    } catch {
      return createLocalWorld(input.era);
    }
  },
  async getLaw(input: LawRequest): Promise<LawResponse> {
    try {
      return await request<LawResponse>("/api/law", {
        method: "POST",
        body: JSON.stringify(input)
      });
    } catch {
      return createLocalLaw(input.era);
    }
  },
  async resolveOutcome(input: OutcomeRequest): Promise<OutcomeResponse> {
    try {
      return await request<OutcomeResponse>("/api/outcome", {
        method: "POST",
        body: JSON.stringify(input)
      });
    } catch {
      return createLocalOutcome(input.decision);
    }
  },
  async getEvent(input: EventRequest): Promise<EventResponse> {
    try {
      return await request<EventResponse>("/api/event", {
        method: "POST",
        body: JSON.stringify(input)
      });
    } catch {
      return createLocalEvent(input.era);
    }
  },
  createRun: (input: CreateRunRequest) => request<RunSnapshot>("/api/runs", { method: "POST", body: JSON.stringify(input) }),
  getRun: (runId: string) => request<RunSnapshot>(`/api/runs/${runId}`),
  getProposal: (runId: string) => request<TurnProposalResponse>(`/api/runs/${runId}/proposal`, { method: "POST" }),
  submitDecision: (runId: string, input: SubmitDecisionRequest) => request<TurnResultResponse>(`/api/runs/${runId}/decision`, { method: "POST", body: JSON.stringify(input) }),
  createFallbackEra: (era: Era) => createLocalWorld(era)
};
