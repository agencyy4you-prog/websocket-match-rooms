import { WebSocketServer } from 'ws';
import { Room, RoomError } from './room.js';

const ROOM_ID = /^[a-zA-Z0-9_-]{1,32}$/;

export function createServer({
  port = 0,
  game,
  graceMs,
  maxRooms = 1000,
  messagesPerSecond = 20,
  pingMs = 15_000,
}) {
  const rooms = new Map();
  const wss = new WebSocketServer({ port, maxPayload: 1024 });

  function openRoom(id) {
    if (rooms.has(id)) return rooms.get(id);
    if (rooms.size >= maxRooms) throw new RoomError('server_full');
    const room = new Room({ game, graceMs, onEnd: () => rooms.delete(id) });
    rooms.set(id, room);
    return room;
  }

  wss.on('connection', (socket) => {
    const send = (message) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
    };
    let room = null;
    let seat = null;
    let windowStart = Date.now();
    let count = 0;

    socket.isAlive = true;
    socket.on('pong', () => { socket.isAlive = true; });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => room?.disconnect(seat, send));

    socket.on('message', (raw) => {
      const now = Date.now();
      if (now - windowStart >= 1000) {
        windowStart = now;
        count = 0;
      }
      if (++count > messagesPerSecond) return socket.close(1008, 'too many messages');

      try {
        const message = parse(raw);
        if (message.type === 'move') {
          if (!room) throw new RoomError('not_in_room');
          return room.move(seat, send, message.move);
        }
        if (message.type !== 'join' && message.type !== 'rejoin') throw new RoomError('unknown_type');
        if (room) throw new RoomError('already_in_room');
        if (typeof message.room !== 'string' || !ROOM_ID.test(message.room)) throw new RoomError('bad_room');

        if (message.type === 'join') {
          const target = openRoom(message.room);
          seat = target.join(send);
          room = target;
        } else {
          const target = rooms.get(message.room);
          if (!target) throw new RoomError('unknown_player');
          seat = target.rejoin(message.token, send);
          room = target;
        }
      } catch (error) {
        if (error instanceof RoomError) return send({ type: 'error', code: error.code });
        console.error(error);
        socket.close(1011, 'server error');
      }
    });
  });

  // A phone that loses signal never says goodbye, so check for silent sockets.
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, pingMs);
  wss.on('close', () => clearInterval(heartbeat));

  return {
    wss,
    rooms,
    close: () => new Promise((resolve) => {
      for (const socket of wss.clients) socket.terminate();
      wss.close(resolve);
    }),
  };
}

function parse(raw) {
  let message;
  try {
    message = JSON.parse(raw);
  } catch {
    throw new RoomError('bad_json');
  }
  if (message === null || typeof message !== 'object') throw new RoomError('bad_json');
  return message;
}
