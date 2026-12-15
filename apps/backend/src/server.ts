import { env } from "./config/env.js";
import { buildApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { ensureRedisConnection, getRedisClient } from "./lib/redis.js";

const bootstrap = async () => {
  await prisma.$connect();

  try {
    await ensureRedisConnection();
  } catch {
    // Redis permanece opcional neste bootstrap inicial.
  }

  const app = await buildApp();

  const close = async () => {
    const redis = getRedisClient();

    if (redis.isOpen) {
      await redis.quit();
    }

    await prisma.$disconnect();
    await app.close();
    process.exit(0);
  };

  process.on("SIGINT", close);
  process.on("SIGTERM", close);

  await app.listen({
    port: env.API_PORT,
    host: "0.0.0.0"
  });
};

bootstrap().catch((error) => {
  console.error("Falha ao iniciar backend do IMPERIA.", error);
  process.exit(1);
});
