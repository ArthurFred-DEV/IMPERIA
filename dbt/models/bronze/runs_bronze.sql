{{ config(
    materialized='incremental',
    unique_key='run_id'
) }}

SELECT
    id AS run_id,
    {{ clean_string('"scenarioId"') }} AS cenario_run,
    {{ clean_string('"ragMode"') }} AS modo_rag,
    {{ clean_string('status') }} AS status_run,
    "currentTurn" AS turno_atual,
    {{ rename_jsonb_keys('indicators', {
        'economy': 'economia',
        'stability': 'estabilidade',
        'wellbeing': 'bem_estar',
        'popularSupport': 'apoio_popular'
    }) }} AS indicadores,
    "modelConfig" AS configuracao_modelo,
    "benchmarkJobId" AS benchmark_job_id,
    seed,
    "createdAt" AS created_at,
    "updatedAt" AS updated_at
FROM {{ source('imperia_raw', 'Run') }}

{{ incremental_filter('"updatedAt"', 'updated_at') }}
