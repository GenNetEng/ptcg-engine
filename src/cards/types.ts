import type { EnergyType } from '../engine/types.js'

export interface CardData {
  id: string;
  name: string;
  set: string;
  setNumber: string;
  regulationMark?: string;
  cardType: CardType;
}

export interface PokemonCardData extends CardData {
    types: EnergyType[]; // A Pokémon can have multiple types (e.g., Charizard is Fire and Flying)
    stage: PokemonStage;
    retreatCost: EnergyType[];
    hp: number;
    weaknesses: { type: EnergyType; value: string }[];
    resistances: { type: EnergyType; value: string }[];
    attacks: Attack[];

}

export interface Attack {
  name: string;
  cost: EnergyType[];
  damage?: number;
  text?: string;
  pattern: string;
  patternParams: Record<string, unknown>;
}

export type CardType = 'Pokemon' | 'Trainer' | 'Energy';

export type PokemonStage = 
    | 'Basic'
    | 'Stage 1'
    | 'Stage 2';

export type TrainerType = 'Item' | 'Supporter' | 'Stadium' | 'Tool';