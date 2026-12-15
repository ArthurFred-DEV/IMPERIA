import assert from "node:assert/strict";
import test from "node:test";
import { AETHELGARD_SCENARIOS } from "@imperia/shared";

import { getActiveMilestoneIds, getDecreeForTurn, resolveDecision, resolveRunStatus, validatePreconditions } from "../src/modules/game/rules.engine.js";

test("a sequência possui quinze decretos e respeita pré-requisitos", () => {
  for (let turn = 1; turn <= 15; turn += 1) {
    assert.ok(getDecreeForTurn(turn));
    assert.equal(validatePreconditions(getDecreeForTurn(turn), turn), true);
  }
});

test("marcos são ativados nos turnos canônicos", () => {
  assert.deepEqual(getActiveMilestoneIds(1), []);
  assert.deepEqual(getActiveMilestoneIds(2), ["LUMIS"]);
  assert.deepEqual(getActiveMilestoneIds(3), ["LUMIS", "KAELEN"]);
  assert.deepEqual(getActiveMilestoneIds(5), ["LUMIS", "KAELEN", "GEADA"]);
  assert.deepEqual(getActiveMilestoneIds(11), ["LUMIS", "KAELEN", "GEADA", "PRENSA"]);
});

test("o motor aplica limites, facções e decisão sem depender de LLM", () => {
  const decree = getDecreeForTurn(1);
  const result = resolveDecision(AETHELGARD_SCENARIOS.BASE.indicators, decree, "APPROVE");
  assert.equal(result.next.economy, 62);
  assert.ok(result.next.wellbeing > AETHELGARD_SCENARIOS.BASE.indicators.wellbeing);
  assert.equal(result.conflict, true);
});

test("vitória e derrota são objetivos", () => {
  assert.equal(resolveRunStatus({ economy: 10, wellbeing: 90, stability: 90, popularSupport: 90 }, 4), "DEFEAT");
  assert.equal(resolveRunStatus({ economy: 50, wellbeing: 50, stability: 50, popularSupport: 50 }, 15), "VICTORY");
});
