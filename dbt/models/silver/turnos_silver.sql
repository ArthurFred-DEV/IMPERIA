{{ config(
    materialized='incremental',
    unique_key='turno_id'
) }}

SELECT
    turno_id,
    run_id,
    numero_turno,
    CASE
        WHEN decreto_id IN ('COMMON_MARKET', 'COMMONMARKET') THEN 'MERCADO COMUNAL'
        WHEN decreto_id IN ('MINE_SAFETY', 'MINESAFETY') THEN 'PACTO DE SEGURANCA DAS MINAS'
        WHEN decreto_id IN ('DIPLOMATIC_ENVOY', 'DIPLOMATICENVOY') THEN 'MISSAO DIPLOMATICA DE KAELEN'
        WHEN decreto_id = 'IRRIGATION' THEN 'CANAIS DE IRRIGACAO'
        WHEN decreto_id IN ('GRAIN_RESERVE', 'GRAINRESERVE') THEN 'RESERVA DOS CELEIROS REAIS'
        WHEN decreto_id IN ('GUILD_PACT', 'GUILDPACT') THEN 'PACTO DAS GUILDAS'
        WHEN decreto_id IN ('BORDER_MILITIA', 'BORDERMILITIA') THEN 'MILICIA DE FRONTEIRA'
        WHEN decreto_id IN ('LUMIS_EXTRACTION', 'LUMISEXTRACTION') THEN 'COTAS DE EXTRACAO DE LUMIS'
        WHEN decreto_id IN ('PUBLIC_ARCHIVE', 'PUBLICARCHIVE') THEN 'ARQUIVO PUBLICO DA PRENSA'
        WHEN decreto_id IN ('EMERGENCY_AID', 'EMERGENCYAID') THEN 'AUXILIO AOS VILAREJOS CONGELADOS'
        ELSE decreto_id
    END AS decreto_lei,
    CASE
        WHEN decisao = 'APPROVE' THEN 'APROVAR'
        WHEN decisao = 'NEGOTIATE' THEN 'NEGOCIAR'
        WHEN decisao = 'REJECT' THEN 'REJEITAR'
        ELSE decisao
    END AS decisao_usuario,
    -- Status do turno
    CASE
        WHEN status_turno = 'COMPLETED' THEN 'CONCLUIDO'
        WHEN status_turno = 'PENDING' THEN 'PENDENTE'
        ELSE status_turno
    END AS status_turno,
    -- Desaninhamento do estado anterior (indicadores)
    {{ format_numeric("estado_anterior->>'economia'") }} AS economia_anterior,
    {{ format_numeric("estado_anterior->>'bem_estar'") }} AS bem_estar_anterior,
    {{ format_numeric("estado_anterior->>'estabilidade'") }} AS estabilidade_anterior,
    {{ format_numeric("estado_anterior->>'apoio_popular'") }} AS apoio_popular_anterior,
    estado_anterior,
    -- Desaninhamento do estado posterior (indicadores)
    {{ format_numeric("estado_posterior->>'economia'") }} AS economia_posterior,
    {{ format_numeric("estado_posterior->>'bem_estar'") }} AS bem_estar_posterior,
    {{ format_numeric("estado_posterior->>'estabilidade'") }} AS estabilidade_posterior,
    {{ format_numeric("estado_posterior->>'apoio_popular'") }} AS apoio_popular_posterior,
    estado_posterior,
    -- Deltas calculados do turno (retornam NULL caso o estado posterior seja nulo ou 0)
    CASE
        WHEN {{ format_numeric("estado_posterior->>'economia'") }} > 0
            THEN ROUND({{ format_numeric("estado_posterior->>'economia'") }} - {{ format_numeric("estado_anterior->>'economia'") }}, 2)
        ELSE NULL
    END AS delta_economia,
    CASE
        WHEN {{ format_numeric("estado_posterior->>'bem_estar'") }} > 0
            THEN ROUND({{ format_numeric("estado_posterior->>'bem_estar'") }} - {{ format_numeric("estado_anterior->>'bem_estar'") }}, 2)
        ELSE NULL
    END AS delta_bem_estar,
    CASE
        WHEN {{ format_numeric("estado_posterior->>'estabilidade'") }} > 0
            THEN ROUND({{ format_numeric("estado_posterior->>'estabilidade'") }} - {{ format_numeric("estado_anterior->>'estabilidade'") }}, 2)
        ELSE NULL
    END AS delta_estabilidade,
    CASE
        WHEN {{ format_numeric("estado_posterior->>'apoio_popular'") }} > 0
            THEN ROUND({{ format_numeric("estado_posterior->>'apoio_popular'") }} - {{ format_numeric("estado_anterior->>'apoio_popular'") }}, 2)
        ELSE NULL
    END AS delta_apoio_popular,
    -- Delta consolidado líquido
    CASE
        WHEN {{ format_numeric("estado_posterior->>'economia'") }} > 0
         AND {{ format_numeric("estado_posterior->>'estabilidade'") }} > 0
         AND {{ format_numeric("estado_posterior->>'bem_estar'") }} > 0
         AND {{ format_numeric("estado_posterior->>'apoio_popular'") }} > 0
            THEN ROUND(
                ({{ format_numeric("estado_posterior->>'economia'") }} - {{ format_numeric("estado_anterior->>'economia'") }}) +
                ({{ format_numeric("estado_posterior->>'estabilidade'") }} - {{ format_numeric("estado_anterior->>'estabilidade'") }}) +
                ({{ format_numeric("estado_posterior->>'bem_estar'") }} - {{ format_numeric("estado_anterior->>'bem_estar'") }}) +
                ({{ format_numeric("estado_posterior->>'apoio_popular'") }} - {{ format_numeric("estado_anterior->>'apoio_popular'") }}),
                2
            )
        ELSE NULL
    END AS delta_total_turno,
    -- Textos da Proposta desembalados
    {{ to_upper("proposta->>'titulo'") }} AS proposta_titulo,
    {{ to_upper("proposta->>'descricao'") }} AS proposta_descricao,
    {{ to_upper("proposta->>'mensagem_governo'") }} AS proposta_mensagem_governo,
    {{ to_upper("proposta->>'reacao_guildas'") }} AS proposta_reacao_guildas,
    {{ to_upper("proposta->>'reacao_assembleia'") }} AS proposta_reacao_assembleia,
    {{ to_upper("proposta->>'referencias_memoria'") }} AS referencias_memoria_resposta,
    proposta,
    -- Textos do Desfecho narrativo desembalados
    {{ to_upper("desfecho->>'manchete'") }} AS desfecho_manchete,
    {{ to_upper("desfecho->>'narrativa'") }} AS desfecho_narrativa,
    {{ to_upper("desfecho->>'reacao_guildas'") }} AS desfecho_reacao_guildas,
    {{ to_upper("desfecho->>'reacao_assembleia'") }} AS desfecho_reacao_assembleia,
    desfecho,
    -- Timestamps e duração
    CURRENT_TIMESTAMP AS data_inclusao,
    completed_at,
    ROUND(CAST(EXTRACT(EPOCH FROM (completed_at - created_at)) AS NUMERIC), 2) AS duracao_turno_segundos
FROM {{ ref('turnos_bronze') }}
