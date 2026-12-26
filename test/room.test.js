import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../src/room.js';
import { ticTacToe } from '../src/tictactoe.js';

function player() {
  const inbox = [];
  const send = (message) => inbox.push(message);
  return { send, inbox, last: () => inbox.at(-1), token: () => inbox.find((m) => m.type === 'joined').token };
}

function match() {
  const ends = [];
  const room = new Room({ game: ticTacToe, graceMs: 1000, onEnd: (r) => ends.push(r) });
  const a = player();
  const b = player();
  room.join(a.send);
  room.join(b.send);
  return { room, a, b, ends };
}

test('the match starts when the second player joins', () => {
  const { a, b } = match();
  assert.equal(a.last().type, 'state');
  assert.equal(b.last().type, 'state');
});

test('a third player is refused', () => {
  const { room } = match();
  assert.throws(() => room.join(() => {}), { code: 'room_full' });
});

test('a win ends the match once', () => {
  const { room, a, b, ends } = match();
  for (const [p, seat, cell] of [[a, 0, 0], [b, 1, 3], [a, 0, 1], [b, 1, 4], [a, 0, 2]]) room.move(seat, p.send, cell);
  assert.deepEqual(b.last(), { type: 'ended', winner: 0, reason: 'finished' });
  assert.throws(() => room.move(1, b.send, 5), { code: 'not_playing' });
  assert.equal(ends.length, 1);
});

test('a full board without a line is a draw', () => {
  const { room, a, b, ends } = match();
  [0, 1, 2, 4, 3, 5, 7, 6, 8].forEach((cell, i) => room.move(i % 2, [a, b][i % 2].send, cell));
  assert.deepEqual(ends, [{ winner: null, reason: 'finished' }]);
});

test('illegal moves are refused and change nothing', () => {
  const { room, a, b } = match();
  assert.throws(() => room.move(1, b.send, 0), { code: 'illegal_move' });
  for (const bad of [-1, 9, 1.5, '0', null, undefined, {}]) {
    assert.throws(() => room.move(0, a.send, bad), { code: 'illegal_move' });
  }
  room.move(0, a.send, 0);
  assert.throws(() => room.move(1, b.send, 0), { code: 'illegal_move' });
});

test('a player who stays away forfeits', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { room, a, b, ends } = match();
    room.disconnect(0, a.send);
    assert.equal(b.last().type, 'opponent_left');
    mock.timers.tick(999);
    assert.equal(ends.length, 0);
    mock.timers.tick(1);
    assert.deepEqual(ends, [{ winner: 1, reason: 'forfeit' }]);
  } finally {
    mock.timers.reset();
  }
});

test('a player who returns in time keeps playing', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { room, a, b, ends } = match();
    room.move(0, a.send, 4);
    room.disconnect(0, a.send);
    const again = player();
    assert.equal(room.rejoin(a.token(), again.send), 0);
    assert.equal(again.last().state.board[4], 0);
    mock.timers.tick(5000);
    assert.equal(ends.length, 0);
    room.move(1, b.send, 0);
    room.move(0, again.send, 1);
  } finally {
    mock.timers.reset();
  }
});

test('nobody wins if both players leave', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { room, a, b, ends } = match();
    room.disconnect(0, a.send);
    room.disconnect(1, b.send);
    mock.timers.tick(5000);
    assert.deepEqual(ends, [{ winner: null, reason: 'abandoned' }]);
  } finally {
    mock.timers.reset();
  }
});

test('a replaced connection can neither play nor cause a forfeit', () => {
  const { room, a, b } = match();
  const again = player();
  room.rejoin(a.token(), again.send);
  assert.throws(() => room.move(0, a.send, 0), { code: 'not_connected' });
  room.disconnect(0, a.send);
  assert.equal(b.last().type, 'opponent_back');
});

test('a wrong token is refused', () => {
  const { room } = match();
  assert.throws(() => room.rejoin('nope', () => {}), { code: 'unknown_player' });
  assert.throws(() => room.rejoin(undefined, () => {}), { code: 'unknown_player' });
});
