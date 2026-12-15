import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { worldService } from "./world.service.js";

const worldSchema = z.object({
  seed: z.string().min(1),
  era: z.enum(["MEDIEVAL", "MODERN", "CYBERPUNK"])
});

export const worldRoutes: FastifyPluginAsync = async (app) => {
  app.post("/", async (request, reply) => {
    const payload = worldSchema.parse(request.body);
    const world = await worldService.generate(payload);

    return reply.send(world);
  });
};
