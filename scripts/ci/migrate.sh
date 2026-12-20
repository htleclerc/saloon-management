#!/usr/bin/env bash
# Apply SQL migrations in file-name order, tracking them in public.schema_migrations.
# Usage: DATABASE_URL=postgres://... [APPLY=true] scripts/ci/migrate.sh <migrations-dir>
set -euo pipefail

DIR="${1:?migrations directory required}"
APPLY="${APPLY:-false}"

if [ -z "${DATABASE_URL:-}" ]; then
    echo "DATABASE_URL is not set (add it as a secret of the GitHub environment)." >&2
    exit 1
fi

PSQL=(psql "$DATABASE_URL" --quiet --no-psqlrc --set ON_ERROR_STOP=1)

"${PSQL[@]}" -c "CREATE TABLE IF NOT EXISTS public.schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);"

applied=$("${PSQL[@]}" -At -c "SELECT name FROM public.schema_migrations ORDER BY name;")

pending=()
for file in $(ls "$DIR"/*.sql | sort); do
    name=$(basename "$file")
    if ! grep -qx "$name" <<<"$applied"; then
        pending+=("$file")
    fi
done

echo "Already applied: $(wc -l <<<"$applied" | tr -d ' ') file(s)"
echo "Pending: ${#pending[@]} file(s)"
for file in "${pending[@]:-}"; do
    [ -n "$file" ] && echo "  - $(basename "$file")"
done

{
    echo "### Migrations (${APPLY} apply)"
    echo "Pending: ${#pending[@]}"
    for file in "${pending[@]:-}"; do [ -n "$file" ] && echo "- $(basename "$file")"; done
} >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

if [ "$APPLY" != "true" ]; then
    echo "Dry run: nothing applied. Re-run with apply=true to apply."
    exit 0
fi

for file in "${pending[@]:-}"; do
    [ -n "$file" ] || continue
    name=$(basename "$file")
    echo "Applying $name ..."
    # Each file runs in its own transaction together with its tracking row
    {
        echo "BEGIN;"
        cat "$file"
        echo
        echo "INSERT INTO public.schema_migrations (name) VALUES ('$name');"
        echo "COMMIT;"
    } | "${PSQL[@]}"
done

echo "Done."
