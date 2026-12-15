{# Macro para filtro de carga incremental baseada em data de atualização #}
{# source_column: nome da coluna na tabela de ORIGEM (ex: "updatedAt") #}
{# target_column: nome da coluna renomeada na tabela DESTINO/dbt (ex: updated_at) #}
{% macro incremental_filter(source_column, target_column=none, lookback_days=0) -%}
    {%- set target_col = target_column if target_column is not none else source_column -%}
    {% if is_incremental() %}
        WHERE {{ source_column }} > (
            SELECT COALESCE(MAX({{ target_col }}), '1970-01-01'::timestamp)
            FROM {{ this }}
        )
        {% if lookback_days > 0 %}
            - INTERVAL '{{ lookback_days }} days'
        {% endif %}
    {% endif %}
{%- endmacro %}
