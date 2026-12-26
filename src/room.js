import { randomUUID } from 'node:crypto';

export class RoomError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

// One match between two players. A room knows nothing about sockets: each
// player is a `send` function, which keeps the rules easy to test.
export class Room {
  #game;
  #graceMs;
  #onEnd;
  #seats = [];
  #state = null;
  #ended = false;

  constructor({ game, graceMs = 10_000, onEnd = () => {} }) {
    this.#game = game;
    this.#graceMs = graceMs;
    this.#onEnd = onEnd;
  }

  join(send) {
    if (this.#ended || this.#seats.length === 2) throw new RoomError('room_full');
    const seat = this.#seats.length;
    const token = randomUUID();
    this.#seats.push({ send, token, timer: null });
    send({ type: 'joined', seat, token });
    if (this.#seats.length === 2) {
      this.#state = this.#game.start();
      this.#broadcast({ type: 'state', state: this.#state });
    }
    return seat;
  }

  // The secret token proves this is the same player on a new connection.
  rejoin(token, send) {
    const seat = this.#seats.findIndex((s) => s.token === token);
    if (this.#ended || seat === -1) throw new RoomError('unknown_player');
    const player = this.#seats[seat];
    clearTimeout(player.timer);
    player.timer = null;
    player.send = send;
    send({ type: 'joined', seat, token });
    if (this.#state) send({ type: 'state', state: this.#state });
    this.#sendTo(1 - seat, { type: 'opponent_back' });
    return seat;
  }

  move(seat, send, move) {
    // A replaced connection no longer speaks for the player.
    if (this.#seats[seat]?.send !== send) throw new RoomError('not_connected');
    if (!this.#state || this.#ended) throw new RoomError('not_playing');
    const next = this.#game.move(this.#state, seat, move);
    if (!next) throw new RoomError('illegal_move');
    this.#state = next;
    this.#broadcast({ type: 'state', state: next });
    const result = this.#game.result(next);
    if (result) this.#end(result.winner, 'finished');
  }

  disconnect(seat, send) {
    const player = this.#seats[seat];
    // Ignore a late close event from a connection that was already replaced.
    if (this.#ended || player?.send !== send) return;
    player.send = null;
    if (!this.#state) return this.#end(null, 'abandoned');
    this.#sendTo(1 - seat, { type: 'opponent_left', graceMs: this.#graceMs });
    player.timer = setTimeout(() => this.#forfeit(seat), this.#graceMs);
    player.timer.unref?.(); // don't keep a stopped server alive
  }

  #forfeit(seat) {
    const opponent = 1 - seat;
    // Nobody wins if both players are gone.
    if (this.#seats[opponent].send) this.#end(opponent, 'forfeit');
    else this.#end(null, 'abandoned');
  }

  #end(winner, reason) {
    this.#ended = true;
    for (const player of this.#seats) clearTimeout(player.timer);
    this.#broadcast({ type: 'ended', winner, reason });
    this.#onEnd({ winner, reason });
  }

  #sendTo(seat, message) {
    this.#seats[seat]?.send?.(message);
  }

  #broadcast(message) {
    this.#sendTo(0, message);
    this.#sendTo(1, message);
  }
}
