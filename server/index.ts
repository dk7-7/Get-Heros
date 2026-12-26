import { SoloAuctions } from './solo';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import { HEROES as ALL_HEROES, collectionSize } from '../shared/catalog';
import type { Hero, RoomSettings, Universe } from '../shared/types';
import { RoomManager } from './rooms';

function getHeroPool(universes: Universe[]): Hero[] {
  const allowed = new Set(universes);
  return ALL_HEROES.filter((h) => allowed.has(h.universe));
}

export function createAppServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  const roomManager = new RoomManager(io, getHeroPool);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      heroes: {
        core: collectionSize('marvel'),
        pokemon: collectionSize('pokemon'),
        dragonBall: collectionSize('dragon-ball'),
        naruto: collectionSize('naruto'),
        ben10: collectionSize('ben-10'),
        total: ALL_HEROES.length,
      },
    });
  });

  // Serve built Vite client in production
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^\/(?!socket\.io|api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const solo = new SoloAuctions(ALL_HEROES);
  const cleanup = setInterval(() => solo.cleanup(), 60_000);
  cleanup.unref();
  httpServer.once('close', () => clearInterval(cleanup));

  io.on('connection', (socket) => {
    socket.on('solo:draw', (request, ack) => {
      if (typeof ack === 'function') ack(solo.draw(request?.key, request?.game, request?.lot));
    });

    socket.on('room:create', (payload: { nickname?: string; settings?: Partial<RoomSettings> }, ack) => {
      const res = roomManager.createRoom(socket.id, payload?.nickname, payload?.settings);
      if (res.ok) {
        socket.join(res.session.code);
      }
      if (typeof ack === 'function') ack(res);
    });

    socket.on('room:join', (payload: { code?: string; nickname?: string }, ack) => {
      const res = roomManager.joinRoom(socket.id, payload?.code, payload?.nickname);
      if (res.ok) {
        socket.join(res.session.code);
      }
      if (typeof ack === 'function') ack(res);
    });

    socket.on('room:can-rejoin', (payload: { code?: string; sessionToken?: string }, ack) => {
      const res = roomManager.canRejoin(payload?.code, payload?.sessionToken);
      if (typeof ack === 'function') ack(res);
    });

    socket.on('room:rejoin', (payload: { code?: string; sessionToken?: string }, ack) => {
      const res = roomManager.rejoinRoom(socket.id, payload?.code, payload?.sessionToken);
      if (res.ok) {
        socket.join(res.session.code);
      }
      if (typeof ack === 'function') ack(res);
    });

    socket.on('room:update-settings', (payload: Partial<RoomSettings>, ack) => {
      const res = roomManager.updateSettings(socket.id, payload ?? {});
      if (typeof ack === 'function') ack(res);
    });

    socket.on('room:toggle-ready', (_payload, ack) => {
      const res = roomManager.toggleReady(socket.id);
      if (typeof ack === 'function') ack(res);
    });

    socket.on('room:add-bot', (_payload, ack) => {
      const res = roomManager.addBot(socket.id);
      if (typeof ack === 'function') ack(res);
    });

    socket.on('room:remove-bot', (payload: { botId?: string }, ack) => {
      const res = roomManager.removeBot(socket.id, String(payload?.botId ?? ''));
      if (typeof ack === 'function') ack(res);
    });

    socket.on('room:start', (_payload, ack) => {
      const res = roomManager.startGame(socket.id);
      if (typeof ack === 'function') ack(res);
    });

    socket.on('room:rematch', (_payload, ack) => {
      const res = roomManager.rematchRoom(socket.id);
      if (typeof ack === 'function') ack(res);
    });

    socket.on('room:end', (_payload, ack) => {
      const res = roomManager.endRoom(socket.id);
      if (typeof ack === 'function') ack(res);
    });

    socket.on('auction:bid', (payload: { amount?: number }, ack) => {
      const res = roomManager.placeBid(socket.id, payload?.amount);
      if (typeof ack === 'function') ack(res);
    });

    socket.on('auction:skip', (_payload, ack) => {
      const res = roomManager.skipLot(socket.id);
      if (typeof ack === 'function') ack(res);
    });

    socket.on('auction:host-pass', (_payload, ack) => {
      const res = roomManager.hostPassTurn(socket.id);
      if (typeof ack === 'function') ack(res);
    });

    socket.on('room:leave', (_payload, ack) => {
      roomManager.leaveRoom(socket.id);
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('disconnect', () => {
      roomManager.handleDisconnect(socket.id);
    });
  });

  return { app, httpServer, io, roomManager };
}

const PORT = Number(process.env.PORT ?? 3001);
if (!process.env.VITEST) {
  const { httpServer } = createAppServer();
  httpServer.listen(PORT, () => {
    console.log(
      `Get Heroes server listening on http://localhost:${PORT} (heroes: ${ALL_HEROES.length})`
    );
  });
}
