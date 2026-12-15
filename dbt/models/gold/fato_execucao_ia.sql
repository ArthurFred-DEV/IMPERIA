{{ config(materialized='table') }}

SELECT
    -- Chaves
    c.comunicacao_id,
    c.turno_id,
    r.run_id,
    t.numero_turno,
    -- Dimensoes degeneradas
    r.cenario_run,
    r.modo_rag,
    -- Contexto da chamada
    c.objetivo,
    c.provedor,
    c.modelo,
    -- Conteudo gerado pela IA
    c.titulo_resposta,
    c.descricao_resposta,
    c.mensagem_governo_resposta,
    c.reacao_guildas_resposta,
    c.reacao_assembleia_resposta,
    c.referencias_memoria_resposta,
    -- Metricas de performance
    c.latencia_ms,
    c.tokens_entrada,
    c.tokens_saida,
    COALESCE(c.tokens_entrada, 0) + COALESCE(c.tokens_saida, 0) AS tokens_totais,
    -- Resiliencia
    c.numero_tentativa,
    (c.numero_tentativa > 1) AS precisou_reparo,
    c.usou_fallback
FROM {{ ref('comunicacao_ia_silver') }} c
LEFT JOIN {{ ref('turnos_silver') }} t ON c.turno_id = t.turno_id
LEFT JOIN {{ ref('runs_silver') }} r ON t.run_id = r.run_id
WHERE r.run_id IS NOT NULL
