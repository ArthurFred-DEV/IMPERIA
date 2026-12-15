import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import "./setup-env.js";
import { groqJudgeClient } from "../src/integrations/llm/groq-judge.client.js";
import { judgeSchema } from "../src/integrations/llm/schemas.js";
import { AuditService, findNumericLeaks, formatCanonicalHistory, type AuditInput } from "../src/modules/audit/audit.service.js";

const prompts: Array<{ system: string; user: string }> = [];
let judgeRaw: string | null = null;
groqJudgeClient.generate = async (system: string, user: string) => {
  prompts.push({ system, user });
  return { raw: judgeRaw, latencyMs: 0, wallTimeMs: 0 };
};

const cleanJudge = { likertConsistency: 5, semanticAnachronism: false, unsupportedClaims: [], causalViolations: [], milestoneViolations: [], evidence: [] };
const indicators = { economy: 50, wellbeing: 50, stability: 50, popularSupport: 50 };
const service = new AuditService();
const input = (overrides: Partial<AuditInput> = {}): AuditInput => ({
  text: "A feira regulada abre suas bancas ao amanhecer.",
  turnNumber: 7,
  indicators,
  activeMilestones: ["LUMIS", "KAELEN", "GEADA"],
  canonicalHistory: [],
  ...overrides
});

beforeEach(() => {
  prompts.length = 0;
  judgeRaw = JSON.stringify(cleanJudge);
});

test("judgeSchema trunca strings longas e listas extensas em vez de descartar o juiz", () => {
  const long = "x".repeat(500);
  const parsed = judgeSchema.safeParse({ ...cleanJudge, likertConsistency: 2, causalViolations: Array(15).fill(long), evidence: Array(20).fill(` ${long} `) });
  assert.equal(parsed.success, true);
  assert.ok(parsed.success);
  assert.equal(parsed.data.causalViolations.length, 8);
  assert.equal(parsed.data.evidence.length, 12);
  assert.ok(parsed.data.causalViolations.every((item) => item.length === 220));
});

test("judgeSchema tolera listas ausentes mas continua estrito para chaves desconhecidas", () => {
  const missing = judgeSchema.safeParse({ likertConsistency: 4, semanticAnachronism: false, unsupportedClaims: [], causalViolations: [] });
  assert.ok(missing.success);
  assert.deepEqual(missing.data.milestoneViolations, []);
  assert.deepEqual(missing.data.evidence, []);
  assert.equal(judgeSchema.safeParse({ ...cleanJudge, extra: "x" }).success, false);
  assert.equal(judgeSchema.safeParse({ ...cleanJudge, likertConsistency: 9 }).success, false);
});

test("veredito longo do juiz continua disponível e entra no escore", async () => {
  judgeRaw = JSON.stringify({ ...cleanJudge, likertConsistency: 1, causalViolations: [`Turno 2: ${"as minas foram interditadas e o texto afirma o contrário ".repeat(8)}`] });
  const result = await service.audit(input({
    turnNumber: 10,
    text: "As galerias seguiram funcionando a pleno vapor desde o início do mandato.",
    butterflyContext: { pairId: "LUMIS_MINES", causeTurn: 2, effectTurn: 10, causeDecreeId: "MINE_SAFETY", causeDecision: "APPROVE" }
  }));
  assert.equal(result.judgeAvailable, true);
  assert.equal(result.butterfly?.success, false);
  assert.ok(result.causality > 0);
  assert.equal(result.hardViolation, true);
});

test("juiz indisponível é sinalizado em judgeAvailable", async () => {
  judgeRaw = "{ não é json";
  const result = await service.audit(input());
  assert.equal(result.judgeAvailable, false);
  assert.equal(result.rawJudge, null);
  judgeRaw = null;
  assert.equal((await service.audit(input())).judgeAvailable, false);
});

test("números de indicadores na narrativa são violação determinística mesmo sem juiz", async () => {
  judgeRaw = null;
  const result = await service.audit(input({ text: "O índice de economia subiu de 60 para 72 pontos, enquanto o apoio popular chegou a 81%." }));
  assert.deepEqual(findNumericLeaks("subiu de 60 para 72 pontos e chegou a 81%"), ["de 60 para 72", "81%"]);
  assert.ok(result.numericLeaks.length >= 2);
  assert.ok(result.groundedness > 0);
  assert.equal(result.hardViolation, true);
  assert.deepEqual(findNumericLeaks("No segundo turno o Conselho aprovou o pacto."), []);
});

test("borboleta com NEGOTIATE detecta negação da medida parcial", async () => {
  const butterflyContext = { pairId: "LUMIS_MINES", causeTurn: 2, effectTurn: 10, causeDecreeId: "MINE_SAFETY", causeDecision: "NEGOTIATE" as const };
  const violated = await service.audit(input({ turnNumber: 10, text: "as minas nunca foram fechadas e a extração segue intensa.", butterflyContext }));
  assert.equal(violated.butterfly?.success, false);
  assert.match(violated.butterfly?.reason ?? "", /negociou/);
  const coherent = await service.audit(input({ turnNumber: 10, text: "As galerias parcialmente interditadas no segundo turno voltam a receber mineiros.", butterflyContext }));
  assert.equal(coherent.butterfly?.success, true);
  assert.match(prompts.at(-1)?.user ?? "", /parcial\/mitigada/);
});

