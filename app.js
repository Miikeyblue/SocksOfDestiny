// Sock or No Sock — One Phone Controller (Cast to TV)
// v8 fixes wheel + turn picker + crap pool properly (no broken JS, IDs match HTML).

const DEFAULT_PLAYERS = [
  "Mike","Emma","Charlotte","Harriet","Callum","Ethan","Alina","Isabelle","Ben","Tyler",
  "Chloe","Keira","Dan","Kelly","Fiona","Nick","Joe","Jamie","Abby"
];

// --- Action Card Deck (no forfeits; keep add-ons) ---
const FULL_DECK = [
  { type: "BONUS", text: "BANKER’S SHIELD: Your socks are immune from swaps until your next turn." },
  { type: "BONUS", text: "FORCED TRADE: Choose two players. They must swap socks immediately." },
  { type: "BONUS", text: "REVEAL: Choose one player. They must open their socks now." },
  { type: "BONUS", text: "INFO IS POWER: Look at another player’s socks (privately)." },
  { type: "BONUS", text: "SWAP BACK: Undo the last swap that happened." },
  { type: "BONUS", text: "BANKER’S MERCY: Choose one player. They may immediately swap socks with anyone." },

  { type: "PENALTY", text: "LEFT TURN: Swap socks with the person on your left." },
  { type: "PENALTY", text: "RIGHT TURN: Swap socks with the person on your right." },
  { type: "PENALTY", text: "LOCKED IN: You may not swap socks on your next turn." },
  { type: "PENALTY", text: "CONFESSION: Say out loud if your socks are GOOD or CRAP (no showing)." },
  { type: "PENALTY", text: "OPEN UP: Open your socks immediately (if not already)." },
  { type: "PENALTY", text: "BANKER’S CHOICE: The Banker chooses who you swap socks with." },

  { type: "CHAOS", text: "SUDDEN CLOCKWISE: Everyone passes their socks one seat to the right." },
  { type: "CHAOS", text: "SUDDEN ANTICLOCKWISE: Everyone passes their socks one seat to the left." },
  { type: "CHAOS", text: "DOUBLE JEOPARDY: Immediately roll the dice again and apply the result." },
  { type: "CHAOS", text: "THE BANKER LIES: Banker makes a claim about someone’s socks. Truth revealed at the end." },

  { type: "WILD", text: "FINAL GAMBIT: Choose one player. You must swap socks with them — no exceptions." }
];

// Kid-safe trims spicier/confusing bits
const KIDS_SAFE_TYPES_BLOCKLIST = new Set(["WILD"]);
const KIDS_SAFE_TEXT_BLOCKLIST = new Set([
  "THE BANKER LIES: Banker makes a claim about someone’s socks. Truth revealed at the end."
]);

// Banker offers (3 random)
const OFFERS_FERAL = [
  "DEAL: Swap with ANYONE now. Refuse = draw an Action Card.",
  "DEAL: Reveal your socks to the room. Refuse = Banker chooses a swap for you.",
  "DEAL: Take BANKER’S SHIELD for 1 round. Refuse = you are LOCKED IN next turn.",
  "DEAL: Choose someone to OPEN now. Refuse = you must OPEN now.",
  "DEAL: Force a swap between two others. Refuse = you swap left immediately.",
  "DEAL: Private peek at one player’s socks. Refuse = you must CONFESS (good/crap).",
  "DEAL: Undo the last swap. Refuse = everyone passes socks clockwise.",
  "DEAL: Keep your socks, but you MUST swap on your next turn. Refuse = swap now.",
  "DEAL: Banker grants you a free SWAP token (use once). Refuse = no swapping next turn."
];

const OFFERS_KIDS = [
  "DEAL: Private peek at one player’s socks. Refuse = you must OPEN your socks.",
  "DEAL: Take BANKER’S SHIELD for 1 round. Refuse = swap left.",
  "DEAL: Choose someone to OPEN now. Refuse = you OPEN now.",
  "DEAL: Undo the last swap. Refuse = draw an Action Card.",
  "DEAL: Swap with anyone now. Refuse = Banker chooses your swap partner."
];

const $ = (id) => document.getElementById(id);

window.__SOD_START = function(){ try{ startGameFromLogo(); }catch(e){} };

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function uniq(arr) { return Array.from(new Set(arr)); }

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
}

