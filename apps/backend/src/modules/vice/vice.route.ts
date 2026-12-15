import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { viceService } from "./vice.service.js";

const viceProfileSchema = z.object({
  name: z.string().min(1),
  personality: z.enum(["LOYAL", "AMBITIOUS", "POPULIST", "TECHNOCRAT"]),
  mood: z.number(),
  helpsRemaining: z.number(),
  summary: z.string()
});

const viceHintSchema = z.object({
  era: z.enum(["MEDIEVAL", "MODERN", "CYBERPUNK"]),
  lawTitle: z.string().min(1),
  vice: viceProfileSchema
});

const viceProposalSchema = z.object({
  era: z.enum(["MEDIEVAL", "MODERN", "CYBERPUNK"]),
  worldSummary: z.string().min(1),
  vice: viceProfileSchema
});

export const viceRoutes: FastifyPluginAsync = async (app) => {
  app.post("/hint", async (request, reply) => {
    const payload = viceHintSchema.parse(request.body);
    const hint = await viceService.hint(payload);

    return reply.send(hint);
  });

  app.post("/proposal", async (request, reply) => {
    const payload = viceProposalSchema.parse(request.body);
    const proposal = await viceService.proposal(payload);

    return reply.send(proposal);
  });
};
