# PTCG Engine POC — Task List

The goal is the smallest thing that proves the concept. Two cards (Scyther and Snom)
resolving correctly through the new pipeline, with passing unit tests, a single working
API endpoint, and a text-based battle demo showing the checkup phase.

---

## Step 1 — Repo Scaffold ✅
- [x] Create `ptcg-engine` repo
- [x] Initialize `package.json` — Node 22, TypeScript 5.x, Fastify, Vitest, tsx
- [x] Configure `tsconfig.json` — NodeNext, strict mode
- [x] Write `Dockerfile.dev`
- [x] Write `docker-compose.dev.yml`
- [x] Write `.devcontainer/devcontainer.json`
- [x] Write `.dockerignore`
- [x] Confirm dev environment starts and hot-reloads

---

## Step 2 — Pattern Registry ✅
- [x] Write `PatternDefinition` interface
- [x] Write `EngineAPI` interface
- [x] Write `AttackContext` interface
- [x] Write `PatternRegistry` class with `registerPattern` and `resolvePattern`
- [x] Export singleton `patternRegistry` instance
- [x] Write unit tests for the registry (unknown pattern throws, known pattern resolves)

---

## Step 3 — Two Patterns ✅
- [x] Implement `damage-only` pattern + unit tests
- [x] Implement `damage-plus-condition` pattern + unit tests
- [x] Confirm both patterns call only `EngineAPI` methods — no raw effects

---

## Step 4 — Stripped Attack Pipeline ✅
- [x] `validateAttackPhase`
- [x] `checkSpecialConditions` (paralysis and sleep cancel only)
- [x] `checkEnergyCost`
- [x] `executePattern`
- [x] `applyDamage`
- [x] `resolveKOs`
- [x] `awardPrizes`
- [x] Unit tests for each step in isolation

---

## Step 5 — Card Data ✅
- [x] Write `CardData` and `PokemonCardData` TypeScript interfaces
- [x] Write Scyther as JSON (damage-only)
- [x] Write Snom as JSON (damage-plus-condition)
- [x] Write minimal `CardRegistry` that loads `tef.json` on startup
- [x] Unit tests: registry returns correct card, throws for unknown ID

---

## Step 6 — Minimal API ✅
- [x] `GET /health` — returns `{ status: 'ok', engine: 'ptcg-engine', version: '0.1.0' }`
- [x] `POST /games` — creates a game session, returns a `gameId`
- [x] `POST /games/:gameId/actions` — attack action only
- [x] Confirm Scyther's attack resolves via a real HTTP call

---

## Step 7 — The Demo ✅
- [x] Write end-to-end unit test: assert damage applied and condition marker set
- [x] Confirm tests run in under 1 second
- [x] Confirm output is readable — test names describe what is being tested
- [x] Write `checkup.ts` — `checkSleep` with coin flip narration
- [x] Write `src/demo/battle.ts` — full text-based battle with checkup phase
- [x] Add `npm run demo` script

---

## Done When

```
npm test

✓ pattern registry throws on unknown pattern
✓ damage-only deals correct damage to active
✓ damage-plus-condition applies correct condition marker
✓ paralyzed Pokémon cannot attack
✓ asleep Pokémon cannot attack
✓ Scyther uses Cut Up — deals 10 damage to Snom
✓ Snom uses Powder Snow — deals 10 damage and puts Scyther to sleep
✓ card registry returns Scyther by ID
✓ card registry throws on unknown card ID

60 tests passed in < 0.5s

npm run demo  →  full battle narration with coin flips, checkup phase, winner declared
```

---

## Deferred (not part of the POC)
- Full marker registry
- Tier 2 and Tier 3 patterns
- Set import pipeline and CLI
- Full 13-step attack pipeline
- Full checkup phase (poison, burn)
- REST API beyond the one attack action
- WebSocket
- Gitea + MicroK8s deployment
- `src/shared/types.ts` refactor (EnergyType, PokemonType)
- Real energy type matching in `checkEnergyCost`
- Multi-prize KOs (ex, V, VSTAR)
- PipelineRegistry and per-ruleset pipeline architecture
- `rulesetVersion` field on `GameState`
- Retro format support (Diamond & Pearl, Black & White)
- Rules changelog document