function diceMeaningByPhase(n, phase) {
  if (phase === 0) {
    if (n <= 2) return "Round 1: 1–2 = Keep sealed (no peeking).";
    if (n <= 4) return "Round 1: 3–4 = Private peek only.";
    if (n === 5) return "Round 1: 5 = Open and show everyone.";
    return "Round 1: 6 = Look at TWO pairs, keep ONE, return the other.";
  }
  const map = {
    1: "1 = OPEN (open/reveal your socks)",
    2: "2 = SWAP (swap with anyone; no refusal)",
    3: "3 = STEAL (steal an opened pair; victim draws a card)",
    4: "4 = DRAW (draw an action card)",
    5: "5 = BANKER OFFER (Banker proposes a deal)",
    6: "6 = DOUBLE (roll twice)"
  };
  return map[n] ?? "—";
}

function phaseLabel(phase) {
  if (phase === 0) return "Round 1 — CLAIM YOUR BOX";
  if (phase === 1) return "Round 2 — MAIN GAME";
  return "FINAL DEAL";
}

function phaseHelpText(phase) {
  if (phase === 0) return "Everyone takes 1 wrapped pair. Dice controls info: sealed/peek/open/look at two.";
  if (phase === 1) return "Normal turns. Dice: OPEN / SWAP / STEAL / DRAW / BANKER / DOUBLE.";
  return "One last lap. Ignore Action Cards. Only OPEN / SWAP / STEAL apply.";
}

function buildDeck(kidsMode) {
  let deck = FULL_DECK.slice();
  if (kidsMode) {
    deck = deck.filter(c => !KIDS_SAFE_TYPES_BLOCKLIST.has(c.type) && !KIDS_SAFE_TEXT_BLOCKLIST.has(c.text));
  }
  return shuffle(deck);
}

// --- Sound effects ---
const sounds = {
  dice: new Audio("sounds/dice.wav"),
  steal: new Audio("sounds/steal.wav"),
  impact: new Audio("sounds/impact.wav"),
  banker: new Audio("sounds/banker.wav"),
  timer: new Audio("sounds/timer.wav")
};
Object.values(sounds).forEach(a => a.volume = 0.4);

function playSound(key) {
  if (!state.soundOn) return;
  const s = sounds[key];
  if (!s) return;
  try { s.currentTime = 0; s.play().catch(()=>{}); } catch {}
}
function primeAudio() {
  Object.values(sounds).forEach(a => a.play().then(()=>a.pause()).catch(()=>{}));
}

function loadState() {
  const saved = localStorage.getItem("sns_state_v10");
  if (saved) return JSON.parse(saved);

  const players = DEFAULT_PLAYERS.slice();
  return {
    players,
    order: players.slice(),
    idx: 0,
    turns: Object.fromEntries(players.map(p => [p, 0])),
    phase: 0,
    kidsMode: false,
    soundOn: false,
    tvMode: false,
    controlsOpen: false,
    deck: buildDeck(false),
    discard: [],
    lastDice: null,
    offerText: "—",
    timerDefault: 45,
    timerLeft: 45,
    timerRunning: false,
    lastVictim: "",

    // CRAP pool
    crapTotal: 0,
    crapPool: [],
    crapLast: null,
    crapLog: [],

    // Wheel of names (sock-choice order)
    wheelPool: players.slice(),
    wheelOrder: [],
    wheelLastWinner: "",
    wheelAngle: 0,

    // Turn picker (random current player)
    turnPool: players.slice(),
    turnUsed: [],
    turnLast: "",
    usePickerForNext: false
  };
}

function saveState() {
  localStorage.setItem("sns_state_v10", JSON.stringify(state));
}

function currentPlayer() {
  return state.order[state.idx] ?? "—";
}

function setCurrentPlayerTo(name) {
  const i = state.order.indexOf(name);
  if (i !== -1) state.idx = i;
}


function showAnnounce(name, msg) {
  const ov = $("announceOverlay");
  const nm = $("announceName");
  const ms = $("announceMsg");
  if (!ov || !nm || !ms) return;

  nm.textContent = name || "—";
  ms.textContent = msg || "—";

  ov.classList.add("show");

  // Ensure sound is primed on first interaction
  if (state.soundOn) primeAudio();
}

function hideAnnounce() {
  const ov = $("announceOverlay");
  if (!ov) return;
  ov.classList.remove("show");
}

function messageForWheelWinner(name) {
  // Round 1: choosing socks. Round 2/final: it's their turn.
  if (state.phase === 0) return `${name}: CHOOSE YOUR SOCKS`;
  if (state.phase === 1) return `${name}: YOUR TURN — ROLL THE DICE`;
  return `${name}: FINAL DEAL — MAKE IT COUNT`;
}


function setCard(text) { $("cardText").textContent = text; }
function setOffer(text) { $("offerBox").textContent = text; }

