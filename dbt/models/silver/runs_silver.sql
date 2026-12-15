{{ config(
    materialized='incremental',
    unique_key='run_id'
) }}

SELECT
    run_id,
    cenario_run,
    -- Padronização do modo RAG ('NO_RAG', 'SHAM_RAG', 'RAG')
    CASE
        WHEN UPPER(modo_rag) IN ('NORAG', 'NO_RAG') THEN 'NO_RAG'
        WHEN UPPER(modo_rag) IN ('SHAMRAG', 'SHAM_RAG') THEN 'SHAM_RAG'
        WHEN UPPER(modo_rag) = 'RAG' THEN 'RAG'
        ELSE modo_rag
    END AS modo_rag,
    -- Grupo experimental do benchmark (G1..G5); runs antigas caem no modo RAG
    COALESCE(configuracao_modelo->>'arm', modo_rag) AS grupo_experimental,
    COALESCE((configuracao_modelo->>'repair')::boolean, false) AS reparo_ativo,
    configuracao_modelo->>'model' AS modelo_narrador,
    configuracao_modelo->>'judgeModel' AS modelo_juiz,
    configuracao_modelo->>'protocolVersion' AS versao_protocolo,
    seed,
    -- Status da partida
    CASE
        WHEN status_run = 'VICTORY' THEN 'VITORIA'
        WHEN status_run = 'DEFEAT' THEN 'DERROTA'
        WHEN status_run = 'ACTIVE' THEN 'EM ANDAMENTO'
        WHEN status_run = 'ENDED' THEN 'FINALIZADA'
        ELSE status_run
    END AS status_run,
    -- Turno máximo alcançado
    turno_atual AS ultimo_turno_atingido,
    indicadores,
    -- Desaninhamento dos indicadores socioeconômicos finais
    {{ format_numeric("indicadores->>'economia'") }} AS economia,
    {{ format_numeric("indicadores->>'bem_estar'") }} AS bem_estar,
    {{ format_numeric("indicadores->>'estabilidade'") }} AS estabilidade,
    {{ format_numeric("indicadores->>'apoio_popular'") }} AS apoio_popular,
    -- Saldo geral somado dos indicadores finais
    ROUND(
        {{ format_numeric("indicadores->>'economia'") }} +
        {{ format_numeric("indicadores->>'estabilidade'") }} +
        {{ format_numeric("indicadores->>'bem_estar'") }} +
        {{ format_numeric("indicadores->>'apoio_popular'") }},
        2
    ) AS saldo_indicadores_final,
    -- Timestamps e duração
    CURRENT_TIMESTAMP AS data_inclusao,
    updated_at
FROM {{ ref('runs_bronze') }}
