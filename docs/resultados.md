# Memória e coerência narrativa no ImperIA

Um narrador pode lembrar que o jogador fechou uma mina e ainda assim atribuir esse fechamento a um acordo comercial sem relação com a mina. Para distinguir as duas situações, o TCC mediu a lembrança de decisões e as violações graves de coerência separadamente.

## O experimento

A equipe usou as mesmas dez sementes de simulação em cinco configurações. Cada partida teve 15 turnos. A partir do segundo turno, o modelo respondeu a uma pergunta sobre uma decisão já registrada pelo motor do jogo. Cada grupo reuniu **150 turnos e 140 perguntas**.

| Grupo | Configuração do narrador | Acertos de memória | Turnos com violação grave |
| --- | --- | ---: | ---: |
| G1 | Llama 3.2 3B sem memória | 0/140 | 33/150 (22,0%) |
| G2 | 3B com textos neutros de tamanho semelhante ao contexto recuperado | 0/140 | 25/150 (16,7%) |
| G3 | 3B com recuperação de decisões anteriores (RAG) | 140/140 | 48/150 (32,0%) |
| G4 | 3B com RAG, auditoria e uma tentativa de correção | 140/140 | 13/150 (8,7%) |
| G5 | Llama 3.1 8B sem memória | 0/140 | 30/150 (20,0%) |

A coleta bruta incluiu duas partidas de teste da semente 901, anteriores à versão final do auditor. O recorte do artigo usa as sementes 902 a 911, com 50 partidas, 750 turnos e 700 perguntas no total. Os percentuais da tabela são proporções de turnos, calculadas com os totais de cada grupo.

## Como interpretar os números

**Recuperar uma decisão e usá-la corretamente são tarefas diferentes.** G3 e G4 acertaram todas as perguntas de memória. G3 teve mais violações graves que G1 e G2, mas as diferenças nessas duas comparações não alcançaram significância estatística. O controle G2 ajuda a separar o efeito de receber mais texto do efeito de receber informação relevante.

**O reparo deu ao narrador uma segunda tentativa.** No G4, o auditor pediu 36 reescritas e aceitou 32. A comparação com o modelo maior resultou em 17 turnos graves a menos, ou 56,7% de redução relativa. A taxa caiu de 20,0% para 8,7%, uma diferença de 11,3 pontos percentuais.

**Há limites para generalizar o resultado.** Foram dez partidas por grupo. O teste de Wilcoxon pareado por semente, com correção de Holm, resultou em p = 0,047 para a taxa de turnos graves de G4 contra G5. Para o índice geral de inconsistência, a mesma comparação não atingiu significância (p = 0,19). O auditor que escolheu entre o rascunho e a correção também atribuiu a nota final. Uma verificação independente ajudaria a medir o efeito dessa seleção.

## Onde isso aparece no código

- O [motor de regras](../apps/backend/src/modules/game/rules.engine.ts) determina os efeitos das escolhas.
- O [serviço de memória](../apps/backend/src/modules/memory/memory.service.ts) recupera contexto da partida.
- A [auditoria](../apps/backend/src/modules/audit/audit.service.ts) procura violações e verifica as evidências do juiz.
- O [serviço de partidas](../apps/backend/src/modules/runs/run.service.ts) decide quando solicitar outra resposta e qual versão manter.
- A [configuração do benchmark](../apps/backend/src/modules/benchmark/benchmark.service.ts) define os cinco grupos. A [análise estatística](../analyze_tcc.py) trabalha com as exportações do experimento.

A versão completa do jogo ativa a correção no modo RAG. A demonstração offline reutiliza o motor de regras e a interface com textos fixos. Ela permite experimentar os decretos, mas não reproduz o experimento com modelos de linguagem.

## Referência

FREDERICO, Arthur Rodrigues et al. *ImperIA: avaliação de recuperação contextual (RAG) na mitigação de inconsistência temporal e preservação causal em modelos de linguagem de pequeno porte*. Trabalho de Conclusão de Curso em Ciência da Computação, Centro Universitário de Rio Preto, 2026. Seções 6.2 a 6.6 e discussão das limitações. Contagens verificadas nas exportações de partidas, turnos e perguntas do benchmark v5 da equipe.