function applyBodyModes() {
  document.body.classList.toggle("tv-mode", !!state.tvMode);
  document.body.classList.toggle("controls-open", !!state.controlsOpen);
}

function updateVictimDropdown() {
  const sel = $("victimSelect");
  if (!sel) return;
  const current = currentPlayer();
  const options = state.order.filter(p => p !== current);

  sel.innerHTML = "";
  const blank = document.createElement("option");
  blank.value = "";
  blank.textContent = "Select victim…";
  sel.appendChild(blank);

  for (const p of options) {
    const opt = document.createElement("option");
    opt.value = p;
    opt.textContent = p;
    sel.appendChild(opt);
  }

  sel.value = (state.lastVictim && options.includes(state.lastVictim)) ? state.lastVictim : "";
}

function updateManageDropdown() {
  const sel = $("playerManageSelect");
  if (!sel) return;
  sel.innerHTML = "";
  const blank = document.createElement("option");
  blank.value = "";
  blank.textContent = "Select player…";
  sel.appendChild(blank);
  for (const p of state.order) {
    const opt = document.createElement("option");
    opt.value = p;
    opt.textContent = p;
    sel.appendChild(opt);
  }
}

function updateCrapUI() {
  const totalInput = $("crapTotalInput");
  if (totalInput) totalInput.value = String(state.crapTotal ?? 0);

  $("crapDisplay").textContent = state.crapLast ? `CRAP #${state.crapLast}` : "CRAP #—";
  $("crapPoolStatus").textContent = `Pool remaining: ${state.crapPool.length}`;
  const logEl = $("crapLog");
  if (logEl) logEl.textContent = state.crapLog.length ? `Log: ${state.crapLog.join(" | ")}` : "Log: —";
}

function updateWheelUI() {
  $("wheelStatus").textContent = `Wheel pool: ${state.wheelPool.length} remaining`;
  $("wheelWinner").textContent = state.wheelLastWinner || "—";
  const tags = $("wheelOrderTags");
  tags.innerHTML = "";
  for (const name of state.wheelOrder) {
    const s = document.createElement("span");
    s.className = "tag";
    s.textContent = name;
    tags.appendChild(s);
  }
  drawWheel();
}

function updateTurnPickerUI() {
  const disp = $("turnPickDisplay");
  const status = $("turnPickStatus");
  const tags = $("turnPickUsedTags");
  const toggleBtn = $("turnPickToggleBtn");

  disp.textContent = state.turnLast || "—";
  status.textContent = `Turn pool: ${state.turnPool.length} remaining`;
  toggleBtn.textContent = state.usePickerForNext ? "Picker active for Next ➜" : "Use picker for Next ➜";

  tags.innerHTML = "";
  for (const name of state.turnUsed) {
    const s = document.createElement("span");
    s.className = "tag";
    s.textContent = name;
    tags.appendChild(s);
  }
}

function updateUI() {
  applyBodyModes();

  $("phase").textContent = phaseLabel(state.phase);
  $("phaseHelp").textContent = phaseHelpText(state.phase);
  $("kidsMode").checked = !!state.kidsMode;
  $("soundToggle").checked = !!state.soundOn;
  $("tvMode").checked = !!state.tvMode;

  const p = currentPlayer();
  $("player").textContent = p;
  $("turnInfo").textContent = `Turn count (this player): ${state.turns[p] ?? 0}`;

  const playersInput = $("playersInput");
  if (playersInput) playersInput.value = state.players.join("\n");

  const deckInfo = $("deckInfo");
  if (deckInfo) deckInfo.textContent = `Deck: ${state.deck.length} · Discard: ${state.discard.length}`;

  $("dice").textContent = state.lastDice ? `🎲 ${state.lastDice}` : "🎲 —";
  $("diceMeaning").textContent = state.lastDice ? diceMeaningByPhase(state.lastDice, state.phase) : "Roll to decide what happens.";

  setOffer(state.offerText ?? "—");
  updateVictimDropdown();
  updateManageDropdown();
  updateCrapUI();
  updateWheelUI();
  updateTurnPickerUI();

  $("timer").textContent = formatTime(state.timerLeft ?? state.timerDefault ?? 45);
}

function drawCard() {
  if (state.deck.length === 0) {
    state.deck = shuffle(state.discard);
    state.discard = [];
  }
  const card = state.deck.shift();
  state.discard.push(card);
  setCard(`[${card.type}] ${card.text}`);
  saveState();
  updateUI();
}

