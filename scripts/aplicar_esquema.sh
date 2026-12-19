#!/usr/bin/env bash
# Aplica database/*.sql por ordem numérica, parando no primeiro erro.
# Uso: DATABASE_URL=postgresql://... ./scripts/aplicar_esquema.sh
# Só para uma base NOVA: os ficheiros não são idempotentes (inserem seeds).
set -euo pipefail
: "${DATABASE_URL:?defina DATABASE_URL}"
cd "$(dirname "$0")/../database"
for f in $(ls [0-9][0-9]_*.sql | sort); do
  echo "→ $f"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$f"
done
echo "Esquema aplicado."
