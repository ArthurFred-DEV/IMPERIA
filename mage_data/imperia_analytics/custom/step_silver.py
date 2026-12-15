import subprocess

if 'custom' not in globals():
    from mage_ai.data_preparation.decorators import custom


@custom
def run_dbt_models(*args, **kwargs):
    # Comando dbt apontando para o diretório e target pretendidos
    cmd = [
        "dbt",
        "run",
        "--project-dir",
        "/home/src/imperia_analytics/dbt",
        "--profiles-dir",
        "/home/src/imperia_analytics/dbt",
        "--select",
        "silver",
        "--target",
        "dev",
    ]

    # Executa e exibe a saída nos logs em tempo real
    result = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        check=False,
    )

    print(result.stdout)

    if result.returncode != 0:
        print(result.stderr)
        raise RuntimeError(f"A execução do dbt falhou com o código {result.returncode}")

    return "Camada Bronze executada com sucesso"
