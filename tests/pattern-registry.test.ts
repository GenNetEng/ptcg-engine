import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PatternRegistry } from '../src/patterns/pattern-registry.js';
import type { PatternDefinition } from '../src/patterns/pattern-registry.js';
import type { EngineAPI, GameState, AttackContext } from '../src/engine/types.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makePattern(description = 'test pattern'): PatternDefinition {
  return {
    description,
    params: { damage: 'number' },
    execute: vi.fn(),
  };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('PatternRegistry', () => {
  let registry: PatternRegistry;

  beforeEach(() => {
    registry = new PatternRegistry();
  });

  it('throws when resolving an unknown pattern', () => {
    expect(() => registry.resolvePattern('does-not-exist')).toThrowError(
      /unknown pattern "does-not-exist"/
    );
  });

  it('throws when registering the same pattern name twice', () => {
    registry.registerPattern('damage-only', makePattern());
    expect(() =>
      registry.registerPattern('damage-only', makePattern())
    ).toThrowError(/already registered/);
  });

  it('resolves a registered pattern by name', () => {
    const def = makePattern('deal flat damage');
    registry.registerPattern('damage-only', def);
    expect(registry.resolvePattern('damage-only')).toBe(def);
  });

  it('hasPattern returns false before registration', () => {
    expect(registry.hasPattern('damage-only')).toBe(false);
  });

  it('hasPattern returns true after registration', () => {
    registry.registerPattern('damage-only', makePattern());
    expect(registry.hasPattern('damage-only')).toBe(true);
  });

  it('listPatterns returns all registered names', () => {
    registry.registerPattern('damage-only', makePattern());
    registry.registerPattern('damage-plus-condition', makePattern());
    expect(registry.listPatterns()).toEqual(
      expect.arrayContaining(['damage-only', 'damage-plus-condition'])
    );
    expect(registry.listPatterns()).toHaveLength(2);
  });

  it('resolved pattern execute is callable', () => {
    const def = makePattern();
    registry.registerPattern('damage-only', def);

    const pattern = registry.resolvePattern('damage-only');
    const engine = {} as EngineAPI;
    const state = {} as GameState;
    const ctx = {} as AttackContext;

    pattern.execute(engine, state, ctx);
    expect(def.execute).toHaveBeenCalledWith(engine, state, ctx);
  });
});
