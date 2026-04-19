// ================================================================
// STATE
// ================================================================
const SEED_COLORS = ['#c0392b', '#e8b84b', '#27ae60', '#2980b9', '#8e44ad', '#e67e22'];

const ANIMATION_CONFIG = {
  travelDuration: 520,
  landFlashDuration: 240,
  sourceFlashDuration: 320,
  stepPause: 140,
  postMovePause: 180
};

let gs = {
  board: [],
  turn: 1,
  lastMove: -1,
  animating: false
};

let myPlayer = 1;
let gameMode = 'offline';
let peerConn = null;
let dataChannel = null;
let isConnected = false;

// ================================================================
// TUTORIAL
// ================================================================
function openTutorial() {
  document.getElementById('tutorial-overlay').classList.add('show');
}

function closeTutorial() {
  document.getElementById('tutorial-overlay').classList.remove('show');
}

// ================================================================
// LOBBY
// ================================================================
function selectMode(mode) {
  gameMode = mode;

  ['host', 'join', 'bot'].forEach((m) => {
    document.getElementById(`btn-${m}`).classList.remove('active');
    document.getElementById(`panel-${m}`).style.display = 'none';
  });

  document.getElementById(`btn-${mode}`).classList.add('active');
  document.getElementById('connect-panel').classList.add('show');
  document.getElementById(`panel-${mode}`).style.display = 'block';
  setStatus('', '');
}

// ================================================================
// WEBRTC
// ================================================================
const ICE = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

function setupDC(dc) {
  dataChannel = dc;

  dc.onopen = () => {
    isConnected = true;
    setStatus('✅ Terhubung!', 'success');
    setTimeout(() => {
      document.getElementById('lobby').style.display = 'none';
      startOnlineGame();
    }, 700);
  };

  dc.onmessage = (e) => handleNet(JSON.parse(e.data));

  dc.onclose = () => {
    if (isConnected) {
      setStatus('⚠️ Koneksi terputus', 'error');
    }
  };
}

async function createOffer() {
  peerConn = new RTCPeerConnection({ iceServers: ICE });
  myPlayer = 1;

  setupDC(peerConn.createDataChannel('dakon'));

  peerConn.onicegatheringstatechange = () => {
    if (peerConn.iceGatheringState === 'complete') {
      document.getElementById('offer-code').value = btoa(JSON.stringify(peerConn.localDescription));
      document.getElementById('offer-area').style.display = 'block';
    }
  };

  await peerConn.setLocalDescription(await peerConn.createOffer());
  setStatus('⏳ Membuat kode...', 'info');
}

async function createAnswer() {
  const s = document.getElementById('offer-input').value.trim();

  if (!s) {
    setStatus('❌ Kode kosong', 'error');
    return;
  }

  try {
    peerConn = new RTCPeerConnection({ iceServers: ICE });
    myPlayer = 2;

    peerConn.ondatachannel = (e) => setupDC(e.channel);

    peerConn.onicegatheringstatechange = () => {
      if (peerConn.iceGatheringState === 'complete') {
        document.getElementById('answer-code').value = btoa(JSON.stringify(peerConn.localDescription));
        document.getElementById('answer-area').style.display = 'block';
      }
    };

    await peerConn.setRemoteDescription(JSON.parse(atob(s)));
    await peerConn.setLocalDescription(await peerConn.createAnswer());
    setStatus('⏳ Membuat kode balasan...', 'info');
  } catch (error) {
    setStatus('❌ Kode tidak valid', 'error');
  }
}

async function acceptAnswer() {
  const s = document.getElementById('answer-input').value.trim();

  if (!s) {
    setStatus('❌ Paste kode dari teman', 'error');
    return;
  }

  try {
    await peerConn.setRemoteDescription(JSON.parse(atob(s)));
    setStatus('⏳ Menyambungkan...', 'info');
  } catch (error) {
    setStatus('❌ Kode tidak valid', 'error');
  }
}

function send(msg) {
  if (dataChannel && dataChannel.readyState === 'open') {
    dataChannel.send(JSON.stringify(msg));
  }
}

