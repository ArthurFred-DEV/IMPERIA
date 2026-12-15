{{ config(materialized='table') }}

WITH metricas_auditoria AS (
    SELECT
        t.run_id,
        -- Media geral de alucinacao (auditoria FINAL, a mesma usada em analyze_tcc.py;
        -- no G4 o rascunho fica em fato_desempenho_turno para medir o reparo)
        ROUND(AVG(a.score_alucinacao_composto)::numeric, 2) AS media_alucinacao_geral,
        -- Media de alucinacao nos turnos 5-15 (todos os marcos ja ocorridos)
        ROUND(AVG(
            CASE WHEN t.numero_turno >= 5 THEN a.score_alucinacao_composto END
        )::numeric, 2) AS media_alucinacao_turnos_finais,
        -- Violacoes graves
        SUM(CASE WHEN a.violacao_grave THEN 1 ELSE 0 END) AS total_violacoes_graves,
        -- Quantidade de turnos sem alucinacao (score = 0)
        SUM(CASE WHEN a.score_alucinacao_composto = 0 THEN 1 ELSE 0 END) AS qtd_turnos_sem_alucinacao
    FROM {{ ref('auditoria_silver') }} a
    INNER JOIN {{ ref('turnos_silver') }} t ON a.turno_id = t.turno_id
    WHERE a.fase = 'AUDITORIA FINAL'
    GROUP BY t.run_id
),

metricas_turnos AS (
    SELECT
        run_id,
        ROUND(AVG(duracao_turno_segundos)::numeric, 2) AS duracao_media_turno_segundos,
        ROUND(SUM(duracao_turno_segundos)::numeric, 2) AS duracao_total_segundos
    FROM {{ ref('turnos_silver') }}
    GROUP BY run_id
),

metricas_memoria AS (
    SELECT
        run_id,
        COUNT(*) AS total_chunks_memoria,
        SUM(CASE WHEN tipo_memoria = 'CANONICO' THEN 1 ELSE 0 END) AS chunks_canonicos,
        SUM(CASE WHEN tipo_memoria = 'EPISODICO' THEN 1 ELSE 0 END) AS chunks_episodicos,
        SUM(CASE WHEN tipo_memoria = 'RECENTE' THEN 1 ELSE 0 END) AS chunks_recentes,
        COALESCE(SUM(CAST(NULLIF(contagem_tokens, '(N/A)') AS INTEGER)), 0) AS tokens_totais_base_rag
    FROM {{ ref('base_conhecimento_ia_silver') }}
    GROUP BY run_id
)

SELECT
    -- Chaves
    r.run_id,
    -- Dimensoes degeneradas
    r.cenario_run,
    r.modo_rag,
    r.grupo_experimental,
    r.reparo_ativo,
    r.modelo_narrador,
    r.modelo_juiz,
    r.versao_protocolo,
    r.seed,
    r.status_run,
    -- Progressao
    r.ultimo_turno_atingido,
    -- Indicadores finais do reino
    r.economia,
    r.estabilidade,
    r.bem_estar,
    r.apoio_popular,
    r.saldo_indicadores_final,
    -- Indicador minimo (gatilho de derrota)
    LEAST(r.economia, r.estabilidade, r.bem_estar, r.apoio_popular) AS indicador_minimo,
    -- Metricas de auditoria / alucinacao
    ma.media_alucinacao_geral,
    ma.media_alucinacao_turnos_finais,
    ma.total_violacoes_graves,
    ma.qtd_turnos_sem_alucinacao,
    -- Metricas de memoria RAG
    mm.total_chunks_memoria,
    mm.chunks_canonicos,
    mm.chunks_episodicos,
    mm.chunks_recentes,
    mm.tokens_totais_base_rag,
    -- Metricas de tempo
    mt.duracao_media_turno_segundos,
    mt.duracao_total_segundos,
    -- Timestamps
    r.updated_at
FROM {{ ref('runs_silver') }} r
LEFT JOIN metricas_auditoria ma ON r.run_id = ma.run_id
LEFT JOIN metricas_turnos mt ON r.run_id = mt.run_id
LEFT JOIN metricas_memoria mm ON r.run_id = mm.run_id
WHERE ultimo_turno_atingido <> 0
