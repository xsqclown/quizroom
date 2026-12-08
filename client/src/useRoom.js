import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getToken } from './api.js';

// Подключение к живой комнате. role: 'host' | 'player'.
export function useRoom(code, role, nickname) {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [connected, setConnected] = useState(false);
  const [offset, setOffset] = useState(0); // поправка часов клиента к серверу
  const socketRef = useRef(null);

  useEffect(() => {
    if (!code) return undefined;
    const socket = io({ auth: { token: getToken() }, transports: ['websocket'] });
    socketRef.current = socket;

    const enter = () => {
      const event = role === 'host' ? 'host:watch' : 'player:join';
      socket.emit(event, { code, nickname }, (res) => {
        if (!res?.ok) setError(res?.error || 'Не удалось подключиться к комнате');
        else setError(null);
      });
    };

    socket.on('connect', () => {
      setConnected(true);
      enter();
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setError('Нет связи с сервером, переподключаемся'));
    socket.on('room:state', (s) => {
      setOffset(s.serverNow - Date.now());
      setState(s);
    });
    return () => socket.disconnect();
  }, [code, role, nickname]);

  const send = useCallback(
    (event, payload = {}) =>
      new Promise((resolve) => {
        socketRef.current?.emit(event, { code, ...payload }, (res) => resolve(res || { ok: false, error: 'Нет ответа' }));
      }),
    [code],
  );

  return { state, error, connected, send, offset };
}

// Оставшееся время до дедлайна с учётом расхождения часов.
export function useCountdown(deadline, startedAt, offset, active) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (!active) return undefined;
    let raf;
    const tick = () => {
      setNow(Date.now() + offset);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, offset]);
  const total = Math.max(deadline - startedAt, 1);
  const left = Math.max(deadline - now, 0);
  return { left, share: active ? left / total : 0, seconds: Math.ceil(left / 1000) };
}
