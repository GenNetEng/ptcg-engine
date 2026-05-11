import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import type { PokemonCardData } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export class CardRegistry {
  private readonly cards = new Map<string, PokemonCardData>();

  constructor(dataPath?: string) {
    const filePath = dataPath ?? join(__dirname, '../../data/cards/tef.json');
    const raw = readFileSync(filePath, 'utf-8');
    const cards: PokemonCardData[] = JSON.parse(raw);
    for (const card of cards) {
      this.cards.set(card.id, card);
    }
  }

  getCard(id: string): PokemonCardData {
    const card = this.cards.get(id);
    if (card === undefined) {
      throw new Error(
        `CardRegistry: unknown card "${id}". Check the id or confirm the card is loaded.`
      );
    }
    return card;
  }

  hasCard(id: string): boolean {
    return this.cards.has(id);
  }

  listCards(): string[] {
    return [...this.cards.keys()];
  }
}

export const cardRegistry = new CardRegistry();
