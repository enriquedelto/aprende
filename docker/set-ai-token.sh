#!/usr/bin/env bash
# Activa la IA en el servidor con tu suscripción de Claude (o una API key) y la comprueba.
#   1) En una terminal:  claude setup-token   → copia el token (sk-ant-oat01-…)
#   2) bash docker/set-ai-token.sh [host]      → pégalo cuando lo pida (no se ve al escribir)
#      En el propio NUC: bash docker/set-ai-token.sh localhost   (o pásalo por stdin: … < archivo)
# El token solo se guarda en ~/aprende/docker/.env del servidor (permisos 600); nunca en el repo.
set -euo pipefail
HOST="${1:-nuc}"
if [ -t 0 ]; then
  read -rsp "Pega el token de 'claude setup-token' (o una API key sk-ant-api…) y pulsa Intro: " TOKEN; echo
else
  IFS= read -r TOKEN || true
fi
# Terminals may wrap a paste in bracketed-paste markers (ESC[200~ … ESC[201~) or add control
# characters and spaces; a token only has letters, digits, "-" and "_".
TOKEN="$(printf '%s' "$TOKEN" | sed 's/\x1b\[20[01]~//g' | tr -cd 'A-Za-z0-9_-')"
case "$TOKEN" in
  sk-ant-oat*) KEY=CLAUDE_CODE_OAUTH_TOKEN; BACKEND=subscription ;;
  sk-ant-api*) KEY=ANTHROPIC_API_KEY; BACKEND=api ;;
  *)
    # Say what arrived without revealing it: the first characters are the fixed prefix at most.
    echo "Eso no parece un token de Claude (debe empezar por sk-ant-). Recibido: ${#TOKEN} caracteres, empieza por «${TOKEN:0:7}»." >&2
    [ -z "$TOKEN" ] && echo "No llegó nada: si Ctrl+V no pega en esta terminal, prueba con clic derecho o Ctrl+Mayús+V." >&2
    exit 1 ;;
esac
# On the NUC itself there is no need to go through SSH.
if [ "$HOST" = localhost ] || [ "$HOST" = "$(hostname)" ]; then RUN=(bash -c); else RUN=(ssh "$HOST"); fi
# The token travels on stdin, never on a command line.
printf '%s\n' "$TOKEN" | "${RUN[@]}" "set -e; cd ~/aprende/docker; IFS= read -r T; umask 077
  awk -v k=$KEY -v b=$BACKEND -v t=\"\$T\" 'BEGIN{fk=0; fb=0}
    \$0 ~ \"^\" k \"=\" {print k \"=\" t; fk=1; next}
    /^AI_BACKEND=/ {print \"AI_BACKEND=\" b; fb=1; next}
    {print}
    END{if(!fk) print k \"=\" t; if(!fb) print \"AI_BACKEND=\" b}' .env > .env.tmp && mv .env.tmp .env
  docker compose up -d web worker >/dev/null 2>&1
  echo 'Token guardado; comprobando…'
  docker compose exec -T worker sh -c 'cd /app/apps/worker && node --import tsx src/ai-check.ts'"
