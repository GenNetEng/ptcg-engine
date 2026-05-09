import { describe, it, expect } from 'vitest'
import { findMarker } from '../src/engine/utils.js'
import type { PokemonSlot, PoisonedMarker } from '../src/engine/types.js'

// a minimal PokemonSlot with just enough to test findMarker
const slot: PokemonSlot = {
  cardId: 'test-001',
  hp: 100,
  maxHp: 100,
  damage: 0,
  energyCount: 0,
  markers: [
    { key: 'poisoned', sourceId: 'some-card-id' }
  ]
}

describe('findMarker', () => {
  it('returns the marker when it exists', () => {
    expect(findMarker<PoisonedMarker>(slot, 'poisoned')).toEqual({
      key: 'poisoned',
      sourceId: 'some-card-id'
    })
  })

  it('returns undefined when the marker is not on the slot', () => {
    expect(findMarker(slot, 'burned')).toBeUndefined()
  })
})