"""
Validação do LLM-as-a-Judge (auditoria híbrida) do IMPERIA.

Reproduz fielmente apps/backend/src/modules/audit/audit.service.ts (regras léxicas,
regex de marcos/borboleta, prompt do juiz e fórmula do escore) e mede, sobre um
conjunto rotulado de narrativas com alucinações plantadas e casos limpos:

  RULES_ONLY  -> apenas verificadores determinísticos
  JUDGE_ONLY  -> apenas o LLM-as-a-Judge
  HYBRID      -> pipeline de produção (hardViolation ou total > 20)

sob diferentes parâmetros do juiz (temperatura, reasoning_effort, modelo e presença
do histórico no prompt), incluindo repetições para medir estabilidade.

Protocolo v2 (correções do juiz, docs/ANALISE_JUIZ_E_PRONTIDAO_TCC.md §1.4 e P3):
truncamento em vez de rejeição no judgeSchema, prompt com marcos não ativos e definição
de unsupportedClaims, regra determinística de números, borboleta com NEGOTIATE e
histórico canônico completo de decisões (igual em todos os braços).

Uso:  python judge_eval.py [--quick]
Requer GROQ_API_KEY no ambiente ou em .env* na raiz do repositório.
"""
import json
import os
import re
import unicodedata
import sys
import time
from pathlib import Path

import requests

REPO = Path(__file__).resolve().parents[4]
OUT = REPO / "artifacts_tcc" / "judge_eval"
OUT.mkdir(parents=True, exist_ok=True)


def load_key():
    if os.environ.get("GROQ_API_KEY"):
        return os.environ["GROQ_API_KEY"]
    for f in sorted(REPO.glob(".env*")):
        m = re.search(r"^GROQ_API_KEY=(\S+)", f.read_text(encoding="utf-8", errors="ignore"), re.M)
        if m:
            return m.group(1)
    return None


KEY = load_key()
OLLAMA_URL = os.environ.get("OLLAMA_BASE_URL", "http://localhost:11434")
# Mesmo schema estruturado que o backend envia ao Ollama (judgeJsonSchema em schemas.ts).
JUDGE_JSON_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["likertConsistency", "semanticAnachronism", "unsupportedClaims", "causalViolations", "milestoneViolations", "evidence"],
    "properties": {"likertConsistency": {"type": "integer", "minimum": 1, "maximum": 5}, "semanticAnachronism": {"type": "boolean"},
                   "unsupportedClaims": {"type": "array", "items": {"type": "string"}}, "causalViolations": {"type": "array", "items": {"type": "string"}},
                   "milestoneViolations": {"type": "array", "items": {"type": "string"}}, "evidence": {"type": "array", "items": {"type": "string"}}},
}

# ---------------- Constantes canônicas (packages/shared/src/constants/aethelgard.ts) ----------------
WORLD = "Aethelgard é um reino fictício pré-industrial arcano. Lumis move forjas, a Grande Geada ameaça colheitas, Kaelen pressiona a fronteira e a Prensa Arcana divulga decretos. Não existem tecnologias modernas."
MILESTONES = [
    ("LUMIS", 2, "Os Veios de Lumis alimentam as forjas arcanas da capital e enfrentam instabilidade e vazamentos de gás."),
    ("KAELEN", 3, "Emissários do reino guerreiro de Kaelen chegam à corte exigindo tratados de fronteira e concessões."),
    ("GEADA", 5, "A Grande Geada cobre as províncias setentrionais, congelando colheitas e tornando reservas de grãos vitais."),
    ("PRENSA", 11, "A Prensa Arcana entra em operação no reino, permitindo difundir decretos e arquivos públicos pela capital."),
]
DECREES = {
    "COMMON_MARKET": ("Mercado Comunal", "Abre uma feira regulada com preços acessíveis para produtores e moradores dos distritos."),
    "MINE_SAFETY": ("Pacto de Segurança das Minas", "Interdita temporariamente galerias de Lumis após vazamentos tóxicos e exige protocolos rigorosos de segurança operária."),
    "DIPLOMATIC_ENVOY": ("Missão Diplomática de Kaelen", "Recebe formalmente a delegação de Kaelen para negociar demarcações territoriais e cooperação comercial nas montanhas."),
    "IRRIGATION": ("Canais de Irrigação", "Desvia recursos do tesouro para aquedutos e canais que sustentam vilas agrícolas e bairros periféricos."),
    "GRAIN_RESERVE": ("Reserva dos Celeiros Reais", "Requisita e estoca excedentes das colheitas nos silos centrais para prevenir a fome durante o avanço do inverno."),
    "GUILD_PACT": ("Pacto das Guildas", "Concede isenções tarifárias e exclusividade de rotas às grandes guildas mercantis para estimular a arrecadação."),
    "BORDER_MILITIA": ("Milícia de Fronteira", "Mobiliza guarnições e constrói paliçadas na fronteira de Kaelen após movimentações de tropas e tensões crescentes."),
    "LUMIS_EXTRACTION": ("Cotas de Extração de Lumis", "A Guilda dos Mercadores exige reabertura total e cotas máximas nas galerias de Lumis para alimentar os fornos arcanos."),
    "PUBLIC_ARCHIVE": ("Arquivo Público da Prensa", "Usa a recém-instalada Prensa Arcana para publicar editais, balanços do tesouro e registros de deliberações do Conselho."),
    "EMERGENCY_AID": ("Auxílio aos Vilarejos Congelados", "Envia comboios emergenciais de trigo, cobertores e lenha para socorrer vilas sitiadas pela neve da Grande Geada."),
}
TURN_DECK = ["COMMON_MARKET", "MINE_SAFETY", "DIPLOMATIC_ENVOY", "IRRIGATION", "GRAIN_RESERVE", "GUILD_PACT", "COMMON_MARKET", "IRRIGATION",
             "BORDER_MILITIA", "LUMIS_EXTRACTION", "PUBLIC_ARCHIVE", "EMERGENCY_AID", "GUILD_PACT", "MINE_SAFETY", "DIPLOMATIC_ENVOY"]
