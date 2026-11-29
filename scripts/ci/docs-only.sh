#!/usr/bin/env bash
# P2-02 — detecta si el diff del PR/push es exclusivamente documental.
# Salida: docs_only=true|false en $GITHUB_OUTPUT.
# Fail-safe: si no se puede calcular el diff, devuelve false (se ejecutan los tests).
set -u

base="${BASE_SHA:-}"
if [ -z "$base" ] || [ "$base" = "0000000000000000000000000000000000000000" ]; then
  echo "docs_only=false"
  exit 0
fi

if ! files=$(git diff --name-only "$base"...HEAD 2>/dev/null); then
  echo "docs_only=false"
  exit 0
fi

if [ -z "$files" ]; then
  echo "docs_only=false"
  exit 0
fi

docs_only=true
while IFS= read -r file; do
  case "$file" in
    *.md) ;;
    hidria_coding_team/reports/*) ;;
    hidria_coding_team/tasks/*) ;;
    hidria_coding_team/decisions/*) ;;
    *) docs_only=false; break ;;
  esac
done <<< "$files"

echo "docs_only=$docs_only" >> "${GITHUB_OUTPUT:-/dev/stdout}"
