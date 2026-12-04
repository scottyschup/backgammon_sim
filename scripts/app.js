const {
  animateDice,
  apply,
  averageDiff,
  barCheckerLayout,
  choosePlay,
  createDie,
  departingState,
  destinationChoice,
  destinationMatches,
  dtg,
  endTurn,
  firstPlayer,
  formatRollEstimates,
  initial,
  rollEstimates,
  motionPaths,
  movementDuration,
  movable,
  notation,
  placementOptions,
  relative,
  rollDice,
  selectableCount,
  valid,
  automaticAngle,
  nextRotation,
  rotationFrames,
  rotationScale,
  rotationSteps,
} = globalThis.BackgammonLab;

const $ = (id) => document.getElementById(id);

// Shifts the interior toward the far edge so the home-side frame margin is twice as wide.
const interiorShift = -52 / 3,
  barCenter = 500 + interiorShift,
  trayCenter = 971 + interiorShift / 2;

let state = initial(),
  mode = 'play',
  selected = null,
  flipped = false,
  history = [],
  future = [],
  selectedCount = 1,
  movementInProgress = false,
  rollingInProgress = false,
  viewOverride = null,
  setupDragGhost = null,
  nhpPaused = false,
  nhpTimer = null,
  nhpGeneration = 0;
try {
  const saved = JSON.parse(localStorage.getItem('backgammon-lab-v1'));
  if (saved) {
    state = saved.state;
    mode = saved.mode || 'play';
    flipped = !!saved.flipped;
    viewOverride = saved.viewOverride ?? null;
    nhpPaused = saved.nhpPaused ?? false;
    history = Array.isArray(saved.history) ? saved.history : [];
    future = Array.isArray(saved.future) ? saved.future : [];
  }
} catch {}

// Older saved games have no turn history from which to reconstruct completed rounds.
state.completedTurns ??= 0;
state.controllers ??= { black: 'human', red: 'human' };
for (const color of ['black', 'red']) {
  if (![
    'human',
    'beginner',
    'intermediate',
  ].includes(state.controllers[color])) state.controllers[color] = 'human';
}

function save() {
  if (movementInProgress) return;

  // If storage is full, keep the position and drop the oldest undo/redo steps until it fits.
  for (let kept = Math.max(history.length, future.length); kept >= 0; kept = Math.floor(kept / 2)) {
    try {
      localStorage.setItem('backgammon-lab-v1', JSON.stringify({
        state,
        mode,
        flipped,
        viewOverride,
        nhpPaused,
        history: kept ? history.slice(-kept) : [],
        future: kept ? future.slice(-kept) : [],
      }));

      return;
    } catch (error) {
      if (error.name !== 'QuotaExceededError' || kept === 0) throw error;
    }
  }
}

function checkpoint() {
  history.push({ state: structuredClone(state), mode, viewAngle: currentBoardAngle() });
  future = [];
}

const name = (c) => (c === 'black' ? 'Black' : 'Red');

const svgNS = 'http://www.w3.org/2000/svg';

function el(tag, a = {}, text) {
  const n = document.createElementNS(svgNS, tag);

  for (const [k, v] of Object.entries(a)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;

  return n;
}

function clickGroup(n, fn, label) {
  n.setAttribute('role', 'button');
  n.setAttribute('tabindex', '0');
  n.setAttribute('aria-label', label);
  n.addEventListener('click', fn);
  n.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fn();
    }
  });
}

