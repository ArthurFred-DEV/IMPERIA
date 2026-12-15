{# Macro para converter valor para string, aplicar maiúsculas, remover espaços e tratar nulos #}
{% macro to_upper(column_name, default_value='(N/A)') -%}
    COALESCE(UPPER(TRIM(CAST({{ column_name }} AS TEXT))), '{{ default_value }}')
{%- endmacro %}

{# Macro para converter valor para string, maiúsculas, remover caracteres especiais e tratar nulos #}
{% macro clean_string(column_name, default_value='(N/A)') -%}
    COALESCE(
        NULLIF(UPPER(REGEXP_REPLACE(TRIM(CAST({{ column_name }} AS TEXT)), '[^a-zA-Z0-9 ]', '', 'g')), ''),
        '{{ default_value }}'
    )
{%- endmacro %}

{# Macro para limpar string, maiúsculas, remover caracteres especiais e trocar 0/nulos por '(N/A)' #}
{% macro check_zero(column_name, default_value='(N/A)') -%}
    COALESCE(
        NULLIF(
            NULLIF(
                UPPER(REGEXP_REPLACE(TRIM(CAST({{ column_name }} AS TEXT)), '[^a-zA-Z0-9 ]', '', 'g')),
                ''
            ),
            '0'
        ),
        '{{ default_value }}'
    )
{%- endmacro %}

{# Macro para formatar valores numericos para 2 casas decimais #}
{% macro format_numeric(column_name, decimal_places=2, default_value=0.00) -%}
    COALESCE(ROUND(CAST(NULLIF(NULLIF(TRIM(CAST({{ column_name }} AS TEXT)), ''), '(N/A)') AS NUMERIC), {{ decimal_places }}), {{ default_value }})
{%- endmacro %}
