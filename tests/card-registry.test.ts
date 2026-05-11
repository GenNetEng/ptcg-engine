import { describe, it, expect } from 'vitest';
import { CardRegistry } from '../src/cards/card-registry.js';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataPath = join(__dirname, '../data/cards/tef.json');

describe('CardRegistry', () => {
  it('returns the correct card for a known id', () => {
    const registry = new CardRegistry(dataPath);
    const card = registry.getCard('sv5-1');
    expect(card.name).toBe('Scyther');
    expect(card.hp).toBe(70);
  });

  it('throws for an unknown card id', () => {
    const registry = new CardRegistry(dataPath);
    expect(() => registry.getCard('sv5-999')).toThrowError(/unknown card "sv5-999"/);
  });

  it('returns Snom by id', () => {
    const registry = new CardRegistry(dataPath);
    const card = registry.getCard('sv5-168');
    expect(card.name).toBe('Snom');
    expect(card.attacks[0]?.pattern).toBe('damage-plus-condition');
  });

  it('hasCard returns false for unknown id', () => {
    const registry = new CardRegistry(dataPath);
    expect(registry.hasCard('sv5-999')).toBe(false);
  });

  it('listCards returns all loaded card ids', () => {
    const registry = new CardRegistry(dataPath);
    expect(registry.listCards()).toEqual(expect.arrayContaining(['sv5-1', 'sv5-168']));
  });
});
