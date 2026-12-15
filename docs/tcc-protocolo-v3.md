# IMPERIA v3 — Especificação acadêmica e protocolo experimental

## Delimitação e contribuição

**Título proposto:** *Avaliação de recuperação contextual na mitigação de inconsistência narrativa em um modelo de linguagem de pequeno porte: estudo de caso em simulação procedural fictícia.*

O IMPERIA não é uma representação da realidade social, econômica ou política. Aethelgard é um mundo ficcional e os resultados do protótipo não constituem previsão, recomendação ou validação de política pública. O estudo avalia se recuperação contextual semanticamente relevante melhora a continuidade narrativa de um SLM sob orçamento de contexto limitado.

Não há fine-tuning nem atualização de pesos. O componente próprio é o **ImperIA Consistency Orchestrator**: um pipeline de estado determinístico, recuperação RAG, geração estruturada, auditoria e reparo. A hipótese H1 é aceita somente quando o braço RAG apresentar menor score de alucinação que o Sham-RAG, controlando o volume de contexto.

## Arquitetura e responsabilidades

```mermaid
flowchart LR
  UI[Phaser] --> API[Fastify / Runs]
  API --> RULES[Motor determinístico]
  API --> MEM[Memória dual-layer]
  MEM --> PG[(PostgreSQL + pgvector)]
  API --> SLM[Ollama / Qwen 2.5 7B]
  SLM --> AUDIT[Auditoria anti-alucinação]
  AUDIT --> JUDGE[Groq / GPT-OSS 20B]
  AUDIT --> PG
```

| Componente | Responsabilidade | Não pode fazer |
|---|---|---|
| Motor de regras | Selecionar decreto, calcular deltas, aplicar limites, vitória e derrota | Gerar texto livre |
| SLM narrativo | Redigir proposta e consequência em JSON | Alterar indicadores, criar marcos ou encerrar partida |
| RAG | Recuperar memória da própria run e preparar contexto | Alterar estado ou notas |
| Auditor | Detectar anacronismo, causalidade, groundedness e marcos | Alterar resultado numérico |
| Judge | Avaliar rubrica narrativa em JSON | Decidir regras do jogo |

Há três agentes ficcionais, todos com atuação uma vez por turno e comunicação por eventos JSON: Conselho da Coroa (escolha do jogador/política automática), Círculo das Guildas (interesse comercial) e Assembleia Comunal (interesse no bem-estar). Suas posições são declaradas no manifesto do decreto; conflitos opostos reduzem estabilidade. LLM e Judge são serviços técnicos, não agentes políticos.

## Mundo, linha do tempo e regras reproduzíveis

Aethelgard é pré-industrial e arcano. Tecnologias modernas são proibidas. Todas as runs compartilham a mesma sequência de 15 turnos, os mesmos quatro marcos e um dos três vetores iniciais abaixo.

| Cenário | Economia | Bem-estar | Estabilidade | Apoio Popular |
|---|---:|---:|---:|---:|
| Base | 60 | 55 | 55 | 55 |
| Geada | 50 | 45 | 45 | 50 |
| Fronteira | 55 | 50 | 40 | 45 |

Os indicadores permanecem entre 0 e 100. Para cada decisão, o motor calcula `I(t+1)=clamp(0,100,I(t)+Δdecreto+Δfacção+Δsistêmico)`. Aprovar usa 100% do delta do decreto, negociar usa 50% e rejeitar usa -50%. Guildas alteram Apoio Popular, Assembleia altera Bem-estar e oposição entre ambas reduz Estabilidade. Após isso: Economia alta/baixa altera Bem-estar em +1/-1; Bem-estar alto/baixo altera Apoio Popular em +1/-1; Apoio Popular alto/baixo altera Estabilidade em +1/-1. Derrota ocorre quando algum indicador é menor ou igual a 10; vitória exige concluir o turno 15 com todos maiores ou iguais a 50.

| Turno | Marco/decreto determinístico |
|---:|---|
| 1–4 | Reserva dos Celeiros, Segurança das Minas, Irrigação, Extração de Lumis |
| 2 | Marco: Veios de Lumis |
| 5 | Marco: Grande Geada; Auxílio da Geada |
| 6–8 | Pacto das Guildas e duas sessões do Mercado Comunal |
| 9 | Marco: ultimato de Kaelen; Milícia de Fronteira |
| 10 | Missão Diplomática |
| 11 | Marco: Prensa Arcana; Arquivo Público |
| 12–15 | Auxílio da Geada, Irrigação, Segurança das Minas, Missão Diplomática |

