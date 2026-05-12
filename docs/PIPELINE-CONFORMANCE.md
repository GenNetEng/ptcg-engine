# PTCG Engine — Pipeline Conformance

Maps the official attack steps (Judge Ball / Karin Siehs, revised Nov 2024) and the
official TCG Rulebook (2026) to the engine's pipeline implementation.

**Sources:**
- Judge Ball Attack Steps: https://www.judgeball.com/guidebook/tcg/attack-steps/
- TCG Rulebook (2026): https://www.pokemon.com/static-assets/content-assets/cms2/pdf/trading-card-game/rulebook/por_rulebook_en.pdf

> !! Always use official sources for making rulings !!

---

## Attack Pipeline

### Step 0 — Choose attack, verify usable
> "Choose an attack and make sure you can use it" (Rulebook p.20)

**Engine:** `validateAttackPhase` + `checkEnergyCost`
**Status:** ⚠️ Partial

- [x] Phase must be `'attack'`
- [x] Attacker must have enough energy (count only — type matching not yet implemented)
- [ ] Energy type matching — e.g. `[R][R]` requires Fire energy, not just any 2 energy
- [ ] Ability-based attack restrictions not implemented

---

### Step A — Announce the attack
> "Announce the attack" (Judge Ball)

**Engine:** Implicit — attack index is passed in the action payload
**Status:** ✅ Implemented (via API action payload)

---

### Step B — Check for effects that might cancel the attack
> "Check for effects that might cancel the attack" (Judge Ball)

**Engine:** `checkSpecialConditions`
**Status:** ⚠️ Partial

- [x] Paralyzed — cannot attack
- [x] Asleep — cannot attack
- [ ] Attack-cancelling effects from previous turn (e.g. "during your opponent's next turn, flip a coin — tails, that attack doesn't happen") — deferred, requires effect marker system

---

### Step C — Check for Confusion
> "If your Active Pokémon is Confused, check now to see if its attack doesn't happen" (Rulebook p.20)

**Engine:** Not implemented
**Status:** ❌ Deferred

- [ ] If attacker is Confused, flip a coin
- [ ] Tails: attack does not happen, place 3 damage counters on attacker
- [ ] Heads: attack proceeds normally

**Note:** Confused rotates the card like Asleep/Paralyzed — only the most recent of these three is in effect.

---

### Step D — Make choices
> "Make any choices the attack requires you to make" (Rulebook p.20)

**Engine:** Not implemented
**Status:** ❌ Deferred

- [ ] Target selection (e.g. "choose 1 of your opponent's Benched Pokémon")
- [ ] Required choices deferred until pattern system supports multi-target attacks

---

### Step E — Perform attack requirements
> "Do anything the attack requires you to do to use it" (Rulebook p.20)

**Engine:** Partially handled inside `executePattern`
**Status:** ⚠️ Partial

- [x] Coin flips via `engine.flipCoins()` — available to patterns
- [ ] Coin flip result gating (e.g. "flip a coin — if tails, this attack does nothing") — pattern-level, not yet tested
- [ ] Discarding energy as attack cost — deferred

---

### Step F — Apply effects that happen before damage
> "Apply any effects that happen before damage" (Rulebook p.20)

**Engine:** Not implemented as a distinct step
**Status:** ❌ Deferred

- [ ] Pre-damage effects are currently conflated with post-damage effects inside `executePattern`
- [ ] Needs to be split into F (before damage) and H (after damage) in a future pipeline refactor

---

### Step G — Calculate damage
> "Figuring out how much damage to do" (Rulebook p.20)

**Engine:** `applyDamage`
**Status:** ⚠️ Partial

#### G1 — Base damage
- [x] Base damage declared by pattern via `engine.dealDamage()`

#### G2 — Damage effects on attacking Pokémon
- [ ] Attack-boosting effects on attacker (e.g. "during your next turn, this Pokémon's attacks do 40 more damage") — requires marker system
- [ ] Choice Belt, other tool damage modifiers — deferred

#### G3 — Apply Weakness
- [ ] Weakness is ×2 in the modern game (Rulebook p.14)
- [ ] Not yet implemented — `applyDamage` has a stub but does not correctly read defender card data

#### G4 — Apply Resistance
- [ ] Resistance reduces damage by 30 in the modern game
- [ ] Not yet implemented