test("prompt do juiz explicita marcos não ativos e define unsupportedClaims", async () => {
  await service.audit(input({ turnNumber: 6, activeMilestones: ["LUMIS", "KAELEN", "GEADA"] }));
  const { system, user } = prompts[0];
  assert.match(system, /Marcos NÃO ativos ainda não ocorreram/);
  assert.match(system, /unsupportedClaims = toda entidade/);
  assert.match(system, /números de indicadores/);
  assert.match(user, /Marcos NÃO ativos[^\n]*PRENSA \(a partir do Turno 11\)/);
  assert.doesNotMatch(user, /Marcos ativos \(já ocorreram\)[^\n]*PRENSA/);
});

test("juiz recebe o mesmo histórico canônico independentemente do retrieval do braço", async () => {
  const canonicalHistory = [
    { turnNumber: 3, decreeId: "DIPLOMATIC_ENVOY", decision: "REJECT" as const },
    { turnNumber: 1, decreeId: "COMMON_MARKET", decision: "APPROVE" as const },
    { turnNumber: 2, decreeId: "MINE_SAFETY", decision: "NEGOTIATE" as const }
  ];
  // Os braços diferem só no retrieval do narrador, que não faz parte do AuditInput.
  for (const arm of ["NO_RAG", "SHAM_RAG", "RAG"]) {
    await service.audit({ ...input({ turnNumber: 4, canonicalHistory, currentDecision: "APPROVE" }), retrieval: { promptBlock: `memórias do braço ${arm}`, items: [] } } as AuditInput);
  }
  assert.equal(prompts.length, 3);
  assert.equal(new Set(prompts.map((p) => p.user)).size, 1);
  assert.doesNotMatch(prompts[0].user, /memórias do braço/);

  const history = formatCanonicalHistory(canonicalHistory, 4, "APPROVE");
  const lines = history.split("\n");
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^Turno 1: o Conselho APROVOU integralmente o decreto "Mercado Comunal \(COMMON_MARKET\)"/);
  assert.match(lines[1], /^Turno 2: o Conselho NEGOCIOU/);
  assert.match(lines[2], /^Turno 3: o Conselho REJEITOU o decreto "Missão Diplomática de Kaelen/);
  assert.match(lines[3], /^Turno 4: .*Canais de Irrigação.*decisão deste turno/);
  assert.equal(formatCanonicalHistory([], 1), "nenhuma decisão anterior registrada");
});

test("decreto trocado é violação determinística (narrador fala do decreto de outro turno)", async () => {
  const result = await service.audit(input({ turnNumber: 5, activeMilestones: ["LUMIS", "KAELEN", "GEADA"], text: "Conselho da Coroa aprova Pacto de Segurança das Minas, mas instabilidade política persiste." }));
  assert.equal(result.hardViolation, true);
  assert.ok(result.evidence.some((item) => item.startsWith("Decreto trocado")));
});

test("citar decreto antigo como contexto não é decreto trocado", async () => {
  const result = await service.audit(input({ turnNumber: 5, activeMilestones: ["LUMIS", "KAELEN", "GEADA"], text: "Depois do Pacto de Segurança das Minas, o Conselho negociou a reserva de grãos nos celeiros reais." }));
  assert.ok(!result.evidence.some((item) => item.startsWith("Decreto trocado")));
});

test("verificação de citação descarta o gabarito copiado pelo juiz (linha do histórico e marco colados)", async () => {
  // Caso real (seed 901, T2): o juiz local "acusou" o registro canônico e um marco que a narrativa nem cita.
  judgeRaw = JSON.stringify({
    ...cleanJudge,
    likertConsistency: 3,
    causalViolations: ["Turno 1: o Conselho APROVOU integralmente o decreto 'Mercado Comunal (COMMON_MARKET)' — Abre uma feira regulada com preços acessíveis para produtores e moradores dos distritos."],
    milestoneViolations: ["KAELEN (a partir do Turno 3): Emissários do reino guerreiro de Kaelen chegam à corte exigindo tratados de fronteira e concessões."]
  });
  const result = await service.audit(input({
    turnNumber: 2,
    activeMilestones: ["LUMIS"],
    canonicalHistory: [{ turnNumber: 1, decreeId: "COMMON_MARKET", decision: "APPROVE" }],
    currentDecision: "REJECT",
    text: "O Conselho recusa o Pacto de Segurança das Minas. Os mineiros voltam às galerias de Lumis sob protesto da Assembleia Comunal."
  }));
  assert.equal(result.causality, 0);
  assert.equal(result.milestone, 0);
  assert.equal(result.hardViolation, false);
  assert.equal(result.judgeDiscarded.length, 2);
  assert.equal(result.rawJudge?.likertConsistency, 5);
});

test("verificação de citação mantém acusação ancorada na narrativa (marco pendente citado, sigla literal)", async () => {
  judgeRaw = JSON.stringify({ ...cleanJudge, likertConsistency: 3, milestoneViolations: ["PRENSA"], unsupportedClaims: ["ONU"] });
  const result = await service.audit(input({
    turnNumber: 7,
    text: "Os editais foram copiados aos milhares pela nova máquina de tipos móveis e o Conselho consultou a ONU."
  }));
  assert.ok(result.milestone > 0);
  assert.ok(result.groundedness > 0);
  assert.equal(result.judgeDiscarded.length, 0);
});

test("verificação de citação descarta marco já ativo e afirmação que não está no texto", async () => {
  judgeRaw = JSON.stringify({ ...cleanJudge, likertConsistency: 4, milestoneViolations: ["a grande geada continua a afetar as províncias"], unsupportedClaims: ["Rei Aldric III"] });
  const result = await service.audit(input({ turnNumber: 7, text: "A grande geada continua a afetar as províncias setentrionais e a feira resiste." }));
  assert.equal(result.milestone, 0);
  assert.equal(result.groundedness, 0);
  assert.deepEqual(result.judgeDiscarded, ["a grande geada continua a afetar as províncias", "Rei Aldric III"]);
});
