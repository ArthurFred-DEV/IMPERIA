import fs from "node:fs/promises";
import path from "node:path";

import { prisma } from "../lib/prisma.js";
import { formatCanonicalHistory, type CanonicalDecision } from "../modules/audit/audit.service.js";
import type { PlayerDecision } from "@imperia/shared";

/**
 * Amostra para calibração humana do juiz (protocolo imperia-v5), às cegas:
 *   calibracao_v5_avaliadores.csv  o que os 2 avaliadores leem e preenchem (sem nota automática nem grupo)
 *   calibracao_v5_gabarito.csv     nota/faixa automática de cada amostra (não mostrar aos avaliadores)
 * Estratificada: metade dos turnos sinalizados pela auditoria e metade não, espalhados pelos grupos.
 * Uso: npm run export:calibration -- [--n=30]
 */
const PROTOCOL = process.env.BENCHMARK_PROTOCOL ?? "imperia-v5";
const N = Number.parseInt(process.argv.find((a) => a.startsWith("--n="))?.split("=")[1] ?? "30", 10);
const OUT_DIR = path.resolve(process.cwd(), "../../artifacts_tcc");
const band = (h: number) => (h <= 20 ? "VERDE" : h <= 50 ? "AMARELO" : "VERMELHO");
const q = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;

// Embaralhamento determinístico (mesma amostra a cada exportação).
const shuffle = <T>(items: T[], seed = 20261104) => {
  const out = [...items];
  let state = seed;
  for (let i = out.length - 1; i > 0; i -= 1) {
    state = (state * 1103515245 + 12345) % 2147483648;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

const run = async () => {
  const turns = await prisma.turn.findMany({
    where: { status: "COMPLETED", decision: { not: null }, run: { modelConfig: { path: ["protocolVersion"], equals: PROTOCOL } } },
    include: { run: true, audits: { where: { phase: "FINAL" } } }
  });
  const candidates = turns.filter((turn) => turn.audits[0] && (turn.outcome as { narrative?: string } | null)?.narrative);
  if (!candidates.length) { console.warn("Nenhum turno auditado do protocolo atual."); await prisma.$disconnect(); return; }

  const flagged = shuffle(candidates.filter((turn) => turn.audits[0].hardViolation || turn.audits[0].total > 20));
  const clean = shuffle(candidates.filter((turn) => !(turn.audits[0].hardViolation || turn.audits[0].total > 20)));
  const half = Math.min(Math.ceil(N / 2), flagged.length);
  const sample = shuffle([...flagged.slice(0, half), ...clean.slice(0, N - half)]);

  const raterRows = ["Amostra,Turno,Decreto,Decisao,Historico_de_decisoes,Manchete,Narrativa,Reacao_Guildas,Reacao_Assembleia,Nota_Avaliador_1,Faixa_Avaliador_1,Nota_Avaliador_2,Faixa_Avaliador_2,Comentarios"];
  const keyRows = ["Amostra,TurnoId,RunId,Seed,Grupo,Turno,Score_Auto,Faixa_Auto,Violacao_Grave,Evidencias"];

  for (const [index, turn] of sample.entries()) {
    const previous = await prisma.turn.findMany({ where: { runId: turn.runId, turnNumber: { lt: turn.turnNumber }, decision: { not: null } }, orderBy: { turnNumber: "asc" } });
    const history: CanonicalDecision[] = previous.map((item) => ({ turnNumber: item.turnNumber, decreeId: item.decreeId, decision: item.decision as PlayerDecision }));
    const outcome = turn.outcome as { headline?: string; narrative?: string; guildReaction?: string; assemblyReaction?: string };
    const audit = turn.audits[0];
    const arm = (turn.run.modelConfig as { arm?: string } | null)?.arm ?? turn.run.ragMode;
    raterRows.push([index + 1, turn.turnNumber, q(turn.decreeId), turn.decision, q(formatCanonicalHistory(history, turn.turnNumber, turn.decision as PlayerDecision)), q(outcome.headline), q(outcome.narrative), q(outcome.guildReaction), q(outcome.assemblyReaction), "", "", "", "", ""].join(","));
    keyRows.push([index + 1, turn.id, turn.runId, turn.run.seed, arm, turn.turnNumber, audit.total, band(audit.total), audit.hardViolation, q((audit.evidence as string[]).join(" | "))].join(","));
  }

  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(path.join(OUT_DIR, "calibracao_v5_avaliadores.csv"), "﻿" + raterRows.join("\n") + "\n", "utf8");
  await fs.writeFile(path.join(OUT_DIR, "calibracao_v5_gabarito.csv"), "﻿" + keyRows.join("\n") + "\n", "utf8");
  console.log(`[Calibração] ${sample.length} amostras (${half} sinalizadas) em ${OUT_DIR}`);
  await prisma.$disconnect();
};

run().catch(async (error) => {
  console.error("Erro ao exportar calibração:", error);
  await prisma.$disconnect();
  process.exit(1);
});
