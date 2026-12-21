# One file, two images: `--target api` (HTTP server) and `--target worker` (ingest queue consumer).
# Build from the api/ folder:  docker build --target api -t docdesk-api api

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Skip onnxruntime's optional GPU download; the embeddings run on CPU.
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npx tsc -p tsconfig.build.json

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production ONNXRUNTIME_NODE_INSTALL_CUDA=skip
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# Both the API (embeds each question) and the worker (embeds documents) need the model, so download it
# at build time: containers start fast and never need to reach huggingface.co.
RUN node -e "import('@huggingface/transformers').then(m => m.pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2')).then(() => console.log('model cached'))"
USER node

FROM runtime AS api
EXPOSE 3001
CMD ["node", "dist/server.js"]

FROM runtime AS worker
CMD ["node", "dist/worker.js"]
