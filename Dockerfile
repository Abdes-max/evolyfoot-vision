FROM node:24-alpine AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY pyproject.toml README.md requirements.txt ./
COPY src/ src/
COPY --from=web /app/src/evolyvision/static/ src/evolyvision/static/
# Versions et empreintes figées (requirements.txt, voir README) : rien d'autre n'est téléchargé.
RUN pip install --no-cache-dir --require-hashes -r requirements.txt \
    && pip install --no-cache-dir --no-deps --no-build-isolation --no-index . \
    && pip check \
    && useradd --uid 10001 --no-create-home evolyvision \
    && install -d -o evolyvision -g evolyvision /donnees
# Reconnaissance du ballon et du joueur : RF-DETR nano, licence Apache 2.0, version et empreinte figées.
ADD --chmod=644 --checksum=sha256:b7ac65b911fdb07b2f3f17b4a4e3bfada76e202f8b9c536b91159945c9fea7e1 \
  https://huggingface.co/onnx-community/rfdetr_nano-ONNX/resolve/eae21cee0687a91bcf9fa071605c48d7705d2d91/onnx/model_int8.onnx \
  /app/ballon.onnx
ENV EVOLYVISION_MODELE=/app/ballon.onnx ORT_DISABLE_TELEMETRY=1
USER evolyvision
# Uniquement joignable par le Caddy du réseau Docker : l'adresse du visiteur vient de lui.
ENV FORWARDED_ALLOW_IPS=* PYTHONUNBUFFERED=1
VOLUME /donnees
EXPOSE 8200
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://127.0.0.1:8200/api/sante', timeout=4)"]
CMD ["evolyvision", "serveur", "--hote", "0.0.0.0", "--donnees", "/donnees"]
