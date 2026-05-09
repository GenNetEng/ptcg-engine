# PTCG Engine POC — Task List

The goal is the smallest thing that proves the concept. One card (Ribombee)
resolving correctly through the new pipeline, with passing unit tests, and
a single working API endpoint. No full game, no full set import, no complete
marker system.

---

## Step 1 — Repo Scaffold
- [ ] Create `ptcg-engine` repo
- [ ] Initialize `package.json` — Node 22, TypeScript 5.x, Fastify, Vitest, tsx
- [ ] Configure `tsconfig.json` — NodeNext, strict mode
- [ ] Write `Dockerfile.dev`
- [ ] Write `docker-compose.dev.yml`
- [ ] Write `.devcontainer/devcontainer.json`
- [ ] Write `.dockerignore`
- [ ] Confirm dev environment starts and hot-reloads

---

## Step 2 — Pattern Registry
- [ ] Write `PatternDefinition` interface
- [ ] Write `EngineAPI` interface (stubs only — no real implementations yet)
- [ ] Write `AttackContext` interface
- [ ] Write `PatternRegistry` class with `registerPattern` and `resolvePattern`
- [ ] Export singleton `patternRegistry` instance
- [ ] Write unit tests for the registry itself (unknown pattern throws, known pattern resolves)

---

## Step 3 — Two Patterns (enough to cover Ribombee)
- [ ] Implement `damage-only` pattern + unit tests
- [ ] Implement `damage-plus-condition` pattern + unit tests
- [ ] Confirm both patterns call only `EngineAPI` methods — no raw effects

---

## Step 4 — Stripped Attack Pipeline
Only implement the steps Ribombee's attack actually touches. Stub or skip the rest.
- [ ] `validateAttackPhase`
- [ ] `checkSpecialConditions` (paralysis and sleep cancel only)
- [ ] `checkEnergyCost`
- [ ] `executePattern`
- [ ] `applyDamage` (weakness + damage counters only — no modifier markers yet)
- [ ] `resolveKOs`
- [ ] `awardPrizes`
- [ ] Unit tests for each step in isolation

---

## Step 5 — Card Data
- [ ] Write `CardData` TypeScript interface
- [ ] Write Cutiefly as JSON
- [ ] Write Ribombee as JSON — attack points at `damage-plus-condition` or whichever pattern applies
- [ ] Write minimal `CardRegistry` that loads a single JSON file on startup
- [ ] Unit test: registry returns correct card for a known ID, throws for unknown ID

---

## Step 6 — Minimal API
- [ ] Stub `GET /health` — returns `{ status: 'ok', engine: 'ptcg-engine', version: '0.1.0' }`
- [ ] Stub `POST /games` — creates a game session, returns a `gameId`
- [ ] Implement `POST /games/:gameId/actions` for attack action only
- [ ] Confirm Ribombee's attack resolves through the pipeline via a real HTTP call

---

## Step 7 — The Demo Test
This is the test you show Joe. It should require no game instance, no server, no
manual setup — just `npm test`.
- [ ] Write an end-to-end unit test: Ribombee uses its attack, assert damage applied and condition marker set
- [ ] Confirm it runs in under 1 second
- [ ] Confirm output is readable — test names describe what is being tested, not implementation details

---

## Done When
```
npm test

✓ pattern registry throws on unknown pattern
✓ damage-only deals correct damage to active
✓ damage-plus-condition applies correct condition marker
✓ paralyzed Pokémon cannot attack
✓ asleep Pokémon cannot attack
✓ Ribombee resolves attack correctly
✓ card registry returns Ribombee by ID
✓ card registry throws on unknown card ID

8 tests passed in 0.3s
```

---

## Deferred (not part of the POC)
- Full marker registry
- Tier 2 and Tier 3 patterns
- Set import pipeline and CLI
- Full 13-step attack pipeline
- Between-turns pipeline
- REST API beyond the one attack action
- WebSocket
- Gitea + MicroK8s deployment
