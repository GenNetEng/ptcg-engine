// src/engine/checkup.ts
import type { PokemonSlot, EngineAPI, GameState } from './types.js'

export function checkSleep(
  state: GameState,
  slot: PokemonSlot,
  engine: EngineAPI,
  name: string,
): string | null {
  if (slot.markers.some((marker) => marker.key === 'asleep')) {
    const flipResult = engine.flipCoins(1)[0]
    if (flipResult === 'heads') {
      engine.removeMarker(state, slot, 'asleep')
      return `heads — ${name} wakes up`
    } else {
      return `tails — ${name} is still asleep`
    }
  }
  return null   
}
