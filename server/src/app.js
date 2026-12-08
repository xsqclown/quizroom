import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Server } from 'socket.io';
import { publicUser, readToken } from './auth.js';
import { RoomManager } from './rooms.js';
import { apiRouter } from './routes.js';

export function createApp({ db, secret, uploadsDir, staticDir }) {
  const app = express();
  const server = createServer(app);
  const io = new Server(server, { cors: { origin: true } });
  const rooms = new RoomManager({ db, io });

  app.use(express.json({ limit: '5mb' }));
  app.use('/api', apiRouter({ db, rooms, secret, uploadsDir }));
  app.use('/uploads', express.static(uploadsDir, { maxAge: '7d' }));
  app.use('/api', (_req, _res, next) => next(Object.assign(new Error('Не найдено'), { status: 404 })));
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Что-то пошло не так, попробуйте ещё раз' : err.message });
  });

  if (staticDir && existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get(/^(?!\/(api|uploads|socket\.io)).*/, (_req, res) => res.sendFile(join(staticDir, 'index.html')));
  }

  io.use((socket, next) => {
    const uid = readToken(socket.handshake.auth?.token, secret);
    const user = uid && db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
    if (!user) return next(new Error('unauthorized'));
    socket.data.user = publicUser(user);
    next();
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    const joined = new Set();

    const handle = (event, fn) =>
      socket.on(event, (payload = {}, ack = () => {}) => {
        try {
          ack({ ok: true, ...(fn(payload) || {}) });
        } catch (err) {
          ack({ ok: false, error: err.status ? err.message : 'Что-то пошло не так' });
          if (!err.status) console.error(err);
        }
      });

    const enter = (room) => {
      socket.join(`user:${room.code}:${user.id}`);
      if (!joined.has(room.code) && room.hostId !== user.id) rooms.setOnline(room.code, user.id, +1);
      joined.add(room.code);
      socket.emit('room:state', rooms.snapshot(room, user.id));
    };

    handle('host:watch', ({ code }) => {
      const room = rooms.requireHost(code, user.id);
      enter(room);
    });
    handle('player:join', ({ code, nickname }) => {
      const { room } = rooms.join(code, user, nickname);
      enter(room);
    });
    handle('host:start', ({ code }) => rooms.start(code, user.id));
    handle('host:next', ({ code }) => rooms.next(code, user.id));
    handle('host:finish', ({ code }) => rooms.finishEarly(code, user.id));
    handle('player:answer', ({ code, questionId, chosen }) => rooms.answer(code, user.id, questionId, chosen));

    socket.on('disconnect', () => {
      for (const code of joined) rooms.setOnline(code, user.id, -1);
    });
  });

  return { app, server, io, rooms };
}
