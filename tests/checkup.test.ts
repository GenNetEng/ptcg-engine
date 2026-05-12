import { describe, it, expect, vi } from 'vitest'
import { checkSleep } from '../src/engine/checkup.js'
import type { PokemonSlot, EngineAPI, GameState } from '../src/engine/types.js'

function makeSlot(asleep: boolean): PokemonSlot {
  return {
    cardId: 'sv5-1',
    hp: 70,
    maxHp: 70,
    damage: 0,
    energyCount: 0,
    markers: asleep ? [{ key: 'asleep', sourceId: 'some-card' }] : [],
  }
}

function makeEngine(coinResult: 'heads' | 'tails'): EngineAPI {
  return {
    flipCoins: vi.fn(() => [coinResult]),
    removeMarker: vi.fn(),
    applyMarker: vi.fn(),
    dealDamage: vi.fn(),
    drawCards: vi.fn(),
  }
}

describe('checkSleep', () => {
  it('heads — removes the asleep marker and returns a heads message', () => {
    const slot = makeSlot(true)
    const engine = makeEngine('heads')

    const result = checkSleep( {} as GameState, slot, engine, 'Scyther')

    expect(engine.flipCoins).toHaveBeenCalledWith(1)
    expect(engine.removeMarker).toHaveBeenCalled()
    expect(result).toContain(`heads`)  

  })

  it('tails — keeps the asleep marker and returns a tails message', () => {
    const slot = makeSlot(true)
    const engine = makeEngine('tails')

    const result = checkSleep( {} as GameState, slot, engine, 'Scyther')

    expect(engine.flipCoins).toHaveBeenCalledWith(1)
    expect(engine.removeMarker).not.toHaveBeenCalled()
    expect(result).toContain (`tails`)  
  })

  it('returns null when the slot is not asleep', () => {
    const slot = makeSlot(false)
    const engine = makeEngine('heads')

    const result = checkSleep( {} as GameState, slot, engine, 'Scyther')

    expect(engine.flipCoins).not.toHaveBeenCalled()
    expect(engine.removeMarker).not.toHaveBeenCalled()
    expect(result).toBeNull()
  })
})