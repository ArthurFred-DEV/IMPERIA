{{ config(
    materialized='incremental',
    unique_key='memoria_id'
) }}

SELECT
    id AS memoria_id,
    "runId" AS run_id,
    CASE
        WHEN {{ clean_string('kind') }} = 'CANONICAL'
            THEN 'CANONICO'
        WHEN {{ clean_string('kind') }} = 'EPISODIC'
            THEN 'EPISODICO'
        WHEN {{ clean_string('kind') }} = 'RECENT'
            THEN 'RECENTE'
    END AS tipo_memoria,
    {{ check_zero('"turnNumber"') }} AS numero_turno,
    content AS conteudo,
    {{ check_zero('"tokenCount"') }} AS contagem_tokens,
    "factIds" AS fatos_relacionados,
    embedding,
    "createdAt" AS created_at
FROM {{ source('imperia_raw', 'MemoryChunk') }}

{{ incremental_filter('"createdAt"', 'created_at') }}
