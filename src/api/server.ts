import Fastify from 'fastify';
import { randomUUID } from 'crypto';
import { cardRegistry } from '../cards/card-registry.js';
import { patternRegistry } from '../patterns/pattern-registry.js';
import { runAttackPipeline } from '../engine/pipeline.js';
import type { GameState, PlayerState, PokemonSlot, AttackContext } from '../engine/types.js';

// ─── Side-effect imports to register patterns ─────────────────────────────────
import '../patterns/tier1/damage-only.js';
import '../patterns/tier1/damage-plus-condition.js';

// ─── In-memory game store ─────────────────────────────────────────────────────

const games = new Map<string, GameState>();

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makePlayer(id: string, activePokemonId: string): PlayerState {
  const card = cardRegistry.getCard(activePokemonId);
  const active: PokemonSlot = {
    cardId: activePokemonId,
    hp: card.hp,
    maxHp: card.hp,
    damage: 0,
    markers: [],
    energyCount: 3, // pre-loaded for POC — no attach energy step yet
  };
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

// ─── Server ───────────────────────────────────────────────────────────────────

export function buildServer() {
  const app = Fastify({ logger: false });

  // ── GET /health ─────────────────────────────────────────────────────────────
  app.get('/health', async () => {
    return { status: 'ok', engine: 'ptcg-engine', version: '0.1.0' };
  });

  // ── POST /games ─────────────────────────────────────────────────────────────
  // Body: { player1CardId: string, player2CardId: string }
  app.post('/games', async (request, reply) => {
    const { player1CardId, player2CardId } = request.body as {
      player1CardId: string;
      player2CardId: string;
    };

    if (!player1CardId || !player2CardId) {
      return reply.status(400).send({ error: 'player1CardId and player2CardId are required' });
    }

    if (!cardRegistry.hasCard(player1CardId) || !cardRegistry.hasCard(player2CardId)) {
      return reply.status(404).send({ error: 'one or more card ids not found' });
    }

    const gameId = randomUUID();
    const state: GameState = {
      gameId,
      turn: 1,
      phase: 'attack',
      activePlayerIndex: 0,
      players: [
        makePlayer('player-1', player1CardId),
        makePlayer('player-2', player2CardId),
      ],
    };

    games.set(gameId, state);

    return reply.status(201).send({ gameId });
  });

  // ── POST /games/:gameId/actions ──────────────────────────────────────────────
  // Body: { type: 'attack', attackIndex: number }
  app.post('/games/:gameId/actions', async (request, reply) => {
    const { gameId } = request.params as { gameId: string };
    const { type, attackIndex } = request.body as {
      type: string;
      attackIndex: number;
    };

    const state = games.get(gameId);
    if (state === undefined) {
      return reply.status(404).send({ error: `game "${gameId}" not found` });
    }

    if (type !== 'attack') {
      return reply.status(400).send({ error: `unsupported action type "${type}"` });
    }

    const attacker = state.players[state.activePlayerIndex]?.active;
    const defender = state.players[state.activePlayerIndex === 0 ? 1 : 0]?.active;

    if (attacker === null || attacker === undefined) {
      return reply.status(400).send({ error: 'active player has no active Pokémon' });
    }
    if (defender === null || defender === undefined) {
      return reply.status(400).send({ error: 'opponent has no active Pokémon' });
    }

    const card = cardRegistry.getCard(attacker.cardId);
    const attack = card.attacks[attackIndex];
    if (attack === undefined) {
      return reply.status(400).send({ error: `attack index ${attackIndex} not found` });
    }

    const ctx: AttackContext = {
      self: state.players[state.activePlayerIndex]!,
      opponent: state.players[state.activePlayerIndex === 0 ? 1 : 0]!,
      attacker,
      defender,
      selfIndex: state.activePlayerIndex,
      opponentIndex: state.activePlayerIndex === 0 ? 1 : 0,
      params: {
        ...attack.patternParams,
        pattern: attack.pattern,
        card,
        patternRegistry,
        pendingDamage: attack.damage ?? 0,
        defenderCard: cardRegistry.hasCard(defender.cardId)
          ? cardRegistry.getCard(defender.cardId)
          : undefined,
      },
    };

    const engine = {
      dealDamage: (_state: GameState, opts: { target: PokemonSlot; amount: number }) => {
        ctx.params['pendingDamage'] = (ctx.params['pendingDamage'] as number) + opts.amount;
      },
      applyMarker: (_state: GameState, target: PokemonSlot, marker: unknown) => {
        (target as PokemonSlot).markers.push(marker as never);
      },
      removeMarker: (_state: GameState, target: PokemonSlot, key: string) => {
        (target as PokemonSlot).markers = (target as PokemonSlot).markers.filter(m => m.key !== key);
      },
      drawCards: () => {},
      flipCoins: (count: number) => Array.from({ length: count }, () =>
        Math.random() < 0.5 ? 'heads' as const : 'tails' as const
      ),
    };

    // Reset pending damage before pipeline — pattern will re-declare it
    ctx.params['pendingDamage'] = 0;

    const result = runAttackPipeline(state, ctx, { attackIndex, engine });

    return reply.send({
      result,
      state: {
        turn: state.turn,
        phase: state.phase,
        players: state.players.map(p => ({
          id: p.id,
          active: p.active
            ? { cardId: p.active.cardId, hp: p.active.hp, damage: p.active.damage, markers: p.active.markers }
            : null,
          prizesRemaining: p.prizes.filter(p => p.cards.length > 0).length,
        })),
      },
    });
  });

  return app;
}

// ─── Entry point ──────────────────────────────────────────────────────────────

// Only start the server when this file is run directly — not when imported by tests
const isMain = process.argv[1]?.endsWith('server.ts') || 
               process.argv[1]?.endsWith('server.js');

if (isMain) {
  const app = buildServer();
  const port = Number(process.env['PORT'] ?? 3001);

  app.listen({ port, host: '0.0.0.0' }, (err) => {
    if (err) {
      console.error(err);
      process.exit(1);
    }
    console.log(`ptcg-engine listening on port ${port}`);
  });
}
