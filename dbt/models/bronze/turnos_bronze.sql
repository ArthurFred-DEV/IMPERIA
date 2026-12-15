{{ config(
    materialized='incremental',
    unique_key='turno_id'
) }}

SELECT
    id AS turno_id,
    "runId" AS run_id,
    "turnNumber" AS numero_turno,
    {{ clean_string('"decreeId"') }} AS decreto_id,
    {{ clean_string('decision') }} AS decisao,
    {{ clean_string('status') }} AS status_turno,
    {{ rename_jsonb_keys('"stateBefore"', {
        'economy': 'economia',
        'stability': 'estabilidade',
        'wellbeing': 'bem_estar',
        'popularSupport': 'apoio_popular'
    }) }} AS estado_anterior,
    {{ rename_jsonb_keys('"stateAfter"', {
        'economy': 'economia',
        'stability': 'estabilidade',
        'wellbeing': 'bem_estar',
        'popularSupport': 'apoio_popular'
    }) }} AS estado_posterior,
    {{ rename_jsonb_keys('proposal', {
        'title': 'titulo',
        'description': 'descricao',
        'guildReaction': 'reacao_guildas',
        'assemblyReaction': 'reacao_assembleia',
        'memoryReferences': 'referencias_memoria',
        'governmentMessage': 'mensagem_governo'
    }) }} AS proposta,
    {{ rename_jsonb_keys('outcome', {
        'headline': 'manchete',
        'narrative': 'narrativa',
        'guildReaction': 'reacao_guildas',
        'assemblyReaction': 'reacao_assembleia',
        'memoryReferences': 'referencias_memoria'
    }) }} AS desfecho,
    retrieval AS recuperacao,
    "createdAt" AS created_at,
    "completedAt" AS completed_at
FROM {{ source('imperia_raw', 'Turn') }}

{{ incremental_filter('"createdAt"', 'created_at') }}