function sourceValue(src) {
  if (typeof src === 'number') return state.points[src];

  const [where, c] = src.split(':');

  if (where === 'bar' || where === 'off') {
    return state[where][c] > 0 ? { color: c, count: state[where][c] } : null;
  }

  return null;
}
function removeSetupGhost() {
  setupDragGhost?.remove();
  setupDragGhost = null;
}
function positionSetupGhost(event) {
  if (!setupDragGhost) return;

  setupDragGhost.style.left = `${event.clientX - setupDragGhost.clientWidth / 2}px`;
  setupDragGhost.style.top = `${event.clientY - setupDragGhost.clientHeight / 2}px`;
}
function showSetupGhost(src, event) {
  removeSetupGhost();
  const v = sourceValue(src);
  if (!v) return;

  const rect = typeof src === 'number'
    ? checkerRect({ location: src, color: v.color, index: 0 })
    : checkerRect({ location: src, color: v.color, index: 0 });
  const size = rect?.width && rect?.height ? Math.max(rect.width, rect.height) : 28;
  const ghost = document.createElement('div');
  ghost.className = `moving-checker ${v.color}`;
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, {
    left: `${event?.clientX ? event.clientX - size / 2 : rect?.x ?? 0}px`,
    top: `${event?.clientY ? event.clientY - size / 2 : rect?.y ?? 0}px`,
    width: `${size}px`,
    height: `${size}px`,
  });
  document.body.append(ghost);
  setupDragGhost = ghost;
}
function removeSetupSource(src) {
  if (typeof src === 'number') {
    state.points[src].count--;
    if (state.points[src].count === 0) state.points[src] = null;

    return;
  }

  const [where, c] = src.split(':');
  state[where][c]--;
}
function addSetupDestination(dst, color) {
  if (typeof dst === 'number') {
    if (state.points[dst]) state.points[dst].count++;
    else state.points[dst] = { color, count: 1 };

    return true;
  }

  const [where, c] = dst.split(':');
  if (c !== color) return false;
  state[where][c]++;

  return true;
}
window.addEventListener('pointermove', positionSetupGhost);

function setupDestinationValid(src, dst) {
  if (typeof dst === 'number') {
    const dest = state.points[dst];
    if (!dest) return true;

    const v = sourceValue(src);

    return dest.color === v?.color;
  }

  const [where, c] = dst.split(':');
  if (where !== 'bar' && where !== 'off') return false;

  const v = sourceValue(src);

  return v?.color === c;
}