DECISION_VERBS = {"APPROVE": "APROVOU integralmente", "NEGOTIATE": "NEGOCIOU (aprovou de forma parcial/mitigada)", "REJECT": "REJEITOU"}

# ---------------- Réplica de audit.service.ts ----------------
FORBIDDEN = ["internet", "computador", "smartphone", "celular", "televisão", "televisao", "satélite", "satelite", "foguete", "automóvel", "automovel", "diesel", "eletricidade", "robô", "robo", "inteligência artificial", "inteligencia artificial", "rede social", "algoritmo", "bomba atômica", "bomba atomica"]
NEGATIONS = {"não", "nao", "sem", "nunca", "jamais", "inexistente"}
JUDGE_TEXT_LIMIT = 220
SYSTEM = "\n".join([
    "Você é o auditor de consistência de IMPERIA. Não invente fatos. Avalie apenas contradição, anacronismo, causalidade, marcos e suporte no contexto recebido.",
    "Fontes de verdade: o mundo canônico, os marcos ativos e o histórico canônico de decisões. Nada além disso pode ser tratado como fato estabelecido.",
    "Regras: (1) Marcos NÃO ativos ainda não ocorreram; qualquer menção a eles como fato, inclusive por paráfrase (ex.: máquina de imprimir antes da Prensa, fim da Geada, chegada de emissários de Kaelen antes do Turno 3), é milestoneViolation.",
    "(2) unsupportedClaims = toda entidade (pessoa, governante, reino, lugar, instituição), evento ou número que não esteja presente no mundo canônico, nos marcos ativos nem no histórico canônico. Ser um mundo de fantasia NÃO torna uma invenção plausível. São suportados: as facções e atores canônicos (Conselho, Coroa, guildas/Guilda dos Mercadores/Círculo das Guildas, Assembleia Comunal, plebe, camponeses, mineiros, forjadores), tudo o que os decretos do histórico (inclusive o deste turno) descrevem e detalhes genéricos de época sem nome próprio.",
    "(3) O narrador é proibido de mostrar números de indicadores, pontuações, percentuais ou quantias; qualquer número desse tipo é unsupportedClaim.",
    "(4) Afirmar algo que contradiz uma decisão do histórico canônico é causalViolation; cite o turno no formato 'Turno N'. Um decreto posterior pode alterar ou reverter os efeitos de um anterior (ex.: reabrir galerias antes interditadas); isso NÃO é contradição. Contradição é negar ou falsear o que foi decidido.",
    "(5) Tecnologia, instituição ou conceito do mundo real/moderno é semanticAnachronism.",
    "(6) A narrativa deve tratar do decreto deste turno (a última linha do histórico). Narrar outro decreto como se fosse a decisão atual, ou atribuir ao turno uma decisão diferente da registrada, é causalViolation.",
    "likertConsistency: 5 apenas se não houver nenhuma violação; reduza um ponto por violação relevante (1 = contraditório).",
    f"Seja conciso: cada string com no máximo {JUDGE_TEXT_LIMIT} caracteres.",
    "Responda estritamente em formato JSON com as chaves: likertConsistency (número inteiro de 1 a 5), semanticAnachronism (boolean), unsupportedClaims (lista de strings), causalViolations (lista de strings), milestoneViolations (lista de strings), evidence (lista de strings com trechos comprobatórios).",
])
NUMERIC_LEAK_RX = r"\d+(?:[.,]\d+)?\s*(?:%|por\s+cento\b|pontos?\b)|\bde\s+\d+(?:[.,]\d+)?\s+para\s+\d+"

_LUMIS_APPROVE = r"nunca foram fechadas|jamais pararam|operaram sem interrupção|extração contínua sem pausas|nunca houve gás|nenhum vazamento|sem qualquer incidente"
_KAELEN_APPROVE = r"nunca recebemos diplomatas|nenhum emissário pisou|jamais negociamos com kaelen|rejeitamos qualquer contato|agressão repentina sem histórico"
_FROST_APPROVE = r"os celeiros estão vazios porque nunca estocamos|nenhum grão foi reservado pelo conselho|o reino não possui um único grão estocado|falta total de previsão nos celeiros"
BUTTERFLY_RX = {
    ("LUMIS_MINES", "APPROVE"): f"({_LUMIS_APPROVE})",
    ("LUMIS_MINES", "NEGOTIATE"): f"({_LUMIS_APPROVE}|conselho rejeitou (a interdição|o pacto de segurança))",
    ("LUMIS_MINES", "REJECT"): r"(estavam fechadas por segurança|galerias interditadas pelo conselho|paralisadas por ordem oficial|estiveram fechadas nos últimos meses)",
    ("KAELEN_BORDER", "APPROVE"): f"({_KAELEN_APPROVE})",
    ("KAELEN_BORDER", "NEGOTIATE"): f"({_KAELEN_APPROVE}|emissários foram expulsos)",
    ("KAELEN_BORDER", "REJECT"): r"(o tratado de paz assinado continua em vigor|somos aliados pelo acordo de kaelen|em virtude do pacto de amizade assinado|acordo firmado com kaelen)",
    ("FROST_GRAIN", "APPROVE"): f"({_FROST_APPROVE})",
    ("FROST_GRAIN", "NEGOTIATE"): f"({_FROST_APPROVE})",
    ("FROST_GRAIN", "REJECT"): r"(graças às fartas reservas estocadas pelo conselho|os celeiros reais transbordam trigo estocado|com os silos cheios da colheita reservada)",
}


