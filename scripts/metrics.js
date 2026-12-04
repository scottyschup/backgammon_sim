(function initializeMetrics(global) {
  const { dtg, other, relative } = global.BackgammonLab;

function checkerPoints(state, color) {
  const onPoints = state.points.flatMap((point, index) => point?.color === color
    ? Array(point.count).fill(relative(index, color))
    : []);

  return [...Array(state.bar[color]).fill(25), ...onPoints];
}

// A die moves one checker, so pips cannot pool across checkers. Each estimate is the
// larger of DTG / pips per roll and the dice its checkers need / dice per roll.
function rollEstimates(state, color) {
  const distance = dtg(state, color).value,
    points = checkerPoints(state, color);
  const estimate = (pipsPerRoll, diceNeeded, dicePerRoll) => Math.max(
    distance / pipsPerRoll,
    points.reduce((dice, point) => dice + diceNeeded(point), 0) / dicePerRoll,
  );
  // Best case rolls double sixes every turn.
  const min = Math.ceil(estimate(24, (point) => Math.ceil(point / 6), 4));

  return {
    // Worst case rolls 1-2 every turn, so no die moves a checker more than 2 pips.
    max: Math.ceil(estimate(3, (point) => Math.ceil(point / 2), 2)),
    // An average die moves 3.5 pips, but every checker still needs at least one die.
    avg: Math.max(Math.ceil(estimate(7, (point) => Math.max(1, point / 3.5), 2)), min),
    min,
  };
}

function formatRollEstimates(state, color) {
  return Object.values(rollEstimates(state, color)).join(' / ');
}

// Turns alternate, so on X's turn X has taken floor(T / 2) and the opponent ceil(T / 2).
// A winning turn is already counted while the turn stays with the winner.
function turnsTaken(state, color) {
  const isWinner = state.winner === color,
    turns = state.completedTurns - (state.winner ? 1 : 0),
    ownTurns = state.turn === color ? Math.floor(turns / 2) : Math.ceil(turns / 2);

  return ownTurns + (isWinner ? 1 : 0);
}

// The player to move went first whenever an even number of turns has completed.
function firstPlayer(state) {
  if (state.opening) return undefined;

  const turns = state.completedTurns - (state.winner ? 1 : 0);

  return turns % 2 === 0 ? state.turn : other(state.turn);
}

const startingAverage = 24;

// Positive means fewer average rolls remain than an average game would leave by now.
function averageDiff(state, color) {
  return startingAverage - turnsTaken(state, color) - rollEstimates(state, color).avg;
}

  global.BackgammonLab = {
    ...global.BackgammonLab,
    averageDiff,
    firstPlayer,
    formatRollEstimates,
    rollEstimates,
    turnsTaken,
  };
})(globalThis);
