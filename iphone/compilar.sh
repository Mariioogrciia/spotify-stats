#!/bin/bash
# Lanza una orden, guarda todo lo que dice y, si falla, enseña los errores juntos en el resumen de GitHub.
registro=$(mktemp)
"$@" > "$registro" 2>&1
codigo=$?
if [ $codigo -ne 0 ]; then
  errores=$(grep -E 'error:|✘|recorded an issue|BUILD FAILED|ARCHIVE FAILED' "$registro" | sed "s#$PWD/##g" | awk '!v[$0]++' | head -80)
  [ -n "$errores" ] || errores=$(tail -40 "$registro")
  errores=${errores//'%'/'%25'}
  echo "::error title=Falla $1::${errores//$'\n'/%0A}"
fi
grep -E '^::notice|warning:|passed after|BUILD|ARCHIVE' "$registro" | sort -u | tail -60
exit $codigo
