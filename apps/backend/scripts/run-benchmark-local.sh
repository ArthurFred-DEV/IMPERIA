#!/usr/bin/env bash
# Inicie o Compose e baixe o modelo G5 antes de incluir o grupo de 8B.
set -euo pipefail
cd "$(dirname "$0")/../../.."
exec docker compose exec -T backend npm run benchmark --workspace @imperia/backend -- "$@"