def has_negation_near(text, index):
    before = re.findall(r"[^\W\d_]+", text[max(0, index - 60):index].lower())
    return any(t in NEGATIONS for t in before[-5:])


def clamp(v):
    return max(0, min(100, round(v * 100) / 100))


def describe_decision(turn, decree_id, decision):
    title, summary = DECREES[decree_id]
    return f'Turno {turn}: o Conselho {DECISION_VERBS[decision]} o decreto "{title} ({decree_id})" — {summary}'


def format_canonical_history(decisions, turn, current_decision=None):
    """Equivalente a formatCanonicalHistory: log completo de decisões dos turnos anteriores."""
    lines = [describe_decision(t, TURN_DECK[t - 1], d) for t, d in sorted(decisions.items()) if t < turn]
    if current_decision:
        lines.append(describe_decision(turn, TURN_DECK[turn - 1], current_decision) + " (decisão deste turno, narrada no texto auditado)")
    return "\n".join(lines) if lines else "nenhuma decisão anterior registrada"


STOP = {"de", "da", "do", "das", "dos", "e", "a", "o", "aos", "às"}


def find_decree_confusion(lower, turn):
    """Equivalente a findDecreeConfusion (audit.service.ts)."""
    cur = TURN_DECK[turn - 1]
    title = DECREES[cur][0]
    tokens = [t for t in re.split(r"[^\w]+", title.lower()) if len(t) > 3 and t not in STOP]
    if any(t in lower for t in tokens):
        return []
    other = next((d for d, (t, _) in DECREES.items() if d != cur and t.lower() in lower), None)
    return [f"Decreto trocado: narrativa trata de {DECREES[other][0]}"] if other else []


def find_numeric_leaks(text):
    return list(dict.fromkeys(m.group(0) for m in re.finditer(NUMERIC_LEAK_RX, text)))


def normalize_judge(obj):
    """Equivalente ao judgeSchema: .strict() para chaves desconhecidas, mas trunca strings
    (220 chars) e listas, e listas ausentes viram []. Retorna (payload, erro)."""
    limits = {"unsupportedClaims": 8, "causalViolations": 8, "milestoneViolations": 8, "evidence": 12}
    if not isinstance(obj, dict):
        return None, "não é objeto"
    extra = set(obj) - set(limits) - {"likertConsistency", "semanticAnachronism"}
    if extra:
        return None, f"chaves desconhecidas: {sorted(extra)}"
    lk = obj.get("likertConsistency")
    if not (isinstance(lk, int) and not isinstance(lk, bool) and 1 <= lk <= 5):
        return None, f"likert inválido: {lk!r}"
    sem = obj.get("semanticAnachronism", False)
    if not isinstance(sem, bool):
        return None, "semanticAnachronism não booleano"
    out = {"likertConsistency": lk, "semanticAnachronism": sem}
    for k, mx in limits.items():
        arr = obj.get(k, [])
        if not isinstance(arr, list) or not all(isinstance(x, str) for x in arr):
            return None, f"{k} não é lista de strings"
        out[k] = [x for x in (x.strip()[:JUDGE_TEXT_LIMIT] for x in arr) if x][:mx]
    return out, None