function handleNet(msg) {
  if (msg.type === 'move') {
    scheduleAnim(msg.holeIdx, false);
  } else if (msg.type === 'reset') {
    gs.board = initBoard();
    gs.turn = 1;
    gs.lastMove = -1;
    gs.animating = false;
    renderBoard();
    updateTurnUI();
    addLog('🔄 Direset');
  }
}

function copyText(id) {
  const el = document.getElementById(id);

  navigator.clipboard.writeText(el.value)
    .then(() => setStatus('✅ Kode disalin!', 'success'))
    .catch(() => {
      el.select();
      document.execCommand('copy');
      setStatus('✅ Disalin!', 'success');
    });
}

function setStatus(msg, type) {
  const el = document.getElementById('status-msg');
  el.textContent = msg;
  el.className = type;
}

// ================================================================
// GAME START
// ================================================================
function initBoard() {
  const b = [];
  for (let i = 0; i < 6; i += 1) b.push(7);
  b.push(0);
  for (let i = 0; i < 6; i += 1) b.push(7);
  b.push(0);
  return b;
}

function startOnlineGame() {
  gs.board = initBoard();
  gs.turn = 1;
  gs.lastMove = -1;
  gs.animating = false;

  document.getElementById('name-p1').textContent = myPlayer === 1 ? 'Kamu' : 'Teman';
  document.getElementById('name-p2').textContent = myPlayer === 2 ? 'Kamu' : 'Teman';
  document.getElementById('game').classList.add('show');

  renderBoard();
  updateTurnUI();
  addLog('🎮 Permainan online dimulai!');
}

function startBotGame() {
  myPlayer = 1;
  gameMode = 'bot';
  gs.board = initBoard();
  gs.turn = 1;
  gs.lastMove = -1;
  gs.animating = false;

  document.getElementById('name-p1').textContent = 'Kamu';
  document.getElementById('name-p2').textContent = '🤖 Bot';
  document.getElementById('lobby').style.display = 'none';
  document.getElementById('game').classList.add('show');

  renderBoard();
  updateTurnUI();
  addLog('🎮 Permainan melawan Bot dimulai!');
}

function isMyTurn() {
  if (gameMode === 'host') return gs.turn === 1;
  if (gameMode === 'join') return gs.turn === 2;
  if (gameMode === 'bot') return gs.turn === 1;
  return true;
}

// ================================================================
// CLICK
// ================================================================
function onHoleClick(idx) {
  if (gs.animating || !isMyTurn()) return;

  const b = gs.board;

  if (gs.turn === 1 && (idx < 0 || idx > 5)) return;
  if (gs.turn === 2 && (idx < 7 || idx > 12)) return;
  if (b[idx] === 0) return;

  if (gameMode !== 'bot') {
    send({ type: 'move', holeIdx: idx });
  }

  scheduleAnim(idx, true);
}

// ================================================================
// HELPERS
// ================================================================
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getPlayerNameByTurn(turnValue) {
  if (gameMode === 'bot') {
    return turnValue === 1 ? 'Kamu' : 'Bot';
  }

  if (turnValue === myPlayer) {
    return 'Kamu';
  }

  return 'Teman';
}

function getHoleDisplayNumber(idx) {
  return idx < 7 ? idx + 1 : idx - 6;
}

function isPlayersOwnRow(idx, turnValue) {
  if (turnValue === 1) return idx >= 0 && idx <= 5;
  return idx >= 7 && idx <= 12;
}

function computePath(from, count, oppStore) {
  const path = [];
  let cur = from;
  let n = count;

  while (n > 0) {
    cur = (cur + 1) % 14;
    if (cur === oppStore) continue;
    path.push(cur);
    n -= 1;
  }

  return path;
}

function getCenter(idx) {
  let el;

  if (idx === 6) {
    el = document.getElementById('store-p1');
  } else if (idx === 13) {
    el = document.getElementById('store-p2');
  } else if (idx >= 0 && idx <= 5) {
    const row = document.getElementById('row-p1');
    const wrap = row.children[idx];
    el = wrap ? wrap.querySelector('.hole') : null;
  } else {
    const row = document.getElementById('row-p2');
    const pos = 5 - (idx - 7);
    const wrap = row.children[pos];
    el = wrap ? wrap.querySelector('.hole') : null;
  }

  if (!el) return null;

  const r = el.getBoundingClientRect();
  return {
    x: r.left + (r.width / 2),
    y: r.top + (r.height / 2)
  };
}

