{{ config(
    materialized='incremental',
    unique_key='auditoria_id'
) }}

WITH scores_calculados AS (
    SELECT
        auditoria_id,
        turno_id,
        fase,
        (fase = 'AUDITORIA FINAL') AS is_auditoria_final,
        total AS score_total_original,
        anacronismo AS score_anacronismo,
        causalidade AS score_causalidade,
        fundamentacao AS score_fundamentacao,
        marco_historico AS score_marco_historico,
        pontuacao_juiz AS score_pontuacao_juiz,
        -- Índice de alucinação H: usa o total calculado pelo backend (audit.service.ts),
        -- H = 0,25*A + 0,25*C + 0,20*G + 0,15*M + 0,15*J, o mesmo do artigo. Recalcular aqui com
        -- outros pesos fazia o H do dbt divergir do H usado no reparo e na análise estatística.
        ROUND(total::numeric, 2) AS score_alucinacao_composto,
        COALESCE((juiz_bruto->>'judgeAvailable')::boolean, false) AS juiz_disponivel,
        COALESCE((juiz_bruto->>'repairAttempted')::boolean, false) AS reparo_tentado,
        COALESCE((juiz_bruto->>'repairAccepted')::boolean, false) AS reparo_aceito,
        COALESCE((juiz_bruto->'judgeUsage'->>'inputTokens')::int, 0) + COALESCE((juiz_bruto->'judgeUsage'->>'outputTokens')::int, 0) AS tokens_juiz,
        violacao_grave,
        COALESCE(jsonb_array_length(CASE WHEN jsonb_typeof(evidencias) = 'array' THEN evidencias ELSE NULL END), 0) AS qtd_evidencias,
        CURRENT_TIMESTAMP AS data_inclusao
    FROM {{ ref('auditoria_bronze') }}
)

SELECT
    auditoria_id,
    turno_id,
    fase,
    is_auditoria_final,
    score_total_original,
    score_anacronismo,
    score_causalidade,
    score_fundamentacao,
    score_marco_historico,
    score_pontuacao_juiz,
    score_alucinacao_composto,
    juiz_disponivel,
    reparo_tentado,
    reparo_aceito,
    tokens_juiz,
    -- Faixas do HUD e do artigo: verde ≤ 20, amarelo 21–50, vermelho > 50
    CASE
        WHEN score_alucinacao_composto <= 20 THEN 'VERDE'
        WHEN score_alucinacao_composto <= 50 THEN 'AMARELO'
        ELSE 'VERMELHO'
    END AS classificacao_desempenho,
    violacao_grave,
    qtd_evidencias,
    data_inclusao
FROM scores_calculados
