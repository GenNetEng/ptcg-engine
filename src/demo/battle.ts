/**
 * PTCG Engine — Battle Demo
 * Run with: npm run demo
 */

import { cardRegistry } from '../cards/card-registry.js';
import { patternRegistry } from '../patterns/pattern-registry.js';
import { runAttackPipeline } from '../engine/pipeline.js';
import { checkSleep } from '../engine/checkup.js';
import type { GameState, PlayerState, PokemonSlot, AttackContext, EngineAPI } from '../engine/types.js';

// ─── Side-effect imports to register patterns ─────────────────────────────────
import '../patterns/tier1/damage-only.js';
import '../patterns/tier1/damage-plus-condition.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeSlot(cardId: string, hp: number): PokemonSlot {
  return { cardId, hp, maxHp: hp, damage: 0, markers: [], energyCount: 3 };
}

function makePlayer(id: string, active: PokemonSlot): PlayerState {
  return {
    id,
    active,
    bench: [null, null, null, null, null],
    prizes: Array.from({ length: 6 }, (_, i) => ({ cards: [`prize-${id}-${i + 1}`] })),
    hand: [],
    discard: [],
    deck: [],
    markers: [],
  };
}

function makeEngine(log: (msg: string) => void): EngineAPI {
  return {
    dealDamage: (_state, opts) => {
      opts.target.damage += opts.amount;
    },
    applyMarker: (_state, target, marker) => {
      (target as PokemonSlot).markers.push(marker);
    },
    removeMarker: (_state, target, key) => {
      (target as PokemonSlot).markers = (target as PokemonSlot).markers.filter(m => m.key !== key);
    },
    drawCards: () => {},
    flipCoins: (count) => {
      const results = Array.from({ length: count }, () =>
        Math.random() < 0.5 ? 'heads' as const : 'tails' as const
      );
      return results;
    },
  };
}

function hpBar(slot: PokemonSlot): string {
  const remaining = slot.hp - slot.damage;
  return `${remaining}/${slot.hp} HP`;
}

function cardName(cardId: string): string {
  try {
    return cardRegistry.getCard(cardId).name;
  } catch {
    return cardId;
  }
}

function printDivider() {
  console.log('─'.repeat(50));
}

// ─── Battle ───────────────────────────────────────────────────────────────────

function runBattle() {
  const p1CardId = 'sv5-1';   // Scyther
  const p2CardId = 'sv5-168'; // Snom

  const p1Card = cardRegistry.getCard(p1CardId);
  const p2Card = cardRegistry.getCard(p2CardId);

  const slot1 = makeSlot(p1CardId, p1Card.hp);
  const slot2 = makeSlot(p2CardId, p2Card.hp);
  const player1 = makePlayer('Player 1', slot1);
  const player2 = makePlayer('Player 2', slot2);

  const state: GameState = {
    gameId: 'demo-battle',
    turn: 1,
    phase: 'attack',
    activePlayerIndex: 0,
    players: [player1, player2],
  };

  const log: string[] = [];
  const engine = makeEngine((msg) => log.push(msg));

  console.log('\n╔══════════════════════════════════════════════════╗');
  console.log('║         PTCG Engine — Battle Demo                ║');
  console.log('╚══════════════════════════════════════════════════╝\n');
  console.log(`  Player 1: ${p1Card.name} (${p1Card.hp} HP)`);
  console.log(`  Player 2: ${p2Card.name} (${p2Card.hp} HP)`);
  console.log('');

  let turnLimit = 20; // safety valve — prevent infinite loops

  while (turnLimit-- > 0) {
    const attackerIndex = state.activePlayerIndex;
    const defenderIndex = attackerIndex === 0 ? 1 : 0;

    const attacker = state.players[attackerIndex]!.active!;
    const defender = state.players[defenderIndex]!.active!;

    const attackerName = cardName(attacker.cardId);
    const defenderName = cardName(defender.cardId);

    printDivider();
    console.log(`  Turn ${state.turn} — ${attackerName}`);
    printDivider();

    // Check if attacker can attack
    const isAsleep = attacker.markers.some(m => m.key === 'asleep');
    const isParalyzed = attacker.markers.some(m => m.key === 'paralyzed');

    if (isAsleep) {
      console.log(`  ${attackerName} is Asleep and cannot attack!`);
    } else if (isParalyzed) {
      console.log(`  ${attackerName} is Paralyzed and cannot attack!`);
    } else {
      // Always use attack index 0 for the demo
      const card = cardRegistry.getCard(attacker.cardId);
      const attack = card.attacks[0]!;

      console.log(`  ${attackerName} uses ${attack.name}!`);

      const ctx: AttackContext = {
        self: state.players[attackerIndex]!,
        opponent: state.players[defenderIndex]!,
        attacker,
        defender,
        selfIndex: attackerIndex as 0 | 1,
        opponentIndex: defenderIndex as 0 | 1,
        params: {
          ...attack.patternParams,
          pattern: attack.pattern,
          card,
          patternRegistry,
          pendingDamage: 0,
        },
      };

      // Reset pending damage, run pipeline
      ctx.params['pendingDamage'] = 0;
      runAttackPipeline(state, ctx, { attackIndex: 0, engine });

      const damageDone = defender.damage;
      const remaining = defender.hp - damageDone;
      console.log(`  ${defenderName} takes ${attack.damage ?? 0} damage! (${Math.max(0, remaining)}/${defender.hp} HP remaining)`);

      // Report any conditions applied
      const newConditions = defender.markers.map(m => m.key);
      if (newConditions.length > 0) {
        for (const condition of newConditions) {
          console.log(`  ${defenderName} is now ${condition.charAt(0).toUpperCase() + condition.slice(1)}!`);
        }
      }

      // Check for KO
      if (defender.damage >= defender.hp) {
        console.log('');
        console.log(`  ★ ${defenderName} is Knocked Out!`);
        console.log('');

        const winner = state.players[attackerIndex]!;
        const prize = winner.prizes.find(p => p.cards.length > 0);
        if (prize !== undefined) {
          winner.hand.push(...prize.cards);
          prize.cards = [];
          console.log(`  ${attackerName}'s player takes a Prize card!`);
        }

        printDivider();
        console.log(`\n  🏆 ${attackerName}'s player wins!\n`);
        return;
      }
    }

    // ── Checkup Phase ────────────────────────────────────────────────────────
    console.log('');
    console.log('  [ Checkup Phase ]');

    // Check both active Pokémon for sleep
    let anyEffect = false;
    for (const playerState of state.players) {
      if (playerState.active === null) continue;
      const slot = playerState.active;
      const name = cardName(slot.cardId);

      if (slot.markers.some(m => m.key === 'asleep')) {
        anyEffect = true;
        console.log(`  ${name} is Asleep...`);
        const result = checkSleep(state, slot, engine, cardName(slot.cardId));
        if (result !== null) {
          console.log(`  Flipping coin: ${result}`);
        }
      }
    }

    if (!anyEffect) {
      console.log('  No effects to resolve.');
    }

    console.log('');

    // ── Advance turn ─────────────────────────────────────────────────────────
    state.turn++;
    state.activePlayerIndex = defenderIndex as 0 | 1;
  }

  console.log('  (Turn limit reached — battle ended)');
}

runBattle();
