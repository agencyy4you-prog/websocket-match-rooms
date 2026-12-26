import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { createServer } from '../src/server.js';
import { ticTacToe } from '../src/tictactoe.js';

async function start(t, options = {}) {
  const server = createServer({ game: ticTacToe, graceMs: 50, ...options });
  await once(server.wss, 'listening');
  t.after(() => server.close());
  return server;
}

async function connect(server) {
  const socket = new WebSocket(`ws://localhost:${server.wss.address().port}`);
  const inbox = [];
  const waiting = [];
  socket.on('message', (raw) => {
    inbox.push(JSON.parse(raw));
    waiting.forEach((check) => check());
  });
  await once(socket, 'open');
  return {
    socket,
    send: (message) => socket.send(typeof message === 'string' ? message : JSON.stringify(message)),
    // Resolves with the next message of this type and removes it from the inbox.
    next: (type) => new Promise((resolve) => {
      const check = () => {
        const i = inbox.findIndex((m) => m.type === type);
        if (i === -1) return;
        if (waiting.includes(check)) waiting.splice(waiting.indexOf(check), 1);
        resolve(inbox.splice(i, 1)[0]);
      };
      waiting.push(check);
      check();
    }),
  };
}

test('two players play over real sockets and a dropped player forfeits', async (t) => {
  const server = await start(t);
  const a = await connect(server);
  const b = await connect(server);
  a.send({ type: 'join', room: 'one' });
  await a.next('joined');
  b.send({ type: 'join', room: 'one' });
  await b.next('state');
  a.send({ type: 'move', move: 4 });
  assert.equal((await b.next('state')).state.board[4], 0);
  a.socket.terminate();
  assert.deepEqual(await b.next('ended'), { type: 'ended', winner: 1, reason: 'forfeit' });
  assert.equal(server.rooms.size, 0);
});

test('a player can reconnect on a new socket', async (t) => {
  const server = await start(t, { graceMs: 5000 });
  const a = await connect(server);
  const b = await connect(server);
  a.send({ type: 'join', room: 'two' });
  const { token } = await a.next('joined');
  b.send({ type: 'join', room: 'two' });
  await b.next('joined');
  a.socket.terminate();
  await b.next('opponent_left');
  const again = await connect(server);
  again.send({ type: 'rejoin', room: 'two', token });
  assert.equal((await again.next('joined')).seat, 0);
  await b.next('opponent_back');
});

test('bad messages get an error and the server stays up', async (t) => {
  const server = await start(t);
  const a = await connect(server);
  const cases = [
    ['not json', 'bad_json'],
    ['null', 'bad_json'],
    [{ type: 'dance' }, 'unknown_type'],
    [{ type: 'move', move: 1 }, 'not_in_room'],
    [{ type: 'join', room: '../etc' }, 'bad_room'],
    [{ type: 'rejoin', room: 'none', token: 'x' }, 'unknown_player'],
  ];
  for (const [message, code] of cases) {
    a.send(message);
    assert.equal((await a.next('error')).code, code);
  }
});

test('flooding closes the connection', async (t) => {
  const server = await start(t, { messagesPerSecond: 5 });
  const a = await connect(server);
  for (let i = 0; i < 10; i++) a.send({ type: 'dance' });
  const [code] = await once(a.socket, 'close');
  assert.equal(code, 1008);
});

test('the number of rooms is limited', async (t) => {
  const server = await start(t, { maxRooms: 1 });
  const a = await connect(server);
  const b = await connect(server);
  a.send({ type: 'join', room: 'x' });
  await a.next('joined');
  b.send({ type: 'join', room: 'y' });
  assert.equal((await b.next('error')).code, 'server_full');
});