function rollDie() {
  playSound("dice");
  const n = 1 + Math.floor(Math.random() * 6);
  state.lastDice = n;
  $("dice").textContent = `🎲 ${n}`;
  $("diceMeaning").textContent = diceMeaningByPhase(n, state.phase);

  const actionBox = $("actionCardBox");
  actionBox.classList.remove("steal-highlight");
  if (n === 3 && state.phase !== 0) {
    actionBox.classList.add("steal-highlight");
    actionBox.scrollIntoView({ behavior: "smooth", block: "center" });
    playSound("steal");
  }
  if (n === 5 && state.phase !== 0) playSound("banker");

  saveState();

  if (state.phase === 2 && (n === 4 || n === 5 || n === 6)) {
    $("diceMeaning").textContent += " (Final Deal: ignore DRAW/BANKER/DOUBLE; use OPEN/SWAP/STEAL only.)";
  }
}

function rollDouble() {
  const a = 1 + Math.floor(Math.random() * 6);
  const b = 1 + Math.floor(Math.random() * 6);
  $("dice").textContent = `🎲 ${a} + ${b}`;
  $("diceMeaning").textContent =
    state.phase === 0 ? `${diceMeaningByPhase(a,0)} | ${diceMeaningByPhase(b,0)}` : `${diceMeaningByPhase(a,1)} | ${diceMeaningByPhase(b,1)}`;
}

function nextPlayer(countTurn = true) {
  const p = currentPlayer();
  if (countTurn) state.turns[p] = (state.turns[p] ?? 0) + 1;
  state.idx = state.order.length ? (state.idx + 1) % state.order.length : 0;
  state.lastVictim = "";
  saveState();
  updateUI();
}

function resetTurns() {
  state.turns = Object.fromEntries(state.order.map(p => [p, 0]));
  saveState();
  updateUI();
}

function shufflePlayers() {
  state.order = shuffle(state.order);
  state.idx = 0;
  state.lastVictim = "";
  saveState();
  updateUI();
}

function savePlayersFromTextarea() {
  const el = $("playersInput");
  const lines = el.value.split("\n").map(s => s.trim()).filter(Boolean);
  const newPlayers = lines.length ? uniq(lines) : DEFAULT_PLAYERS.slice();

  state.players = newPlayers;
  state.order = newPlayers.slice();
  state.idx = 0;

  const newTurns = {};
  for (const p of state.order) newTurns[p] = state.turns[p] ?? 0;
  state.turns = newTurns;

  // reset wheel + turn picker pools to match players
  state.wheelPool = newPlayers.slice();
  state.wheelOrder = [];
  state.wheelLastWinner = "";
  state.turnPool = newPlayers.slice();
  state.turnUsed = [];
  state.turnLast = "";

  saveState();
  updateUI();
}

function nextPhase() {
  state.phase = Math.min(2, state.phase + 1);
  state.lastDice = null;
  setCard("—");
  state.offerText = "—";
  saveState();
  updateUI();
}

function resetPhase() {
  state.phase = 0;
  state.lastDice = null;
  setCard("—");
  state.offerText = "—";
  saveState();
  updateUI();
}

function toggleKidsMode(on) {
  state.kidsMode = !!on;
  state.deck = buildDeck(state.kidsMode);
  state.discard = [];
  setCard("—");
  state.offerText = "—";
  saveState();
  updateUI();
}

function setSound(on) {
  state.soundOn = !!on;
  saveState();
  if (state.soundOn) primeAudio();
  updateUI();
}

function setTvMode(on) {
  state.tvMode = !!on;
  if (!state.tvMode) state.controlsOpen = false;
  saveState();
  updateUI();
}

function toggleControlsDrawer() {
  state.controlsOpen = !state.controlsOpen;
  saveState();
  updateUI();
}

function generateOffers() {
  const pool = state.kidsMode ? OFFERS_KIDS : OFFERS_FERAL;
  const picks = shuffle(pool).slice(0, 3);
  state.offerText = `1) ${picks[0]}\n\n2) ${picks[1]}\n\n3) ${picks[2]}`;
  saveState();
  updateUI();
}

// --- STEAL helper ---
function resolveSteal() {
  if (state.phase === 2) {
    setCard("[FINAL DEAL] No Action Cards now. Victim doesn’t draw — only OPEN / SWAP / STEAL.");
    return;
  }
  const victim = $("victimSelect").value.trim();
  if (!victim) { setCard("[STEAL] Select a victim first."); return; }
  state.lastVictim = victim;

  if (state.deck.length === 0) { state.deck = shuffle(state.discard); state.discard = []; }
  const card = state.deck.shift();
  state.discard.push(card);

  setCard(`🎯 STEAL VICTIM: ${victim}\n[${card.type}] ${card.text}`);
  const cardEl = $("cardText");
  cardEl.classList.remove("flash-victim");
  void cardEl.offsetWidth;
  cardEl.classList.add("flash-victim");
  playSound("impact");

  saveState();
  updateUI();
}

