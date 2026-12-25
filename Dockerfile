FROM node:24-alpine AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY pyproject.toml README.md ./
COPY src/ src/
COPY --from=web /app/src/evolyvision/static/ src/evolyvision/static/
RUN pip install --no-cache-dir '.[app]' \
    && useradd --uid 10001 --no-create-home evolyvision \
    && install -d -o evolyvision -g evolyvision /donnees
USER evolyvision
# Uniquement joignable par le Caddy du réseau Docker : l'adresse du visiteur vient de lui.
ENV FORWARDED_ALLOW_IPS=* PYTHONUNBUFFERED=1
VOLUME /donnees
EXPOSE 8200
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://127.0.0.1:8200/api/sante', timeout=4)"]
CMD ["evolyvision", "serveur", "--hote", "0.0.0.0", "--donnees", "/donnees"]
