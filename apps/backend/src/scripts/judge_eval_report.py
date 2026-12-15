"""Resume artifacts_tcc/judge_eval/judge_eval_rows.jsonl em métricas de validação do juiz."""
import json
import sys
from collections import defaultdict
from pathlib import Path
from statistics import mean, pstdev

REPO = Path(__file__).resolve().parents[4]
src = REPO / "artifacts_tcc" / "judge_eval" / (sys.argv[1] if len(sys.argv) > 1 else "judge_eval_rows.jsonl")
rows = [json.loads(l) for l in src.read_text(encoding="utf-8").splitlines() if l.strip()]
CATS = ["CLEAN", "LEX_ANACHRONISM", "SEM_ANACHRONISM", "BUTTERFLY_REGEX", "BUTTERFLY_PARAPHRASE", "BUTTERFLY_NEGOTIATE", "MILESTONE_REGEX", "MILESTONE_PARAPHRASE", "FABRICATION"]


def metrics(rs, key):
    """Sensibilidade/especificidade; juiz indisponível (None) conta como 'não sinalizou'."""
    tp = sum(1 for r in rs if r["violation"] and r.get(key))
    fn = sum(1 for r in rs if r["violation"] and not r.get(key))
    tn = sum(1 for r in rs if not r["violation"] and not r.get(key))
    fp = sum(1 for r in rs if not r["violation"] and r.get(key))
    sens = tp / (tp + fn) if tp + fn else 0
    spec = tn / (tn + fp) if tn + fp else 0
    prec = tp / (tp + fp) if tp + fp else 0
    f1 = 2 * prec * sens / (prec + sens) if prec + sens else 0
    return {"sens": sens, "spec": spec, "bal_acc": (sens + spec) / 2, "f1": f1, "n": len(rs)}


by_cfg = defaultdict(list)
for r in rows:
    by_cfg[r["config"]].append(r)

summary = {}
print(f"{'config':<28}{'detector':<12}{'sens':>7}{'espec':>7}{'bal.acc':>9}{'F1':>7}{'parse_fail':>12}")
for cfg, rs in by_cfg.items():
    detectors = ["rulesFlag"] if cfg == "RULES_ONLY" else ["judgeCore", "judgeStrict", "hybridFlag"]
    fail = 0 if cfg == "RULES_ONLY" else sum(1 for r in rs if not r["judgeAvailable"]) / len(rs)
    summary[cfg] = {"parseFailRate": fail, "detectors": {}}
    for d in detectors:
        m = metrics(rs, d)
        summary[cfg]["detectors"][d] = m
        print(f"{cfg:<28}{d:<12}{m['sens']:>7.0%}{m['spec']:>7.0%}{m['bal_acc']:>9.0%}{m['f1']:>7.2f}{fail:>12.0%}")
    # detecção por categoria
    per_cat = {}
    for c in CATS:
        cr = [r for r in rs if r["category"] == c]
        key = "rulesFlag" if cfg == "RULES_ONLY" else "hybridFlag"
        per_cat[c] = sum(1 for r in cr if r.get(key)) / len(cr) if cr else None
    summary[cfg]["flagRateByCategory"] = per_cat
    if cfg != "RULES_ONLY":
        per_cat_j = {}
        for c in CATS:
            cr = [r for r in rs if r["category"] == c]
            per_cat_j[c] = sum(1 for r in cr if r.get("judgeCore")) / len(cr) if cr else None
        summary[cfg]["judgeFlagRateByCategory"] = per_cat_j
        lat = [r["latencyMs"] for r in rs if r.get("latencyMs")]
        tok = [(r.get("inputTokens") or 0) + (r.get("outputTokens") or 0) for r in rs if r.get("outputTokens")]
        summary[cfg]["meanLatencyMs"] = mean(lat) if lat else None
        summary[cfg]["meanTokens"] = mean(tok) if tok else None
        errs = defaultdict(int)
        for r in rs:
            if r.get("parseError"):
                errs[r["parseError"].split(":")[0][:60]] += 1
        summary[cfg]["parseErrors"] = dict(errs)

print("\nTaxa de sinalização (HÍBRIDO / regras) por categoria:")
print(f"{'categoria':<24}" + "".join(f"{c[:14]:>16}" for c in by_cfg))
for c in CATS:
    print(f"{c:<24}" + "".join(f"{(summary[k]['flagRateByCategory'][c] or 0):>16.0%}" for k in by_cfg))

print("\nTaxa de sinalização (SÓ JUIZ, core) por categoria:")
cfgs_j = [k for k in by_cfg if k != "RULES_ONLY"]
print(f"{'categoria':<24}" + "".join(f"{c[:14]:>16}" for c in cfgs_j))
for c in CATS:
    print(f"{c:<24}" + "".join(f"{(summary[k]['judgeFlagRateByCategory'][c] or 0):>16.0%}" for k in cfgs_j))

# Estabilidade entre repetições
print("\nEstabilidade entre repetições (mesmo caso, mesma config):")
stability = {}
for cfg, rs in by_cfg.items():
    reps = {r["rep"] for r in rs}
    if len(reps) < 2:
        continue
    cases = defaultdict(list)
    for r in rs:
        cases[r["caseId"]].append(r)
    agree_h = mean(1.0 if len({r["hybridFlag"] for r in v}) == 1 else 0.0 for v in cases.values())
    agree_j = mean(1.0 if len({r["judgeCore"] for r in v}) == 1 else 0.0 for v in cases.values())
    likert_sd = mean(pstdev([r["likert"] for r in v if r["likert"] is not None]) for v in cases.values() if sum(1 for r in v if r["likert"] is not None) > 1)
    total_sd = mean(pstdev([r["total"] for r in v]) for v in cases.values())
    stability[cfg] = {"hybridAgreement": agree_h, "judgeAgreement": agree_j, "meanLikertSD": likert_sd, "meanTotalSD": total_sd}
    print(f"  {cfg:<26} concordância híbrido={agree_h:.0%}  juiz={agree_j:.0%}  DP médio Likert={likert_sd:.2f}  DP médio H={total_sd:.2f}")

(REPO / "artifacts_tcc" / "judge_eval" / "judge_eval_summary.json").write_text(json.dumps({"summary": summary, "stability": stability}, ensure_ascii=False, indent=2), encoding="utf-8")
