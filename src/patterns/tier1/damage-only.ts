import { registerPattern } from '../pattern-registry.js';

/**
 * `damage-only` — PURE_DAMAGE
 *
 * Deal a fixed amount of damage to the opponent's Active Pokémon.
 * No secondary effects. Covers 32.8% of TEF attacks (97 cards).
 *
 * Card JSON example:
 * ```json
 * { "pattern": "damage-only", "patternParams": { "damage": 110 } }
 * ```
 */
registerPattern('damage-only', {
  description: 'Deal flat damage to the opponent\'s Active Pokémon. No secondary effects.',
  params: {
    damage: 'number',
  },
  execute(engine, state, ctx) {
    const damage = ctx.params['damage'];
    if (typeof damage !== 'number') {
      throw new Error('damage-only: params.damage must be a number');
    }
    engine.dealDamage(state, { target: ctx.defender, amount: damage });
  },
});
