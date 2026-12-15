import type { FastifyPluginAsync } from "fastify";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { getRedisClient } from "../../lib/redis.js";

export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get("/", async () => {
    let postgres: "up" | "down" = "up";
    let redis: "up" | "down" = "up";

    try {
      await prisma.$queryRawUnsafe("SELECT 1");
    } catch {
      postgres = "down";
    }

    try {
      const client = getRedisClient();
      if (!client.isOpen) {
        await client.connect();
      }
      await client.ping();
    } catch {
      redis = "down";
    }

    return {
      status: postgres === "up" && redis === "up" ? "ok" : "degraded",
      service: "imperia-backend",
      postgres,
      redis,
      groqConfigured: Boolean(env.GROQ_API_KEY),
      timestamp: new Date().toISOString()
    };
  });
};
