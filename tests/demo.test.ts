/**
 * PTCG Engine — POC Demo Test
 *
 * No server. No game instance. No manual setup.
 * Run with: npm test
 *
 * This file is the demo. Test names are the story.
 */

import { describe, it, expect } from 'vitest';
import { patternRegistry } from '../src/patterns/pattern-registry.js';
import { cardRegistry } from '../src/cards/card-registry.js';
import { checkSpecialConditions, runAttackPipeline } from '../src/engine/pipeline.js';
import type { GameState, PlayerState, PokemonSlot, AttackContext, EngineAPI } from '../src/engine/types.js';

// ─── Side-effect imports to register patterns ─────────────────────────────────
import '../src/patterns/tier1/damage-only.js';
import '../src/patterns/tier1/damage-plus-condition.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeSlot(cardId: string, hp: number, energyCount = 3): PokemonSlot {
  return { cardId, hp, maxHp: hp, damage: 0, markers: [], energyCount };
}

function makePlayer(id: string, active: PokemonSlot): PlayerState {
  return {
    id,
    active,
    bench: [null, null, null, null, null],
    prizes: Array.from({ length: 6 }, (_, i) => ({ cards: [`prize-${id}-${i + 1}`] })),
    hand: [],
    discard: [],
    deck: [],
    markers: [],
  };
}

function makeEngine(): EngineAPI {
  return {
    dealDamage: (_state, opts) => { opts.target.damage += opts.amount; },
    applyMarker: (_state, target, marker) => { (target as PokemonSlot).markers.push(marker); },
    removeMarker: (_state, target, key) => {
      (target as PokemonSlot).markers = (target as PokemonSlot).markers.filter(m => m.key !== key);
    },
    drawCards: () => {},
    flipCoins: (count) => Array.from({ length: count }, () => 'heads' as const),
  };
}

function makeGame(player1CardId: string, player2CardId: string): {
  state: GameState;
  ctx: AttackContext;
  engine: EngineAPI;
} {
  const p1Card = cardRegistry.getCard(player1CardId);
  const p2Card = cardRegistry.getCard(player2CardId);

  const attacker = makeSlot(player1CardId, p1Card.hp);
  const defender = makeSlot(player2CardId, p2Card.hp);
  const player1 = makePlayer('player-1', attacker);
  const player2 = makePlayer('player-2', defender);

  const state: GameState = {
    gameId: 'demo-game',
    turn: 1,
    phase: 'attack',
    activePlayerIndex: 0,
    players: [player1, player2],
  };

  const attack = p1Card.attacks[0]!;
  const ctx: AttackContext = {
    self: player1,
    opponent: player2,
    attacker,
    defender,
    selfIndex: 0,
    opponentIndex: 1,
    params: {
      ...attack.patternParams,
      pattern: attack.pattern,
      card: p1Card,
      patternRegistry,
      pendingDamage: 0,
    },
  };

  return { state, ctx, engine: makeEngine() };
}

// ─── Demo ─────────────────────────────────────────────────────────────────────

describe('PTCG Engine — POC', () => {

  describe('pattern registry', () => {
    it('throws on unknown pattern', () => {
      expect(() => patternRegistry.resolvePattern('does-not-exist')).toThrow();
    });
  });

  describe('damage-only', () => {
    it('deals correct damage to the defending Pokémon', () => {
      const { state, ctx, engine } = makeGame('sv5-1', 'sv5-168');
      const pattern = patternRegistry.resolvePattern('damage-only');
      pattern.execute(engine, state, ctx);
      expect(ctx.defender.damage).toBe(10);
    });
  });

  describe('damage-plus-condition', () => {
    it('applies the correct condition marker to the defending Pokémon', () => {
      const { state, ctx, engine } = makeGame('sv5-168', 'sv5-1');
      const pattern = patternRegistry.resolvePattern('damage-plus-condition');
      ctx.params = { ...ctx.params, damage: 10, condition: 'asleep' };
      pattern.execute(engine, state, ctx);
      expect(ctx.defender.markers.some(m => m.key === 'asleep')).toBe(true);
    });
  });

  describe('special conditions', () => {
    it('paralyzed Pokémon cannot attack', () => {
      const { state, ctx } = makeGame('sv5-1', 'sv5-168');
      ctx.attacker.markers.push({ key: 'paralyzed', sourceId: 'some-card' });
      const result = checkSpecialConditions(state, ctx);
      expect(result.status).toBe('halted');
    });

    it('asleep Pokémon cannot attack', () => {
      const { state, ctx } = makeGame('sv5-1', 'sv5-168');
      ctx.attacker.markers.push({ key: 'asleep', sourceId: 'some-card' });
      const result = checkSpecialConditions(state, ctx);
      expect(result.status).toBe('halted');
    });
  });

  describe('Scyther (sv5-1)', () => {
    it('uses Cut Up — deals 10 damage to Snom', () => {
      const { state, ctx, engine } = makeGame('sv5-1', 'sv5-168');
      const result = runAttackPipeline(state, ctx, { attackIndex: 0, engine });
      expect(result.status).toBe('continue');
      expect(ctx.defender.damage).toBe(10);
    });
  });

  describe('Snom (sv5-168)', () => {
    it('uses Powder Snow — deals 10 damage and puts Scyther to sleep', () => {
      const { state, ctx, engine } = makeGame('sv5-168', 'sv5-1');
      const result = runAttackPipeline(state, ctx, { attackIndex: 0, engine });
      expect(result.status).toBe('continue');
      expect(ctx.defender.damage).toBe(10);
      expect(ctx.defender.markers.some(m => m.key === 'asleep')).toBe(true);
    });
  });

  describe('card registry', () => {
    it('returns Scyther by ID', () => {
      const card = cardRegistry.getCard('sv5-1');
      expect(card.name).toBe('Scyther');
    });

    it('throws on unknown card ID', () => {
      expect(() => cardRegistry.getCard('sv5-999')).toThrow();
    });
  });

});
