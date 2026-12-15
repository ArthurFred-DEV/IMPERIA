import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { eventService } from "./event.service.js";

const eventSchema = z.object({
  era: z.enum(["MEDIEVAL", "MODERN", "CYBERPUNK"]),
  worldSummary: z.string().min(1)
});

export const eventRoutes: FastifyPluginAsync = async (app) => {
  app.post("/", async (request, reply) => {
    const payload = eventSchema.parse(request.body);
    const event = await eventService.generate(payload);

    return reply.send(event);
  });
};
