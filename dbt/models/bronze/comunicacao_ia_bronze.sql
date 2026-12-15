{{ config(
    materialized='incremental',
    unique_key='comunicacao_id'
) }}

SELECT
    id AS comunicacao_id,
    "turnId" AS turno_id,
    CASE
        WHEN {{ clean_string('purpose') }} = 'PROPOSAL'
            THEN 'PROPOSTA DE LEI'
        WHEN {{ clean_string('purpose') }} = 'OUTCOME'
            THEN 'CONSEQUENCIA'
        ELSE {{ clean_string('purpose') }}
    END AS objetivo,
    {{ clean_string('provider') }} AS provedor,
    model AS modelo,
    prompt,
    "rawResponse" AS resposta_bruta,
    "parsedResponse" AS resposta_processada,
    {{ check_zero('"latencyMs"') }} AS latencia_ms,
    {{ check_zero('"inputTokens"') }} AS tokens_entrada,
    {{ check_zero('"outputTokens"') }} AS tokens_saida,
    {{ check_zero('attempt') }} AS numero_tentativa,
    "usedFallback" AS usou_fallback,
    "createdAt" AS created_at
FROM {{ source('imperia_raw', 'GenerationAttempt') }}

{{ incremental_filter('"createdAt"', 'created_at') }}