function getHoleEl(idx) {
  if (idx === 6) return document.getElementById('store-p1');
  if (idx === 13) return document.getElementById('store-p2');

  if (idx >= 0 && idx <= 5) {
    const row = document.getElementById('row-p1');
    const wrap = row.children[idx];
    return wrap ? wrap.querySelector('.hole') : null;
  }

  const row = document.getElementById('row-p2');
  const wrap = row.children[5 - (idx - 7)];
  return wrap ? wrap.querySelector('.hole') : null;
}

function flashHole(idx, className, duration) {
  const el = getHoleEl(idx);
  if (!el) return;
  el.classList.add(className);
  setTimeout(() => el.classList.remove(className), duration);
}

function buildFlightVars(src, dst) {
  const dx = dst.x - src.x;
  const dy = dst.y - src.y;

  return {
    tx: `${dx}px`,
    ty: `${dy}px`,
    q1x: `${dx * 0.28}px`,
    q1y: `${dy * 0.15 - 46}px`,
    q2x: `${dx * 0.72}px`,
    q2y: `${dy * 0.65 - 24}px`
  };
}

function animateSeedFlight(srcIdx, destIdx, color) {
  const src = getCenter(srcIdx);
  const dst = getCenter(destIdx);

  if (!src || !dst) {
    return Promise.resolve();
  }

  const dot = document.createElement('div');
  dot.className = 'flying-seed';
  dot.style.left = `${src.x - 7}px`;
  dot.style.top = `${src.y - 7}px`;
  dot.style.background = color;
  dot.style.color = color;

  const vars = buildFlightVars(src, dst);
  Object.entries(vars).forEach(([key, value]) => {
    dot.style.setProperty(`--${key}`, value);
  });

  dot.style.animation = `flySeedClear ${ANIMATION_CONFIG.travelDuration}ms cubic-bezier(.22,.61,.36,1) forwards`;
  document.body.appendChild(dot);

  return new Promise((resolve) => {
    dot.addEventListener('animationend', () => {
      dot.remove();
      resolve();
    }, { once: true });
  });
}

// ================================================================
// ANIMATION + GAME FLOW
// ================================================================
async function scheduleAnim(holeIdx, isMine) {
  if (gs.animating) return;

  const b = gs.board;
  const seeds = b[holeIdx];
  if (seeds <= 0) return;

  gs.animating = true;

  const currentTurn = gs.turn;
  const oppStore = currentTurn === 1 ? 13 : 6;
  const srcNum = holeIdx < 7 ? holeIdx : holeIdx - 7;
  const color = SEED_COLORS[srcNum % 6];
  const path = computePath(holeIdx, seeds, oppStore);

  flashHole(holeIdx, 'source-pick', ANIMATION_CONFIG.sourceFlashDuration);

  b[holeIdx] = 0;
  gs.lastMove = -1;
  renderBoard();
  updateTurnUI();

  for (let i = 0; i < path.length; i += 1) {
    const destIdx = path[i];

    await animateSeedFlight(holeIdx, destIdx, color);

    b[destIdx] += 1;
    gs.lastMove = destIdx;
    renderBoard();
    updateTurnUI();
    flashHole(destIdx, 'highlight-drop', ANIMATION_CONFIG.landFlashDuration);

    await sleep(ANIMATION_CONFIG.stepPause);
  }

  await sleep(ANIMATION_CONFIG.postMovePause);
  finalizeMoveAfterAnimation(holeIdx, currentTurn, path[path.length - 1], isMine);
  gs.animating = false;

  if (gameMode === 'bot' && gs.turn === 2) {
    setTimeout(botMove, 650);
  }
}

