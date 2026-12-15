{# Macro para renomear/traduzir chaves de uma coluna JSONB #}
{% macro rename_jsonb_keys(column_name, key_mapping) -%}
    jsonb_build_object(
        {% for old_key, new_key in key_mapping.items() %}
            '{{ new_key }}', {{ column_name }}->'{{ old_key }}'{% if not loop.last %},{% endif %}
        {% endfor %}
    )
{%- endmacro %}

{# Macro opcional para extrair campos do JSONB diretamente como colunas separadas tipadas #}
{% macro extract_jsonb_field(column_name, field_name, cast_type='text') -%}
    CAST({{ column_name }}->>'{{ field_name }}' AS {{ cast_type }})
{%- endmacro %}
