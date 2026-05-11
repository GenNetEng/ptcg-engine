import { describe, it, expect, beforeEach } from 'vitest';
import { buildServer } from '../src/api/server.js';

describe('API', () => {
  let app: ReturnType<typeof buildServer>;

  beforeEach(() => {
    app = buildServer();
  });

  // ── GET /health ─────────────────────────────────────────────────────────────

  describe('GET /health', () => {
    it('returns 200 with engine info', async () => {
      const res = await app.inject({ method: 'GET', url: '/health' });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        status: 'ok',
        engine: 'ptcg-engine',
        version: '0.1.0',
      });
    });
  });

  // ── POST /games ─────────────────────────────────────────────────────────────

  describe('POST /games', () => {
    it('creates a game and returns a gameId', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/games',
        payload: { player1CardId: 'sv5-1', player2CardId: 'sv5-168' },
      });
      expect(res.statusCode).toBe(201);
      expect(res.json()).toHaveProperty('gameId');
    });

    it('returns 400 when card ids are missing', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/games',
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });

    it('returns 404 when a card id is unknown', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/games',
        payload: { player1CardId: 'sv5-999', player2CardId: 'sv5-168' },
      });
      expect(res.statusCode).toBe(404);
    });
  });

  // ── POST /games/:gameId/actions ──────────────────────────────────────────────

  describe('POST /games/:gameId/actions', () => {
    async function createGame() {
      const res = await app.inject({
        method: 'POST',
        url: '/games',
        payload: { player1CardId: 'sv5-1', player2CardId: 'sv5-168' },
      });
      return res.json<{ gameId: string }>().gameId;
    }

    it('resolves Scyther Cut Up and deals damage to Snom', async () => {
      const gameId = await createGame();
      const res = await app.inject({
        method: 'POST',
        url: `/games/${gameId}/actions`,
        payload: { type: 'attack', attackIndex: 0 },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.result.status).toBe('continue');
      expect(body.state.players[1].active.damage).toBeGreaterThan(0);
    });

    it('returns 404 for an unknown game id', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/games/not-a-real-id/actions',
        payload: { type: 'attack', attackIndex: 0 },
      });
      expect(res.statusCode).toBe(404);
    });

    it('returns 400 for an unsupported action type', async () => {
      const gameId = await createGame();
      const res = await app.inject({
        method: 'POST',
        url: `/games/${gameId}/actions`,
        payload: { type: 'draw', attackIndex: 0 },
      });
      expect(res.statusCode).toBe(400);
    });
  });
});
