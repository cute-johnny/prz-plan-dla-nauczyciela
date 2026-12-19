# Obraz aplikacji do własnego hostingu. Bez zależności npm i bez kroku build: kopiujemy kod i uruchamiamy server.js.
#   docker build -t prz-plan .
#   docker run -d --name prz-plan -p 8000:8000 -v prz-plan-cache:/app/.cache prz-plan
# Szczegóły: content/WLASNY-SERWER.md (strona /docs → „Własny serwer”).
FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production TZ=Europe/Warsaw
COPY --chown=node:node . .
# .cache/ to lokalna baza (indeks USOS i plany UR); w docker run podłącz tu wolumen, żeby przetrwała restart.
RUN mkdir -p .cache && chown node:node .cache
USER node

EXPOSE 8000
HEALTHCHECK --interval=60s --timeout=5s --start-period=60s \
  CMD wget -q -O /dev/null http://127.0.0.1:8000/api/config || exit 1
CMD ["node", "server.js", "8000", "--host", "0.0.0.0"]