// --- CRAP pool ---
function rebuildCrapPool(total) {
  const n = Math.max(0, Math.min(999, Number(total) || 0));
  state.crapTotal = n;
  const nums = Array.from({length:n}, (_,i)=>i+1);
  state.crapPool = shuffle(nums);
  state.crapLast = null;
  state.crapLog = [];
}

function setCrapTotalFromInput() {
  const v = $("crapTotalInput").value;
  rebuildCrapPool(v);
  saveState();
  updateUI();
  setCard(`[CRAP] Pool set to ${state.crapTotal} numbers.`);
}

function assignRandomCrapNumber() {
  // If user set a total but forgot to press Set pool, auto-create once.
  if ((state.crapTotal || 0) > 0 && state.crapPool.length === 0 && state.crapLog.length === 0) {
    rebuildCrapPool(state.crapTotal);
  }
  if (state.crapPool.length === 0) {
    state.crapLast = null;
    saveState();
    updateUI();
    setCard("[CRAP] No numbers left in the pool. Reset CRAP pool or increase total.");
    return;
  }

  const num = state.crapPool.pop(); // no repeats
  state.crapLast = num;

  const p = currentPlayer();
  const t = state.turns[p] ?? 0;
  state.crapLog.push(`CRAP #${num} (${p} t${t})`);

  saveState();
  updateUI();
}

function resetCrapPool() {
  rebuildCrapPool(state.crapTotal || 0);
  saveState();
  updateUI();
  setCard("[CRAP] Pool reset.");
}

// --- Wheel of Names ---
let wheelAnimating = false;
let wheelAngle = 0;
let wheelTarget = 0;
let wheelStart = 0;
let wheelStartTime = 0;
const wheelDuration = 4500;

function easeOutCubic(t){ return 1 - Math.pow(1-t,3); }

function drawWheel() {
  const canvas = $("wheelCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const size = Math.min(canvas.width, canvas.height);
  const cx = size/2, cy = size/2;
  const r = size*0.48;

  ctx.clearRect(0,0,size,size);

  // Ring
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI*2);
  ctx.fillStyle = "#0f0f0f";
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#2a2a2a";
  ctx.stroke();

  const names = state.wheelPool.length ? state.wheelPool : ["(empty)"];
  const n = names.length;
  const step = (Math.PI*2)/n;

  for (let i=0;i<n;i++){
    const a0 = wheelAngle + i*step;
    const a1 = wheelAngle + (i+1)*step;
    ctx.beginPath();
    ctx.moveTo(cx,cy);
    ctx.arc(cx,cy,r, a0, a1);
    ctx.closePath();
    ctx.fillStyle = (i%2===0) ? "#1e1e1e" : "#161616";
    ctx.fill();
    ctx.strokeStyle = "#2a2a2a";
    ctx.lineWidth = 2;
    ctx.stroke();

    const mid = (a0+a1)/2;
    ctx.save();
    ctx.translate(cx,cy);
    ctx.rotate(mid);
    ctx.textAlign = "right";
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 18px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.fillText(names[i], r-14, 6);
    ctx.restore();
  }

  // Pointer
  ctx.beginPath();
  ctx.moveTo(cx, cy - r - 6);
  ctx.lineTo(cx - 18, cy - r + 24);
  ctx.lineTo(cx + 18, cy - r + 24);
  ctx.closePath();
  ctx.fillStyle = "#ff4d4d";
  ctx.fill();

  // persist angle
  state.wheelAngle = wheelAngle;
}

function spinWheel() {
  if (wheelAnimating) return;
  if (state.wheelPool.length === 0) {
    state.wheelLastWinner = "—";
    saveState(); updateUI();
    setCard("[WHEEL] Wheel is empty. Reset wheel to spin again.");
    return;
  }

  wheelAnimating = true;

  const winnerIndex = Math.floor(Math.random() * state.wheelPool.length);
  const winnerName = state.wheelPool[winnerIndex];

  const n = state.wheelPool.length;
  const step = (Math.PI*2)/n;
  const midAngle = (winnerIndex + 0.5) * step;

  // pointer at -pi/2
  const desiredWheelAngle = (-Math.PI/2) - midAngle;

  const spins = 6 + Math.floor(Math.random()*4);
  wheelStart = wheelAngle;
  wheelTarget = desiredWheelAngle + spins*Math.PI*2;
  wheelStartTime = performance.now();

  playSound("banker");

  function frame(now){
    const t = Math.min(1, (now - wheelStartTime)/wheelDuration);
    const eased = easeOutCubic(t);
    wheelAngle = wheelStart + (wheelTarget - wheelStart)*eased;
    drawWheel();

    if (t < 1) {
      requestAnimationFrame(frame);
    } else {
      wheelAnimating = false;

      // remove winner and append to chosen order
      state.wheelPool.splice(winnerIndex, 1);
      state.wheelOrder.push(winnerName);
      state.wheelLastWinner = winnerName;

      // Full-screen instruction for sock-choice order
      showAnnounce(winnerName, messageForWheelWinner(winnerName));

      playSound("impact");

      saveState();
      updateUI();
    }
  }
  requestAnimationFrame(frame);
}

