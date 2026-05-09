# Pokémon TCG Engine Rewrite
## Architecture, Migration Plan, Timelines & AI Prompts

---

## Table of Contents

1. [Vision & Goals](#1-vision--goals)
2. [Current State Assessment](#2-current-state-assessment)
3. [Deployment Model](#3-deployment-model)
4. [Target Architecture](#4-target-architecture)
5. [The Three-Layer Model](#5-the-three-layer-model)
6. [Attack Pattern System](#6-attack-pattern-system)
7. [Marker System](#7-marker-system)
8. [REST API Surface](#8-rest-api-surface)
9. [Set Import Pipeline](#9-set-import-pipeline)
10. [Rules Alignment (Judge Ball)](#10-rules-alignment-judge-ball)
11. [Migration Plan](#11-migration-plan)
12. [Timeline Estimates](#12-timeline-estimates)
13. [AI Prompts](#13-ai-prompts)
14. [Open Questions & Risks](#14-open-questions--risks)

---

## 1. Vision & Goals

### The Problem with the Current Architecture

The current engine is effectively **"cards are the engine"**. Each card's `reduceEffect()` method contains game logic — weakness checks, damage application, condition handling, prize logic. This means:

- Correctness depends on every card author reimplementing the same rules the same way
- There is no single place to audit "does this engine follow the rules"
- Bugs in one card are not caught by anything structural
- New card implementations require understanding the internals of the effect system
- Importing new sets means writing code, not data

### The Target

**"Engine owns the rules. Cards own the text. Patterns own the behavior."**

- Cards are pure JSON data — importable from any external source, no code
- Attack patterns are named, registered, reusable logic units
- The engine pipeline is an explicit ordered sequence of named steps
- Markers are the universal language for ongoing effects and conditions
- New set releases are a data operation, not a code operation

### Design Principles for This Rewrite

This engine is being built **solo**, as a **standalone game-core service** in its own repository. Every design decision should reflect that context:

- **Separate repo, not a subfolder.** The game core lives independently. It has its own `package.json`, its own CI, its own release cycle. The existing frontend consumes it as a service — not as a shared module.
- **Drop-in replacement.** The engine must be swappable without requiring changes to the existing socket/server/bot/replay layers. The existing system continues running in parallel until the new engine is proven at parity.
- **API-first.** The engine exposes game state and action dispatch over HTTP/WebSocket. The frontend should not need to understand engine internals to render a game. If REST proves too slow for real-time game events, WebSocket streaming is the fallback — but the API contract stays the same.
- **TypeScript on modern Node.js.** TypeScript offers the performance, type safety, and ecosystem fit that this domain needs. Target Node.js LTS (v22+). No Bun, no Deno — just Node + TypeScript, compiled and run with `tsx` or `ts-node` for development, and `tsc` for production builds.

### Goals

| Goal | Measure |
|---|---|
| Cards are pure data | Zero TypeScript in card files |
| Patterns are testable in isolation | Unit tests require no game instance |
| New set import is automated | `npx import-set {code}` with human review only for novel attacks |
| Engine is rules-auditable | Attack pipeline maps 1:1 to Judge Ball attack steps |
| Expanded support is additive | No engine changes required for older sets |
| Engine is independently deployable | Runs in its own container, own port, no shared process with frontend |
| Frontend is engine-agnostic | All game data fetched via API — no direct state access |

---

## 2. Current State Assessment

### What Exists Today

The current engine (`ptcg-server/src/game/`) is a pure TypeScript state machine. Its core design is sound:

- Immutable state — reducers return new state objects
- Effects as data — card abilities emit plain effect objects
- Prompts as yield points — player decisions suspend the effect chain
- Cards as listeners — passive abilities register effect listeners on the store

### What Needs to Change

#### Critical (affects game correctness)

| Issue | Description |
|---|---|
| **Confusion timing** | Confusion resolves post-damage in current code; should resolve pre-damage (attacker flips before dealing damage) |
| **Simultaneous KO** | No handling for both Active Pokémon KO'd in same attack; attacking player should take prizes first |
| **Between-turns ordering** | Burn flip, poison damage, sleep flip must resolve in correct sequence |

#### Structural (affects maintainability)

| Issue | Description |
|---|---|
| **Logic in card bodies** | Each card reimplements weakness, damage, condition logic |
| **No explicit pipeline** | Attack resolution emerges from store fan-out, not an ordered function |
| **No pattern registry** | Reusable logic lives in prefabs but is imported directly, not registered by name |
| **No condition registry** | Conditional logic ("if opponent has Stadium") is scattered across card files |
| **Prize count hardcoded** | "1 prize for EX/V/VMAX" is inferred at KO time, not driven by card data |
| **GX/VSTAR enforcement** | Once-per-game relies on card authors remembering to check; not enforced by engine |

#### Missing (features not yet modeled)

| Issue | Description |
|---|---|
| `BeforeAttackEffect` hook | No guaranteed pre-attack trigger for Abilities |
| `AfterAttackEffect` hook | No post-attack trigger for defending-side Abilities |
| Tera mechanic | Not modeled as a marker |
| Tag Team prize counts | 3-prize KOs not handled |
| ACE SPEC once-per-game | Not enforced structurally |

### What Stays Unchanged (in the existing system)

The following layers of the existing system are **not touched**. They continue running against the old engine until the new engine is at parity, at which point the socket layer is re-pointed.

- `store.ts` / `store-handler.ts` — dispatch loop
- State model — `State`, `Player`, `PokemonCardList`, `CardMarker`
- Prompt system — entirely preserved
- Serializer — entirely preserved
- Server / socket layer — never touched during migration
- Bot system — interacts via actions, not card code
- Replay system — unchanged

---

## 3. Deployment Model

### The New Engine Is a Separate Service

The game core is its own repository (`ptcg-engine` or similar). It runs in its own Docker container, on its own port, and exposes game state via HTTP and WebSocket. The existing frontend talks to it the same way it would talk to any backend service.

```
┌─────────────────────────┐       HTTP / WebSocket        ┌─────────────────────────┐
│   Existing Frontend     │ ◄──────────────────────────── │   ptcg-engine (new)     │
│   (ptcg-client)         │                               │   Node.js + TypeScript  │
│                         │                               │   Port: 3001            │
└─────────────────────────┘                               └─────────────────────────┘
                                                                       │
┌─────────────────────────┐                               ┌────────────▼────────────┐
│   Existing Backend      │                               │   Game State Store      │
│   (ptcg-server, old)    │  ← runs in parallel during    │   (in-memory, per game) │
│   Port: 3000            │    migration                  └─────────────────────────┘
└─────────────────────────┘
```

### Parallel Operation

Both engines run simultaneously during the migration. Traffic can be split by game format, by feature flag, or by explicit opt-in. The new engine does not replace the old one until it passes parity tests for the target format.

### Repo Structure

The new engine lives in its own repository. This keeps it clean, independently versioned, and free of the existing codebase's constraints.

```
ptcg-engine/
├── src/
│   ├── api/              ← HTTP + WebSocket server
│   ├── engine/           ← attack and between-turns pipelines
│   ├── patterns/         ← attack pattern registry + implementations
│   ├── markers/          ← marker registry + resolution rules
│   ├── conditions/       ← condition evaluator registry
│   └── cards/            ← card registry (reads from /data)
├── data/
│   └── sets/             ← committed card JSON per set
├── tools/
│   └── import-set/       ← CLI for set import
├── tests/
│   ├── unit/
│   └── integration/
├── Dockerfile
├── package.json
└── tsconfig.json
```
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

### Technology Stack

| Concern | Choice | Rationale |
|---|---|---|
| Runtime | Node.js v22 LTS | Current LTS, native ESM, stable |
| Language | TypeScript 5.x | Type safety, performance, ecosystem fit |
| HTTP server | Fastify | Faster than Express; schema validation built in |
| WebSocket | `ws` via Fastify plugin | Lightweight; no socket.io overhead |
| Build | `tsc` for production, `tsx` for dev | No Bun/Deno dependency |
| Test runner | Vitest | Fast, native TS, compatible with Jest API |
| Card data | Committed JSON files in `/data/sets/` | No DB required for read-only card data |
| Game state | In-memory Map per game session | Games are short; persistence is the frontend's concern |

### `tsconfig.json` Baseline

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "exactOptionalPropertyTypes": true,
    "noUncheckedIndexedAccess": true,
    "outDir": "dist",
    "rootDir": "src",
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

---

## 4. Target Architecture

### System Overview

```
┌─────────────────────────────────────────────────────────────┐
│                        IMPORT TIME                          │
│                      (once per set)                         │
│                                                             │
│  TCG API JSON                                               │
│       ↓                                                     │
│  Normalizer ── maps API fields to card schema               │
│       ↓                                                     │
│  Pattern Matcher ── maps attack text → pattern + params     │
│       ↓                                                     │
│  Validator ── confirms all patterns/markers registered      │
│       ↓                                                     │
│  Resolved Card JSON ── committed to /data/sets/{set}/       │
└──────────────────────────────┬──────────────────────────────┘
                               │
                    committed static files
                               │
┌──────────────────────────────▼──────────────────────────────┐
│                         RUNTIME                             │
│                       (every game)                          │
│                                                             │
│  Card Registry ── loads committed JSON on startup           │
│       ↓                                                     │
│  Pattern Registry ── name → logic unit                      │
│       ↓                                                     │
│  Marker Registry ── name → resolution rule + timing         │
│       ↓                                                     │
│  Engine Pipeline ── explicit ordered attack steps           │
│       ↓                                                     │
│  REST / WebSocket API ── game state exposed to frontend     │
└─────────────────────────────────────────────────────────────┘
```

### Directory Structure (Target)

```
ptcg-engine/src/
│
├── api/
│   ├── server.ts                 ← Fastify app bootstrap
│   ├── routes/
│   │   ├── games.ts              ← POST /games, GET /games/:id
│   │   ├── actions.ts            ← POST /games/:id/actions
│   │   └── state.ts              ← GET /games/:id/state
│   └── ws/
│       └── game-socket.ts        ← WebSocket per game session
│
├── engine/
│   ├── attack-pipeline.ts
│   ├── between-turns-pipeline.ts
│   ├── damage-resolver.ts
│   └── condition-resolver.ts
│
├── patterns/
│   ├── pattern-registry.ts
│   ├── tier1/
│   │   ├── damage-only.ts
│   │   ├── damage-discard-energy.ts
│   │   ├── damage-plus-condition.ts
│   │   ├── damage-flip-coins.ts
│   │   └── ...
│   ├── tier2/
│   └── tier3/
│
├── markers/
│   ├── marker-registry.ts
│   ├── conditions/
│   │   ├── poisoned.ts
│   │   ├── burned.ts
│   │   ├── paralyzed.ts
│   │   ├── asleep.ts
│   │   └── confused.ts
│   ├── abilities/
│   │   ├── bench-barrier.ts
│   │   ├── tera.ts
│   │   └── safeguard.ts
│   └── tools/
│       ├── choice-belt.ts
│       ├── rocky-helmet.ts
│       └── plus-power.ts
│
├── conditions/
│   ├── condition-registry.ts
│   └── evaluators/
│       ├── opponent-has-stadium.ts
│       ├── bench-count.ts
│       └── ...
│
└── cards/
    └── card-registry.ts          ← loads /data/sets/**/*.json on startup

data/
└── sets/
    ├── tef/
    │   ├── metadata.json
    │   ├── cards.json            ← resolved, committed
    │   └── raw-api.json          ← cached API response
    └── twm/

tools/
└── import-set/
    ├── index.ts                  ← CLI entry point
    ├── fetcher.ts
    ├── normalizer.ts
    ├── matchers/
    ├── validator.ts
    ├── reporter.ts
    └── writer.ts
```

---

## 5. The Three-Layer Model

### Layer 1 — Card Data (JSON)

Cards are pure data records. No code, no logic, no imports. Fully portable — the same JSON works against any version of the engine.

```json
{
  "id": "tef-58",
  "name": "Charizard ex",
  "hp": 330,
  "type": ["Fire"],
  "weakness": [{ "type": "Water", "modifier": "×2" }],
  "resistance": [],
  "retreat": 3,
  "prizeCount": 2,
  "tags": ["ex"],
  "attacks": [
    {
      "name": "Burning Darkness",
      "cost": ["Fire", "Fire", "Colorless"],
      "damage": 180,
      "pattern": "damage-plus-opponent-prize-bonus",
      "patternParams": {
        "baseDamage": 180,
        "bonusPerPrize": 20
      }
    }
  ],
  "abilities": [],
  "_import": {
    "resolvedAt": "2024-03-22T14:23:11Z",
    "matchedBy": "damage-conditional-game-state-matcher",
    "sourceText": "This attack does 20 more damage for each Prize card your opponent has taken."
  }
}
```

### Layer 2 — Pattern Registry

Named logic units. Each pattern calls only engine API methods — never raw effects.

```typescript
registerPattern('damage-plus-opponent-prize-bonus', {
  description: 'Deal damage plus bonus for each prize opponent has taken.',
  params: {
    baseDamage: 'number',
    bonusPerPrize: 'number'
  },
  execute(engine, state, ctx) {
    const prizesTaken = 6 - ctx.opponent.prizes.filter(p => p.cards.length > 0).length;
    const total = ctx.params.baseDamage + (prizesTaken * ctx.params.bonusPerPrize);
    engine.dealDamage(state, { target: ctx.opponent.active, amount: total });
  }
});
```

### Layer 3 — Engine Pipeline

The engine owns the rules. Patterns plug into a fixed, ordered sequence.

```
AttackAction received
  ├─ 1. ValidateAttackPhase          engine
  ├─ 2. CheckSpecialConditions       engine  (paralysis cancel, confusion flip)
  ├─ 3. FireBeforeAttackAbilities    engine  (registered Ability triggers)
  ├─ 4. CheckEnergyCost              engine
  ├─ 5. RunCoinFlips                 engine  (from attack declaration)
  ├─ 6. ExecutePattern               pattern (damage + secondary declarations)
  ├─ 7. ApplyDamage                  engine
  │     ├─ 7a. CheckWeakness                (reads tera marker)
  │     ├─ 7b. CheckResistance
  │     ├─ 7c. ApplyDamageModifiers         (reads tool/stadium markers)
  │     ├─ 7d. CheckDamagePrevention        (reads bench-barrier, safeguard)
  │     └─ 7e. PlaceDamageCounters
  ├─ 8. ApplySecondaryEffects        engine  (from pattern declaration)
  ├─ 9. FireAfterAttackAbilities     engine
  ├─ 10. ResolveKOs                  engine  (attacker-first ordering)
  └─ 11. AwardPrizes                 engine  (reads card.prizeCount)
```

---

## 6. Attack Pattern System

### Pattern Categories

#### Tier 1 — Core Patterns (~50% of all attacks)

| Pattern | Variables | Description |
|---|---|---|
| `damage-only` | `damage` | Deal flat damage, no other effect |
| `damage-plus-condition` | `damage`, `condition` | Damage + apply status condition |
| `damage-discard-energy` | `damage`, `discardCount`, `discardFrom`, `discardType` | Damage + discard energy |
| `damage-flip-coins` | `baseDamage`, `flipCount`, `damagePerHeads` | Flip coins, damage per heads |
| `damage-plus-draw` | `damage`, `drawCount` | Damage + draw cards |

#### Tier 2 — Common Patterns (~25% of attacks)

| Pattern | Variables | Description |
|---|---|---|
| `damage-conditional-board` | `baseDamage`, `bonus`, `condition` | Bonus damage if board condition met |
| `damage-spread-bench` | `activeDamage`, `benchDamage`, `benchTargets` | Damage active + bench slots |
| `damage-spread-all` | `damage` | Equal damage to all opponent Pokémon |
| `damage-plus-search` | `damage`, `searchCriteria` | Damage + search deck |
| `damage-plus-heal` | `damage`, `healAmount`, `healTarget` | Damage + heal |
| `damage-snipe` | `activeDamage`, `sniperDamage`, `targetCount` | Damage active + specific bench targets |
| `damage-recoil` | `damage`, `recoilAmount` | Deal damage, take recoil damage |
| `damage-plus-energy-accel` | `damage`, `energyCount`, `energyType`, `attachTo` | Damage + attach energy |

#### Tier 3 — Novel Patterns (~20% of attacks, one or few cards)

Every novel attack still gets a named pattern, even if only one card uses it. The name is the audit trail.

| Pattern | Description |
|---|---|
| `damage-retaliation-if-damaged` | Bonus damage if this Pokémon was damaged last turn |
| `damage-next-turn-boost` | Sets marker — next use of this attack does more damage |
| `damage-prevention-next-turn` | Damage + prevent damage during opponent's next turn |
| `damage-during-opponent-next-turn-doubled` | Damage doubled during opponent's next turn |
| `damage-conditional-coin` | Damage only on heads, full effect on tails, etc. |

### Pattern Registration

```typescript
// src/patterns/tier1/damage-plus-condition.ts
registerPattern('damage-plus-condition', {
  description: 'Deal damage and apply a special condition to the opponent Active.',
  params: {
    damage: 'number',
    condition: 'poisoned | burned | paralyzed | asleep | confused'
  },
  execute(engine, state, ctx) {
    engine.dealDamage(state, {
      target: ctx.opponent.active,
      amount: ctx.attack.damage
    });
    engine.applyMarker(state, ctx.opponent.active, {
      key: ctx.params.condition
    });
  }
});
```

### The Condition Evaluator Registry

For `damage-conditional-board` patterns, the condition is a registered evaluator — not inline logic:

```typescript
registerCondition('opponent-has-stadium', (state, ctx) =>
  state.players[ctx.opponentIndex].stadium.cards.length > 0
);

registerCondition('bench-count', (state, ctx) =>
  ctx.self.bench.filter(s => s.cards.length > 0).length
);

registerCondition('damage-on-target', (state, ctx) =>
  ctx.opponent.active.damage
);

registerCondition('energy-attached-count', (state, ctx) =>
  ctx.self.active.cards.filter(c => c.cardType === CardType.ENERGY).length
);
```

Card JSON references the condition by name:

```json
{
  "pattern": "damage-conditional-board",
  "patternParams": {
    "baseDamage": 60,
    "bonus": 60,
    "condition": "opponent-has-stadium"
  }
}
```

---

## 7. Marker System

### Core Concept

A marker is a pointer to a resolution rule. The marker carries no logic — it declares **what** it is and **when** the engine should resolve it. The resolution rule lives in the marker registry.

```typescript
type ResolutionPoint =
  | 'before-attack'           // paralysis, confusion
  | 'damage-weakness'         // tera
  | 'damage-bench-filter'     // bench-barrier
  | 'damage-modifier'         // choice-belt, plus-power, rocky-helmet (outgoing)
  | 'damage-prevention'       // safeguard, resist-all
  | 'after-damage-received'   // rocky-helmet (reactive), retaliation trackers
  | 'after-attack'            // next-turn-boost setup
  | 'between-turns'           // poison, burn, sleep, badly-poisoned
  | 'start-of-turn'           // paralysis clear, turn-scoped marker clear
  | 'action-validation'       // retreated-this-turn, supporter-played, gx-used
```

### Marker Payload Type

```typescript
type MarkerPayload =
  | { key: 'tera';                  teraType: PokemonType }
  | { key: 'badly-poisoned';        counters: number }
  | { key: 'plus-power';            amount: number; sourceCard: string }
  | { key: 'next-turn-damage-boosted'; amount: number; sourceAttack: string }
  | { key: 'damaged-last-turn' }
  | { key: 'bench-barrier' }
  | { key: 'poisoned' }
  | { key: 'burned' }
  | { key: 'confused' }
  | { key: 'paralyzed' }
  | { key: 'asleep' }
  | { key: 'safeguard' }
  | { key: 'choice-belt' }
  | { key: 'rocky-helmet' }
  | { key: 'retreated-this-turn' }
  | { key: 'supporter-played' }
  | { key: 'energy-attached' }
  | { key: 'gx-used' }
  | { key: 'vstar-used' }
```

### Full Marker Catalog

#### Special Conditions

| Marker | Resolved At | Notes |
|---|---|---|
| `poisoned` | `between-turns` | 10 damage per turn |
| `badly-poisoned` | `between-turns` | payload: `{ counters }`, increments each turn |
| `burned` | `between-turns` | flip coin — heads remove, tails 20 damage |
| `paralyzed` | `before-attack`, `start-of-turn` | cancels attack; removed at start of next turn |
| `asleep` | `before-attack`, `between-turns` | cancels attack; flip at between-turns to wake |
| `confused` | `before-attack` | flip before attacking; tails = 30 to self, skip attack |

#### Ability / Passive Markers

| Marker | Resolved At | Notes |
|---|---|---|
| `bench-barrier` | `damage-bench-filter` | Manaphy, Shaymin — prevent bench damage |
| `tera` | `damage-weakness` | payload: `{ teraType }` — redirect weakness check |
| `safeguard` | `damage-prevention` | prevent all effects from EX Pokémon |
| `resist-all` | `damage-prevention` | prevent all damage |

#### Tool Markers

| Marker | Resolved At | Notes |
|---|---|---|
| `choice-belt` | `damage-modifier` | +50 vs VMAX |
| `rocky-helmet` | `after-damage-received` | deal 30 to attacker |
| `plus-power` | `damage-modifier` | +30, cleared after use |

#### Turn-Scoped Markers

| Marker | Resolved At | Cleared |
|---|---|---|
| `retreated-this-turn` | `action-validation` | end of turn |
| `supporter-played` | `action-validation` | end of turn |
| `energy-attached` | `action-validation` | end of turn |

#### Game-Scoped Markers (on Player)

| Marker | Resolved At | Cleared |
|---|---|---|
| `gx-used` | `action-validation` | never |
| `vstar-used` | `action-validation` | never |
| `ace-spec-played` | `action-validation` | never |

#### Cross-Turn Markers

| Marker | Resolved At | Notes |
|---|---|---|
| `damaged-last-turn` | `damage-modifier` | set by DealDamageEffect, read next turn |
| `next-turn-damage-boosted` | `damage-modifier` | payload: `{ amount, sourceAttack }` |
| `prevent-damage-next-turn` | `damage-prevention` | cleared after opponent's attack |

### Marker Registration Example

```typescript
registerMarker('bench-barrier', {
  resolvedAt: 'damage-bench-filter',
  resolve(state, ctx, payload): MarkerResolution {
    return ctx.target !== ctx.opponent.active
      ? { action: 'cancel' }
      : { action: 'noop' };
  }
});

registerMarker('tera', {
  resolvedAt: 'damage-weakness',
  resolve(state, ctx, payload): MarkerResolution {
    return { action: 'modify', value: payload.teraType };
  }
});

registerMarker('badly-poisoned', {
  resolvedAt: 'between-turns',
  resolve(state, ctx, payload): MarkerResolution {
    return { action: 'modify', value: payload.counters * 10 };
    // engine increments payload.counters after each resolution
  }
});
```

---

## 8. REST API Surface

The engine exposes an HTTP API so the frontend can create games, submit player actions, and poll or stream game state. This is the primary integration point between the new engine and the existing client.

If polling or request/response latency proves inadequate for real-time game flow, WebSocket streaming is the fallback — but the API contract (request shape, response shape) does not change. The frontend swaps the transport, not the data model.

### Base URL

```
http://localhost:3001/api/v1
```

### Endpoints

#### `POST /games`

Create a new game session. Returns a game ID.

```json
// Request
{
  "format": "GLC",
  "players": [
    { "id": "player-1", "deckList": [...] },
    { "id": "player-2", "deckList": [...] }
  ]
}

// Response
{
  "gameId": "g_abc123",
  "status": "waiting",
  "createdAt": "2025-05-01T12:00:00Z"
}
```

#### `GET /games/:gameId/state`

Fetch the current game state for rendering. Returns a snapshot of the board, hands, discard piles, markers, and phase.

```json
{
  "gameId": "g_abc123",
  "phase": "attack",
  "turn": 4,
  "activePlayer": "player-1",
  "players": {
    "player-1": {
      "active": { "cardId": "tef-58", "damage": 60, "markers": ["burned"] },
      "bench": [...],
      "hand": { "count": 4 },
      "prizes": { "remaining": 3 },
      "discard": { "count": 12 }
    },
    "player-2": { ... }
  },
  "pendingPrompt": null
}
```

Hand contents are omitted from the opponent's view. The engine enforces hidden information — the frontend does not need to filter.

#### `POST /games/:gameId/actions`

Submit a player action. The engine validates the action, advances state, and returns the new state snapshot.

```json
// Request — attack action
{
  "playerId": "player-1",
  "type": "ATTACK",
  "payload": { "attackIndex": 1 }
}

// Request — play trainer
{
  "playerId": "player-1",
  "type": "PLAY_CARD",
  "payload": { "cardInstanceId": "hand-card-3" }
}

// Response — same shape as GET /state
{ ... }
```

#### `GET /games/:gameId/log`

Returns the action log for the current game, suitable for replay or debugging.

```json
{
  "gameId": "g_abc123",
  "entries": [
    { "turn": 1, "player": "player-1", "type": "DRAW", "timestamp": "..." },
    { "turn": 1, "player": "player-1", "type": "PLAY_CARD", "payload": {...}, "timestamp": "..." },
    ...
  ]
}
```

#### `GET /games/:gameId/stream` (WebSocket fallback)

If REST polling proves too slow, upgrade to WebSocket. The client subscribes to a game session and receives state push events as they resolve.

```
ws://localhost:3001/ws/games/:gameId
```

Push event shape mirrors the GET /state response, with an additional `event` field:

```json
{ "event": "STATE_UPDATE", "turn": 4, "phase": "attack", "players": { ... } }
{ "event": "PROMPT", "promptType": "SELECT_CARD", "options": [...] }
{ "event": "GAME_OVER", "winner": "player-1" }
```

### Error Responses

All error responses follow a consistent shape:

```json
{
  "error": "INVALID_ACTION",
  "message": "Cannot attack: Pokémon is Paralyzed.",
  "code": 400
}
```

Standard error codes:

| Code | Meaning |
|---|---|
| `INVALID_ACTION` | Action is not legal in the current game state |
| `NOT_YOUR_TURN` | Wrong player submitted the action |
| `UNKNOWN_CARD` | Card ID not found in registry |
| `UNKNOWN_PATTERN` | Card references an unregistered pattern |
| `GAME_NOT_FOUND` | Game ID does not exist |

---

## 9. Set Import Pipeline

### Overview

Pattern matching and text parsing happen **once at import time**. The output is committed static JSON. The runtime engine never parses text or calls external APIs.

```
IMPORT TIME                            RUNTIME
────────────────────────────           ────────────────────
TCG API JSON                           Card Registry (reads JSON)
    ↓                                      ↓
Normalizer                             Pattern Registry
    ↓                                      ↓
Pattern Matcher                        Engine Pipeline
    ↓                                      ↓
Validator                              REST API
    ↓
Resolved Card JSON ──────────────────→ committed to /data/sets/{set}/
```

### Import CLI

```bash
# First run — fetch, match, validate, report
npx tsx tools/import-set/index.ts tef

# Re-resolve after adding new matchers (uses cached raw API response)
npx tsx tools/import-set/index.ts tef --re-resolve

# Commit once all attacks are matched and valid
npx tsx tools/import-set/index.ts tef --commit
```

### Pattern Matchers

Matchers run in priority order. More specific patterns run before general ones.

```typescript
const patternMatchers: PatternMatcher[] = [

  // No text = damage only
  {
    match(attack) {
      if (!attack.text || attack.text.trim() === '') {
        return { pattern: 'damage-only', params: { damage: parseDamage(attack.damage) } };
      }
    }
  },

  // "Discard X Energy from this Pokémon"
  {
    match(attack) {
      const m = attack.text?.match(/Discard (\d+|an?) (\w+ )?Energy from this Pokémon/i);
      if (m) return {
        pattern: 'damage-discard-energy',
        params: {
          damage: parseDamage(attack.damage),
          discardCount: parseCount(m[1]),
          discardFrom: 'self',
          discardType: m[2]?.trim() ?? 'any'
        }
      };
    }
  },

  // "Your opponent's Active Pokémon is now [Condition]"
  {
    match(attack) {
      const m = attack.text?.match(
        /Your opponent's Active Pokémon is now (Poisoned|Burned|Paralyzed|Asleep|Confused)/i
      );
      if (m) return {
        pattern: 'damage-plus-condition',
        params: { damage: parseDamage(attack.damage), condition: m[1].toLowerCase() }
      };
    }
  },

];
```

### Committed File Structure

```
/data/sets/tef/
  metadata.json       ← set info, rotation format, import date, coverage stats
  cards.json          ← all resolved card data
  raw-api.json        ← cached API response (never changes after first fetch)

/data/import-reports/
  tef-2024-03-22.md   ← human-readable record: matched/unmatched, suggested patterns
```

### Import Report Format

```markdown
# Import Report — TEF (2024-03-22)

## Summary
- Total cards: 198
- Attacks matched: 191 (96.5%)
- Attacks unmatched: 7
- Cards valid: 191
- Cards invalid: 0

## Unmatched Attacks

| Card | Attack | Text |
|---|---|---|
| Iron Crown ex | Cobalt Command | During your opponent's next turn, prevent all damage... |
| Terapagos ex | Tera Starstorm | Does 50 damage to each of your opponent's Pokémon... |

## Suggested New Patterns
- `damage-prevention-next-turn` — covers 4 of 7 unmatched
- `damage-spread-all` — covers 2 of 7 unmatched
- 1 attack requires manual review

## Coverage by Pattern
| Pattern | Count |
|---|---|
| damage-only | 47 |
| damage-plus-condition | 38 |
| damage-discard-energy | 29 |
| damage-flip-coins | 21 |
| ... | ... |
```

### Runtime Card Registry

```typescript
// src/cards/card-registry.ts
class CardRegistry {
  private cards = new Map<string, CardData>();

  async load() {
    const setsDir = new URL('../../data/sets', import.meta.url).pathname;
    const sets = await fs.readdir(setsDir);
    for (const set of sets) {
      const filePath = path.join(setsDir, set, 'cards.json');
      const { cards } = JSON.parse(await fs.readFile(filePath, 'utf8'));
      for (const card of cards) {
        this.cards.set(card.id, card);
      }
    }
  }

  get(id: string): CardData {
    const card = this.cards.get(id);
    if (!card) throw new Error(`Unknown card: ${id}`);
    return card;
  }
}
```

Fast startup. No parsing. No API calls. The hard work is already done.

---

## 10. Rules Alignment (Judge Ball)

Reference: https://www.judgeball.com/guidebook/tcg/attack-steps/

### Corrected Attack Pipeline

The following steps represent the rules-accurate attack sequence, incorporating fixes identified against the Judge Ball attack steps document.

```
1.  Validate attack phase (correct phase, correct player)
2.  Check attacker special conditions
      • Paralyzed → cancel attack entirely, end turn
      • Asleep → cancel attack entirely, end turn
      • Confused → flip coin
            Heads → remove confused marker, continue
            Tails → deal 30 damage to self, end attack
3.  Fire BeforeAttackAbilities (Abilities that say "before your Pokémon attacks")
4.  Check energy cost (CheckAttackCostEffect — read only, energy not consumed)
5.  Run coin flips required by attack declaration
6.  Execute attack pattern (pattern calls engine.dealDamage / engine.applyMarker)
7.  Apply damage to each target
      a. Check weakness (reads tera marker if present)
      b. Check resistance
      c. Apply damage modifiers (tool/stadium markers)
      d. Check damage prevention (bench-barrier, safeguard, etc.)
      e. Place damage counters
8.  Apply secondary effects declared by pattern (poison, burn, snipe, etc.)
9.  Fire AfterAttackAbilities (defending-side Abilities that react to being hit)
10. Resolve KOs — collect all KOs from this attack, process attacker-first
11. Award prizes (reads card.prizeCount — 1, 2, or 3)
12. Check win condition
13. Transition to between-turns

Between-Turns (corrected sequence):
1.  Flip coin for burn → heads: remove burned marker / tails: 20 damage
2.  Apply poison damage (10 × counters for badly-poisoned)
3.  Flip coin for sleep → heads: wake up (remove asleep marker)
4.  Check KOs from condition damage
5.  Award prizes from condition KOs
6.  Check win condition
7.  Clear turn-scoped markers
```

### Prize Count by Card Type

| Tag | Prize Count |
|---|---|
| (none) | 1 |
| `EX`, `GX`, `V`, `VStar` | 2 |
| `VMAX`, `VSTAR` (some) | 3 |
| Tag Team GX | 3 |

Prize count is a field on card data (`prizeCount: number`), not inferred at KO time.

### Simultaneous KO Resolution

When multiple Pokémon are KO'd in a single attack (recoil, spread damage):

1. Collect all pending KOs into a `PendingKO[]` list
2. Process KOs in attacker-first order
3. If both players would take their last prize simultaneously → attacking player wins

---

## 11. Migration Plan

### Phased Approach

Migration runs in parallel tracks after the initial foundation is built. Because this is a solo project, sequencing matters — later phases should not create rework in earlier ones.

The engine lives in a separate repo from day one. The existing `ptcg-server` is untouched throughout. When the new engine reaches parity for a format, the frontend is re-pointed to the new API.

---

### Phase 0 — Discovery (no code)
**Duration: 1–2 weeks**

Pull all attacks from TEF (POC set) via TCG API. Categorize attacks manually or semi-automatically. Produce the initial pattern schema document.

**Deliverables:**
- Pattern catalog with variable slots identified (this becomes the `patternParams` schema)
- Marker catalog with resolution points identified
- Frequency table — how many attacks map to each pattern
- List of novel attacks requiring new patterns
- Condition evaluator list for `damage-conditional-board` patterns

**Success criteria:** Know your top 10 patterns by coverage before writing any engine code.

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

---

### Phase 2 — Foundation (Engine Core)
**Duration: 2–3 weeks**

Build the infrastructure the rest of the migration depends on. No card migration yet.

**Tasks:**
- [ ] Pattern registry (`src/patterns/pattern-registry.ts`)
- [ ] Marker registry (`src/markers/marker-registry.ts`)
- [ ] Condition evaluator registry (`src/conditions/condition-registry.ts`)
- [ ] Explicit attack pipeline (`src/engine/attack-pipeline.ts`) — no real patterns wired yet
- [ ] Corrected between-turns pipeline (`src/engine/between-turns-pipeline.ts`)
- [ ] Engine API surface (`engine.dealDamage`, `engine.applyMarker`, `engine.applyCondition`, etc.)
- [ ] `MarkerPayload` discriminated union type
- [ ] `ResolutionPoint` union type
- [ ] `prizeCount` field added to card data schema
- [ ] `BeforeAttackEffect` hook in pipeline
- [ ] `AfterAttackEffect` hook in pipeline
- [ ] Simultaneous KO collection and attacker-first resolution
- [ ] Corrected confusion timing (pre-damage)
- [ ] Corrected between-turns ordering
- [ ] REST endpoints: `POST /games`, `GET /games/:id/state`, `POST /games/:id/actions`

**Success criteria:** Engine pipeline runs end-to-end with no patterns registered. All pipeline steps fire in correct order. API returns valid JSON.

---

### Phase 3 — Import Pipeline
**Duration: 1–2 weeks**

Build the one-time import tooling. Run against TEF as POC.

**Tasks:**
- [ ] TCG API fetcher with local cache (`tools/import-set/fetcher.ts`)
- [ ] Normalizer (API schema → internal card schema)
- [ ] Pattern matcher framework (priority-ordered matcher list)
- [ ] Implement matchers for top 10 patterns from Phase 0 discovery
- [ ] Validator (confirms all patterns/markers registered)
- [ ] Import report generator
- [ ] CLI (`npx tsx tools/import-set/index.ts {code}`, `--re-resolve`, `--commit`)
- [ ] TEF full import run — all attacks matched or flagged
- [ ] Commit `data/sets/tef/cards.json`

**Success criteria:** `npx tsx tools/import-set/index.ts tef --commit` produces valid committed JSON. Import report shows 95%+ match rate.

---

### Phase 4 — Core Pattern Implementation
**Duration: 2–3 weeks**

Implement Tier 1 and Tier 2 patterns. Wire up TEF cards as JSON. Full unit test suite.

**Tasks:**
- [ ] Implement all Tier 1 patterns (5–6 patterns, ~50% coverage)
- [ ] Implement all Tier 2 patterns (~8 patterns, ~25% coverage)
- [ ] Implement all standard condition markers (poisoned, burned, paralyzed, asleep, confused)
- [ ] Implement ability markers (bench-barrier, tera, safeguard)
- [ ] Implement tool markers (choice-belt, rocky-helmet, plus-power)
- [ ] Unit tests for every pattern (Vitest)
- [ ] Unit tests for every marker resolution rule
- [ ] TEF cards all pointing at registered patterns

**Success criteria:** Every TEF card resolves via a registered pattern. Unit test suite passes.

---

### Phase 5 — Playable POC
**Duration: 1–2 weeks**

Pick two real TEF decklists that use only implemented patterns. Run a full game end-to-end via the API.

**Tasks:**
- [ ] Select two decklists from TEF-legal Standard
- [ ] Identify any gaps (patterns or markers needed but not yet implemented)
- [ ] Implement gaps
- [ ] Run full game via `POST /games/:id/actions` — all game phases, attack resolution, prize taking, win condition
- [ ] Validate against Judge Ball attack steps manually
- [ ] `GET /games/:id/log` produces a valid replay log

**Success criteria:** Two decks can play a complete game through the API. No rule violations detected.

---

### Phase 6 — Complete Standard
**Duration: 4–8 weeks**

Import remaining Standard sets in release order. Add patterns and markers as needed.

**Set order (approximate):**
1. TEF ✅ (POC)
2. TWM (Twilight Masquerade)
3. SFA (Shrouded Fable)
4. SCR (Stellar Crown)
5. SSP (Surging Sparks)
6. PRE (Prismatic Evolutions)
7. PAR (Paradox Rift) ← now Expanded but worth covering
8. SVI (Scarlet & Violet base) ← same

Each new set: run import pipeline → review unmatched attacks → add new patterns → commit.

**Expected new patterns per set (mature pipeline):** 0–5
**Expected engine changes per set:** 0

---

### Phase 7 — Expanded (Backwards)
**Duration: ongoing**

Work backwards from current Standard boundary through SWSH, Sun & Moon, XY, BW.

**SWSH era additions:**
- VMAX prize count (prizeCount: 3)
- VSTAR once-per-game marker
- Rapid Strike / Single Strike markers (if mechanic-relevant)

**Sun & Moon era additions:**
- GX once-per-game marker (already planned in Phase 2)
- Tag Team prize count (prizeCount: 3)
- Prism Star deck validation rule

**XY era:** Mostly covered by existing patterns. BREAK evolution edge cases.

**BW era:** Oldest Expanded cards. Very few novel patterns expected at this point.

---

## 12. Timeline Estimates

### Solo Developer

| Phase | Duration | Cumulative |
|---|---|---|
| Phase 0 — Discovery | 1–2 weeks | 2 weeks |
| Phase 1 — Repo & Stack Bootstrap | 1 week | 3 weeks |
| Phase 2 — Foundation | 2–3 weeks | 6 weeks |
| Phase 3 — Import Pipeline | 1–2 weeks | 8 weeks |
| Phase 4 — Core Patterns | 2–3 weeks | 11 weeks |
| Phase 5 — Playable POC | 1–2 weeks | 13 weeks |
| Phase 6 — Complete Standard | 4–8 weeks | 21 weeks |
| Phase 7 — Expanded | ongoing | — |

**Realistic estimate to playable Standard: 4–5 months**
**To complete Standard: 5–6 months**

### Risk Factors

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Novel mechanic requires engine change | Low (post Phase 2) | Medium | Engine API absorbs most novel mechanics |
| TCG API schema change | Low | Low | Raw API cache means re-fetch is optional |
| Pattern coverage lower than expected | Medium | Medium | Phase 0 discovery gives accurate forecast before committing |
| REST latency is too high for real-time game flow | Medium | Medium | WebSocket fallback is already spec'd; same API contract |
| Test coverage falls behind | Medium | High | Enforce pattern tests as part of personal PR checklist |
| Solo scope creep | High | High | Defer Expanded until Standard is complete and stable |

---

## 13. AI Prompts

The following prompts are ready to use with an AI coding assistant at each phase. Each prompt includes the necessary context to get useful output without re-explaining the architecture.

---

### Phase 0 — Discovery

#### Prompt: Fetch and categorize attacks from TCG API

```
I'm building a Pokémon TCG simulator. I need to analyze all attacks from a 
specific set to categorize them into reusable "attack patterns".

Please write a TypeScript script using Node.js v22 and native fetch (no axios) that:
1. Fetches all cards from the set with code "{SET_CODE}" from the 
   Pokémon TCG API (https://api.pokemontcg.io/v2/cards?q=set.id:{SET_CODE})
2. Extracts all attacks (name, cost, damage, text) from each card
3. Groups attacks by normalized text — strip damage numbers, Pokémon names, 
   and energy type names so "does 30 damage" and "does 60 damage" 
   collapse to the same group
4. Outputs a frequency table sorted by count, showing:
   - The normalized text pattern
   - How many attacks match it
   - One example card + attack name

Save raw API response to ./data/sets/{SET_CODE}/raw-api.json
Save the frequency table to ./data/import-reports/{SET_CODE}-discovery.md

Use TypeScript 5.x with NodeNext module resolution. No external dependencies
other than Node built-ins (fs/promises, path, url).
```

---

#### Prompt: Generate pattern schema from categorization output

```
I have a frequency table of Pokémon TCG attack text patterns from set {SET_CODE}.
Here is the table: [paste discovery output]

For each unique pattern, please:
1. Propose a kebab-case pattern name (e.g. "damage-discard-energy")
2. Identify the variable slots (what numbers/types change between cards)
3. Identify any markers the pattern sets (poison, burn, etc.)
4. Note the resolution point for each marker (before-attack, between-turns, etc.)
5. List 2-3 example cards

Output as a markdown table with columns:
Pattern Name | Variables | Markers Set | Example Cards | Estimated Coverage %
```

---

### Phase 1 — Repo & Stack Bootstrap

#### Prompt: Initialize the standalone engine repo

```
I'm creating a standalone Pokémon TCG game engine as a separate repository
called ptcg-engine. It will run as its own service alongside an existing 
ptcg-server, on a different port (3001).

Please generate the following files:

1. package.json — Node.js v22, TypeScript 5.x, Fastify 4.x, @fastify/websocket,
   vitest, tsx (devDep), tsc (via typescript devDep). Include scripts:
   "dev": "tsx watch src/api/server.ts",
   "build": "tsc",
   "start": "node dist/api/server.js",
   "test": "vitest"

2. tsconfig.json — target ES2022, module NodeNext, moduleResolution NodeNext,
   strict: true, exactOptionalPropertyTypes: true, noUncheckedIndexedAccess: true,
   outDir: dist, rootDir: src

3. src/api/server.ts — Fastify app. Registers @fastify/websocket. 
   Single route: GET /health returns { status: 'ok', engine: 'ptcg-engine', version: '0.1.0' }
   Listens on process.env.PORT ?? 3001.

4. Dockerfile — FROM node:22-alpine. Installs deps, copies dist, exposes 3001,
   runs node dist/api/server.js.

5. docker-compose.yml — Two services: ptcg-server (image: existing, port 3000)
   and ptcg-engine (build: ., port 3001). Both on a shared bridge network.

Use ESM throughout (type: module in package.json).
```

---

### Phase 2 — Foundation

#### Prompt: Build the pattern registry

```
I'm building a Pokémon TCG game engine in TypeScript (Node.js v22, ESM, NodeNext 
module resolution). I need a pattern registry system.

Requirements:
- A PatternRegistry class with registerPattern(name, pattern) and 
  resolvePattern(name) methods
- A PatternDefinition interface with:
    name: string
    description: string  
    params: Record<string, string>  (param name → type description)
    execute(engine: EngineAPI, state: State, ctx: AttackContext): void
- An EngineAPI interface with these methods (stub implementations only):
    dealDamage(state, { target, amount }): void
    applyMarker(state, target, marker): void
    discardEnergy(state, { source, count, type? }): void
    drawCards(state, { player, count }): void
    searchDeck(state, { player, criteria }): void
    healDamage(state, { target, amount }): void
    placeDamageOnBench(state, { player, targets, amount }): void
- An AttackContext interface with: self, opponent, attack, params, isOpponentTurn
- Export a singleton patternRegistry instance

Use .ts file extensions in imports (NodeNext requires them).
The registry should throw a descriptive error if an unknown pattern is resolved.
```

---

#### Prompt: Build the marker registry

```
I'm building a Pokémon TCG game engine in TypeScript (Node.js v22, ESM, NodeNext).
I need a marker registry that maps marker keys to their resolution rules.

Requirements:

ResolutionPoint type (union of string literals):
  'before-attack' | 'damage-weakness' | 'damage-bench-filter' | 
  'damage-modifier' | 'damage-prevention' | 'after-damage-received' | 
  'after-attack' | 'between-turns' | 'start-of-turn' | 'action-validation'

MarkerResolution type (discriminated union):
  { action: 'cancel' }
  { action: 'modify'; value: number | string }
  { action: 'redirect'; target: string }
  { action: 'noop' }

MarkerDefinition interface:
  resolvedAt: ResolutionPoint
  resolve(state, ctx, payload): MarkerResolution

MarkerRegistry class:
  registerMarker(key, definition): void
  resolveMarker(key, state, ctx, payload): MarkerResolution
  getMarkersAt(point: ResolutionPoint): string[]

Please implement the registry and register these initial markers:
- bench-barrier (resolvedAt: damage-bench-filter)
  → cancel if target is not opponent's active
- poisoned (resolvedAt: between-turns)
  → modify: 10 damage
- paralyzed (resolvedAt: before-attack)
  → cancel: prevent attack
- confused (resolvedAt: before-attack)
  → requires coin flip — return modify with flip result
  (stub the coin flip as Math.random() > 0.5 for now)

Use .ts extensions in all imports.
```

---

#### Prompt: Build the explicit attack pipeline

```
I'm building a Pokémon TCG game engine in TypeScript (Node.js v22, ESM, NodeNext).
I need an explicit, ordered attack resolution pipeline.

The pipeline should be a function: resolveAttack(engine, state, action): State

Steps (in order):
1. validateAttackPhase — throw if wrong phase or not active player's turn
2. checkSpecialConditions — check paralysis (cancel), sleep (cancel), 
   confused (coin flip — tails: 30 to self, cancel attack; heads: remove marker, continue)
3. fireBeforeAttackAbilities — query marker registry for 'before-attack' markers 
   on attacking Pokémon, resolve each
4. checkEnergyCost — validate attached energy meets attack cost, throw if not
5. runCoinFlips — execute any coin flips declared in attack data
6. executePattern — look up pattern from patternRegistry, call pattern.execute()
7. applyDamage — for each pending damage target:
   a. applyWeakness (check tera marker, then card weakness)
   b. applyResistance
   c. applyDamageModifiers (resolve 'damage-modifier' markers)
   d. checkDamagePrevention (resolve 'damage-prevention' markers — cancel if needed)
   e. placeDamageCounters
8. applySecondaryEffects — apply markers declared by pattern
9. fireAfterAttackAbilities — resolve 'after-damage-received' markers on targets
10. resolveKOs — collect all KOs, process attacker-first
11. awardPrizes — read card.prizeCount (1, 2, or 3)
12. checkWinCondition
13. transitionPhase to 'between-turns'

Use the EngineAPI and MarkerRegistry interfaces from the previous prompt.
Use .ts extensions in all imports.
```

#### Prompt: Build the REST API routes

```
I'm building a Pokémon TCG game engine as a Fastify service (Node.js v22, ESM, NodeNext).
I need the core game API routes.

Routes:

POST /api/v1/games
  - Body: { format: string, players: [{ id: string, deckList: CardInstance[] }] }
  - Creates a new game session, stores in a Map<string, GameState>
  - Returns: { gameId: string, status: 'waiting', createdAt: string }

GET /api/v1/games/:gameId/state
  - Returns current board state snapshot
  - Hand contents hidden for the non-requesting player (based on query param ?playerId=)
  - Returns standardized GameStateView type

POST /api/v1/games/:gameId/actions
  - Body: { playerId: string, type: string, payload: Record<string, unknown> }
  - Validates action, calls resolveAttack or relevant pipeline function
  - Returns updated GameStateView
  - On invalid action: returns 400 { error: string, message: string, code: number }

GET /api/v1/games/:gameId/log
  - Returns action log array for the game session

All errors follow: { error: string, message: string, code: number }
Error codes: INVALID_ACTION | NOT_YOUR_TURN | UNKNOWN_CARD | UNKNOWN_PATTERN | GAME_NOT_FOUND

Use Fastify route schemas for request/response validation where appropriate.
Use .ts extensions in all imports.
```

---

### Phase 3 — Import Pipeline

#### Prompt: Build the pattern matcher framework

```
I'm building a one-time import pipeline for Pokémon TCG card data (Node.js v22, 
ESM, TypeScript, NodeNext). I need a pattern matcher framework.

Requirements:
- PatternMatcher interface: { match(attack: RawAttack): PatternMatch | null }
- PatternMatch type: { pattern: string; params: Record<string, unknown> }
- RawAttack type: { name: string; cost: string[]; damage: string; text: string }
- runMatchers(attack, matchers): PatternMatch | UnmatchedAttack
  where UnmatchedAttack = { unmatched: true; attack: RawAttack }
- Matchers run in the order they appear in the array (priority order)
- Helper functions: parseDamage(str): number, parseCount(str): number

Please implement these initial matchers in priority order:
1. No text or empty text → damage-only
2. "Discard X Energy from this Pokémon" → damage-discard-energy
3. "Your opponent's Active Pokémon is now [Condition]" → damage-plus-condition
4. "Flip N coins. This attack does X damage for each heads" → damage-flip-coins
5. "Draw N cards" (with damage) → damage-plus-draw
6. "This attack does X more damage for each [condition]" → damage-conditional-board

Use .ts extensions in all imports.
```

---

#### Prompt: Build the full import CLI

```
I'm building a CLI tool to import Pokémon TCG sets from the TCG API into
pre-resolved JSON files (Node.js v22, ESM, TypeScript, NodeNext). The tool 
will be run as: npx tsx tools/import-set/index.ts {code} [--commit] [--force] [--re-resolve]

The tool should:
1. Fetch all cards for a set code from https://api.pokemontcg.io/v2 using native fetch
2. Cache the raw API response to ./data/sets/{code}/raw-api.json
   (skip fetch if cache exists, unless --force flag passed)
3. Normalize each card to our internal schema
4. Run pattern matchers on each attack
5. Validate all resolved cards (all patterns and markers must be registered)
6. Generate a markdown import report to ./data/import-reports/{code}-{date}.md
7. With --commit flag: write resolved cards to ./data/sets/{code}/cards.json
   and metadata to ./data/sets/{code}/metadata.json

For --re-resolve: skip fetch, re-run normalization and matching against cached raw API data.

Internal card schema: [paste CardData TypeScript interface here]

Use .ts extensions in all imports. Use fs/promises for all file operations.
Clear progress output to stdout (e.g. "Fetching TEF... done. 198 cards.")
```

---

### Phase 4 — Patterns and Markers

#### Prompt: Implement a pattern with full unit tests

```
I'm building a Pokémon TCG game engine (Node.js v22, ESM, TypeScript, Vitest).
Please implement the attack pattern "{PATTERN_NAME}" and its full unit test suite.

Pattern spec:
- Name: {PATTERN_NAME}
- Description: {DESCRIPTION}
- Params: {PARAMS}
- Behavior: {BEHAVIOR_DESCRIPTION}

The pattern should:
1. Call only engine API methods (dealDamage, applyMarker, etc.)
2. Never import or use raw effect classes
3. Be registered via registerPattern() at module load

The unit tests should use a mock engine and a state builder:
- Test the happy path
- Test edge cases for each param
- Test interaction with relevant markers (if any)
- Test that engine API methods are called with correct arguments

Use Vitest (vi.fn() for mocks). Use .ts extensions in all imports.

Relevant context:
- EngineAPI interface: [paste interface]
- AttackContext interface: [paste interface]
- State builder helper: [paste or describe buildState()]
```

---

#### Prompt: Implement a marker with unit tests

```
I'm building a Pokémon TCG game engine (Node.js v22, ESM, TypeScript, Vitest).
Please implement the marker "{MARKER_KEY}" and its full unit test suite.

Marker spec:
- Key: {MARKER_KEY}
- Resolved at: {RESOLUTION_POINT}
- Payload: {PAYLOAD_TYPE or 'none'}
- Behavior: {BEHAVIOR_DESCRIPTION}
- Cleared by: {WHEN_CLEARED}

The marker should be registered via registerMarker() at module load.
It should return a MarkerResolution (cancel | modify | redirect | noop).

Unit tests should cover:
- Resolution returns correct action for each relevant scenario
- Resolution returns noop when marker condition is not met
- Payload values are read correctly
- Marker is cleared at the right time (if applicable)

Use Vitest. Use .ts extensions in all imports.

Marker resolution type reference:
{ action: 'cancel' }
{ action: 'modify'; value: number | string }
{ action: 'redirect'; target: string }
{ action: 'noop' }
```

---

### Phase 5 — Validation

#### Prompt: Validate engine against Judge Ball attack steps

```
I have a Pokémon TCG game engine with an explicit attack pipeline. I need to 
validate it against the official Judge Ball attack steps reference.

The official attack steps are: [paste or describe the attack steps]

My current pipeline is: [paste attack-pipeline.ts]

Please:
1. Compare each official step against the pipeline implementation
2. Identify any steps that are missing, out of order, or incorrectly implemented
3. Flag any edge cases the pipeline doesn't handle (simultaneous KO, 
   self-damage from confusion, etc.)
4. Suggest specific code changes for each gap found

Be precise about ordering — many bugs in TCG simulators come from steps 
resolving in the wrong sequence.
```

---

#### Prompt: Generate test cases from card interactions

```
I'm testing a Pokémon TCG game engine (Vitest). Please generate unit test cases 
for the following card interaction:

Attacker: {CARD_NAME} using {ATTACK_NAME}
Defender: {CARD_NAME}
Relevant abilities/tools: {LIST ANY RELEVANT ABILITIES OR TOOLS IN PLAY}

Expected outcome: {DESCRIBE EXPECTED RESULT}

Rules reference: [paste any relevant ruling from the compendium if available]

For each test case, provide:
1. Initial state setup (board state, markers, damage counters)
2. Action to execute
3. Expected final state
4. Which pipeline step is being tested

Generate at least 3 test cases: happy path, edge case, and an interaction
between the attacker and defender's Ability or tool.

Use .ts extensions in all imports.
```

---

### Ongoing — New Set Releases

#### Prompt: Review unmatched attacks after import

```
I ran the import pipeline on set {SET_CODE} and have {N} unmatched attacks.
Here they are:

[paste unmatched attacks from import report]

For each unmatched attack:
1. Determine if it maps to an existing pattern with new params, or needs a new pattern
2. If new pattern needed: propose a pattern name, variable slots, and any new markers
3. Group similar unmatched attacks that could share one new pattern
4. Estimate implementation complexity (simple / moderate / complex)

Existing patterns for reference:
[paste current pattern catalog]

Output a prioritized implementation plan — highest coverage new patterns first.
```

---

## 14. Open Questions & Risks

### Open Questions

**Energy attachment validation**
The current architecture validates energy cost but doesn't explicitly model energy *consumption*. Confirm: energy stays attached through an attack and is only discarded by card text that says so. Document this explicitly in the engine.

**Ability timing — "when you play this card"**
Abilities that trigger when a card is played from hand (e.g. search effects on Supporter play) — are these modeled as pattern executions or as a separate Ability trigger hook? Needs a decision before PAR/SVI import.

**Stadium replacement rule**
When a new Stadium is played to replace an existing one, does the outgoing Stadium's Ability need a cleanup hook? Need to verify marker clearing behavior.

**ACE SPEC deck validation**
One ACE SPEC per deck is a deck-building rule, not an in-game rule. The import pipeline should flag if a deck list contains more than one ACE SPEC. Separate from the once-per-game attack marker.

**Prism Star (one per deck)**
Same as ACE SPEC — deck validation concern, not engine concern. Flag in deck validator.

**Prompt / decision model over the API**
The current engine uses yield-point prompts to suspend the effect chain while waiting for player input. Over HTTP, this becomes: the POST /actions response returns a `pendingPrompt` object, and the client submits a follow-up action to resolve it. Confirm this model works for all existing prompt types (select card, select target, coin flip confirmation).

**WebSocket vs. REST decision point**
REST is the default. The trigger for switching to WebSocket is: any action that requires the client to wait more than ~300ms for a state update (real-time game feel). Identify this empirically during Phase 5 playtesting, not before.

### Known Risks

| Risk | Detail | Mitigation |
|---|---|---|
| Pattern matcher false positives | A matcher too broad matches an attack it shouldn't | Validate matcher output against known cards in unit tests |
| Cross-turn marker leaks | Markers that should clear at end of turn persist | Enforce marker scope in registration (`turnScoped: boolean`) |
| Between-turns KO edge cases | Condition damage KOs the last opposing Pokémon — who wins? | Explicit test case: condition damage triggers win condition |
| Expanded mechanics requiring engine changes | An older mechanic (e.g. "in between turns" effects from BW era) doesn't fit the current pipeline | Deferred — Expanded scope starts after Standard is stable |
| TCG API data quality | Some older set data in the API has incomplete or incorrect attack text | Use raw-api.json cache + manual override file per set |
| Solo scope creep | Without a team to review PRs, it's easy to add features before the foundation is stable | Follow the phase gates strictly; no Expanded work until Standard POC is complete |

### Decision Log

| Decision | Rationale |
|---|---|
| Separate repository | Cleaner separation; independent versioning; easier to reason about as a solo project |
| Node.js v22 + TypeScript 5.x | Current LTS + best-in-class type safety; no exotic runtime dependencies |
| Fastify over Express | Lower latency; built-in schema validation; better TypeScript support |
| REST-first, WebSocket-fallback | API-first is simpler to build and debug solo; WebSocket is the fallback if latency is a real problem, not a hypothetical one |
| Pattern matching is import-time only | Runtime performance; patterns are stable after import |
| Cards are pure JSON | Portability; importable from any source without code changes |
| Markers are resolution pointers, not logic containers | Testability; logic lives in one registered place |
| Standard-first, then Expanded | Bounded scope; complexity flows in the right direction |
| TEF as POC set | First set in current Standard rotation; establishes Tera and ex mechanics |
| Every novel attack gets a named pattern | Auditability; the name is the documentation |
| Drop-in replacement, parallel operation | Old engine stays running until new engine is proven at parity; no forced cutover |

---

*Document version: 1.1 | Updated to reflect solo development, standalone repo, API-first deployment, and Node.js v22 + TypeScript 5.x stack.*
*Reference: GAME-ENGINE-ARCHITECTURE.md | https://www.judgeball.com/guidebook/tcg/attack-steps/*