function finalizeMoveAfterAnimation(holeIdx, turnAtMoveStart, lastPos, isMine) {
  const b = gs.board;
  const myStore = turnAtMoveStart === 1 ? 6 : 13;
  const playerName = isMine ? getPlayerNameByTurn(turnAtMoveStart) : getPlayerNameByTurn(turnAtMoveStart);

  addLog(`${playerName} pilih lubang #${getHoleDisplayNumber(holeIdx)}`);

  if (lastPos === myStore) {
    addLog('🌟 Biji terakhir di lumbung → giliran lagi!');
  } else {
    const ownStart = turnAtMoveStart === 1 ? 0 : 7;
    const ownEnd = turnAtMoveStart === 1 ? 5 : 12;

    if (lastPos >= ownStart && lastPos <= ownEnd && b[lastPos] === 1) {
      const opposite = 12 - lastPos;
      if (b[opposite] > 0) {
        const captured = b[opposite] + b[lastPos];
        b[myStore] += captured;
        b[opposite] = 0;
        b[lastPos] = 0;
        addLog(`⚡ Tangkap! ${captured} biji masuk lumbung`);
      }
    }

    gs.turn = turnAtMoveStart === 1 ? 2 : 1;
  }

  const p1Empty = b.slice(0, 6).every((x) => x === 0);
  const p2Empty = b.slice(7, 13).every((x) => x === 0);

  if (p1Empty || p2Empty) {
    for (let i = 0; i < 6; i += 1) {
      b[6] += b[i];
      b[i] = 0;
    }

    for (let i = 7; i < 13; i += 1) {
      b[13] += b[i];
      b[i] = 0;
    }

    renderBoard();
    updateTurnUI();
    setTimeout(showGameOver, 500);
    return;
  }

  renderBoard();
  updateTurnUI();
}

// ================================================================
// BOT
// ================================================================
function botMove() {
  if (gs.animating) {
    setTimeout(botMove, 250);
    return;
  }

  const b = gs.board;
  let best = -1;
  let bestScore = -1;

  for (let i = 7; i <= 12; i += 1) {
    if (b[i] === 0) continue;

    let score = b[i];
    let cur = i;

    for (let s = 0; s < b[i]; s += 1) {
      cur = (cur + 1) % 14;
      if (cur === 6) s -= 1;
    }

    if (cur === 13) score += 20;

    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }

  if (best !== -1) {
    scheduleAnim(best, false);
  }
}

// ================================================================
// RENDER
// ================================================================
function updateTurnUI() {
  const ti = document.getElementById('turn-indicator');
  const s1 = document.getElementById('score-p1');
  const s2 = document.getElementById('score-p2');
  const mine = isMyTurn();

  s1.classList.remove('active', 'my-turn');
  s2.classList.remove('active', 'my-turn');

  if (gs.turn === 1) {
    s1.classList.add('active');
    if (mine) s1.classList.add('my-turn');
  } else {
    s2.classList.add('active');
    if (mine) s2.classList.add('my-turn');
  }

  const name = gs.turn === 1
    ? (gameMode === 'bot' ? 'Kamu' : (myPlayer === 1 ? 'Kamu' : 'Teman'))
    : (gameMode === 'bot' ? '🤖 Bot' : (myPlayer === 2 ? 'Kamu' : 'Teman'));

  ti.className = mine ? 'my-turn' : '';
  ti.textContent = mine ? '▶ Giliranmu!' : `⏳ Giliran ${name}`;
}

function renderBoard() {
  const b = gs.board;

  document.getElementById('store-count-p1').textContent = b[6];
  document.getElementById('store-count-p2').textContent = b[13];
  document.getElementById('val-p1').textContent = b[6];
  document.getElementById('val-p2').textContent = b[13];

  const r1 = document.getElementById('row-p1');
  r1.innerHTML = '';
  for (let i = 0; i < 6; i += 1) {
    r1.appendChild(makeHole(i, 1, b[i]));
  }

  const r2 = document.getElementById('row-p2');
  r2.innerHTML = '';
  for (let i = 5; i >= 0; i -= 1) {
    r2.appendChild(makeHole(i, 2, b[7 + i]));
  }

  renderSeeds('store-seeds-p1', b[6]);
  renderSeeds('store-seeds-p2', b[13]);
}