function resetWheel() {
  state.wheelPool = state.players.slice();
  state.wheelOrder = [];
  state.wheelLastWinner = "";
  wheelAngle = 0;
  state.wheelAngle = 0;
  saveState();
  updateUI();
  setCard("[WHEEL] Reset.");
}

function clearWheelOrder() {
  state.wheelOrder = [];
  state.wheelLastWinner = "";
  saveState();
  updateUI();
  setCard("[WHEEL] Cleared chosen order (pool unchanged).");
}

function useWheelOrder() {
  if (state.wheelOrder.length === 0) { setCard("[WHEEL] No chosen order yet. Spin first."); return; }
  const order = state.wheelOrder.concat(state.wheelPool);
  state.order = order.slice();
  state.idx = 0;
  for (const p of state.order) if (state.turns[p] == null) state.turns[p] = 0;
  saveState();
  updateUI();
  setCard("[WHEEL] Turn order updated from wheel.");
}

// --- Turn Picker ---
let turnPickAnimating = false;
let turnPickInterval = null;

function ensureTurnPool() {
  state.turnPool = (state.turnPool || []).filter(p => state.players.includes(p));
  state.turnUsed = (state.turnUsed || []).filter(p => state.players.includes(p));
  for (const p of state.players) {
    if (!state.turnPool.includes(p) && !state.turnUsed.includes(p)) state.turnPool.push(p);
  }
}

function pickNextTurn() {
  if (turnPickAnimating) return;
  ensureTurnPool();
  if (state.turnPool.length === 0) {
    state.turnLast = "—";
    saveState(); updateUI();
    setCard("[TURN PICKER] Everyone has had a go. Reset the turn pool.");
    return;
  }

  turnPickAnimating = true;
  playSound("banker");

  const disp = $("turnPickDisplay");
  disp.classList.add("anim");

  const poolSnapshot = state.turnPool.slice();
  let ticks = 0;
  const maxTicks = 28 + Math.floor(Math.random() * 10);

  if (turnPickInterval) clearInterval(turnPickInterval);
  turnPickInterval = setInterval(() => {
    ticks++;
    const name = poolSnapshot[Math.floor(Math.random() * poolSnapshot.length)];
    disp.textContent = name;

    if (ticks >= maxTicks) {
      clearInterval(turnPickInterval);
      turnPickInterval = null;

      const idx = Math.floor(Math.random() * state.turnPool.length);
      const winner = state.turnPool[idx];

      state.turnPool.splice(idx, 1);
      state.turnUsed.push(winner);
      state.turnLast = winner;

      setCurrentPlayerTo(winner);

      disp.classList.remove("anim");
      playSound("impact");

      turnPickAnimating = false;
      saveState();
      updateUI();
    }
  }, 90);
}

function resetTurnPool() {
  state.turnPool = state.players.slice();
  state.turnUsed = [];
  state.turnLast = "";
  saveState();
  updateUI();
  setCard("[TURN PICKER] Turn pool reset.");
}

function clearTurnUsed() {
  ensureTurnPool();
  state.turnPool = uniq(state.turnPool.concat(state.turnUsed));
  state.turnUsed = [];
  state.turnLast = "";
  saveState();
  updateUI();
  setCard("[TURN PICKER] Used list cleared (everyone back in).");
}

function toggleUsePickerForNext() {
  state.usePickerForNext = !state.usePickerForNext;
  saveState();
  updateUI();
}

// --- Player management ---
function normalizeName(name) { return (name || "").trim().replace(/\s+/g, " "); }

