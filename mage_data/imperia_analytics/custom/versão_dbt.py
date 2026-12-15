import subprocess
import sys

if 'custom' not in globals():
    from mage_ai.data_preparation.decorators import custom


@custom
def install_dbt_packages(*args, **kwargs):
    cmd = [
        sys.executable,
        "-m",
        "pip",
        "install",
        "--upgrade",
        "dbt-core>=1.9.0",
        "dbt-postgres>=1.9.0",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    print(res.stdout)
    if res.stderr:
        print(res.stderr)
    return "Instalação concluída"
