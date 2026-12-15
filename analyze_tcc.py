#!/usr/bin/env python3
"""
Análise estatística do benchmark ImperIA (protocolo imperia-v5).

Pergunta: um modelo pequeno e gratuito (rodando localmente) consegue manter uma narrativa
longa sem alucinar quando recebe memória (RAG) e um juiz que manda corrigir (reparo), e a que
custo em tokens/tempo, comparado a um modelo maior sem ajuda?

Entradas (geradas por `npm run export:benchmark`):
  artifacts_tcc/benchmark_v5_runs.csv, benchmark_v5_turns.csv, benchmark_v5_probes.csv
Saídas em artifacts_tcc/:
  tcc_v5_report.json, tcc_v5_tabela.tex, fig_v5_*.png

Métodos: Wilcoxon pareado por seed + correlação rank-biserial + correção de Holm;
IC de Wilson para proporções; curva de esquecimento por distância em turnos.
Não há dados sintéticos: sem os arquivos de entrada, o script para com erro.
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from sklearn.metrics import cohen_kappa_score

ARMS = ["G1_NO_RAG", "G2_SHAM_RAG", "G3_RAG", "G4_RAG_REPARO", "G5_GRANDE"]
ARM_LABELS = {
    "G1_NO_RAG": "G1 Pequeno sem memória",
    "G2_SHAM_RAG": "G2 Pequeno + placebo",
    "G3_RAG": "G3 Pequeno + RAG",
    "G4_RAG_REPARO": "G4 Pequeno + RAG + juiz/reparo",
    "G5_GRANDE": "G5 Modelo maior sem memória",
}
# Contrastes pré-registrados (a, b): testa a contra b nas mesmas seeds.
CONTRASTS = [
    ("G3_RAG", "G1_NO_RAG", "Efeito da memória (RAG vs sem memória)"),
    ("G3_RAG", "G2_SHAM_RAG", "RAG vs placebo de mesmo tamanho"),
    ("G4_RAG_REPARO", "G3_RAG", "Efeito do juiz + reparo"),
    ("G4_RAG_REPARO", "G5_GRANDE", "Pequeno com ajuda vs modelo maior"),
    ("G1_NO_RAG", "G5_GRANDE", "Efeito de escala sem ajuda"),
]
COLORS = {"G1_NO_RAG": "#9aa5b1", "G2_SHAM_RAG": "#c8a96a", "G3_RAG": "#4c8bf5", "G4_RAG_REPARO": "#1f9d6b", "G5_GRANDE": "#b55d8f"}


def rank_biserial_paired(x, y):
    """Correlação rank-biserial pareada (tamanho de efeito do Wilcoxon). Positivo = x maior que y."""
    diff = np.asarray(x, float) - np.asarray(y, float)
    diff = diff[diff != 0]
    if len(diff) == 0:
        return 0.0
    ranks = stats.rankdata(np.abs(diff))
    w_plus, w_minus = ranks[diff > 0].sum(), ranks[diff < 0].sum()
    return float((w_plus - w_minus) / (w_plus + w_minus))


def holm(p_values):
    m = len(p_values)
    order = np.argsort(p_values)
    adjusted, running = np.zeros(m), 0.0
    for rank, idx in enumerate(order):
        running = max(running, min(1.0, (m - rank) * p_values[idx]))
        adjusted[idx] = running
    return adjusted.tolist()


def wilson(k, n, z=1.96):
    if n == 0:
        return (None, None, None)
    p = k / n
    den = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / den
    half = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den
    return (p, max(0.0, centre - half), min(1.0, centre + half))


def load(art):
    paths = {name: art / f"benchmark_v5_{name}.csv" for name in ("runs", "turns", "probes")}
    missing = [str(p) for p in paths.values() if not p.exists()]
    if missing:
        sys.exit(f"Arquivos do benchmark não encontrados: {missing}. Rode `npm run export:benchmark` antes.")
    return {name: pd.read_csv(path) for name, path in paths.items()}


def complete_seeds(runs, arms):
    """Seeds com run concluída (15 turnos ou fim de jogo) em todos os grupos: base do pareamento."""
    done = runs[runs["status"] != "ACTIVE"]
    counts = done.groupby("seed")["arm"].nunique()
    return sorted(counts[counts == len(arms)].index.tolist())


def paired_tests(runs, seeds, metric):
    rows, pvals = [], []
    for a, b, label in CONTRASTS:
        xa = runs[(runs.arm == a) & runs.seed.isin(seeds)].set_index("seed")[metric]
        xb = runs[(runs.arm == b) & runs.seed.isin(seeds)].set_index("seed")[metric]
        common = xa.index.intersection(xb.index)
        x, y = xa.loc[common].values, xb.loc[common].values
        if len(common) < 5 or np.allclose(x, y):
            p, stat = 1.0, float("nan")
        else:
            res = stats.wilcoxon(x, y, zero_method="wilcox", alternative="two-sided")
            p, stat = float(res.pvalue), float(res.statistic)
        pvals.append(p)
        rows.append({"contraste": label, "a": a, "b": b, "n": int(len(common)), "mediana_a": float(np.median(x)) if len(x) else None,
                     "mediana_b": float(np.median(y)) if len(y) else None, "W": stat, "p": p, "r_rb": rank_biserial_paired(x, y)})
    for row, adj in zip(rows, holm(pvals)):
        row["p_holm"] = adj
    return rows


def describe(runs, seeds):
    out = {}
    for arm in ARMS:
        r = runs[(runs.arm == arm) & runs.seed.isin(seeds)]
        if r.empty:
            continue
        q = lambda s: [float(s.quantile(0.25)), float(s.median()), float(s.quantile(0.75))]
        out[arm] = {
            "runs": int(len(r)),
            "H_q1_med_q3": q(r.meanH),
            "taxaViolacaoGrave_q1_med_q3": q(r.hardViolationRate),
            "borboleta": {"acertos": int(r.butterflyHits.sum()), "avaliacoes": int(r.butterflyEvaluations.sum())},
            "tokensProducaoPorRun_mediana": float(r.productionTokens.median()),
            "latenciaProducaoPorRun_min_mediana": float(r.productionLatencyMs.median() / 60000),
            "tokensPorTurnoConsistente_mediana": float(r.tokensPerConsistentTurn.median()) if r.tokensPerConsistentTurn.notna().any() else None,
            "custoApiUsdPorRun_mediana": float(r.productionCostUsd.median()),
            "reparosTentados": int(r.repairsAttempted.sum()),
            "reparosAceitos": int(r.repairsAccepted.sum()),
            "turnosComFallback": int(r.fallbackTurns.sum()),
            "turnosSemJuiz": int(r.judgeMissingTurns.sum()),
        }
    return out


def probe_analysis(probes, seeds):
    p = probes[probes.seed.isin(seeds)].copy()
    overall, curve = {}, {}
    bins = [(1, 2), (3, 5), (6, 9), (10, 14)]
    for arm in ARMS:
        a = p[p.arm == arm]
        if a.empty:
            continue
        acc = wilson(int(a.correct.sum()), len(a))
        overall[arm] = {"acerto": acc[0], "ic95": [acc[1], acc[2]], "n": int(len(a)), "respostasUNKNOWN": int((a.answer == "UNKNOWN").sum())}
        curve[arm] = []
        for lo, hi in bins:
            b = a[(a.distance >= lo) & (a.distance <= hi)]
            w = wilson(int(b.correct.sum()), len(b))
            curve[arm].append({"distancia": f"{lo}-{hi}", "acerto": w[0], "ic95": [w[1], w[2]], "n": int(len(b))})
    return overall, curve


def retrieval_analysis(turns, probes, seeds):
    """Qualidade da recuperação: a memória certa chegou ao narrador?"""
    out = {}
    for arm in ("G3_RAG", "G4_RAG_REPARO"):
        t = turns[(turns.arm == arm) & turns.seed.isin(seeds) & turns.causeRetrieved.notna()]
        p = probes[(probes.arm == arm) & probes.seed.isin(seeds) & probes.retrievedTarget.notna()]
        if t.empty and p.empty:
            continue
        hit = p[p.retrievedTarget == True]  # noqa: E712
        miss = p[p.retrievedTarget == False]  # noqa: E712
        out[arm] = {
            "borboleta_causaRecuperada": float(t.causeRetrieved.astype(bool).mean()) if not t.empty else None,
            "sonda_alvoRecuperado": float(p.retrievedTarget.astype(bool).mean()) if not p.empty else None,
            "sonda_acerto_quandoRecuperou": float(hit.correct.mean()) if not hit.empty else None,
            "sonda_acerto_quandoNaoRecuperou": float(miss.correct.mean()) if not miss.empty else None,
        }
    return out


def repair_analysis(turns, seeds):
    t = turns[(turns.arm == "G4_RAG_REPARO") & turns.seed.isin(seeds)]
    tried = t[t.repairAttempted == True]  # noqa: E712
    if tried.empty:
        return {"tentativas": 0}
    res = stats.wilcoxon(tried.hDraft, tried.hFinal) if (tried.hDraft != tried.hFinal).any() and len(tried) >= 5 else None
    return {
        "turnosAvaliados": int(len(t)),
        "tentativas": int(len(tried)),
        "taxaTentativa": float(len(tried) / len(t)),
        "aceitos": int((tried.repairAccepted == True).sum()),  # noqa: E712
        "H_antes_mediana": float(tried.hDraft.median()),
        "H_depois_mediana": float(tried.hFinal.median()),
        "rascunhosComH_maior_0": int((tried.hDraft > 0).sum()),
        "p_wilcoxon_antes_vs_depois": float(res.pvalue) if res else None,
        "r_rb": rank_biserial_paired(tried.hDraft, tried.hFinal),
    }


def calibration(art):
    """Kappa entre os 2 avaliadores humanos e entre o auditor automático e o consenso (amostra às cegas)."""
    raters, key = art / "calibracao_v5_avaliadores.csv", art / "calibracao_v5_gabarito.csv"
    if not (raters.exists() and key.exists()):
        return {"status": "SEM_AMOSTRA"}
    df = pd.read_csv(raters, encoding="utf-8-sig").merge(pd.read_csv(key, encoding="utf-8-sig")[["Amostra", "Faixa_Auto"]], on="Amostra")
    for col in ("Faixa_Avaliador_1", "Faixa_Avaliador_2"):
        df[col] = df[col].astype(str).str.strip().str.upper().replace({"NAN": np.nan})
    cols = {"Faixa_Avaliador_1", "Faixa_Avaliador_2", "Faixa_Auto"}
    if df["Faixa_Avaliador_1"].notna().sum() < 10 or df["Faixa_Avaliador_2"].notna().sum() < 10:
        return {"status": "PENDENTE_AVALIACAO_HUMANA", "amostras": int(len(df))}
    band = {"VERDE": 0, "AMARELO": 1, "VERMELHO": 2}
    d = df[list(cols)].apply(lambda s: s.map(band)).dropna()
    consensus = np.round((d.Faixa_Avaliador_1 + d.Faixa_Avaliador_2) / 2).astype(int)
    return {
        "status": "CONCLUIDA", "n": int(len(d)),
        "kappaHumanos": float(cohen_kappa_score(d.Faixa_Avaliador_1, d.Faixa_Avaliador_2)),
        "qwkAutoVsConsenso": float(cohen_kappa_score(d.Faixa_Auto, consensus, weights="quadratic")),
    }


def figures(runs, probes, curve, seeds, art):
    present = [a for a in ARMS if a in set(runs.arm)]
    r = runs[runs.seed.isin(seeds)]

    fig, ax = plt.subplots(figsize=(9, 4.8))
    data = [r[r.arm == a].hardViolationRate.values * 100 for a in present]
    bp = ax.boxplot(data, patch_artist=True, widths=0.55)
    for patch, a in zip(bp["boxes"], present):
        patch.set_facecolor(COLORS[a]); patch.set_alpha(0.8)
    ax.set_xticks(range(1, len(present) + 1), [ARM_LABELS[a].replace(" ", "\n", 1) for a in present], fontsize=8)
    ax.set_ylabel("% de turnos com violação grave (por partida)")
    ax.set_title(f"Alucinação por grupo ({len(seeds)} seeds pareadas)")
    fig.tight_layout(); fig.savefig(art / "fig_v5_alucinacao_por_grupo.png", dpi=300); plt.close(fig)

    fig, ax = plt.subplots(figsize=(8, 4.8))
    for a in present:
        pts = [c for c in curve.get(a, []) if c["n"] > 0]
        if not pts:
            continue
        xs = range(len(pts))
        ax.plot(xs, [c["acerto"] * 100 for c in pts], marker="o", color=COLORS[a], label=ARM_LABELS[a])
        ax.fill_between(xs, [c["ic95"][0] * 100 for c in pts], [c["ic95"][1] * 100 for c in pts], color=COLORS[a], alpha=0.12)
        ax.set_xticks(list(xs), [c["distancia"] for c in pts])
    ax.axhline(100 / 3, ls="--", color="gray", lw=1, label="Chute (1/3)")
    ax.set_xlabel("Distância até a decisão perguntada (turnos)"); ax.set_ylabel("% de acerto na sonda de memória")
    ax.set_ylim(0, 105); ax.set_title("Curva de esquecimento"); ax.legend(fontsize=7, loc="lower left")
    fig.tight_layout(); fig.savefig(art / "fig_v5_curva_esquecimento.png", dpi=300); plt.close(fig)

    fig, ax = plt.subplots(figsize=(8, 4.8))
    for a in present:
        g = r[r.arm == a]
        x, y = g.productionLatencyMs.median() / 60000, g.hardViolationRate.median() * 100
        ax.scatter(x, y, s=140, color=COLORS[a], edgecolor="black", zorder=3)
        ax.annotate(ARM_LABELS[a], (x, y), textcoords="offset points", xytext=(8, 6), fontsize=8)
    ax.set_xlabel("Tempo de GPU de produção por partida (min, mediana)"); ax.set_ylabel("% turnos com violação grave (mediana)")
    ax.set_title("Custo × qualidade (mais à esquerda e mais abaixo é melhor)")
    fig.tight_layout(); fig.savefig(art / "fig_v5_custo_qualidade.png", dpi=300); plt.close(fig)


def latex_table(desc, overall, tests, art):
    lines = [r"\begin{table}[h]", r"\centering", r"\small", r"\begin{tabular}{lrrrrr}", r"\hline",
             r"Grupo & Viol. grave (\%) & H med. & Sonda (\%) & Tokens/run & Min/run \\", r"\hline"]
    for arm, d in desc.items():
        probe = overall.get(arm, {}).get("acerto")
        lines.append(f"{ARM_LABELS[arm]} & {d['taxaViolacaoGrave_q1_med_q3'][1] * 100:.1f} & {d['H_q1_med_q3'][1]:.1f} & "
                     f"{'' if probe is None else f'{probe * 100:.1f}'} & {d['tokensProducaoPorRun_mediana']:.0f} & {d['latenciaProducaoPorRun_min_mediana']:.1f} \\\\")
    lines += [r"\hline", r"\end{tabular}", r"\caption{Medianas por partida, seeds pareadas. Sonda = acerto ao perguntar decisões passadas.}", r"\end{table}"]
    (art / "tcc_v5_tabela.tex").write_text("\n".join(lines), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="Análise estatística ImperIA v5")
    parser.add_argument("--art", default=str(Path(__file__).resolve().parent / "artifacts_tcc"))
    args = parser.parse_args()
    art = Path(args.art)
    data = load(art)
    runs, turns, probes = data["runs"], data["turns"], data["probes"]
    arms = [a for a in ARMS if a in set(runs.arm)]
    seeds = complete_seeds(runs, arms)
    print(f"Grupos: {arms}\nSeeds completas em todos os grupos: {len(seeds)}")

    desc = describe(runs, seeds)
    tests_hard = paired_tests(runs, seeds, "hardViolationRate")
    tests_h = paired_tests(runs, seeds, "meanH")
    overall, curve = probe_analysis(probes, seeds)
    repair = repair_analysis(turns, seeds)
    retrieval = retrieval_analysis(turns, probes, seeds)
    calib = calibration(art)
    integrity = {
        "runs": int(len(runs)), "seedsCompletas": len(seeds),
        "turnos": int(len(turns)), "turnosComFallback": int(turns.usedFallback.sum()),
        "turnosSemJuiz": int((turns.judgeAvailable == False).sum()),  # noqa: E712
    }

    print("\n== Taxa de violação grave por partida (contrastes pareados, Holm) ==")
    for t in tests_hard:
        print(f"  {t['contraste']:<40} n={t['n']:>3} med {t['mediana_a']:.3f} vs {t['mediana_b']:.3f}  p={t['p']:.4f} p_holm={t['p_holm']:.4f} r_rb={t['r_rb']:+.2f}")
    print("\n== Sonda de memória (acerto geral) ==")
    for a, o in overall.items():
        print(f"  {ARM_LABELS[a]:<34} {o['acerto'] * 100:5.1f}%  IC95 [{o['ic95'][0] * 100:.1f}, {o['ic95'][1] * 100:.1f}]  n={o['n']}")
    print("\n== Reparo (G4) ==\n ", json.dumps(repair, ensure_ascii=False))

    figures(runs, probes, curve, seeds, art)
    latex_table(desc, overall, tests_hard, art)
    report = {"protocolo": "imperia-v5", "integridade": integrity, "descritivo": desc, "testes_violacaoGrave": tests_hard,
              "testes_H": tests_h, "sonda": {"geral": overall, "curva": curve}, "reparo": repair, "recuperacao": retrieval, "calibracao": calib}
    (art / "tcc_v5_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2, default=float), encoding="utf-8")
    print(f"\nRelatório: {art / 'tcc_v5_report.json'}")


if __name__ == "__main__":
    main()
