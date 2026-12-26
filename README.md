# websocket-match-rooms

A small Node.js server for two-player, real-time matches. The server owns the rules, players can reconnect, and a match always ends fairly when someone drops out.

Tic-tac-toe is the example game. Any turn-based game that provides `start`, `move` and `result` functions can replace it.

## What it handles

- Cheating: the client sends a move, and the server checks it and keeps the state
- A lost connection: the player has 10 seconds to come back with their secret token
- A player who doesn't return: the opponent wins by forfeit
- Both players leaving: the match ends with no winner
- Two tabs on one seat: only the newest connection can play
- Silent disconnects: regular pings find sockets that never closed
- Abuse: limits on message size, message rate and number of rooms

## Run it

Needs Node.js 20 or newer.

```
npm install
npm test
npm start
```

## Messages

All messages are JSON.

| Client sends | Purpose |
|---|---|
| `{"type":"join","room":"abc"}` | Take a seat |
| `{"type":"rejoin","room":"abc","token":"..."}` | Return after a disconnect |
| `{"type":"move","move":4}` | Play a move |

The server sends `joined`, `state`, `opponent_left`, `opponent_back`, `ended` and `error`.

## How it is organised

- `src/room.js`: one match, with no knowledge of sockets
- `src/server.js`: WebSocket connections, limits and room lookup
- `src/tictactoe.js`: the example game as pure functions

## Limits

- Rooms live in memory, so a restart ends open matches and one process holds every room. Running several servers would need shared state, such as Redis
- There are no accounts. Put your own sign-in in front before using it for anything of value

This is a sample by [Agencyy4you](https://agencyy4you.com), not client code. MIT licence.
