import { PrismaClient } from "@prisma/client";

declare global {
  var __imperiaPrisma__: PrismaClient | undefined;
}

export const prisma =
  globalThis.__imperiaPrisma__ ??
  new PrismaClient({
    log: ["error", "warn"]
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.__imperiaPrisma__ = prisma;
}