function makeHole(i, player, count) {
  const wrap = document.createElement('div');
  wrap.className = 'hole-wrap';

  const hole = document.createElement('div');
  const globalIdx = player === 1 ? i : 7 + i;

  hole.className = `hole hole-idx-${i}`;
  if (gs.lastMove === globalIdx) hole.classList.add('last-move');
  if (count === 0) hole.classList.add('empty');

  const canPlay = isMyTurn()
    && count > 0
    && ((gs.turn === 1 && player === 1) || (gs.turn === 2 && player === 2));

  if (!canPlay) hole.classList.add('disabled');

  hole.onclick = () => onHoleClick(globalIdx);
  hole.innerHTML = `<span class="count">${count}</span>`;

  if (count > 0) {
    const sm = document.createElement('div');
    sm.className = 'seeds-mini';

    for (let s = 0; s < Math.min(count, 7); s += 1) {
      const sd = document.createElement('span');
      sd.className = 'seed';
      sm.appendChild(sd);
    }

    hole.appendChild(sm);
  }

  const lbl = document.createElement('div');
  lbl.className = 'hole-num';
  lbl.textContent = i + 1;

  wrap.appendChild(player === 2 ? lbl : hole);
  wrap.appendChild(player === 2 ? hole : lbl);

  return wrap;
}

function renderSeeds(id, count) {
  const el = document.getElementById(id);
  el.innerHTML = '';

  const classes = ['r', 'y', 'g', 'b', 'p', 'w'];

  for (let i = 0; i < Math.min(count, 12); i += 1) {
    const s = document.createElement('span');
    s.className = `seed ${classes[i % 6]}`;
    s.style.width = '6px';
    s.style.height = '6px';
    el.appendChild(s);
  }
}

function addLog(msg) {
  const log = document.getElementById('game-log');
  const p = document.createElement('p');
  p.textContent = msg;
  log.appendChild(p);
  log.scrollTop = log.scrollHeight;

  while (log.children.length > 20) {
    log.removeChild(log.firstChild);
  }
}

// ================================================================
// GAME OVER / RESET
// ================================================================
function showGameOver() {
  const b = gs.board;
  const p1 = b[6];
  const p2 = b[13];
  const my = myPlayer === 1 ? p1 : p2;
  const op = myPlayer === 1 ? p2 : p1;

  let trophy;
  let title;

  if (gameMode === 'bot') {
    trophy = p1 > p2 ? '🏆' : (p1 < p2 ? '🤖' : '🤝');
    title = p1 > p2 ? 'Kamu Menang!' : (p1 < p2 ? 'Bot Menang!' : 'Seri!');
  } else if (p1 > p2) {
    trophy = myPlayer === 1 ? '🏆' : '😔';
    title = myPlayer === 1 ? 'Kamu Menang!' : 'Teman Menang!';
  } else if (p2 > p1) {
    trophy = myPlayer === 2 ? '🏆' : '😔';
    title = myPlayer === 2 ? 'Kamu Menang!' : 'Teman Menang!';
  } else {
    trophy = '🤝';
    title = 'Seri!';
  }

  document.getElementById('go-trophy').textContent = trophy;
  document.getElementById('go-title').textContent = title;
  document.getElementById('go-detail').textContent =
    `Skor Akhir: Kamu ${my} – ${op} ${gameMode === 'bot' ? 'Bot' : 'Teman'}`;

  document.getElementById('gameover').classList.add('show');
}

function resetGame() {
  document.getElementById('gameover').classList.remove('show');

  if (gameMode !== 'bot' && myPlayer === 1) {
    send({ type: 'reset' });
  }

  gs.board = initBoard();
  gs.turn = 1;
  gs.lastMove = -1;
  gs.animating = false;

  renderBoard();
  updateTurnUI();
  addLog('🔄 Permainan dimulai ulang');

  if (gameMode === 'bot' && gs.turn === 2) {
    setTimeout(botMove, 800);
  }
}

function backToMainMenu() {
  document.getElementById('gameover').classList.remove('show');
  document.getElementById('game').classList.remove('show');
  document.getElementById('lobby').style.display = 'block';

  document.getElementById('connect-panel').classList.remove('show');

  ['host', 'join', 'bot'].forEach(mode => {
    document.getElementById('btn-' + mode).classList.remove('active');
    document.getElementById('panel-' + mode).style.display = 'none';
  });

  gs = {
    board: [],
    turn: 1,
    lastMove: -1,
    animating: false
  };

  setStatus('', '');

  if (dataChannel) {
    try { dataChannel.close(); } catch (e) {}
    dataChannel = null;
  }

  if (peerConn) {
    try { peerConn.close(); } catch (e) {}
    peerConn = null;
  }

  isConnected = false;
}