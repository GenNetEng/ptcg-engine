// ─── Pokémon Types ────────────────────────────────────────────────────────────
// TODO: PokemonType is redundant with EnergyType — consolidate in src/shared/types.ts post-POC

export type PokemonType =

  | 'Colorless'
  | 'Fire' 
  | 'Water' 
  | 'Grass' 
  | 'Lightning'
  | 'Psychic' 
  | 'Fighting' 
  | 'Darkness' 
  | 'Metal' 
  | 'Dragon' 
  | 'Fairy'


// ─── Energy Types ─────────────────────────────────────────────────────────────
// TODO: EnergyType does not account for Special Energy cards (Double Turbo, Reversal, etc.)
// Needs BasicEnergyType and SpecialEnergyType split in src/shared/types.ts post-POC

export type EnergyType =
  | { name: 'Colorless', symbol: 'c' }
  | { name: 'Darkness', symbol: 'd' }
  | { name: 'Dragon', symbol: 'n' }
  | { name: 'Fairy', symbol: 'y' }
  | { name: 'Fire', symbol: 'r' }
  | { name: 'Fighting', symbol: 'f' }
  | { name: 'Grass', symbol: 'g' }
  | { name: 'Lightning', symbol: 'l' }
  | { name: 'Metal', symbol: 'm' }
  | { name: 'Psychic', symbol: 'p' }
  | { name: 'Water', symbol: 'w' }

// --- Marker Types ────────────────────────────────────────────────────────────────

export interface PoisonedMarker {
  key: 'poisoned'
  sourceId: string
}

export interface BurnedMarker {
  key: 'burned'
  sourceId: string
}

export interface ParalyzedMarker { 
  key: 'paralyzed'
  sourceId: string
}

export interface AsleepMarker {
  key: 'asleep'
  sourceId: string
}

export interface ConfusedMarker {
  key: 'confused'
  sourceId: string
}

export type SpecialConditionMarker = 
  | PoisonedMarker
  | BurnedMarker
  | ParalyzedMarker
  | AsleepMarker
  | ConfusedMarker

// ─── Marker Payloads ──────────────────────────────────────────────────────────

export type MarkerPayload =
  | PoisonedMarker
  | BurnedMarker
  | ConfusedMarker
  | ParalyzedMarker
  | AsleepMarker

export type MarkerKey = MarkerPayload['key'];

// ─── Board Model ──────────────────────────────────────────────────────────────

export interface PokemonSlot {
  cardId: string;
  hp: number;
  maxHp: number;
  damage: number;
  markers: MarkerPayload[];
  energyCount: number;
}

export interface PrizeSlot {
  /** Empty array means this prize has already been taken. */
  cards: string[];
}

export interface PlayerState {
  id: string;
  active: PokemonSlot | null;
  bench: (PokemonSlot | null)[];   // always length 5
  prizes: PrizeSlot[];             // always length 6
  hand: string[];
  discard: string[];
  deck: string[];
  /** Player-scoped markers (gx-used, vstar-used, etc.) */
  markers: MarkerPayload[];
}

export interface GameState {
  gameId: string;
  turn: number;
  phase: 'setup' | 'draw' | 'main' | 'attack' | 'between-turns' | 'end';
  activePlayerIndex: 0 | 1;
  players: [PlayerState, PlayerState];
}

// ─── Attack Context ───────────────────────────────────────────────────────────

export interface AttackContext {
  /** The attacking player's state snapshot. */
  self: PlayerState;
  /** The defending player's state snapshot. */
  opponent: PlayerState;
  /** The attacking Pokémon (convenience alias for self.active). */
  attacker: PokemonSlot;
  /** The defending Pokémon (convenience alias for opponent.active). */
  defender: PokemonSlot;
  /** Index of the attacking player in state.players. */
  selfIndex: 0 | 1;
  /** Index of the defending player in state.players. */
  opponentIndex: 0 | 1;
  /** Params from the card's patternParams JSON. */
  params: Record<string, unknown>;
}

// ─── Engine API ───────────────────────────────────────────────────────────────

/**
 * The surface patterns call to express their effects.
 * Implementations are injected by the pipeline — patterns never import state
 * mutation logic directly.
 */
export interface EngineAPI {
  /**
   * Queue damage to be applied to the target by the pipeline's ApplyDamage step.
   * Weakness, resistance, and damage modifiers are handled by the pipeline,
   * not by the pattern.
   */
  dealDamage(
    state: GameState,
    opts: { target: PokemonSlot; amount: number }
  ): void;

  /**
   * Apply a marker to a Pokémon slot or player.
   */
  applyMarker(
    state: GameState,
    target: PokemonSlot | PlayerState,
    marker: MarkerPayload
  ): void;

  /**
   * Remove all markers with the given key from a target.
   */
  removeMarker(
    state: GameState,
    target: PokemonSlot | PlayerState,
    key: MarkerKey
  ): void;

  /**
   * Draw `count` cards from the active player's deck to hand.
   */
  drawCards(
    state: GameState,
    opts: { playerIndex: 0 | 1; count: number }
  ): void;

  /**
   * Flip `count` coins. Returns array of 'heads' | 'tails'.
   * Deterministic in tests via injected RNG.
   */
  flipCoins(count: number): ('heads' | 'tails')[];
}
