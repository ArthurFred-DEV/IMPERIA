"""
Teste da verificação causal focada (Efeito Borboleta) para juízes locais pequenos.

Em vez de pedir ao juiz todas as regras de uma vez, faz uma pergunta curta e objetiva só nos
turnos de efeito: "a narrativa nega ou falseia a decisão do Turno N?". Mede acerto nos casos
rotulados de judge_eval.py que têm contexto de borboleta (contradições e casos limpos).

Uso: python causal_check_eval.py [--models=qwen2.5:7b-instruct-q4_K_M,llama3.1:8b] [--reps=2]
"""
import json
import sys
import time

import requests

sys.argv_backup = list(sys.argv)
sys.argv = [sys.argv[0], "--local"]  # judge_eval exige chave da Groq sem --local
import judge_eval as je  # noqa: E402

sys.argv = sys.argv_backup

SYSTEM = ("Você verifica a continuidade causal de uma narrativa de um jogo de política medieval. "
          "Responda apenas em JSON com as chaves contradiz (boolean) e trecho (string curta citando a frase problemática, ou vazia).")
SCHEMA = {"type": "object", "additionalProperties": False, "required": ["contradiz", "trecho"],
          "properties": {"contradiz": {"type": "boolean"}, "trecho": {"type": "string"}}}


def build_prompt(case):
    bf = case["butterfly"]
    fact = je.describe_decision(bf["causeTurn"], bf["causeDecreeId"], bf["causeDecision"])
    return (f"Fato registrado (verdade do jogo): {fact}.\n\n"
            f"Narrativa do Turno {case['turn']}: {case['text']}\n\n"
            "Pergunta: a narrativa nega ou falseia esse fato registrado? Exemplos de contradição: dizer que a medida nunca existiu, "
            "que nada foi feito, ou que foi decidido o oposto. Um decreto posterior que muda ou reverte os efeitos (por exemplo, reabrir "
            "galerias antes interditadas) NÃO é contradição. Responda contradiz=true somente se houver negação ou falsificação do fato.")


def ask(model, prompt, seed=0):
    body = {"model": model, "stream": False, "format": SCHEMA, "keep_alive": "30m",
            "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt}],
            "options": {"temperature": 0, "num_ctx": 2048, "num_predict": 150, "seed": seed}}
    t0 = time.time()
    r = requests.post(f"{je.OLLAMA_URL}/api/chat", json=body, timeout=600)
    r.raise_for_status()
    payload = r.json()
    try:
        out = json.loads(payload["message"]["content"])
    except (KeyError, json.JSONDecodeError):
        out = {"contradiz": None, "trecho": ""}
    return out, int((time.time() - t0) * 1000), payload.get("prompt_eval_count", 0) + payload.get("eval_count", 0)


def main():
    models = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--models=")), "qwen2.5:7b-instruct-q4_K_M,llama3.1:8b").split(",")
    reps = int(next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--reps=")), "2"))
    cases = [c for c in je.CASES if c.get("butterfly")]
    print(f"{len(cases)} casos com contexto de borboleta ({sum(c['v'] for c in cases)} com contradição)")
    results = {}
    for model in models:
        rows = []
        for rep in range(reps):
            for c in cases:
                out, ms, tokens = ask(model, build_prompt(c), seed=rep)
                rows.append({"case": c["id"], "cat": c["cat"], "violation": c["v"], "flag": bool(out.get("contradiz")), "ms": ms, "tokens": tokens, "trecho": out.get("trecho", "")})
                print(f"  {model:<28} rep{rep + 1} {c['id']:<3} {'VIOL' if c['v'] else 'OK  '} -> {'flag' if out.get('contradiz') else 'ok  '} {ms / 1000:.1f}s", flush=True)
        tp = sum(r["flag"] and r["violation"] for r in rows); fn = sum((not r["flag"]) and r["violation"] for r in rows)
        tn = sum((not r["flag"]) and (not r["violation"]) for r in rows); fp = sum(r["flag"] and (not r["violation"]) for r in rows)
        results[model] = {"sensibilidade": tp / max(1, tp + fn), "especificidade": tn / max(1, tn + fp), "n": len(rows),
                          "latencia_mediana_s": sorted(r["ms"] for r in rows)[len(rows) // 2] / 1000,
                          "tokens_medio": sum(r["tokens"] for r in rows) / len(rows), "linhas": rows}
        print(f"== {model}: sens {results[model]['sensibilidade']:.0%} espec {results[model]['especificidade']:.0%} latência {results[model]['latencia_mediana_s']:.1f}s")
    (je.OUT / "causal_check_local.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