function pick(src, count = 1, event) {
  if (mode === 'play' && state.controllers[state.turn] !== 'human') return;

  if (mode === 'setup') {
    if (selected !== null) {
      if (src === selected) {
        selected = null;
        removeSetupGhost();
        render();

        return;
      }

      const v = sourceValue(selected);
      if (v && setupDestinationValid(selected, src)) {
        checkpoint();
        removeSetupSource(selected);
        addSetupDestination(src, v.color);
        state.winner = null;
        state.openingTurn = false;
        selected = null;
        removeSetupGhost();
        render();

        return;
      }

      return;
    }

    if (sourceValue(src)) {
      selected = src;
      render();
      showSetupGhost(src, event);
    }

    return;
  }
  if (typeof src === 'string' && src.startsWith('off:') && src !== `off:${state.turn}`) return;
  const dest = typeof src === 'string' && src.startsWith('off:') ? 'off' : src;
  if (selected !== null) {
    const match = destinationChoice(
      placementOptions(state, selected, selectedCount),
      dest,
      new Set(state.dice).size > 1,
    );
    if (match) {
      execute(match.moves);
      return;
    }
  }
  const from = typeof src === 'string' && src === `bar:${state.turn}` ? 'bar' : src;
  if (movable(state).includes(from)) {
    selected = selected === from && selectedCount === count ? null : from;
    selectedCount = count;
  } else {
    selected = null;
  }
  render();
}
function execute(moves) {
  checkpoint();
  withMovement(moves, state.turn, () => {
    for (const m of moves) state = apply(state, m);
    selected = null;
  });
}
function checkerElement(p) {
  return $('board').querySelector(`[data-location="${p.location}"][data-color="${p.color}"][data-index="${p.index}"]`);
}
function checkerRect(p) {
  const node = checkerElement(p);
  if (node) return (node.querySelector('circle') || node.querySelector('rect')).getBoundingClientRect();
  const svg = $('board').querySelector('svg'),
    point = svg.createSVGPoint();
  point.x = trayCenter;
  point.y = p.color === 'black' ? svg.viewBox.baseVal.height - 60 : 60;
  const q = point.matrixTransform(svg.getScreenCTM());
  return { x: q.x - 12, y: q.y - 12, width: 24, height: 24 };
}
function withMovement(moves, color, change) {
  const before = structuredClone(state),
    paths = motionPaths(state, moves, color),
    starts = paths.map((p) => checkerRect(p.from));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    change();
    render();
    return;
  }
  movementInProgress = true;
  change();
  const finalState = structuredClone(state);
  render();
  const ends = paths.map((p) => checkerRect(p.to));
  state = departingState(before, paths);
  render();
  const animations = [],
    ghosts = [];
  setGameBusy(true);
  paths.forEach((p, i) => {
    const start = starts[i],
      end = ends[i];
    const ghost = document.createElement('div');
    ghost.className = `moving-checker ${p.from.color}`;
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, {
      left: `${start.x}px`,
      top: `${start.y}px`,
      width: `${start.width}px`,
      height: `${start.height}px`,
    });
    document.body.append(ghost);
    ghosts.push(ghost);
    animations.push(
      ghost
        .animate(
          [
            { transform: 'translate(0,0) scale(1)', opacity: 1 },
            {
              transform: `translate(${end.x - start.x}px,${end.y - start.y}px) scale(${end.width / start.width},${end.height / start.height})`,
              opacity: 1,
            },
          ],
          {
            duration: movementDuration(
              Math.hypot(end.x - start.x, end.y - start.y),
              Math.hypot($('board').clientWidth, $('board').clientHeight),
            ),
            easing: 'linear',
            fill: 'forwards',
          },
        )
        .finished.catch(() => {}),
    );
  });
  Promise.all(animations).finally(() => {
    for (const n of ghosts) n.remove();
    state = finalState;
    movementInProgress = false;
    render();
    setGameBusy(false);
  });
}
function draw() {
  const board = $('board'),
    rect = board.getBoundingClientRect(),
    narrow = matchMedia('(orientation:portrait)').matches,
    rawHeight = rect.width
      ? (1000 * rect.height) / Math.max(1, rect.width)
      : 590,
    H = narrow
      ? Math.max(590, rawHeight)
      : Math.max(590, rawHeight);

  if (!rect.width || !rect.height) {
    requestAnimationFrame(draw);
  }

  const svg = el('svg', {
      viewBox: `0 0 1000 ${H}`,
      preserveAspectRatio: 'xMidYMid meet',
    }),
    defs = el('defs');
  defs.innerHTML =
    '<radialGradient id="black-disc" cx="35%" cy="25%"><stop stop-color="#56616a"/><stop offset=".7" stop-color="#232c32"/><stop offset="1" stop-color="#131d22"/></radialGradient><radialGradient id="red-disc" cx="35%" cy="25%"><stop stop-color="#e68b73"/><stop offset=".7" stop-color="#b44d45"/><stop offset="1" stop-color="#843a36"/></radialGradient>';
  svg.append(defs);
  svg.append(
    el('rect', {
      x: 1,
      y: 1,
      width: 998,
      height: H - 2,
      rx: 16,
      fill: '#7b6149',
      stroke: '#a48c69',
      'stroke-width': 2,
    }),
    el('rect', {
      x: 52 + interiorShift,
      y: 22,
      width: 896,
      height: H - 44,
      rx: 5,
      fill: '#d9c9a8',
    }),
  );
  const top = 34,
    bottom = H - 34,
    mid = H / 2,
    baseX = 65 + interiorShift,
    cw = 67,
    gap = 66,
    r = 27,
    hint = $('hints').checked;
  const opts = selected !== null && mode === 'play' ? placementOptions(state, selected, selectedCount) : [];
  for (let row = 0; row < 2; row++)
    for (let col = 0; col < 12; col++) {
      let p = row === 0 ? 13 + col : 12 - col;
      const i = p - 1,
        x = baseX + col * cw + (col >= 6 ? gap : 0),
        cx = x + cw / 2,
        base = row === 0 ? top : bottom,
        tip = row === 0 ? mid - 40 : mid + 40;
      const g = el('g'),
        v = state.points[i],
        movesHere = opts.filter((o) => destinationMatches(o, i, new Set(state.dice).size > 1)),
        max = mode === 'play' && v?.color === state.turn ? selectableCount(state, i) : 0;
      g.append(
        el('rect', {
          x,
          y: row === 0 ? 22 : mid,
          width: cw,
          height: H / 2 - 22,
          fill: 'transparent',
        }),
        el('polygon', {
          points: `${x + 3},${base} ${x + cw - 3},${base} ${cx},${tip}`,
          fill: col % 2 === row ? '#557468' : '#a88059',
          opacity: 0.94,
        }),
      );
      if (hint && movesHere.length)
        g.append(
          el('rect', {
            x: x + 2,
            y: row === 0 ? top - 3 : mid + 6,
            width: cw - 4,
            height: bottom - mid - 3,
            rx: 10,
            fill: '#f9db8730',
            stroke: '#ffe5a1',
            'stroke-width': 3,
            'stroke-dasharray': '6 4',
          }),
        );
      if (v) {
        const n = v.count,
          step = n > 1 ? Math.min(53, Math.max(0, Math.abs(tip - base) - 2 * r - 8) / (n - 1)) : 0;
        for (let k = 0; k < n; k++) {
          const rank = n - k,
            cy = base + (row === 0 ? 1 : -1) * (r + 4 + k * step),
            cg = el('g', {
              'data-location': i,
              'data-color': v.color,
              'data-index': k,
            }),
            active = hint && rank <= max,
            isSel = selected === i && rank <= selectedCount;
          cg.append(
            el('circle', {
              cx,
              cy,
              r,
              fill: `url(#${v.color}-disc)`,
              stroke: isSel ? '#ffdc89' : active ? '#d5f5d1' : '#ffffff35',
              'stroke-width': active ? 5 : 1,
            }),
            el('circle', {
              cx,
              cy,
              r: r - 6,
              fill: 'none',
              stroke: '#ffffff18',
              'stroke-width': 2,
            }),
          );

          if (rank <= max && mode === 'play') {
            clickGroup(
              cg,
              (e) => pick(i, rank),
              `Select ${rank} ${v.color} checker${rank === 1 ? '' : 's'} from point ${relative(i, v.color)}`,
            );
            cg.addEventListener('click', (e) => e.stopPropagation());
            cg.addEventListener('keydown', (e) => e.stopPropagation());
          }
          g.append(cg);
        }
      }
      if (hint && movesHere.length)
        g.append(
          el('circle', {
            cx,
            cy: row === 0 ? mid - 67 : mid + 67,
            r: 17,
            fill: '#f5d28a',
            stroke: '#374c3c',
            'stroke-width': 2,
          }),
        );
      clickGroup(
        g,
        (event) => pick(i, 1, event),
        `Black ${relative(i, 'black')}, Red ${relative(i, 'red')}: ${v ? `${v.count} ${v.color} checker${v.count === 1 ? '' : 's'}` : 'empty'}${max ? `, ${max} movable` : ''}${movesHere.length ? ', legal destination' : ''}`,
      );
      svg.append(g);
    }
  svg.append(
    el('rect', {
      x: barCenter - 33,
      y: 22,
      width: 66,
      height: H - 44,
      rx: 3,
      fill: '#80654b',
    }),
  );
  for (const [c, cy] of [
    ['red', H * 0.28],
    ['black', H * 0.72],
  ]) {
    const g = el('g'),
      src = `bar:${c}`,
      count = state.bar[c],
      max = mode === 'play' && c === state.turn ? selectableCount(state, 'bar') : 0,
      n = count,
      layout = barCheckerLayout(count);
    g.append(
      el('rect', {
        x: barCenter - 32,
        y: cy - 78,
        width: 64,
        height: 156,
        rx: 6,
        fill: '#73583f',
      }),
    );
    for (let k = 0; k < n; k++) {
      const rank = n - k,
        x = barCenter + layout[k].x,
        y = cy + layout[k].y,
        r = layout[k].r,
        cg = el('g', {
          'data-location': src,
          'data-color': c,
          'data-index': k,
        }),
        active = hint && rank <= max,
        isSel = (selected === 'bar' || selected === src) && c === state.turn && rank <= selectedCount;
      cg.append(
        el('circle', {
          cx: x,
          cy: y,
          r,
          fill: `url(#${c}-disc)`,
          stroke: isSel ? '#ffdc89' : active ? '#d5f5d1' : '#ffffff30',
          'stroke-width': isSel ? 5 : active ? 3 : 1,
        }),
      );
      if (rank <= max) {
        clickGroup(cg, () => pick(src, rank), `Select ${rank} ${c} checker${rank === 1 ? '' : 's'} from bar`);
        cg.addEventListener('click', (e) => e.stopPropagation());
        cg.addEventListener('keydown', (e) => e.stopPropagation());
      }
      g.append(cg);
    }

    clickGroup(g, (event) => pick(src, 1, event), `${name(c)} bar: ${count} checkers`);
    svg.append(g);
  }
  // Borne-off checkers share the right edge, beside each player's home half.
  for (const c of ['red', 'black']) {
    const count = state.off[c],
      topHome = c === 'red',
      edge = topHome ? 25 : H - 25,
      height = (H / 2 - 25) / 24,
      g = el('g'),
      canOff = c === state.turn && opts.some((o) => o.destinations.every((d) => d === 'off'));
    g.append(
      el('rect', {
        x: trayCenter - 21,
        y: topHome ? 24 : H / 2 + 8,
        width: 42,
        height: H / 2 - 32,
        rx: 5,
        fill: hint && canOff ? '#f9db8730' : 'transparent',
        stroke: hint && canOff ? '#ffe5a1' : 'none',
        'stroke-width': 3,
        'stroke-dasharray': '6 4',
      }),
    );
    for (let k = 0; k < count; k++) {
      const y = topHome ? edge + k * height : edge - (k + 1) * height,
        cg = el('g', {
          'data-location': `off:${c}`,
          'data-color': c,
          'data-index': k,
        });
      cg.append(
        el('rect', {
          x: trayCenter - 17,
          y,
          width: 34,
          height,
          rx: Math.min(3, height / 3),
          fill: `url(#${c}-disc)`,
          stroke: c === 'black' ? '#77858a' : '#edab91',
          'stroke-width': 0.8,
        }),
      );
      g.append(cg);
    }
    clickGroup(
      g,
      (event) => pick(`off:${c}`, 1, event),
      `${name(c)} home: ${count} borne-off checkers${canOff ? ', legal destination' : ''}`,
    );
    svg.append(g);
  }
  if (narrow)
    for (const t of svg.querySelectorAll('text')) t.setAttribute('font-size', Number(t.getAttribute('font-size')) * 2);
  $('board').replaceChildren(svg);
  orientBoard();
}
let boardAngle = null,
  boardAnimation = null;