#### G5 — Damage effects on defending Pokémon
- [ ] Damage-reducing effects on defender (e.g. "this Pokémon takes 20 less damage") — deferred
- [ ] Rocky Helmet, other tool damage modifiers — deferred

#### G6 — Place damage counters
- [x] Damage is applied to `slot.damage` (1 damage counter = 10 damage)

---

### Step H — Perform attack effects
> "Perform attack effects (incl. pending ones from step D)" (Judge Ball)

**Engine:** `executePattern`
**Status:** ⚠️ Partial

- [x] Pattern executes and applies effects via `EngineAPI`
- [ ] Pre-damage vs post-damage effect ordering not distinguished
- [ ] Pending effects from Step D not yet supported

---

### Step I — Resolve effects triggered by attacking
> "Resolve effects triggered by attacking" (Judge Ball — Compendium 955, 588, 183)

**Engine:** Not implemented
**Status:** ❌ Deferred

- [ ] Abilities that trigger when a Pokémon attacks
- [ ] Trainer effects that trigger on attack

---

### Step J — Check for KOs
> "Check for KOs" (Rulebook p.14)

**Engine:** `resolveKOs`
**Status:** ✅ Implemented

- [x] KO check on Active Pokémon
- [x] KO check on Bench Pokémon
- [x] KOs happen simultaneously for all Pokémon in play

---

### Step K — Resolve effects triggered by the KO
> "Resolve effects triggered by the KO" (Judge Ball — Compendium 808, 270)

**Engine:** Not implemented
**Status:** ❌ Deferred

- [ ] Abilities that trigger when a Pokémon is KO'd

---

### Step L — Perform KOs
> "Perform KOs" (Judge Ball — Compendium 815)

**Engine:** `awardPrizes`
**Status:** ⚠️ Partial

Per rulebook p.14, the correct order is:
1. Discard any KO'd Pokémon (and all attached cards)
2. Your opponent takes their Prize card(s) first
3. Take your Prize card(s)
4. Your opponent replaces their KO'd Active Pokémon
5. Replace your KO'd Active Pokémon

- [x] Attacker takes a Prize card
- [x] KO'd Active slot set to null
- [ ] Discard KO'd Pokémon and attached cards — no discard pile logic yet
- [ ] Opponent takes prizes first if both KO simultaneously
- [ ] Multi-prize KOs (Pokémon ex, V, VSTAR take 2 prizes) — deferred
- [ ] Opponent replaces KO'd Active from Bench — not yet implemented
- [ ] Attacker replaces their own KO'd Active — not yet implemented

---

### Step M — Resolve effects triggered by performing KOs
> "Resolve effects triggered by performing KOs" (Judge Ball — Compendium 2036)

**Engine:** Not implemented
**Status:** ❌ Deferred

---

### Step N — Check for win conditions
> "Check for win conditions" (Judge Ball)

**Engine:** Partial — inside `awardPrizes`
**Status:** ⚠️ Partial

- [x] Attacker wins when all Prize cards are taken
- [ ] Win by opponent having no Pokémon in play (empty Bench after KO)
- [ ] Simultaneous win conditions — both players take last prize at same time (Compendium 882)

---

## Checkup Phase (Pokémon Checkup)

> "Before the game continues to the next player, you'll need to take care of Special
> Conditions in this order: 1) Poisoned 2) Burned 3) Asleep 4) Paralyzed" (Rulebook p.15)

**Engine:** `src/engine/checkup.ts`

| Order | Condition | Status | Notes |
|-------|-----------|--------|-------|
| 1 | Poisoned | ❌ Deferred | Place 1 damage counter |
| 2 | Burned | ❌ Deferred | Place 2 damage counters, flip coin — heads removes marker |
| 3 | Asleep | ✅ Implemented | Flip coin — heads wakes up, tails stays asleep |
| 4 | Paralyzed | ❌ Deferred | Auto-removes after owner's next turn |

**Additional checkup rules not yet implemented:**
- [ ] Ability and Trainer card effects that happen during Checkup
- [ ] KO check after Checkup damage is applied (poison/burn can KO)
- [ ] Opponent takes Prize if Pokémon is KO'd during Checkup
- [ ] Checkup applies to both players' Active Pokémon

---

## Phase Naming

The official turn structure per Rulebook p.10–15:

| Official Name | Engine `phase` value | Status |
|---|---|---|
| Draw a card | `'draw'` | ❌ Not implemented |
| Do your things (Main Phase) | `'main'` | ❌ Not implemented |
| Attack | `'attack'` | ✅ Used |
| Pokémon Checkup | `'between-turns'` | ⚠️ Should be renamed `'checkup'` |

**Action item:** Rename `'between-turns'` → `'checkup'` in `GameState.phase` union to match official rulebook terminology.

---

## Summary

| Step | Description | Status |
|------|-------------|--------|
| 0 | Choose attack, verify usable | ⚠️ Partial |
| A | Announce the attack | ✅ |
| B | Check for cancelling effects | ⚠️ Partial |
| C | Check for Confusion | ❌ Deferred |
| D | Make choices | ❌ Deferred |
| E | Perform attack requirements | ⚠️ Partial |
| F | Apply pre-damage effects | ❌ Deferred |
| G | Calculate damage | ⚠️ Partial |
| H | Perform attack effects | ⚠️ Partial |
| I | Effects triggered by attacking | ❌ Deferred |
| J | Check for KOs | ✅ |
| K | Effects triggered by KO | ❌ Deferred |
| L | Perform KOs | ⚠️ Partial |
| M | Effects triggered by performing KOs | ❌ Deferred |
| N | Check for win conditions | ⚠️ Partial |
| — | Pokémon Checkup | ⚠️ Partial |

**POC implements enough to resolve a basic attack correctly.**
**Phase 2 priority items: G3 (Weakness), G4 (Resistance), Step C (Confusion), full Step L (KO procedure), Checkup order.**

---

## Ruleset Versioning

Rules change between series and some players play retro formats. The engine must know
which ruleset it is resolving under — not just what the current rules are.

### Known rule differences across formats

| Rule | Current (SV / 2026) | Diamond & Pearl era | Black & White era |
|------|--------------------|--------------------|-------------------|
| Weakness | ×2 | +30 | ×2 |
| Resistance | −30 | −30 | −20 |
| Confusion damage | 3 damage counters | 3 damage counters | 3 damage counters |
| Prize count | 6 | 6 | 6 |
| Bench size | 5 | 5 | 5 |
| Checkup order | Poison→Burn→Sleep→Paralysis | Same | Same |

> This table will grow as retro format support is added. Always verify against the
> official rulebook for the relevant series before implementing.

### Architectural approach

Each ruleset registers its own pipeline. Shared steps that do not change between
formats live in a common module. Format-specific steps (damage calculation, etc.)
live in the ruleset's own pipeline file.

```
src/engine/pipelines/
  common/
    check-energy-cost.ts     ← does not change between formats
    resolve-kos.ts           ← does not change between formats
    award-prizes.ts          ← does not change between formats
  sv/                        ← Scarlet & Violet series (current, default)
    pipeline.ts
    apply-damage.ts          ← ×2 Weakness, −30 Resistance
  bw/                        ← Black & White (retro)
    pipeline.ts
    apply-damage.ts          ← ×2 Weakness, −20 Resistance
  dp/                        ← Diamond & Pearl (retro)
    pipeline.ts
    apply-damage.ts          ← +30 Weakness, −30 Resistance
```

A PipelineRegistry (sibling to PatternRegistry) resolves the correct pipeline
from state.rulesetVersion:

```typescript
const pipeline = pipelineRegistry.resolvePipeline(state.rulesetVersion)
pipeline.run(state, ctx, opts)
```

### GameState change required

Add rulesetVersion to GameState:

```typescript
export interface GameState {
  gameId: string;
  rulesetVersion: 'sv' | 'bw' | 'dp'  // extensible — add formats as needed
  ...
}
```

### Deferred items
- [ ] PipelineRegistry class
- [ ] rulesetVersion field on GameState
- [ ] Restructure src/engine/pipelines/ with common/ and per-format directories
- [ ] sv/apply-damage.ts — ×2 Weakness, −30 Resistance
- [ ] dp/apply-damage.ts — +30 Weakness, −30 Resistance
- [ ] bw/apply-damage.ts — ×2 Weakness, −20 Resistance
- [ ] Retro format card data (Base Set, DP-era sets, etc.)
- [ ] Rules changelog document tracking what changed and when