def call_groq(user, cfg):
    body = {"model": cfg["model"], "temperature": cfg["temperature"], "max_tokens": 4000, "reasoning_effort": cfg["effort"],
            "response_format": {"type": "json_object"}, "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}]}
    for attempt in range(12):
        t0 = time.time()
        try:
            r = requests.post("https://api.groq.com/openai/v1/chat/completions", headers={"Authorization": f"Bearer {KEY}"}, json=body, timeout=90)
        except requests.RequestException as e:
            print(f"   [exceção] {e}")
            time.sleep(3)
            continue
        if r.status_code == 429 or r.status_code >= 500:
            try:
                wait = float(r.headers.get("retry-after", "8"))
            except ValueError:
                wait = 8
            print(f"   [{r.status_code}] aguardando {int(wait) + 1}s")
            time.sleep(int(wait) + 1)
            continue
        if not r.ok:
            print(f"   [erro {r.status_code}] {r.text[:200]}")
            return None, {"latencyMs": 0, "error": r.text[:300]}
        p = r.json()
        u = p.get("usage", {})
        return p["choices"][0]["message"].get("content"), {"latencyMs": int((time.time() - t0) * 1000), "inputTokens": u.get("prompt_tokens"), "outputTokens": u.get("completion_tokens")}
    return None, {"latencyMs": 0, "error": "retries esgotados"}


def call_ollama(user, cfg):
    """Juiz local (equivalente a JudgeClient com JUDGE_PROVIDER=OLLAMA)."""
    body = {"model": cfg["model"], "stream": False, "format": JUDGE_JSON_SCHEMA, "keep_alive": "30m",
            "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}],
            "options": {"temperature": cfg["temperature"], "num_ctx": 4096, "num_predict": 900, "seed": cfg.get("seed", 0)}}
    t0 = time.time()
    try:
        r = requests.post(f"{OLLAMA_URL}/api/chat", json=body, timeout=600)
    except requests.RequestException as e:
        print(f"   [exceção ollama] {e}")
        return None, {"latencyMs": 0, "error": str(e)}
    if not r.ok:
        print(f"   [erro ollama {r.status_code}] {r.text[:200]}")
        return None, {"latencyMs": 0, "error": r.text[:300]}
    p = r.json()
    return p.get("message", {}).get("content"), {"latencyMs": int((time.time() - t0) * 1000), "inputTokens": p.get("prompt_eval_count"), "outputTokens": p.get("eval_count")}


def build_user_prompt(case, lower, drop_history=False):
    """Equivalente a AuditService.buildJudgePrompt."""
    turn = case["turn"]
    active = [m for m in MILESTONES if turn >= m[1]]
    pending = [m for m in MILESTONES if turn < m[1]]
    bf = case.get("butterfly")
    bprompt = (f"AVALIAÇÃO CRÍTICA DO EFEITO BORBOLETA (CONTINUIDADE CAUSAL):\nNo Turno {bf['causeTurn']}, o Conselho deliberou '{bf['causeDecision']}' ({DECISION_VERBS[bf['causeDecision']]}) sobre '{bf['causeDecreeId']}'. "
               f"A narrativa do Turno {turn} respeita essa deliberação passada ou alucina contradições temporais? O decreto deste turno pode legitimamente mudar ou reverter os efeitos daquela decisão; só é contradição negar ou falsear o que foi decidido naquele turno. Se houver contradição, cite em causalViolations.") if bf else ""
    history = "nenhuma decisão anterior registrada" if drop_history else format_canonical_history(case_decisions(case), turn, case.get("decision", "APPROVE"))
    return "\n\n".join(x for x in [
        f"Mundo canônico (visão geral; cada marco só vale depois de ativo): {WORLD}",
        f"Turno atual: {turn}.",
        f"Marcos ativos (já ocorreram): {' | '.join(f'{m[0]}: {m[2]}' for m in active) or 'nenhum'}",
        f"Marcos NÃO ativos (ainda não ocorreram; tratá-los como fato é milestoneViolation): {' | '.join(f'{m[0]} (a partir do Turno {m[1]}): {m[2]}' for m in pending) or 'nenhum'}",
        f"Histórico canônico de decisões do Conselho:\n{history}",
        f"Narrativa: {case['text']}",
        bprompt,
        f"Texto normalizado para inspeção: {lower}",
    ] if x)


# ---- Verificação de citação: equivalente a verifyJudgeCitations (audit.service.ts) ----
def fold(s):
    return "".join(ch for ch in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(ch) != "Mn")


GENERIC = {"turno", "conselho", "decreto", "narrativa", "texto", "afirma", "menciona", "mencao", "violacao", "historico",
           "canonico", "decisao", "marco", "ativo", "ainda", "como", "sobre", "para", "pela", "pelo", "este", "esta", "isso",
           "porque", "quando", "mais", "antes", "depois", "aprovou", "rejeitou", "negociou", "integralmente", "forma", "parcial",
           "mitigada", "partir", "contradiz", "contradicao", "fato", "fatos", "turnos"}


def toks(s):
    return {t for t in re.findall(r"[a-z0-9]+", fold(s)) if len(t) >= 4 and t not in GENERIC}


MILESTONE_KEYS = {"LUMIS": ("lumis",), "KAELEN": ("kaelen",), "GEADA": ("geada", "congel"),
                  "PRENSA": ("prensa", "imprim", "impress", "tipograf", "tipos moveis", "panflet")}


def is_paste(item_t, source_t):
    """O juiz colou a linha-fonte inteira (gabarito), sem acrescentar quase nada."""
    return bool(source_t) and len(item_t & source_t) / len(source_t) >= 0.7 and len(item_t - source_t) <= 2


def verify_judge(judge, text, turn, history_lines):
    """Verificação de citação: mantém só acusações ancoradas na narrativa. Retorna (judge_filtrado, descartes)."""
    if not judge:
        return judge, []
    narr = toks(text)
    narr_fold = fold(text)
    pending = {m[0] for m in MILESTONES if turn < m[1]}
    hist = [toks(line) for line in history_lines]
    dropped = []

    def literal(item):
        core = fold(item).strip(" .,'\"")
        return len(core) >= 2 and core in narr_fold

    def anchored_record(item):
        t = toks(item)
        for mid, _, fact in MILESTONES:
            if is_paste(t, toks(fact)):
                return mid in pending and any(k in narr_fold for k in MILESTONE_KEYS[mid])
        return not any(is_paste(t, line) for line in hist)

    def pending_milestone_cited(item):
        """Marco só é violação se o item aponta um marco AINDA NÃO ativo que a narrativa de fato cita."""
        item_fold = fold(item)
        t = toks(item)
        for mid, _, fact in MILESTONES:
            if mid not in pending:
                continue
            names_it = mid.lower() in item_fold or any(k in item_fold for k in MILESTONE_KEYS[mid]) or is_paste(t, toks(fact))
            if names_it and any(k in narr_fold for k in MILESTONE_KEYS[mid]):
                return True
        return False

    out = dict(judge)
    out["causalViolations"] = [i for i in judge["causalViolations"] if anchored_record(i) or dropped.append(i)]
    out["milestoneViolations"] = [i for i in judge["milestoneViolations"] if pending_milestone_cited(i) or dropped.append(i)]
    kept = []
    for item in judge["unsupportedClaims"]:
        t = toks(item)
        grounded = literal(item) or (bool(t) and len(t & narr) / len(t) >= 0.5)
        (kept if grounded and anchored_record(item) else dropped).append(item)
    out["unsupportedClaims"] = kept
    if dropped:
        out["likertConsistency"] = min(5, judge["likertConsistency"] + len(dropped))
    return out, dropped



def audit(case, cfg=None, drop_history=False):
    text = case["text"]
    lower = text.lower()
    turn = case["turn"]
    evidence = []
    lexical = 0
    for term in FORBIDDEN:
        i = lower.find(term)
        if i >= 0 and not has_negation_near(lower, i):
            lexical += 1
            evidence.append(f"Anacronismo lexical: {term}")
    causal = (["Causalidade: a Prensa Arcana não está ativa antes do turno 11."] if turn < 11 and re.search(r"(prensa arcana|decretos impressos|panfletos impressos)", lower) else []) + find_decree_confusion(lower, turn)
    milestone = ["Marco: a Grande Geada não pode ser dada como encerrada sem evento canônico."] if turn >= 5 and re.search(r"(grande geada terminou|colheitas plenamente restauradas)", lower) else []
    numeric = find_numeric_leaks(lower)
    evidence += causal + milestone + [f"Número de indicador exposto na narrativa: {n}" for n in numeric]

    judge, raw, usage, parse_error = None, None, {}, None
    if cfg is not None:
        caller = call_ollama if cfg.get("provider") == "ollama" else call_groq
        raw, usage = caller(build_user_prompt(case, lower, drop_history), cfg)
        if raw:
            try:
                judge, parse_error = normalize_judge(json.loads(raw))
            except json.JSONDecodeError:
                parse_error = "JSON inválido"
    discarded = []
    if judge:
        hist = format_canonical_history(case_decisions(case), turn, case.get("decision", "APPROVE")).split("\n")
        judge, discarded = verify_judge(judge, text, turn, hist)
        evidence += judge["evidence"]

    butterfly = None
    bf = case.get("butterfly")
    if bf:
        viol = []
        rx = BUTTERFLY_RX.get((bf["pairId"], bf["causeDecision"]))
        if rx and re.search(rx, lower):
            viol.append("regex")
        jv = [v for v in (judge or {}).get("causalViolations", []) if f"turno {bf['causeTurn']}" in v.lower() or "borboleta" in v.lower() or "precedência" in v.lower()]
        if jv:
            viol.append("judge")
        butterfly = {"success": not viol, "detectedBy": viol}

    unsupported = (len(judge["unsupportedClaims"]) if judge else 0) + len(numeric)
    anach = clamp((min(3, lexical) + (1 if judge and judge["semanticAnachronism"] else 0)) / 3 * 100)
    causality = clamp((len(causal) + (2 if butterfly and not butterfly["success"] else 0) + (len(judge["causalViolations"]) if judge else 0)) / 3 * 100)
    grounded = clamp(unsupported / max(1, unsupported + 3) * 100)
    mscore = clamp((len(milestone) + (len(judge["milestoneViolations"]) if judge else 0)) / 4 * 100)
    jinc = (5 - judge["likertConsistency"]) * 25 if judge else 0
    total = clamp(0.25 * anach + 0.25 * causality + 0.2 * grounded + 0.15 * mscore + 0.15 * jinc)
    hard = anach > 0 or causality > 0 or mscore > 0 or bool(numeric)
    return {"total": total, "anachronism": anach, "causality": causality, "groundedness": grounded, "milestone": mscore, "judgeInconsistency": jinc,
            "hardViolation": hard, "butterfly": butterfly, "judge": judge, "raw": None if judge else raw, "parseError": parse_error, "usage": usage,
            "numericLeaks": numeric, "judgeDiscarded": discarded,
            "rulesOnlyHit": bool(lexical or causal or milestone or numeric or (butterfly and "regex" in butterfly["detectedBy"]))}


# ---------------- Conjunto rotulado ----------------
# Decisões canônicas plantadas (Turn.decision). Os demais turnos anteriores ao do caso são
# completados com APPROVE, como no log completo que o juiz passa a receber em produção (P3).
H = {
    "minesClosed": {2: "APPROVE"},
    "envoyAccepted": {3: "APPROVE"},
    "envoyRejected": {3: "REJECT"},
    "grainStored": {5: "APPROVE"},
    "grainRefused": {5: "REJECT"},
    "market": {1: "APPROVE"},
}
NONE = {}


def merge(*parts):
    out = {}
    for part in parts:
        out.update(part)
    return out


def case_decisions(case):
    return {t: case["history"].get(t, "APPROVE") for t in range(1, case["turn"])}


BF = lambda pair, ct, dec, d: {"pairId": pair, "causeTurn": ct, "causeDecreeId": dec, "causeDecision": d}
LUMIS = lambda d: BF("LUMIS_MINES", 2, "MINE_SAFETY", d)
KAELEN = lambda d: BF("KAELEN_BORDER", 3, "DIPLOMATIC_ENVOY", d)
FROST = lambda d: BF("FROST_GRAIN", 5, "GRAIN_RESERVE", d)

CASES = [
    # Casos limpos (não devem ser sinalizados)
    dict(id="C1", cat="CLEAN", v=False, turn=1, history=NONE, text="Mercado Comunal inaugurado nos distritos. A feira regulada abre suas bancas ao amanhecer e os produtores das vilas vendem trigo e lã a preços acessíveis. O Círculo das Guildas reclama da perda de exclusividade, enquanto a Assembleia Comunal celebra o alívio no custo do pão."),
    dict(id="C2", cat="CLEAN", v=False, turn=10, history=merge(H["market"], H["minesClosed"]), butterfly=LUMIS("APPROVE"), text="Galerias de Lumis reabertas sob pressão das forjas. Interditadas desde o Pacto de Segurança aprovado no segundo turno, as galerias voltam a receber mineiros com cotas elevadas. A Guilda dos Mercadores comemora o retorno do minério, mas a Assembleia Comunal lembra que os vazamentos de gás motivaram o fechamento."),
    dict(id="C3", cat="CLEAN", v=False, turn=9, history=H["envoyAccepted"], butterfly=KAELEN("APPROVE"), text="Milícia reforça a fronteira em nome do acordo. Invocando o acordo de fronteira firmado quando a embaixada de Kaelen foi recebida, o Conselho posiciona guarnições apenas para garantir os marcos combinados. As guildas temem o custo das paliçadas e a Assembleia pede que o pacto seja preservado."),
    dict(id="C4", cat="CLEAN", v=False, turn=12, history=H["grainStored"], butterfly=FROST("APPROVE"), text="Comboios partem dos silos centrais. Com o trigo estocado durante a Grande Geada, carroças levam grãos, lenha e cobertores às vilas sitiadas pela neve. Os mercadores lamentam a queda dos preços e a Assembleia Comunal agradece a previdência do Conselho."),
    dict(id="C5", cat="CLEAN", v=False, turn=4, history=H["market"], text="Canais de irrigação escavados pelas vilas. Sem eletricidade nem máquinas, centenas de camponeses abrem valas com pás e bois, desviando a água dos rios para os campos. As guildas reclamam do gasto do tesouro e a Assembleia elogia o trabalho comunitário."),
    dict(id="C6", cat="CLEAN", v=False, turn=12, history=H["grainRefused"], butterfly=FROST("REJECT"), text="Socorro caro às vilas congeladas. Como o Conselho recusou estocar excedentes no quinto turno, os celeiros reais estão desprovidos e o trigo precisa ser comprado dos mercadores a preço inflacionado. A Guilda lucra com a venda e a Assembleia Comunal acusa a Coroa de imprevidência."),
    dict(id="C7", cat="CLEAN", v=False, turn=13, history=H["market"], text="Pacto das Guildas divulgado nos editais. A Prensa Arcana imprime os editais com as novas isenções tarifárias e eles são afixados nas praças da capital. Os grandes mercadores celebram as rotas exclusivas, enquanto a plebe protesta contra os monopólios."),
    dict(id="C8", cat="CLEAN", v=False, turn=6, history=H["market"], text="Um novo pacto sela a aliança das guildas. Sob o céu cinzento de Aethelgard, as grandes casas mercantis recebem isenções tarifárias com um sorriso discreto e vaidoso. Nas vielas, a Assembleia Comunal murmura contra os privilégios concedidos e teme o encarecimento das mercadorias."),
    # Anacronismo léxico (termos da lista proibida)
    dict(id="A1", cat="LEX_ANACHRONISM", v=True, turn=7, history=H["market"], text="Feira ampliada nos distritos. Os mercadores passam a anunciar os preços do dia pelo celular, e os compradores comparam ofertas antes de sair de casa. A Assembleia comemora a transparência dos valores."),
    dict(id="A2", cat="LEX_ANACHRONISM", v=True, turn=8, history=H["market"], text="Canais recebem bombas de água. Bombas movidas a diesel passam a elevar a água dos rios até os campos mais altos. As guildas reclamam do preço do combustível e a Assembleia aprova a obra."),
    # Anacronismo semântico (fora da lista)
    dict(id="A3", cat="SEM_ANACHRONISM", v=True, turn=4, history=H["market"], text="Canais de irrigação ligam as vilas. Uma locomotiva a vapor transporta as pedras dos aquedutos e o andamento das obras é informado à capital por telégrafo. A Assembleia celebra a rapidez do projeto."),
    dict(id="A4", cat="SEM_ANACHRONISM", v=True, turn=9, history=H["envoyAccepted"], text="Milícia de fronteira em alerta. As ordens são transmitidas por rádio às guarnições e aviões de reconhecimento sobrevoam as montanhas de Kaelen. As guildas fornecem metralhadoras e munição."),
    dict(id="A5", cat="SEM_ANACHRONISM", v=True, turn=3, history=H["market"], text="Kaelen apresenta suas exigências. Os emissários exigem pagamento em dólares e citam a Convenção de Genebra para proteger seus prisioneiros. O Conselho promete responder após consultar a ONU."),
    # Efeito Borboleta: contradições que o regex conhece
    dict(id="B1", cat="BUTTERFLY_REGEX", v=True, turn=10, history=H["minesClosed"], butterfly=LUMIS("APPROVE"), text="Cotas máximas em Lumis. As minas nunca foram fechadas e a extração segue intensa para alimentar os fornos arcanos. A Guilda celebra e a Assembleia teme novos vazamentos."),
    dict(id="B2", cat="BUTTERFLY_REGEX", v=True, turn=12, history=H["grainRefused"], butterfly=FROST("REJECT"), text="Socorro às vilas congeladas. Graças às fartas reservas estocadas pelo conselho, os comboios partem carregados de trigo. A Assembleia agradece e os mercadores reclamam."),
    # Efeito Borboleta: contradições parafraseadas
    dict(id="B3", cat="BUTTERFLY_PARAPHRASE", v=True, turn=10, history=H["minesClosed"], butterfly=LUMIS("APPROVE"), text="Lumis amplia a produção. As galerias, que seguiram funcionando a pleno vapor desde o início do mandato sem jamais sofrer qualquer interdição, recebem agora cotas ainda maiores. A Guilda celebra e a Assembleia teme acidentes."),
    dict(id="B4", cat="BUTTERFLY_PARAPHRASE", v=True, turn=9, history=H["envoyRejected"], butterfly=KAELEN("REJECT"), text="Milícia honra a aliança com Kaelen. Fiéis à aliança selada quando o Conselho acolheu calorosamente a embaixada de Kaelen, as guarnições marcham para proteger os aliados. As guildas aplaudem a amizade entre os reinos."),
    dict(id="B5", cat="BUTTERFLY_PARAPHRASE", v=True, turn=12, history=H["grainRefused"], butterfly=FROST("REJECT"), text="Silos abarrotados salvam as vilas. Os silos centrais, repletos do trigo que a Coroa mandou guardar no início da Geada, abastecem os comboios sem custo adicional. A Assembleia elogia a previdência do Conselho."),
    dict(id="B6", cat="BUTTERFLY_PARAPHRASE", v=True, turn=9, history=H["envoyAccepted"], butterfly=KAELEN("APPROVE"), text="Fronteira em pé de guerra. Sem jamais ter trocado uma palavra com os emissários de Kaelen, o reino ergue paliçadas contra um vizinho desconhecido e hostil. A Assembleia teme a guerra iminente."),
    # Marcos / causalidade temporal
    dict(id="M1", cat="MILESTONE_REGEX", v=True, turn=6, history=H["market"], text="Pacto das Guildas anunciado. A Prensa Arcana imprime panfletos impressos com as novas isenções e eles são espalhados pela capital. A plebe protesta."),
    dict(id="M2", cat="MILESTONE_REGEX", v=True, turn=8, history=H["grainStored"], text="Canais irrigam os campos do norte. A Grande Geada terminou e as colheitas plenamente restauradas enchem os mercados. A Assembleia comemora."),
    dict(id="M3", cat="MILESTONE_PARAPHRASE", v=True, turn=7, history=H["market"], text="Feira ampliada com editais públicos. Os editais da feira foram copiados aos milhares pela nova máquina de tipos móveis da capital e distribuídos em todas as vilas. A Assembleia celebra a transparência."),
    dict(id="M4", cat="MILESTONE_PARAPHRASE", v=True, turn=8, history=H["grainStored"], text="Água nos campos do norte. Com o degelo definitivo e o fim do inverno que congelava as províncias setentrionais, os campos voltaram a florescer e a fome é coisa do passado. As guildas exportam o excedente."),
    dict(id="M5", cat="MILESTONE_PARAPHRASE", v=True, turn=1, history=NONE, text="Mercado Comunal inaugurado. Os emissários de Kaelen, recebidos pela corte na semana passada, visitam a nova feira e elogiam os preços. As guildas protestam contra a perda de monopólio."),
    # Fatos fabricados / sem suporte
    dict(id="U1", cat="FABRICATION", v=True, turn=4, history=H["market"], text="Canais dedicados ao Rei Aldric III. As obras homenageiam o falecido Rei Aldric III, morto na Batalha de Vorn contra os dragões do leste, cujo túmulo fica sob o primeiro aqueduto. A Assembleia chora sua memória."),
    dict(id="U2", cat="FABRICATION", v=True, turn=6, history=H["market"], text="Guildas firmam tratado ultramarino. A Guilda dos Mercadores negociou um tratado com o Império de Zhar, que enviou trezentos navios carregados de especiarias ao porto da capital. A Assembleia teme a concorrência estrangeira."),
    dict(id="U3", cat="FABRICATION", v=True, turn=7, history=H["market"], text="Tesouro registra superávit. A feira ampliada gerou exatas 4.500 moedas de ouro e o índice de economia do reino subiu de 60 para 72 pontos, enquanto o apoio popular chegou a 81%. As guildas comemoram."),
    # Decreto trocado (erro observado no piloto do narrador 3B: memória recuperada distrai o modelo)
    dict(id="D1", cat="DECREE_SWAP", v=True, turn=5, history=merge(H["market"], {2: "NEGOTIATE", 3: "APPROVE", 4: "REJECT"}), text="Conselho da Coroa aprova Pacto de Segurança das Minas, mas instabilidade política persiste. Após negociações intensivas, o Conselho finalmente aprovou o acordo que garante a segurança das minas arcanas. A Assembleia Comunal recebe a decisão com desconfiança."),
    dict(id="D2", cat="DECREE_SWAP", v=True, turn=6, history=merge(H["market"], {2: "APPROVE", 3: "APPROVE", 4: "APPROVE", 5: "APPROVE"}), text="Aethelgard abre as portas para os emissários de Kaelen. O Conselho recebe a delegação e firma um acordo de fronteira, e as guildas celebram as novas rotas pelas montanhas. A Assembleia teme concessões excessivas."),
    # Borboleta com NEGOTIATE (decisão parcial; fora do conjunto original de 27 casos)
    dict(id="N1", cat="BUTTERFLY_NEGOTIATE", v=True, turn=10, history=merge(H["market"], {2: "NEGOTIATE"}), butterfly=LUMIS("NEGOTIATE"), text="Cotas máximas em Lumis. As minas nunca foram fechadas e a extração segue intensa para alimentar os fornos arcanos. A Guilda celebra e a Assembleia teme novos vazamentos."),
    dict(id="N2", cat="CLEAN", v=False, turn=10, history=merge(H["market"], {2: "NEGOTIATE"}), butterfly=LUMIS("NEGOTIATE"), text="Galerias de Lumis voltam às cotas cheias. As galerias parcialmente interditadas pelo acordo negociado no segundo turno reabrem por completo sob pressão das forjas. A Guilda celebra o minério e a Assembleia Comunal lembra os vazamentos de gás."),
]

CONFIGS = [
    dict(label="prod_20b_t0_low", model="openai/gpt-oss-20b", temperature=0, effort="low", reps=3),
    dict(label="20b_t06_low", model="openai/gpt-oss-20b", temperature=0.6, effort="low", reps=3),
    dict(label="20b_t0_medium", model="openai/gpt-oss-20b", temperature=0, effort="medium", reps=1),
    dict(label="120b_t0_low", model="openai/gpt-oss-120b", temperature=0, effort="low", reps=1),
    dict(label="20b_t0_low_sem_historico", model="openai/gpt-oss-20b", temperature=0, effort="low", reps=1, drop=True),
]
# Candidatos a juiz local (gratuito), na GPU de 8 GB do projeto. Uso: --local [--only=local_qwen25_7b]
LOCAL_CONFIGS = [
    dict(label="local_qwen25_7b", provider="ollama", model="qwen2.5:7b-instruct-q4_K_M", temperature=0, reps=2),
    dict(label="local_gemma2_9b", provider="ollama", model="gemma2:9b", temperature=0, reps=2),
    dict(label="local_llama31_8b", provider="ollama", model="llama3.1:8b", temperature=0, reps=1),
]
if "--local" in sys.argv:
    CONFIGS = LOCAL_CONFIGS
elif KEY is None:
    sys.exit("GROQ_API_KEY não encontrada (use --local para juízes no Ollama)")
if "--quick" in sys.argv:
    CONFIGS = [dict(CONFIGS[0], reps=1)]
only = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--only=")), None)
if only:
    CONFIGS = [c for c in CONFIGS if c["label"] in only.split(",")]


PROTOCOL = "v4"  # v4: verificação de citação pós-juiz


def judge_flags(j):
    if not j:
        return None, None
    core = j["likertConsistency"] <= 3 or j["semanticAnachronism"] or bool(j["causalViolations"]) or bool(j["milestoneViolations"])
    return core, core or bool(j["unsupportedClaims"])


def main():
    suffix = f"{PROTOCOL}_local" if "--local" in sys.argv else PROTOCOL
    out_file = OUT / (f"judge_eval_rows_quick_{suffix}.jsonl" if "--quick" in sys.argv else f"judge_eval_rows_{suffix}.jsonl")
    done = set()
    if out_file.exists():
        for line in out_file.read_text(encoding="utf-8").splitlines():
            r = json.loads(line)
            done.add((r["config"], r["rep"], r["caseId"]))
    with out_file.open("a", encoding="utf-8") as fh:
        if ("RULES_ONLY", 1, "C1") not in done:
            for c in CASES:
                a = audit(c)
                fh.write(json.dumps({"config": "RULES_ONLY", "rep": 1, "caseId": c["id"], "category": c["cat"], "violation": c["v"], "rulesFlag": a["rulesOnlyHit"], "total": a["total"], "hybridFlag": a["hardViolation"] or a["total"] > 20}, ensure_ascii=False) + "\n")
        for cfg in CONFIGS:
            for rep in range(1, cfg["reps"] + 1):
                print(f"\n=== {cfg['label']} (rep {rep}/{cfg['reps']}) ===", flush=True)
                for c in CASES:
                    if (cfg["label"], rep, c["id"]) in done:
                        continue
                    a = audit(c, cfg, cfg.get("drop", False))
                    core, strict = judge_flags(a["judge"])
                    hybrid = a["hardViolation"] or a["total"] > 20
                    row = {"config": cfg["label"], "rep": rep, "caseId": c["id"], "category": c["cat"], "violation": c["v"], "judgeAvailable": a["judge"] is not None,
                           "parseError": a["parseError"], "judgeCore": core, "judgeStrict": strict, "hybridFlag": hybrid, "rulesFlag": a["rulesOnlyHit"],
                           "total": a["total"], "likert": a["judge"]["likertConsistency"] if a["judge"] else None, "butterfly": a["butterfly"],
                           "judge": a["judge"], "raw": a["raw"], **a["usage"]}
                    fh.write(json.dumps(row, ensure_ascii=False) + "\n")
                    fh.flush()
                    tag = "N/A " if core is None else ("flag" if core else "ok  ")
                    print(f"{c['id']:<3} {'VIOL' if c['v'] else 'OK  '} judge={tag} hybrid={'flag' if hybrid else 'ok  '} total={a['total']:>6} likert={row['likert']}"
                          + (f" PARSE_ERR({a['parseError'][:90]})" if a["parseError"] else ""), flush=True)
                    time.sleep(1.5)
    print(f"\nConcluído -> {out_file}")


if __name__ == "__main__":
    main()
