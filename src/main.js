import { createServer } from './server.js';
import { ticTacToe } from './tictactoe.js';

const port = Number(process.env.PORT ?? 8080);
createServer({ port, game: ticTacToe }).wss.on('listening', () => {
  console.log(`Match server listening on ws://localhost:${port}`);
});
