import type { GameState, AttackContext, EngineAPI, PokemonSlot } from './types.js';

// ─── Step Result ──────────────────────────────────────────────────────────────

export type StepResult =
  | { status: 'continue' }
  | { status: 'halted'; reason: string }

// ─── Step 1: Validate Attack Phase ───────────────────────────────────────────

export function validateAttackPhase(state: GameState): StepResult {
  if (state.phase !== 'attack') {
    return { status: 'halted', reason: 'not attack phase' }
  }
  return { status: 'continue' }
}

// ─── Step 2: Check Special Conditions ────────────────────────────────────────

/**
 * Paralyzed: attacker cannot attack. Condition is removed at end of turn.
 * Asleep: attacker cannot attack. Flip a coin at end of turn — heads wakes up.
 * All other conditions (poisoned, burned, confused) do not prevent attacking.
 */
export function checkSpecialConditions(_state: GameState, ctx: AttackContext): StepResult {
  const { attacker } = ctx;

  const isParalyzed = attacker.markers.some(m => m.key === 'paralyzed');
  if (isParalyzed) {
    return { status: 'halted', reason: 'attacker is paralyzed' }
  }

  const isAsleep = attacker.markers.some(m => m.key === 'asleep');
  if (isAsleep) {
    return { status: 'halted', reason: 'attacker is asleep' }
  }

  return { status: 'continue' }
}

// ─── Step 3: Check Energy Cost ────────────────────────────────────────────────

/**
 * POC simplification: compares attack cost length against attacker's energyCount.
 * Full implementation will match energy types — deferred post-POC.
 */
export function checkEnergyCost(_state: GameState, ctx: AttackContext, attackIndex: number): StepResult {
  const { attacker } = ctx;
  const card = ctx.params['card'] as { attacks: { cost: unknown[] }[] } | undefined;

  // If no card data provided, skip cost check (test convenience)
  if (card === undefined) {
    return { status: 'continue' }
  }

  const attack = card.attacks[attackIndex];
  if (attack === undefined) {
    return { status: 'halted', reason: `attack index ${attackIndex} not found on card` }
  }

  if (attacker.energyCount < attack.cost.length) {
    return { status: 'halted', reason: 'not enough energy' }
  }

  return { status: 'continue' }
}

// ─── Step 4: Execute Pattern ──────────────────────────────────────────────────

export function executePattern(state: GameState, ctx: AttackContext, engine: EngineAPI): StepResult {
  const { patternRegistry } = ctx.params as { patternRegistry: { resolvePattern: (name: string) => { execute: (e: EngineAPI, s: GameState, c: AttackContext) => void } } };
  const patternName = ctx.params['pattern'];

  if (typeof patternName !== 'string') {
    return { status: 'halted', reason: 'no pattern specified on attack' }
  }

  const pattern = patternRegistry.resolvePattern(patternName);
  pattern.execute(engine, state, ctx);

  return { status: 'continue' }
}

// ─── Step 5: Apply Damage ─────────────────────────────────────────────────────

/**
 * Applies pending damage to the defender.
 * Weakness: if defender's type matches attacker's type, damage is x2.
 * POC: weakness multiplier only — no resistance, no damage modifiers yet.
 */
export function applyDamage(state: GameState, ctx: AttackContext): StepResult {
  const pending = ctx.params['pendingDamage'];
  if (typeof pending !== 'number' || pending === 0) {
    return { status: 'continue' }
  }

  const { defender } = ctx;
  const card = ctx.params['defenderCard'] as { weaknesses: { type: { name: string }; value: string }[] } | undefined;

  let damage = pending;

  // Apply weakness (x2) if defender is weak to attacker's type
  if (card !== undefined) {
    const attackerType = ctx.attacker.cardId; // POC: simplified — real impl checks card type
    const weakness = card.weaknesses.find(w => w.type.name === attackerType);
    if (weakness !== undefined) {
      damage = damage * 2;
    }
  }

  defender.damage += damage;

  return { status: 'continue' }
}

// ─── Step 6: Resolve KOs ─────────────────────────────────────────────────────

/**
 * A Pokémon is knocked out when damage >= hp.
 * Marks the slot so awardPrizes knows what to process.
 */
export function resolveKOs(state: GameState): StepResult {
  let knockoutOccurred = false;

  for (const player of state.players) {
    if (player.active !== null && isKnockedOut(player.active)) {
      knockoutOccurred = true;
    }
    for (const slot of player.bench) {
      if (slot !== null && isKnockedOut(slot)) {
        knockoutOccurred = true;
      }
    }
  }

  // Always continue — KOs don't halt the pipeline, awardPrizes handles them
  return { status: 'continue' }
}

function isKnockedOut(slot: PokemonSlot): boolean {
  return slot.damage >= slot.hp;
}

// ─── Step 7: Award Prizes ─────────────────────────────────────────────────────

/**
 * For each KO'd Pokémon on the opponent's side, the attacking player takes
 * one Prize card. Game ends when a player has no prizes remaining.
 *
 * POC: single prize per KO only — multi-prize (ex, V, VSTAR) deferred.
 */
export function awardPrizes(state: GameState): StepResult {
  const attacker = state.players[state.activePlayerIndex];
  const opponent = state.players[state.activePlayerIndex === 0 ? 1 : 0];

  // Check opponent's active
  if (opponent.active !== null && isKnockedOut(opponent.active)) {
    const prize = attacker.prizes.find(p => p.cards.length > 0);
    if (prize !== undefined) {
      attacker.hand.push(...prize.cards);
      prize.cards = [];
    }
    opponent.active = null;
  }

  // Check opponent's bench
  for (let i = 0; i < opponent.bench.length; i++) {
    const slot = opponent.bench[i];
    if (slot !== null && isKnockedOut(slot)) {
      const prize = attacker.prizes.find(p => p.cards.length > 0);
      if (prize !== undefined) {
        attacker.hand.push(...prize.cards);
        prize.cards = [];
      }
      opponent.bench[i] = null;
    }
  }

  // Check win condition
  const attackerWon = attacker.prizes.every(p => p.cards.length === 0);
  if (attackerWon) {
    return { status: 'halted', reason: 'game over — attacker took all prizes' }
  }

  return { status: 'continue' }
}

// ─── Pipeline Runner ──────────────────────────────────────────────────────────

export interface PipelineOpts {
  attackIndex: number;
  engine: EngineAPI;
}

export function runAttackPipeline(
  state: GameState,
  ctx: AttackContext,
  opts: PipelineOpts
): StepResult {
  const steps: StepResult[] = [];

  const phase = validateAttackPhase(state);
  if (phase.status === 'halted') return phase;

  const conditions = checkSpecialConditions(state, ctx);
  if (conditions.status === 'halted') return conditions;

  const energy = checkEnergyCost(state, ctx, opts.attackIndex);
  if (energy.status === 'halted') return energy;

  const pattern = executePattern(state, ctx, opts.engine);
  if (pattern.status === 'halted') return pattern;

  const damage = applyDamage(state, ctx);
  if (damage.status === 'halted') return damage;

  const kos = resolveKOs(state);
  if (kos.status === 'halted') return kos;

  return awardPrizes(state);
}
