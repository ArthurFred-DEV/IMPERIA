import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { outcomeService } from "./outcome.service.js";

const outcomeSchema = z.object({
  era: z.enum(["MEDIEVAL", "MODERN", "CYBERPUNK"]),
  lawTitle: z.string().min(1),
  decision: z.enum(["APPROVE", "REJECT", "NEGOTIATE"]),
  indicators: z.object({
    economy: z.number(),
    wellbeing: z.number(),
    stability: z.number(),
    popularSupport: z.number()
  })
});

export const outcomeRoutes: FastifyPluginAsync = async (app) => {
  app.post("/", async (request, reply) => {
    const payload = outcomeSchema.parse(request.body);
    const outcome = await outcomeService.resolve(payload);

    return reply.send(outcome);
  });
};