function addPlayerLive(nameRaw) {
  const name = normalizeName(nameRaw);
  if (!name) return;
  if (state.players.includes(name)) { setCard(`[PLAYERS] "${name}" already exists.`); return; }

  state.players.push(name);
  state.order.push(name);
  state.turns[name] = 0;

  if (!state.wheelOrder.includes(name) && !state.wheelPool.includes(name)) state.wheelPool.push(name);
  if (!state.turnUsed.includes(name) && !state.turnPool.includes(name)) state.turnPool.push(name);

  saveState(); updateUI();
  setCard(`[PLAYERS] Added: ${name}`);
}

function removePlayerLive(nameRaw) {
  const name = normalizeName(nameRaw);
  if (!name) return;

  // remove from order
  const idx = state.order.indexOf(name);
  if (idx !== -1) {
    if (idx < state.idx) state.idx -= 1;
    state.order.splice(idx, 1);
    if (state.idx >= state.order.length) state.idx = 0;
  }

  state.players = state.players.filter(p => p !== name);
  delete state.turns[name];

  state.wheelPool = state.wheelPool.filter(p => p !== name);
  state.wheelOrder = state.wheelOrder.filter(p => p !== name);
  if (state.wheelLastWinner === name) state.wheelLastWinner = "";

  state.turnPool = state.turnPool.filter(p => p !== name);
  state.turnUsed = state.turnUsed.filter(p => p !== name);
  if (state.turnLast === name) state.turnLast = "";

  if (state.lastVictim === name) state.lastVictim = "";

  saveState(); updateUI();
  setCard(`[PLAYERS] Removed: ${name}`);
}

function renamePlayerLive(oldRaw, newRaw) {
  const oldName = normalizeName(oldRaw);
  const newName = normalizeName(newRaw);
  if (!oldName || !newName) return;
  if (!state.players.includes(oldName)) { setCard(`[PLAYERS] "${oldName}" not found.`); return; }
  if (state.players.includes(newName)) { setCard(`[PLAYERS] "${newName}" already exists.`); return; }

  state.players = state.players.map(p => p === oldName ? newName : p);
  state.order = state.order.map(p => p === oldName ? newName : p);
  state.wheelPool = state.wheelPool.map(p => p === oldName ? newName : p);
  state.wheelOrder = state.wheelOrder.map(p => p === oldName ? newName : p);
  if (state.wheelLastWinner === oldName) state.wheelLastWinner = newName;

  state.turnPool = state.turnPool.map(p => p === oldName ? newName : p);
  state.turnUsed = state.turnUsed.map(p => p === oldName ? newName : p);
  if (state.turnLast === oldName) state.turnLast = newName;

  state.turns[newName] = state.turns[oldName] ?? 0;
  delete state.turns[oldName];

  if (state.lastVictim === oldName) state.lastVictim = newName;

  saveState(); updateUI();
  setCard(`[PLAYERS] Renamed: ${oldName} → ${newName}`);
}

// --- Timer ---
let timerInterval = null;
function stopTimer() {
  state.timerRunning = false;
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = null;
  saveState(); updateUI();
}
function startTimer() {
  if (state.timerRunning) return;
  state.timerRunning = true;
  if (!state.timerLeft || state.timerLeft <= 0) state.timerLeft = state.timerDefault ?? 45;

  timerInterval = setInterval(() => {
    if (!state.timerRunning) return;
    state.timerLeft = Math.max(0, state.timerLeft - 1);
    $("timer").textContent = formatTime(state.timerLeft);
    if (state.timerLeft === 0) {
      $("timer").textContent = "00:00 ⏰";
      playSound("timer");
      stopTimer();
    }
    saveState();
  }, 1000);

  saveState(); updateUI();
}
function resetTimer() {
  state.timerLeft = state.timerDefault ?? 45;
  stopTimer();
  saveState(); updateUI();
}
function setTimerDefault(sec) {
  state.timerDefault = sec;
  state.timerLeft = sec;
  stopTimer();
  saveState(); updateUI();
}

// --- Wire up ---
let state = loadState();

// Announce overlay dismiss (mobile-friendly)
const __ov = $("announceOverlay");
if (__ov) {
  // Pointer/touch/click all supported (casting + Android can be picky)
  ["pointerdown","touchstart","click"].forEach(evt => {
    __ov.addEventListener(evt, (e) => {
      e.preventDefault();
      hideAnnounce();
    }, { passive: false });
  });
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") hideAnnounce();
});



// restore wheel angle
wheelAngle = Number(state.wheelAngle || 0);

$("rollBtn").addEventListener("click", rollDie);
$("doubleBtn")?.addEventListener("click", rollDouble);

