import { describe, it, expect, vi } from 'vitest';
import {
  validateAttackPhase,
  checkSpecialConditions,
  checkEnergyCost,
  resolveKOs,
  awardPrizes,
} from '../src/engine/pipeline.js';
import type { GameState, PlayerState, PokemonSlot, AttackContext } from '../src/engine/types.js';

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

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id: 'player-1',
    active: makeSlot(),
    bench: [null, null, null, null, null],
    prizes: [
      { cards: ['prize-1'] },
      { cards: ['prize-2'] },
      { cards: ['prize-3'] },
      { cards: ['prize-4'] },
      { cards: ['prize-5'] },
      { cards: ['prize-6'] },
    ],
    hand: [],
    discard: [],
    deck: [],
    markers: [],
    ...overrides,
  };
}

function makeState(overrides: Partial<GameState> = {}): GameState {
  return {
    gameId: 'test-game',
    turn: 1,
    phase: 'attack',
    activePlayerIndex: 0,
    players: [makePlayer({ id: 'player-1' }), makePlayer({ id: 'player-2' })],
    ...overrides,
  };
}

function makeCtx(overrides: Partial<AttackContext> = {}): AttackContext {
  const attacker = makeSlot({ cardId: 'attacker' });
  const defender = makeSlot({ cardId: 'defender' });
  return {
    self: makePlayer(),
    opponent: makePlayer(),
    attacker,
    defender,
    selfIndex: 0,
    opponentIndex: 1,
    params: {},
    ...overrides,
  };
}

// ─── validateAttackPhase ──────────────────────────────────────────────────────

describe('validateAttackPhase', () => {
  it('continues when phase is attack', () => {
    const state = makeState({ phase: 'attack' });
    expect(validateAttackPhase(state).status).toBe('continue');
  });

  it('halts when phase is not attack', () => {
    const state = makeState({ phase: 'main' });
    const result = validateAttackPhase(state);
    expect(result.status).toBe('halted');
    if (result.status === 'halted') {
      expect(result.reason).toMatch(/not attack phase/);
    }
  });
});

// ─── checkSpecialConditions ───────────────────────────────────────────────────

describe('checkSpecialConditions', () => {
  it('continues when attacker has no special conditions', () => {
    const state = makeState();
    const ctx = makeCtx();
    expect(checkSpecialConditions(state, ctx).status).toBe('continue');
  });

  it('halts when attacker is paralyzed', () => {
    const state = makeState();
    const ctx = makeCtx({
      attacker: makeSlot({ markers: [{ key: 'paralyzed', sourceId: 'some-card' }] }),
    });
    const result = checkSpecialConditions(state, ctx);
    expect(result.status).toBe('halted');
    if (result.status === 'halted') {
      expect(result.reason).toMatch(/paralyzed/);
    }
  });

  it('halts when attacker is asleep', () => {
    const state = makeState();
    const ctx = makeCtx({
      attacker: makeSlot({ markers: [{ key: 'asleep', sourceId: 'some-card' }] }),
    });
    const result = checkSpecialConditions(state, ctx);
    expect(result.status).toBe('halted');
    if (result.status === 'halted') {
      expect(result.reason).toMatch(/asleep/);
    }
  });

  it('continues when attacker is poisoned (does not prevent attacking)', () => {
    const state = makeState();
    const ctx = makeCtx({
      attacker: makeSlot({ markers: [{ key: 'poisoned', sourceId: 'some-card' }] }),
    });
    expect(checkSpecialConditions(state, ctx).status).toBe('continue');
  });

  it('continues when attacker is burned (does not prevent attacking)', () => {
    const state = makeState();
    const ctx = makeCtx({
      attacker: makeSlot({ markers: [{ key: 'burned', sourceId: 'some-card' }] }),
    });
    expect(checkSpecialConditions(state, ctx).status).toBe('continue');
  });
});

// ─── checkEnergyCost ─────────────────────────────────────────────────────────

describe('checkEnergyCost', () => {
  it('continues when attacker has enough energy', () => {
    const state = makeState();
    const ctx = makeCtx({
      attacker: makeSlot({ energyCount: 2 }),
      params: {
        card: { attacks: [{ cost: ['c', 'c'] }] },
      },
    });
    expect(checkEnergyCost(state, ctx, 0).status).toBe('continue');
  });

  it('halts when attacker does not have enough energy', () => {
    const state = makeState();
    const ctx = makeCtx({
      attacker: makeSlot({ energyCount: 0 }),
      params: {
        card: { attacks: [{ cost: ['c'] }] },
      },
    });
    const result = checkEnergyCost(state, ctx, 0);
    expect(result.status).toBe('halted');
    if (result.status === 'halted') {
      expect(result.reason).toMatch(/not enough energy/);
    }
  });
});

// ─── resolveKOs ───────────────────────────────────────────────────────────────

describe('resolveKOs', () => {
  it('continues when no pokemon are knocked out', () => {
    const state = makeState();
    expect(resolveKOs(state).status).toBe('continue');
  });

  it('continues even when a pokemon is knocked out (awardPrizes handles it)', () => {
    const state = makeState();
    state.players[1]!.active = makeSlot({ hp: 100, damage: 100 });
    expect(resolveKOs(state).status).toBe('continue');
  });
});

// ─── awardPrizes ──────────────────────────────────────────────────────────────

describe('awardPrizes', () => {
  it('continues when no pokemon are knocked out', () => {
    const state = makeState();
    expect(awardPrizes(state).status).toBe('continue');
  });

  it('awards a prize when opponent active is knocked out', () => {
    const state = makeState();
    state.players[1]!.active = makeSlot({ hp: 100, damage: 100 });
    awardPrizes(state);
    expect(state.players[0]!.hand).toContain('prize-1');
    expect(state.players[1]!.active).toBeNull();
  });

  it('halts with game over when attacker takes all prizes', () => {
    const state = makeState();
    // Give attacker only one prize left
    state.players[0]!.prizes = [
      { cards: ['last-prize'] },
      { cards: [] },
      { cards: [] },
      { cards: [] },
      { cards: [] },
      { cards: [] },
    ];
    state.players[1]!.active = makeSlot({ hp: 100, damage: 100 });
    const result = awardPrizes(state);
    expect(result.status).toBe('halted');
    if (result.status === 'halted') {
      expect(result.reason).toMatch(/game over/);
    }
  });
});
