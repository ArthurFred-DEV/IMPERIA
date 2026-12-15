{{ config(
    materialized='incremental',
    unique_key='auditoria_id'
) }}

SELECT
    id AS auditoria_id,
    "turnId" AS turno_id,
    CASE
        WHEN {{ clean_string('phase') }} = 'FINAL'
            THEN 'AUDITORIA FINAL'
        WHEN {{ clean_string('phase') }} = 'DRAFT'
            THEN 'RASCUNHO DE AUDITORIA'
        ELSE {{ clean_string('phase') }}
    END AS fase,
    {{ format_numeric('total') }} AS total,
    {{ format_numeric('anachronism') }} AS anacronismo,
    {{ format_numeric('causality') }} AS causalidade,
    {{ format_numeric('groundedness') }} AS fundamentacao,
    {{ format_numeric('milestone') }} AS marco_historico,
    {{ format_numeric('"judgeScore"') }} AS pontuacao_juiz,
    "hardViolation" AS violacao_grave,
    evidence AS evidencias,
    "rawJudge" AS juiz_bruto,
    "createdAt" AS created_at
FROM {{ source('imperia_raw', 'Audit') }}

{{ incremental_filter('"createdAt"', 'created_at') }}