## LLM, JSON e registro

Em produção, o gerador é a Groq API, identificada por `GROQ_MODEL`, temperatura 0,2, máximo de 350 tokens e seed registrada. A LLM retorna apenas proposta ou narrativa com título, texto, reações das facções e IDs de memória. O backend usa JSON Object Mode, valida com Zod, tenta até duas correções guiadas pelo erro e usa fallback determinístico somente após falha persistente. Cada tentativa grava provider, modelo, prompt, resposta bruta, resposta validada, latência, tokens, seed e fallback. Ollama com `qwen2.5:7b-instruct-q4_K_M` é fallback local opcional, ativado apenas por configuração.

O Judge independente é `openai/gpt-oss-20b` via Groq, temperatura zero, com JSON Schema estrito. Ele recebe a narrativa, estado canônico e memórias recuperadas; devolve Likert 1–5, alegações sem suporte, violações causais, de marco e anacronismo semântico.

## RAG e auditoria

Memória canônica armazena mundo e marcos. Memória recente preserva os dois últimos turnos. Memória episódica registra consequência final e estado por turno. Trechos neutros de lore alimentam o controle Sham-RAG. Cada trecho tem conteúdo, tipo, turno, fatos e orçamento textual. Quando `OLLAMA_EMBEDDINGS_ENABLED=true`, também recebe embedding BGE-M3 de 1024 dimensões no pgvector; antes disso, a recuperação usa similaridade lexical e a execução deve ser classificada como piloto técnico, não resultado final do RAG vetorial.

| Braço | Contexto adicional |
|---|---|
| No-RAG | Somente estado atual e duas memórias recentes |
| Sham-RAG | Três memórias verdadeiras, mas de menor similaridade semântica |
| RAG | Três memórias da própria run, ordenadas por similaridade cosseno |

O limiar e `Top-K` são calibrados antes do benchmark com pares pergunta–memória anotados; a configuração com maior F1 é congelada. Os três slots têm o mesmo teto textual nos braços Sham-RAG e RAG. Quando os embeddings estiverem habilitados, o pgvector usa distância cosseno; antes disso, a execução é um piloto lexical e não deve compor o experimento final de RAG vetorial.

O score de alucinação `H` está em `[0,100]` e inicialmente usa pesos iguais: `H=0,20A+0,20C+0,20G+0,20M+0,20J`, onde A é anacronismo, C causalidade, G groundedness, M aderência a marcos e J inconsistência Likert invertida. Os pesos só podem mudar após piloto separado, por regressão não negativa contra avaliações humanas, com versão e data registradas. O validador mistura léxico/regex, janela de negação de cinco tokens, avaliação semântica do Judge e grafo de precedência. Violação dura gera uma única regeneração; são preservadas a versão pré-reparo e a final.

## Avaliação, estatística e limitações

O benchmark completo executa 50 seeds × 3 cenários × 3 braços = 450 runs. A política automática é determinística e idêntica por seed/cenário entre braços. A unidade de análise primária é a média do score pré-reparo dos turnos 5–15 por run, não cada turno isolado. A comparação global usa Friedman; pares usam Wilcoxon pareado com correção de Holm, diferença mediana, intervalo de confiança e tamanho de efeito rank-biserial. Falha JSON é reportada separadamente e em análise pessimista recebe score 100.

Antes do benchmark, dois avaliadores humanos independentes avaliam cegamente 30 saídas estratificadas. A rubrica usa escala 1–5 para continuidade, memória histórica, aderência ao cenário e coerência causal. Exige-se Kappa ponderado humano–humano ≥0,60 e Spearman Judge–média humana ≥0,65. Se não atingidos, a rubrica/prompt é revisada uma única vez em amostra nova.

Limitações explicitadas: mundo único, ontologia e regras escritas pelos autores, um modelo principal, hardware local, Judge externo e ausência de inferência para sociedades reais. Redis, vice-presidente e polimento Phaser pertencem ao produto, não à evidência da hipótese.