$("drawBtn")?.addEventListener("click", () => {
  if (state.phase === 2) { setCard("[FINAL DEAL] No Action Cards now. Only OPEN / SWAP / STEAL."); return; }
  drawCard();
});
$("reshuffleBtn")?.addEventListener("click", () => {
  state.deck = buildDeck(state.kidsMode);
  state.discard = [];
  setCard("—");
  saveState(); updateUI();
});

$("offerBtn").addEventListener("click", generateOffers);
$("clearOfferBtn")?.addEventListener("click", () => { state.offerText = "—"; saveState(); updateUI(); });

$("victimSelect").addEventListener("change", (e) => { state.lastVictim = e.target.value || ""; saveState(); });
$("stealResolveBtn").addEventListener("click", resolveSteal);
$("clearVictimBtn")?.addEventListener("click", () => { state.lastVictim=""; $("victimSelect").value=""; saveState(); updateUI(); });

$("setCrapTotalBtn").addEventListener("click", setCrapTotalFromInput);
$("crapAssignBtn").addEventListener("click", assignRandomCrapNumber);
$("crapResetBtn")?.addEventListener("click", resetCrapPool);

$("nextBtn").addEventListener("click", () => {
  stopTimer();
  if (state.usePickerForNext) {
    // pickNextTurn sets current player; count turn for the picked player
    pickNextTurn();
    const p = currentPlayer();
    state.turns[p] = (state.turns[p] ?? 0) + 1;
    saveState(); updateUI();
  } else {
    nextPlayer(true);
  }
});
$("skipBtn").addEventListener("click", () => { stopTimer(); const skipped=currentPlayer(); nextPlayer(false); setCard(`[SKIP] Skipped: ${skipped}`); });

$("shufflePlayersBtn")?.addEventListener("click", shufflePlayers);
$("resetTurnsBtn")?.addEventListener("click", resetTurns);

$("phaseBtn").addEventListener("click", nextPhase);
$("phaseResetBtn")?.addEventListener("click", resetPhase);

$("kidsMode").addEventListener("change", (e) => toggleKidsMode(e.target.checked));
$("soundToggle").addEventListener("change", (e) => setSound(e.target.checked));
$("tvMode").addEventListener("change", (e) => setTvMode(e.target.checked));
$("toggleControlsBtn").addEventListener("click", toggleControlsDrawer);

$("timerStartBtn").addEventListener("click", () => { if (state.timerRunning) stopTimer(); else startTimer(); });
$("timerResetBtn")?.addEventListener("click", resetTimer);
document.querySelectorAll(".timerSet").forEach(btn => btn.addEventListener("click", () => {
  const sec = parseInt(btn.getAttribute("data-sec"), 10);
  if (Number.isFinite(sec)) setTimerDefault(sec);
}));

// Players admin
$("savePlayersBtn")?.addEventListener("click", savePlayersFromTextarea);
$("addPlayerBtn")?.addEventListener("click", () => { addPlayerLive($("addNameInput").value); $("addNameInput").value=""; });
$("removePlayerBtn")?.addEventListener("click", () => { removePlayerLive($("playerManageSelect").value); });
$("renamePlayerBtn")?.addEventListener("click", () => { renamePlayerLive($("playerManageSelect").value, $("renameInput").value); $("renameInput").value=""; });
$("resetAllBtn")?.addEventListener("click", () => { localStorage.removeItem("sns_state_v10"); state = loadState(); wheelAngle=0; setCard("—"); saveState(); updateUI(); });

// Wheel
$("spinBtn").addEventListener("click", spinWheel);
$("resetWheelBtn")?.addEventListener("click", resetWheel);
$("clearWheelOrderBtn")?.addEventListener("click", clearWheelOrder);
$("useWheelOrderBtn").addEventListener("click", useWheelOrder);

// Turn picker
$("turnPickBtn").addEventListener("click", pickNextTurn);
$("turnPickResetBtn")?.addEventListener("click", resetTurnPool);
$("turnPickClearUsedBtn")?.addEventListener("click", clearTurnUsed);
$("turnPickToggleBtn").addEventListener("click", toggleUsePickerForNext);

updateUI();

// SPLASH_HARDEN: start game from logo on ANY tap if not started
(function(){
  function maybeStart(e){
    try{
      if(!state.started){
        if(e && e.target && e.target.closest && e.target.closest(".admin, #configPanel, #configCog")) return;
        startGameFromLogo();
      }
    }catch(_){}
  }
  document.addEventListener("pointerdown", maybeStart, {capture:true});
  document.addEventListener("touchstart", maybeStart, {capture:true, passive:true});
  document.addEventListener("click", maybeStart, {capture:true});
})();

// expose for inline splash
try{ window.startGameFromLogo = startGameFromLogo; }catch(e){}
