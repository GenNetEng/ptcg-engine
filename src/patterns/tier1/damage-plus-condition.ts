import { registerPattern } from '../pattern-registry.js';
import type { SpecialConditionMarker } from '../../engine/types.js';

const VALID_CONDITIONS = new Set<SpecialConditionMarker['key']>([
  'poisoned', 'burned', 'paralyzed', 'asleep', 'confused',
]);

/**
 * `damage-plus-condition` — Deal damage and apply a special condition to the
 * opponent's Active Pokémon.
 *
 * Card JSON example:
 * ```json
 * {
 *   "pattern": "damage-plus-condition",
 *   "patternParams": { "damage": 30, "condition": "paralyzed" }
 * }
 * ```
 */
registerPattern('damage-plus-condition', {
  description: "Deal damage and apply a special condition to the opponent's Active Pokémon.",
  params: {
    damage: 'number',
    condition: 'string',
  },
  execute(engine, state, ctx) {
    const damage = ctx.params['damage'];
    const condition = ctx.params['condition'];

    if (typeof damage !== 'number') {
      throw new Error('damage-plus-condition: params.damage must be a number');
    }
    if (typeof condition !== 'string' || !VALID_CONDITIONS.has(condition as SpecialConditionMarker['key'])) {
      throw new Error(
        `damage-plus-condition: params.condition must be one of: ${[...VALID_CONDITIONS].join(', ')}`,
      );
    }

    engine.dealDamage(state, { target: ctx.defender, amount: damage });
    const alreadyHasCondition = ctx.defender.markers.some(m => m.key === condition);

    if (!alreadyHasCondition) {
      engine.applyMarker(state, ctx.defender, { key: condition as SpecialConditionMarker['key'] });
    }
  },
});
