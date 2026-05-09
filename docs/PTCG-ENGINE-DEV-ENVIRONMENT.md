# Dev Environment & Phase 1 — Copy/Paste Sections

These two sections are ready to paste into PTCG-ENGINE-REWRITE.md.

- **"Development Environment"** goes into Section 3 (Deployment Model), after the Repo Structure directory tree.
- **"Phase 1"** replaces the existing Phase 1 block in Section 11 (Migration Plan).

---

### Development Environment

Development runs entirely in Docker Compose. The cluster is never touched during active development — it's the deployment target for completed phases, not the inner loop.

The daily development cycle is:

```
save file → tsx watch restarts process → vitest catches regressions (<1s)
feature done → docker compose up confirms it runs in container
phase complete → push to Gitea → Actions builds and deploys to MicroK8s
```

**`Dockerfile.dev`** — simple, no production optimizations, fast to build:

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
EXPOSE 3001
```

**`Dockerfile`** — production, multi-stage, used by Gitea Actions:

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=build /app/data ./data
EXPOSE 3001
CMD ["node", "dist/api/server.js"]
```

**`docker-compose.dev.yml`** — mounts local source so `tsx watch` picks up file changes without a rebuild:

```yaml
services:
  ptcg-engine:
    build:
      context: .
      dockerfile: Dockerfile.dev
    ports:
      - "3001:3001"
    volumes:
      - .:/app
      - /app/node_modules
    environment:
      - NODE_ENV=development
      - PORT=3001
    command: npx tsx watch src/api/server.ts

  ptcg-server:
    image: ptcg-server:latest
    ports:
      - "3000:3000"
```

**`.devcontainer/devcontainer.json`** — VS Code / Cursor opens the repo directly inside the running container:

```json
{
  "name": "ptcg-engine",
  "dockerComposeFile": ["../docker-compose.dev.yml"],
  "service": "ptcg-engine",
  "workspaceFolder": "/app",
  "forwardPorts": [3001],
  "customizations": {
    "vscode": {
      "extensions": [
        "dbaeumer.vscode-eslint",
        "esbenp.prettier-vscode",
        "vitest.explorer"
      ]
    }
  },
  "postCreateCommand": "npm ci"
}
```

**`.dockerignore`** — keeps dev builds fast:

```
node_modules
dist
.git
.devcontainer
*.md
```

To start the dev environment:

```bash
# First time, or after package.json changes
docker compose -f docker-compose.dev.yml up --build

# Every subsequent time
docker compose -f docker-compose.dev.yml up
```

The devcontainer handles the rest if you're in VS Code or Cursor — opening the repo will prompt you to reopen inside the container.

---

### Phase 1 — Repo & Stack Bootstrap
**Duration: 1 week**

Initialize the standalone repo and development environment. No engine logic yet.

**Tasks:**
- [ ] Create `ptcg-engine` repo
- [ ] Initialize `package.json` with Node.js v22 + TypeScript 5.x
- [ ] Configure `tsconfig.json` (NodeNext module resolution, strict mode)
- [ ] Add Fastify + `@fastify/websocket`
- [ ] Add Vitest
- [ ] Add `tsx` as dev dependency
- [ ] Write `Dockerfile.dev` and confirm local build
- [ ] Write `docker-compose.dev.yml` and confirm both services start
- [ ] Write `.devcontainer/devcontainer.json`
- [ ] Write `.dockerignore`
- [ ] Write production `Dockerfile` (multi-stage)
- [ ] Stub `GET /health` endpoint — returns `{ status: 'ok', engine: 'ptcg-engine', version: '0.1.0' }`
- [ ] Confirm: `docker compose -f docker-compose.dev.yml up` starts engine on 3001
- [ ] Confirm: file change → `tsx watch` restarts without container rebuild
- [ ] Confirm: Vitest runs in watch mode inside the container

**Gitea setup deferred to end of Phase 2** — when there is something worth deploying for the first time.

**Success criteria:** `GET /health` returns 200. File changes reflect immediately without restarting compose. Test suite runs on save.
