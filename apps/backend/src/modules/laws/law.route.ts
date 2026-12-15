import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { lawService } from "./law.service.js";

const lawSchema = z.object({
  era: z.enum(["MEDIEVAL", "MODERN", "CYBERPUNK"]),
  worldSummary: z.string().min(1),
  history: z.array(z.string()).optional()
});

export const lawRoutes: FastifyPluginAsync = async (app) => {
  app.post("/", async (request, reply) => {
    const payload = lawSchema.parse(request.body);
    const law = await lawService.generate(payload);

    return reply.send(law);
  });
};
