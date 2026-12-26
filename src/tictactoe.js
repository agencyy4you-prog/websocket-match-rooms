// A game is a set of pure functions, so rooms can run any turn-based game.
const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export const ticTacToe = {
  start: () => ({ board: Array(9).fill(null), turn: 0 }),

  // Returns the next state, or null if the move is not allowed.
  move(state, seat, cell) {
    if (seat !== state.turn) return null;
    if (!Number.isInteger(cell) || cell < 0 || cell > 8) return null;
    if (state.board[cell] !== null) return null;
    const board = state.board.with(cell, seat);
    return { board, turn: 1 - seat };
  },

  // Returns null while playing, or { winner } with a seat number or null for a draw.
  result({ board }) {
    for (const [a, b, c] of LINES) {
      if (board[a] !== null && board[a] === board[b] && board[a] === board[c]) {
        return { winner: board[a] };
      }
    }
    return board.includes(null) ? null : { winner: null };
  },
};
