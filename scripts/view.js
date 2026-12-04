(function initializeView(global) {
  function automaticAngle(state, mode = 'play', flipped = false) {
  const humans = (state.controllers?.black ?? 'human') === 'human' && (state.controllers?.red ?? 'human') === 'human';
  if (mode !== 'play') return flipped ? 180 : 0;
  if (!humans) {
    const redIsOnlyHuman = state.controllers?.red === 'human' && state.controllers?.black !== 'human';

    return redIsOnlyHuman ? 180 : flipped ? 180 : 0;
  }

  return state.opening ? 0 : state.turn === 'black' ? 0 : 180;
}
function nextRotation(current, target) {
  if (current === null) return target;
  let delta = ((((target - current) % 360) + 540) % 360) - 180;
  if (delta === -180) delta = 180;
  return current + delta;
}
function rotationScale(angle, width, height) {
  const rad = (angle * Math.PI) / 180,
    c = Math.abs(Math.cos(rad)),
    s = Math.abs(Math.sin(rad));
  return Math.min(1, width / (width * c + height * s), height / (width * s + height * c));
}
function rotationSteps(from, to, width, height) {
  const safeScale = Math.min(width, height) / Math.hypot(width, height);
  const steps = Math.max(1, Math.ceil(Math.abs(to - from) / 5));
  return [
    { angle: from, scale: rotationScale(from, width, height), offset: 0 },
    ...Array.from({ length: steps + 1 }, (_, i) => ({
      angle: from + ((to - from) * i) / steps,
      scale: safeScale,
      offset: 0.15 + (0.7 * i) / steps,
    })),
    { angle: to, scale: rotationScale(to, width, height), offset: 1 },
  ];
}
function rotationFrames(from, to, width, height) {
  return rotationSteps(from, to, width, height).map(({ angle, scale, offset }) => ({
    '--board-angle': `${angle}deg`,
    transform: `rotate(${angle}deg) scale(${scale})`,
    offset,
  }));
}

function barCheckerLayout(count) {
  if (!count) return [];
  if (count === 1) return [{ x: 0, y: 0, r: 24 }];
  const rows = Math.ceil(count / 2),
    r = Math.min(15, 70 / rows),
    gap = 2;
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / 2),
      lastSingle = i === count - 1 && count % 2;
    return {
      x: lastSingle ? 0 : i % 2 === 0 ? -16 : 16,
      y: (row - (rows - 1) / 2) * (2 * r + gap),
      r,
    };
  });
}

  global.BackgammonLab = {
    ...global.BackgammonLab,
    automaticAngle,
    barCheckerLayout,
    nextRotation,
    rotationFrames,
    rotationScale,
    rotationSteps,
  };
})(globalThis);
