{{ config(
    materialized='incremental',
    unique_key='memoria_id'
) }}

SELECT
    memoria_id,
    run_id,
    CASE
        WHEN UPPER(TRIM(tipo_memoria)) IN ('CANONICAL', 'CANONICO') THEN 'CANONICO'
        WHEN UPPER(TRIM(tipo_memoria)) IN ('EPISODIC', 'EPISODICO') THEN 'EPISODICO'
        WHEN UPPER(TRIM(tipo_memoria)) IN ('RECENT', 'RECENTE') THEN 'RECENTE'
        WHEN UPPER(TRIM(tipo_memoria)) IN ('LORE') THEN 'HISTORICA'
        ELSE UPPER(TRIM(tipo_memoria))
    END AS tipo_memoria,
    numero_turno,
    conteudo,
    contagem_tokens,
    -- Métricas de texto
    LENGTH(conteudo) AS tamanho_conteudo_caracteres,
    COALESCE(array_length(fatos_relacionados, 1), 0) AS qtd_fatos_relacionados,
    fatos_relacionados,
    CURRENT_TIMESTAMP AS data_inclusao
FROM {{ ref('base_conhecimento_ia_bronze') }}
