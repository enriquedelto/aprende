#!/usr/bin/env bash
# Despliega el commit actual en el NUC: copia el árbol (git archive), reconstruye y levanta.
# El build corre en el NUC con nohup (sobrevive a cortes de SSH); el log queda en ~/aprende/deploy.log.
# Uso: docker/deploy.sh [host]   (por defecto "nuc"). El .env vive solo en el NUC: ~/aprende/docker/.env
set -euo pipefail
HOST="${1:-nuc}"
VERSION="$(git rev-parse --short HEAD)"
git diff --quiet || echo "Aviso: hay cambios sin commit; se despliega HEAD ($VERSION)"
git archive --format=tar HEAD | ssh "$HOST" 'mkdir -p ~/aprende && tar -x -C ~/aprende'
# tar no borra: quita en el NUC los archivos versionados que estaban en el despliegue anterior y ya no
# están en HEAD (lista en ~/aprende/.deployed-files). Solo toca rutas de esa lista; nunca .env ni data/.
git ls-files | ssh "$HOST" 'cd ~/aprende && cat > .deployed-files.new
  if [ -f .deployed-files ]; then
    sort .deployed-files > .df-old; sort .deployed-files.new > .df-new
    comm -23 .df-old .df-new | while IFS= read -r f; do
      case "$f" in ""|/*|*..*|docker/.env|docker/data/*) continue ;; esac
      [ -f "$f" ] && rm -f -- "$f" && echo "borrado: $f"
    done
    rm -f .df-old .df-new
  fi
  mv .deployed-files.new .deployed-files'
ssh "$HOST" "set -e; cd ~/aprende/docker
  test -f .env || { echo 'Falta ~/aprende/docker/.env (copia .env.example)'; exit 1; }
  mkdir -p data/uploads data/backups data/postgres
  # Después del build se limpia (el disco del NUC va justo): la imagen anterior de Aprende y las capas
  # de build, pero NO el almacén de pnpm (cache mount): así el siguiente build no vuelve a descargar
  # ~830 paquetes. La limpieza no toca imágenes ni cachés de otros proyectos salvo capas de build sin uso.
  nohup sh -c 'start=\$(date +%s); APP_VERSION=$VERSION docker compose up -d --build --remove-orphans; rc=\$?
    docker image prune -f --filter label=app=aprende >/dev/null 2>&1
    docker builder prune -af --filter type=regular >/dev/null 2>&1
    echo \"Duración: \$(( (\$(date +%s) - start) / 60 )) min · disco: \$(df -h / | awk \"NR==2{print \\\$5}\")\"
    echo FIN \$rc' > ~/aprende/deploy.log 2>&1 &
  echo 'Desplegando $VERSION en segundo plano (tail -f ~/aprende/deploy.log)'"
# Espera al final (hasta 30 min) con conexiones cortas: una sola sesión SSH larga se cortaba a veces.
for i in $(seq 1 120); do
  ssh -o ConnectTimeout=10 "$HOST" 'grep -q "^FIN " ~/aprende/deploy.log' 2>/dev/null && break
  sleep 15
done
ssh "$HOST" 'grep -E "ERROR|^Duración|^FIN " ~/aprende/deploy.log | tail -5
  cd ~/aprende/docker && docker compose ps -a --format "{{.Service}}|{{.State}}|{{.Status}}"'