function currentBoardAngle() {
  if (boardAngle === null) return viewOverride ?? automaticAngle(state, mode, flipped);

  const angle = parseFloat(getComputedStyle($('board')).getPropertyValue('--board-angle'));

  return Number.isFinite(angle) ? angle : boardAngle;
}

function orientBoard() {
  const board = $('board'),
    target = nextRotation(boardAngle, viewOverride ?? automaticAngle(state, mode, flipped));
  const width = board.clientWidth,
    height = board.clientHeight,
    arrow = $('direction-arrow'),
    center = document.querySelector('.board-center');
  // Match the score columns to the visible SVG artwork, including its letterboxing and rotation.
  const viewBox = board.querySelector('svg').viewBox.baseVal;
  const fit = Math.min(width / viewBox.width, height / viewBox.height);
  // The bar sits off the SVG center, so rotate its offset with the board to keep the dice on it.
  const centerOnBar = (angle, scale) => {
    const radians = (angle * Math.PI) / 180,
      shift = interiorShift * fit * scale;

    return `translate(calc(-50% + ${shift * Math.cos(radians)}px), calc(-50% + ${shift * Math.sin(radians)}px))`;
  };
  const radians = (target * Math.PI) / 180;
  const visibleWidth = viewBox.width * Math.abs(Math.cos(radians)) + viewBox.height * Math.abs(Math.sin(radians));
  document.querySelector('.scores').style.setProperty(
    '--board-visible-width',
    `${visibleWidth * fit * rotationScale(target, width, height)}px`,
  );
  arrow.style.transform = `rotate(${target}deg)`;
  board.style.setProperty('--board-angle', `${target}deg`);
  board.dataset.orientation = String(((target % 360) + 360) % 360);
  const finalTransform = `rotate(${target}deg) scale(${rotationScale(target, width, height)})`;
  center.style.transform = centerOnBar(target, rotationScale(target, width, height));
  if (boardAngle === null || target === boardAngle) {
    board.style.transform = finalTransform;
    boardAngle = target;
    return;
  }
  const from = boardAngle;
  boardAngle = target;
  if (boardAnimation) boardAnimation.cancel();
  board.style.transform = finalTransform;
  const frames = rotationFrames(from, target, width, height),
    timing = {
      duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1400,
      easing: 'ease-in-out',
    };
  for (const a of arrow.getAnimations()) a.cancel();
  arrow.animate(
    frames.map((f) => ({
      transform: `rotate(${f['--board-angle']})`,
      offset: f.offset,
    })),
    timing,
  );
  for (const a of center.getAnimations()) a.cancel();
  center.animate(
    rotationSteps(from, target, width, height).map(({ angle, scale, offset }) => ({
      transform: centerOnBar(angle, scale),
      offset,
    })),
    timing,
  );
  const animation = board.animate(frames, timing);
  boardAnimation = animation;
  board.inert = true;
  animation.finished
    .catch(() => {})
    .then(() => {
      if (boardAnimation === animation) {
        board.inert = false;
        boardAnimation = null;
        setGameBusy(movementInProgress || rollingInProgress);
        scheduleNhpTurn();
      }
    });
}
function render() {
  document.body.dataset.mode = mode;
  document.querySelector('.scores').dataset.first = firstPlayer(state) ?? 'black';
  // A finished game stays on its last round; a win by the second player completes that round.
  const round = state.winner ? Math.ceil(state.completedTurns / 2) : Math.floor(state.completedTurns / 2) + 1;
  $('rounds').textContent = round;
  $('rounds').parentElement.setAttribute('aria-label', `Round ${round}`);
  const arrow = $('direction-arrow');
  arrow.toggleAttribute('hidden', state.opening);
  arrow.style.color = state.turn === 'black' ? '#182126' : '#b84b43';
  arrow.setAttribute('aria-label', `${name(state.turn)} direction of travel`);
  $('direction-path').setAttribute(
    'd',
    state.turn === 'black' ? 'M44 6 H18 C2 6 2 30 18 30 H44' : 'M44 30 H18 C2 30 2 6 18 6 H44',
  );
  $('direction-head').setAttribute('d', state.turn === 'black' ? 'M36 23 L44 30 L36 37' : 'M36 -1 L44 6 L36 13');
  for (const c of ['black', 'red']) {
    const d = dtg(state, c);
    const active = mode === 'play' && !state.opening && !state.winner && state.turn === c;
    const adjustment = d.variance ? `(± ${d.variance})` : '';
    const estimateTitle =
      'DTG ÷ 3 / 7 / 24 pips per roll. Assumes 7 for the average; ' +
      'doubles make the true average 8.17. Ignores blocks, hits, and bearing-off waste; ' +
      'these are distance estimates, not actual turn limits.';
    $(c + '-score').innerHTML = `
      <div class="score">
        <span class="score-dot ${c}"></span>
        <div class="score-content">
          <div class="score-name">${name(c)}</div>
          <div class="score-value" title="Distance to goal">
            <span>${d.value}</span>
            <span class="variance">${adjustment}</span>
          </div>
        </div>
      </div>`;
    $(c + '-score').classList.toggle('active-player', active);
  }
  for (const c of ['black', 'red']) {
    const estimates = rollEstimates(state, c),
      diff = averageDiff(state, c),
      pace = diff > 0 ? 'ahead' : diff < 0 ? 'behind' : '';
    $(c + '-roll-estimates').innerHTML = `
      <dt>Max</dt><dd>${estimates.max}</dd>
      <dt>Avg</dt><dd>${estimates.avg}</dd>
      <dt title="Starting average minus turns taken minus current average">Diff</dt>
      <dd class="${pace}">${diff === 0 ? '---' : `${diff > 0 ? '+' : ''}${diff}`}</dd>
      <dt>Min</dt><dd>${estimates.min}</dd>
    `;
  }
  $('play').classList.toggle('active', mode === 'play');
  $('setup').classList.toggle('active', mode === 'setup');
  $('setup-tools').hidden = mode !== 'setup';
  $('flip').hidden = mode !== 'setup';
  $('flip').disabled = false;
  $('flip').title = 'Rotate board 180°';
  $('turn-select').value = state.turn;
  for (const color of ['black', 'red']) $(color + '-controller').value = state.controllers[color];
  const nhpTurn = mode === 'play'
    && !state.opening
    && !state.winner
    && state.controllers[state.turn] !== 'human'
  ;
  const canMove = state.dice.length && movable(state).length > 0;
  const blockedOnBar =
    mode === 'play' &&
    state.bar[state.turn] > 0 &&
    state.rolled.length > 0 &&
    state.dice.length > 0 &&
    !canMove &&
    !state.winner;
  $('roll').hidden = mode !== 'play' || !!state.rolled.length || !!state.winner;
  $('roll').disabled = nhpTurn;
  $('end').disabled = nhpTurn;
  $('blocked-roll').disabled = nhpTurn;
  $('end').hidden = mode !== 'play' || !state.rolled.length || !!canMove || !!state.winner || blockedOnBar;
  $('blocked-roll').hidden = !blockedOnBar;
  if (blockedOnBar) {
    $('blocked-roll').setAttribute(
      'aria-label',
      `${name(state.turn)} rolled ${state.rolled.join(' and ')}. No valid moves, click to continue`,
    );
  }
  $('dice').hidden = !state.rolled.length || !$('end').hidden || blockedOnBar;
  const remaining = [...state.dice];
  $('dice').replaceChildren();
  $('blocked-dice').replaceChildren();
  const diceContainer = blockedOnBar ? $('blocked-dice') : $('dice');
  const ds =
    state.rolled.length === 2 && state.rolled[0] === state.rolled[1] ? Array(4).fill(state.rolled[0]) : state.rolled;
  for (const [dieIndex, d] of ds.entries()) {
    const ix = remaining.indexOf(d);
    const color = state.diceColors?.[dieIndex % 2] || state.turn;
    const n = createDie(d, color, ix < 0);
    if (ix >= 0) remaining.splice(ix, 1);
    diceContainer.append(n);
  }
  $('undo').disabled = !history.length;
  $('redo').disabled = !future.length;
  renderPauseControl();
  $('set-dice').disabled = mode !== 'setup';
  draw();
  setGameBusy(movementInProgress || rollingInProgress);
  save();
  scheduleNhpTurn();
}

