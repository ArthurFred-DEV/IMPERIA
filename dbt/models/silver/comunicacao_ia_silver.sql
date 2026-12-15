{{ config(
    materialized='incremental',
    unique_key='comunicacao_id'
) }}

WITH dados_tratados AS (
    SELECT
        comunicacao_id,
        turno_id,
        objetivo,
        provedor,
        modelo,
        prompt,
        resposta_bruta,
        COALESCE(
            CASE WHEN pg_input_is_valid(resposta_bruta, 'jsonb') THEN resposta_bruta::jsonb END,
            resposta_processada
        ) AS resposta_json,
        latencia_ms AS latencia_ms_bruta,
        tokens_entrada AS tokens_entrada_brutos,
        tokens_saida AS tokens_saida_brutos,
        numero_tentativa AS numero_tentativa_bruto,
        usou_fallback
    FROM {{ ref('comunicacao_ia_bronze') }}
)

SELECT
    comunicacao_id,
    turno_id,
    objetivo,
    provedor,
    modelo,
    -- Chaves extraidas do JSON da resposta (title, description, governmentMessage, guildReaction, assemblyReaction, memoryReferences)
    {{ to_upper("COALESCE(resposta_json->>'title', resposta_json->>'headline')") }} AS titulo_resposta,
    {{ to_upper("COALESCE(resposta_json->>'description', resposta_json->>'narrative')") }} AS descricao_resposta,
    {{ to_upper("resposta_json->>'governmentMessage'") }} AS mensagem_governo_resposta,
    {{ to_upper("resposta_json->>'guildReaction'") }} AS reacao_guildas_resposta,
    {{ to_upper("resposta_json->>'assemblyReaction'") }} AS reacao_assembleia_resposta,
    {{ to_upper("resposta_json->>'memoryReferences'") }} AS referencias_memoria_resposta,
    resposta_bruta,
    -- Metricas de performance (convertidas de TEXT para numerico)
    CAST(NULLIF(latencia_ms_bruta, '(N/A)') AS INTEGER) AS latencia_ms,
    CAST(NULLIF(tokens_entrada_brutos, '(N/A)') AS INTEGER) AS tokens_entrada,
    CAST(NULLIF(tokens_saida_brutos, '(N/A)') AS INTEGER) AS tokens_saida,
    CAST(NULLIF(numero_tentativa_bruto, '(N/A)') AS INTEGER) AS numero_tentativa,
    usou_fallback,
    CURRENT_TIMESTAMP AS data_inclusao
FROM dados_tratados
