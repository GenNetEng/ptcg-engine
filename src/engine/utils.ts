/**
 * Returns the first marker on a slot matching the given key, or undefined if not found.
 * Use the type parameter to narrow the return type to a specific MarkerPayload variant.
 *
 * @example
 * const marker = findMarker<PoisonedMarker>(slot, 'poisoned')
 * if (marker) { ... } // marker is PoisonedMarker here
 */
export function findMarker<T extends MarkerPayload>(
  slot: PokemonSlot,
  key: MarkerKey
): T | undefined {
  return slot.markers.find(marker => marker.key === key) as T | undefined;
}