function renderPauseControl() {
  const label = nhpPaused ? 'Resume NHP players' : 'Pause NHP players';
  $('pause').textContent = nhpPaused ? '▶\uFE0E' : '⏸\uFE0E';
  $('pause').title = label;
  $('pause').setAttribute('aria-label', label);
  $('pause').disabled = Object.values(state.controllers).every(controller => controller === 'human');
}

function setGameBusy(busy) {
  // Keep pause reachable during movement while blocking every action that could replace the position.
  for (const selector of [
    'header',
    '#info',
    '#undo',
    '#redo',
    '#flip',
    '#reset',
    '#setup-tools',
  ]) {
    document.querySelector(selector).inert = busy;
  }
  $('board').inert = busy || Boolean(boardAnimation);
  $('hints').disabled = busy;
  const nhpTurn = mode === 'play'
    && !state.opening
    && !state.winner
    && state.controllers[state.turn] !== 'human'
  ;
  for (const id of [
    'roll',
    'end',
    'blocked-roll',
  ]) $(id).disabled = busy || nhpTurn;
}

function stopNhp() {
  clearTimeout(nhpTimer);
  nhpTimer = null;
  nhpGeneration++;
}

function nhpCanAct() {
  if (
    nhpPaused
    || mode !== 'play'
    || state.winner
    || movementInProgress
    || rollingInProgress
    || boardAnimation
    || $('settings').open
    || $('about').open
  ) return false;

  if (state.opening) return Object.values(state.controllers).every(controller => controller !== 'human');

  return state.controllers[state.turn] !== 'human';
}

