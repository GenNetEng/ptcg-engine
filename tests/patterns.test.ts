import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PatternRegistry } from '../src/patterns/pattern-registry.js';
import type { EngineAPI, GameState, AttackContext, PokemonSlot } from '../src/engine/types.js';

// ─── Side-effect imports to register the patterns ─────────────────────────────
import '../src/patterns/tier1/damage-only.js';
import '../src/patterns/tier1/damage-plus-condition.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeSlot(overrides: Partial<PokemonSlot> = {}): PokemonSlot {
  return {
    cardId: 'test-001',
    hp: 100,
    maxHp: 100,
    damage: 0,
    markers: [],
    energyCount: 2,
    ...overrides,
  };
}

function makeEngine(): { engine: EngineAPI; calls: { dealDamage: unknown[]; applyMarker: unknown[] } } {
  const calls = { dealDamage: [] as unknown[], applyMarker: [] as unknown[] };
  const engine: EngineAPI = {
    dealDamage: vi.fn((_state, opts) => { calls.dealDamage.push(opts); }),
    applyMarker: vi.fn((_state, target, marker) => { calls.applyMarker.push({ target, marker }); }),
    removeMarker: vi.fn(),
    drawCards: vi.fn(),
    flipCoins: vi.fn(() => []),
  };
  return { engine, calls };
}

function makeCtx(params: Record<string, unknown>, attacker?: PokemonSlot, defender?: PokemonSlot): {
  ctx: AttackContext;
  attacker: PokemonSlot;
  defender: PokemonSlot;
} {
  const a = attacker ?? makeSlot({ cardId: 'attacker' });
  const d = defender ?? makeSlot({ cardId: 'defender' });
  const ctx: AttackContext = {
    self: {} as never,
    opponent: {} as never,
    attacker: a,
    defender: d,
    selfIndex: 0,
    opponentIndex: 1,
    params,
  };
  return { ctx, attacker: a, defender: d };
}

const registry = new PatternRegistry();

// Re-register using the singleton — patterns register on the singleton at import time.
// For isolated tests we resolve from the singleton.
import { patternRegistry } from '../src/patterns/pattern-registry.js';

// ─── damage-only ──────────────────────────────────────────────────────────────

describe('damage-only', () => {
  it('calls engine.dealDamage with the correct amount', () => {
    const pattern = patternRegistry.resolvePattern('damage-only');
    const { engine, calls } = makeEngine();
    const { ctx, defender } = makeCtx({ damage: 110 });
    const state = {} as GameState;

    pattern.execute(engine, state, ctx);

    expect(calls.dealDamage).toHaveLength(1);
    expect(calls.dealDamage[0]).toEqual({ target: defender, amount: 110 });
  });

  it('calls engine.dealDamage targeting the defender slot', () => {
    const pattern = patternRegistry.resolvePattern('damage-only');
    const { engine, calls } = makeEngine();
    const defender = makeSlot({ cardId: 'specific-defender', hp: 200, maxHp: 200 });
    const { ctx } = makeCtx({ damage: 60 }, undefined, defender);

    pattern.execute(engine, {} as GameState, ctx);

    expect((calls.dealDamage[0] as { target: PokemonSlot }).target).toBe(defender);
  });

  it('does not call applyMarker', () => {
    const pattern = patternRegistry.resolvePattern('damage-only');
    const { engine, calls } = makeEngine();
    const { ctx } = makeCtx({ damage: 30 });

    pattern.execute(engine, {} as GameState, ctx);

    expect(calls.applyMarker).toHaveLength(0);
  });

  it('throws if damage param is missing', () => {
    const pattern = patternRegistry.resolvePattern('damage-only');
    const { engine } = makeEngine();
    const { ctx } = makeCtx({});

    expect(() => pattern.execute(engine, {} as GameState, ctx)).toThrowError(/params.damage/);
  });

  it('throws if damage param is not a number', () => {
    const pattern = patternRegistry.resolvePattern('damage-only');
    const { engine } = makeEngine();
    const { ctx } = makeCtx({ damage: '50' });

    expect(() => pattern.execute(engine, {} as GameState, ctx)).toThrowError(/params.damage/);
  });
});

// ─── damage-plus-condition ────────────────────────────────────────────────────

describe('damage-plus-condition', () => {
  it('calls engine.dealDamage with the correct amount', () => {
    const pattern = patternRegistry.resolvePattern('damage-plus-condition');
    const { engine, calls } = makeEngine();
    const { ctx, defender } = makeCtx({ damage: 30, condition: 'paralyzed' });

    pattern.execute(engine, {} as GameState, ctx);

    expect(calls.dealDamage).toHaveLength(1);
    expect(calls.dealDamage[0]).toEqual({ target: defender, amount: 30 });
  });

  it('calls engine.applyMarker on the defender with the correct condition', () => {
    const pattern = patternRegistry.resolvePattern('damage-plus-condition');
    const { engine, calls } = makeEngine();
    const { ctx, defender } = makeCtx({ damage: 30, condition: 'paralyzed' });

    pattern.execute(engine, {} as GameState, ctx);

    expect(calls.applyMarker).toHaveLength(1);
    expect(calls.applyMarker[0]).toEqual({
      target: defender,
      marker: { key: 'paralyzed' },
    });
  });

  it('applies each valid special condition', () => {
    const pattern = patternRegistry.resolvePattern('damage-plus-condition');
    const conditions = ['poisoned', 'burned', 'paralyzed', 'asleep', 'confused', 'badly-poisoned'];

    for (const condition of conditions) {
      const { engine, calls } = makeEngine();
      const { ctx } = makeCtx({ damage: 10, condition });
      pattern.execute(engine, {} as GameState, ctx);
      expect((calls.applyMarker[0] as { marker: { key: string } }).marker.key).toBe(condition);
    }
  });

  it('throws on an invalid condition string', () => {
    const pattern = patternRegistry.resolvePattern('damage-plus-condition');
    const { engine } = makeEngine();
    const { ctx } = makeCtx({ damage: 30, condition: 'stunned' });

    expect(() => pattern.execute(engine, {} as GameState, ctx)).toThrowError(/condition/);
  });

  it('throws if damage param is missing', () => {
    const pattern = patternRegistry.resolvePattern('damage-plus-condition');
    const { engine } = makeEngine();
    const { ctx } = makeCtx({ condition: 'asleep' });

    expect(() => pattern.execute(engine, {} as GameState, ctx)).toThrowError(/params.damage/);
  });

  it('throws if condition param is missing', () => {
    const pattern = patternRegistry.resolvePattern('damage-plus-condition');
    const { engine } = makeEngine();
    const { ctx } = makeCtx({ damage: 30 });

    expect(() => pattern.execute(engine, {} as GameState, ctx)).toThrowError(/condition/);
  });

  it('applies marker to the defender, not the attacker', () => {
    const pattern = patternRegistry.resolvePattern('damage-plus-condition');
    const { engine, calls } = makeEngine();
    const attacker = makeSlot({ cardId: 'attacker' });
    const defender = makeSlot({ cardId: 'defender' });
    const { ctx } = makeCtx({ damage: 30, condition: 'asleep' }, attacker, defender);

    pattern.execute(engine, {} as GameState, ctx);

    expect((calls.applyMarker[0] as { target: PokemonSlot }).target).toBe(defender);
    expect((calls.applyMarker[0] as { target: PokemonSlot }).target).not.toBe(attacker);
  });
});
