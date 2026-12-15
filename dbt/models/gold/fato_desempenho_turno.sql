{{ config(materialized='table') }}

WITH auditoria_draft AS (
    SELECT
        turno_id,
        score_alucinacao_composto AS score_alucinacao_draft,
        classificacao_desempenho  AS classificacao_draft,
        violacao_grave            AS violacao_grave_draft,
        qtd_evidencias            AS qtd_evidencias_draft,
        score_anacronismo         AS score_anacronismo_draft,
        score_causalidade         AS score_causalidade_draft,
        score_fundamentacao       AS score_fundamentacao_draft,
        score_marco_historico     AS score_marco_historico_draft,
        score_pontuacao_juiz      AS score_pontuacao_juiz_draft
    FROM {{ ref('auditoria_silver') }}
    WHERE fase = 'RASCUNHO DE AUDITORIA'
),

auditoria_final AS (
    SELECT
        turno_id,
        score_alucinacao_composto AS score_alucinacao_final,
        classificacao_desempenho  AS classificacao_final,
        violacao_grave            AS violacao_grave_final,
        qtd_evidencias            AS qtd_evidencias_final,
        reparo_tentado,
        reparo_aceito,
        juiz_disponivel,
        tokens_juiz
    FROM {{ ref('auditoria_silver') }}
    WHERE fase = 'AUDITORIA FINAL'
)

SELECT
    t.turno_id,
    r.run_id,
    t.numero_turno,
    t.decreto_lei,
    r.cenario_run,
    r.modo_rag,
    r.grupo_experimental,
    t.decisao_usuario,
    t.status_turno,
    t.economia_anterior,
    t.economia_posterior,
    t.delta_economia,
    t.estabilidade_anterior,
    t.estabilidade_posterior,
    t.delta_estabilidade,
    t.bem_estar_anterior,
    t.bem_estar_posterior,
    t.delta_bem_estar,
    t.apoio_popular_anterior,
    t.apoio_popular_posterior,
    t.delta_apoio_popular,
    t.delta_total_turno,
    ad.score_alucinacao_draft,
    ad.classificacao_draft,
    ad.violacao_grave_draft,
    ad.qtd_evidencias_draft,
    ad.score_anacronismo_draft,
    ad.score_causalidade_draft,
    ad.score_fundamentacao_draft,
    ad.score_marco_historico_draft,
    ad.score_pontuacao_juiz_draft,
    af.score_alucinacao_final,
    af.classificacao_final,
    af.violacao_grave_final,
    af.qtd_evidencias_final,
    ROUND(
        COALESCE(ad.score_alucinacao_draft, 0) -
        COALESCE(af.score_alucinacao_final, 0),
        2
    ) AS reducao_alucinacao_pos_reparo,
    af.reparo_tentado,
    af.reparo_aceito,
    af.juiz_disponivel,
    af.tokens_juiz,
    t.duracao_turno_segundos
FROM {{ ref('turnos_silver') }} t
LEFT JOIN {{ ref('runs_silver') }} r ON t.run_id = r.run_id
LEFT JOIN auditoria_draft ad ON t.turno_id = ad.turno_id
LEFT JOIN auditoria_final af ON t.turno_id = af.turno_id