function scheduleNhpTurn() {
  if (nhpTimer !== null || !nhpCanAct()) return;

  // Recheck ownership at execution time; undo, setup, reset, and controller changes cancel queued work.
  const generation = nhpGeneration;
  nhpTimer = setTimeout(async () => {
    nhpTimer = null;
    if (generation !== nhpGeneration || !nhpCanAct()) return;

    if (!state.rolled.length) {
      await rollCurrentDice();

      return;
    }
    if (!movable(state).length) {
      finishCurrentTurn();

      return;
    }

    const difficulty = state.controllers[state.turn];
    const decision = choosePlay(state, difficulty);
    execute(decision.moves);
  }, 450);
}

async function rollCurrentDice() {
  if (rollingInProgress || mode !== 'play' || state.rolled.length || state.winner) return;
  rollingInProgress = true;
  setGameBusy(true);
  $('roll').disabled = true;
  try {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const colors = state.opening ? ['black', 'red'] : [state.turn, state.turn];
      $('roll').hidden = true;
      $('dice').hidden = false;
      await animateDice($('dice'), colors);
    }
    // Commit one actual roll after the visual finishes; reloads retain the prior stable state.
    checkpoint();
    const opening = state.opening;
    viewOverride = null;
    state = rollDice(state);
    selected = null;
  } finally {
    rollingInProgress = false;
    setGameBusy(false);
    $('roll').disabled = false;
    render();
  }
}
function finishCurrentTurn() {
  if (!state.rolled.length || state.winner || movable(state).length) return;

  checkpoint();
  viewOverride = null;
  state = endTurn(state);
  selected = null;
  render();
}
$('roll').addEventListener('click', rollCurrentDice);
$('end').addEventListener('click', finishCurrentTurn);
$('blocked-roll').addEventListener('click', finishCurrentTurn);
$('setup').onclick = () => {
  removeSetupGhost();
  stopNhp();
  if (mode !== 'setup') viewOverride = boardAngle ?? automaticAngle(state, mode, flipped);
  mode = 'setup';
  selected = null;
  render();
};
$('play').onclick = () => {
  removeSetupGhost();
  if (!valid(state)) return;
  if (mode === 'setup') {
    viewOverride = boardAngle ?? automaticAngle(state, mode, flipped);
    state.winner = null;
    for (const c of ['black', 'red']) if (state.off[c] === 15) state.winner = c;
  }
  mode = 'play';
  selected = null;
  render();
};
$('undo').onclick = () => {
  if (history.length) {
    stopNhp();
    future.push({ state: structuredClone(state), mode, viewAngle: currentBoardAngle() });
    const prev = history.pop();
    state = prev.state;
    mode = prev.mode;
    viewOverride = prev.viewAngle;
    selected = null;
    render();
  }
};
$('redo').onclick = () => {
  if (future.length) {
    stopNhp();
    history.push({ state: structuredClone(state), mode, viewAngle: currentBoardAngle() });
    const next = future.pop();
    state = next.state;
    mode = next.mode;
    viewOverride = next.viewAngle;
    selected = null;
    render();
  }
};
$('reset').onclick = () => {
  stopNhp();
  history = [];
  future = [];
  const angle = currentBoardAngle();
  const controllers = { ...state.controllers };
  if (boardAnimation) boardAnimation.cancel();
  for (const animation of $('direction-arrow').getAnimations()) animation.cancel();
  boardAnimation = null;
  boardAngle = angle;
  viewOverride = angle;
  state = initial();
  state.controllers = controllers;
  mode = 'play';
  selected = null;
  selectedCount = 1;
  render();
};
$('flip').onclick = () => {
  viewOverride = (boardAngle ?? automaticAngle(state, mode, flipped)) + 180;
  render();
};
$('hints').onchange = render;
$('menu').onclick = () => {
  stopNhp();
  $('settings').showModal();
};
$('info').onclick = () => {
  stopNhp();
  $('about').showModal();
};
$('settings').addEventListener('close', scheduleNhpTurn);
$('about').addEventListener('close', scheduleNhpTurn);
$('pause').addEventListener('click', () => {
  stopNhp();
  nhpPaused = !nhpPaused;
  // A move or roll in flight renders and resumes scheduling when it lands.
  if (movementInProgress || rollingInProgress) {
    renderPauseControl();

    return;
  }

  render();
});
for (const color of ['black', 'red']) {
  $(color + '-controller').addEventListener('change', event => {
    checkpoint();
    stopNhp();
    state.controllers[color] = event.target.value;
    selected = null;
    render();
  });
}
$('turn-select').onchange = (e) => {
  removeSetupGhost();
  checkpoint();
  state.turn = e.target.value;
  state.dice = [];
  state.rolled = [];
  state.opening = false;
  state.openingTurn = false;
  selected = null;
  render();
};
$('clear').onclick = () => {
  removeSetupGhost();
  checkpoint();
  state.points.fill(null);
  state.bar = { black: 0, red: 0 };
  state.off = { black: 15, red: 15 };
  state.dice = [];
  state.rolled = [];
  state.winner = null;
  state.opening = false;
  state.openingTurn = false;
  selected = null;
  render();
};
for (const id of ['d1', 'd2']) for (let i = 1; i <= 6; i++) $(id).add(new Option(i, i));
$('d1').value = 3;
$('d2').value = 1;
$('set-dice').onclick = () => {
  checkpoint();
  const a = +$('d1').value,
    b = +$('d2').value;
  state.rolled = [a, b];
  state.diceColors = [state.turn, state.turn];
  state.dice = a === b ? [a, a, a, a] : [a, b];
  state.opening = false;
  state.openingTurn = false;
  state.winner = null;
  selected = null;
  $('settings').close();
  render();
};
window.addEventListener('resize', draw);
new ResizeObserver(draw).observe($('board'));
render();
