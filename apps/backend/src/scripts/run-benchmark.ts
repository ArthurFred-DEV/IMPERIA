import { ARMS, benchmarkService } from "../modules/benchmark/benchmark.service.js";
import { prisma } from "../lib/prisma.js";

// Uso: npm run benchmark -- --seeds=20 [--seed-start=1] [--arms=G1_NO_RAG,G3_RAG] [--turns=60]
// Retomável: rodar de novo com os mesmos argumentos pula runs concluídas e continua as incompletas.
const args = process.argv.slice(2);
const arg = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];

const seedCountRaw = Number.parseInt(arg("seeds") ?? process.env.BENCHMARK_SEEDS ?? "1", 10);
const seedCount = Number.isInteger(seedCountRaw) && seedCountRaw > 0 && seedCountRaw <= 100 ? seedCountRaw : 1;
const seedStart = Number.parseInt(arg("seed-start") ?? "1", 10) || 1;
const turnsRaw = Number.parseInt(arg("turns") ?? "15", 10);
const turns = Number.isInteger(turnsRaw) && turnsRaw >= 15 && turnsRaw <= 120 ? turnsRaw : 15;
const arms = arg("arms")?.split(",").filter(Boolean);
const unknown = arms?.filter((name) => !ARMS.some((item) => item.arm === name)) ?? [];
if (unknown.length) {
  console.error(`[Benchmark Runner] Grupos desconhecidos: ${unknown.join(", ")}. Válidos: ${ARMS.map((item) => item.arm).join(", ")}`);
  process.exit(1);
}

console.log(`[Benchmark Runner] Seeds ${seedStart}..${seedStart + seedCount - 1} | ${turns} turnos | grupos: ${(arms ?? ARMS.map((item) => item.arm)).join(", ")}`);

const run = async () => {
  const job = await benchmarkService.queue(seedCount, arms, seedStart, turns);
  console.log(`[Benchmark Runner] Job enfileirado: ${job.id}`);
  await benchmarkService.execute(job.id);
  console.log(`[Benchmark Runner] Benchmark ${job.id} concluído com sucesso.`);
  await prisma.$disconnect();
};

run().catch(async (error) => {
  console.error("[Benchmark Runner] Erro fatal durante a execução:", error);
  await prisma.$disconnect();
  process.exit(1);
});
