#!/bin/zsh
# Отдельная база для оценки продукта, без изменений pilot.db.
set -eu
cd "${0:A:h}"
umask 077
mkdir -p backend/runtime
export LOXITO_DEMO=0 LOXITO_PORT=8060
export DATABASE="$PWD/backend/runtime/preview.db"
export LOXITO_MAILBOX="$PWD/backend/runtime/letters.key"
export LOXITO_PREVIEW=1
exec zsh loxito.command
