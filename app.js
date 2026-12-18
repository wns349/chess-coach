import { Chess } from './vendor/chess.js';
import { T } from './i18n.js';

let lang = 'en';
const L = () => T[lang];

// ---------- Stockfish wrapper ----------
class Engine {
  constructor() {
    this.w = new Worker('engine/stockfish-18-lite-single.js');
    this.h = null;
    this.w.onmessage = e => { const l = typeof e.data === 'string' ? e.data : ''; if (this.h) this.h(l); };
    this.chain = Promise.resolve();
  }
  cmd(c) { this.w.postMessage(c); }
  wait(pred, send) { return new Promise(r => { this.h = l => { if (pred(l)) { this.h = null; r(l); } }; send(); }); }
  run(fn) { const p = this.chain.then(fn); this.chain = p.catch(() => {}); return p; }
  init(opts) {
    return this.run(async () => {
      await this.wait(l => l === 'uciok', () => this.cmd('uci'));
      for (const [k, v] of Object.entries(opts)) this.cmd(`setoption name ${k} value ${v}`);
      await this.wait(l => l === 'readyok', () => this.cmd('isready'));
    });
  }
  go(fen, limit) {
    return this.run(() => new Promise(r => {
      let info = { cp: 0, mate: null, pv: [] };
      this.h = l => {
        if (l.startsWith('info') && l.includes(' pv ') && !/ multipv [2-9]/.test(l)) {
          const m = l.match(/score (cp|mate) (-?\d+)/);
          if (m) info = { cp: m[1] === 'cp' ? +m[2] : null, mate: m[1] === 'mate' ? +m[2] : null, pv: l.split(' pv ')[1].trim().split(/\s+/) };
        } else if (l.startsWith('info') && /score mate 0/.test(l)) {
          info = { cp: null, mate: 0, pv: [] };
        } else if (l.startsWith('bestmove')) {
          this.h = null;
          const b = l.split(' ')[1];
          info.best = b && b !== '(none)' ? b : null;
          if (!info.pv.length && info.best) info.pv = [info.best];
          r(info);
        }
      };
      this.cmd('position fen ' + fen);
      this.cmd('go ' + limit);
    }));
  }
}

// ---------- helpers ----------
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const pn = t => L().pn[t];
const LEVELS = [
  { skill: 0, go: 'depth 2 movetime 150' },
  { skill: 4, go: 'depth 6 movetime 300' },
  { skill: 10, go: 'depth 10 movetime 600' },
  { skill: 20, go: 'movetime 1000' },
];
const SYM = { best: '★', good: '✓', inacc: '?!', mistake: '?', blunder: '??' };
const RATE = new Proxy({}, { get: (_, k) => ({ sym: SYM[k], label: L().rate[k], cls: k }) });
const $ = id => document.getElementById(id);
const parseUci = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });
const score = i => i.mate === null || i.mate === undefined ? i.cp : i.mate === 0 ? -10000 : i.mate > 0 ? 10000 - i.mate * 10 : -10000 - i.mate * 10;
const wp = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
const other = c => (c === 'w' ? 'b' : 'w');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function fmt(cp) {
  if (Math.abs(cp) >= 9000) { const n = Math.ceil((10000 - Math.abs(cp)) / 10); return L().mate(cp > 0, Math.max(n, 1)); }
  return (cp > 0 ? '+' : cp < 0 ? '−' : '') + Math.abs(cp / 100).toFixed(1);
}
function material(c, color) {
  let s = 0;
  for (const row of c.board()) for (const p of row) if (p && p.color === color) s += VAL[p.type];
  return s;
}

// ---------- state ----------
let game = new Chess();
let user = 'w';
let level = 1;
let entries = []; // one per ply: {san, uci, color, fenBefore, fenAfter, rating, pre, post, s0, s1}
let gen = 0;
let busy = false;        // engine move or analysis of user's move in progress
let paused = false;      // waiting after a mistake for the user to choose
let sel = null;          // selected square
let hintArrow = null;
let hintStep = 0, hintData = null;
let review = null;       // {entry, scene, frames, i, timer, auto}
let lastMove = null;
const cache = new Map();
let analyzer, opp, ready = false;

// ---------- board drawing ----------
const sqXY = sq => {
  const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
  return user === 'w' ? [f, 7 - r] : [7 - f, r];
};
const xySq = (x, y) => user === 'w' ? String.fromCharCode(97 + x) + (8 - y) : String.fromCharCode(104 - x) + (y + 1);

function buildSquares() {
  let h = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const sq = xySq(x, y);
    const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
    const dark = (f + r) % 2 === 0;
    h += `<div class="sq${dark ? ' d' : ''}" data-sq="${sq}">${y === 7 ? `<span class="co cf">${sq[0]}</span>` : ''}${x === 0 ? `<span class="co cr">${sq[1]}</span>` : ''}</div>`;
  }
  $('squares').innerHTML = h;
}

function place(el, sq) { const [x, y] = sqXY(sq); el.style.transform = `translate(${x * 100}%,${y * 100}%)`; }

// pos: Chess instance. o: {move, arrows, threats, highlight, sel, dots}
function draw(pos, o = {}) {
  const pieces = $('pieces');
  pieces.textContent = '';
  const els = {};
  for (const row of pos.board()) for (const p of row) {
    if (!p) continue;
    const el = document.createElement('div');
    el.className = 'pc ' + p.color + p.type;
    el.dataset.sq = p.square;
    place(el, p.square);
    pieces.appendChild(el);
    els[p.square] = el;
  }
  const m = o.move;
  if (m) {
    const anim = [[m.from, m.to]];
    if (m.flags.includes('k')) anim.push([m.color === 'w' ? 'h1' : 'h8', m.color === 'w' ? 'f1' : 'f8']);
    if (m.flags.includes('q')) anim.push([m.color === 'w' ? 'a1' : 'a8', m.color === 'w' ? 'd1' : 'd8']);
    for (const [a, b] of anim) {
      const el = els[b]; if (!el) continue;
      el.style.transition = 'none'; place(el, a);
      void el.offsetWidth;
      el.style.transition = ''; place(el, b);
    }
    if (m.captured) {
      const capSq = m.flags.includes('e') ? m.to[0] + m.from[1] : m.to;
      const g = document.createElement('div');
      g.className = 'pc ' + other(m.color) + m.captured;
      place(g, capSq);
      pieces.insertBefore(g, pieces.firstChild);
      requestAnimationFrame(() => requestAnimationFrame(() => g.classList.add('ghost')));
    }
  }
  // squares
  const hl = new Set(o.highlight || (m ? [m.from, m.to] : []));
  const dots = new Map((o.dots || []).map(d => [d.to, d.captured]));
  const threats = new Set(o.threats || []);
  for (const el of $('squares').children) {
    const sq = el.dataset.sq;
    el.classList.toggle('hl', hl.has(sq));
    el.classList.toggle('sel', o.sel === sq);
    el.querySelectorAll('.dot,.ring,.threat').forEach(n => n.remove());
    if (dots.has(sq)) { const d = document.createElement('i'); d.className = dots.get(sq) ? 'ring' : 'dot'; el.appendChild(d); }
    if (threats.has(sq) || o.hintSq === sq) { const d = document.createElement('i'); d.className = o.hintSq === sq ? 'threat hintp' : 'threat'; el.appendChild(d); }
  }
  drawArrows(o.arrows || []);
}

function drawArrows(list) {
  const svg = $('arrows');
  const col = { red: '#e5484d', green: '#1fa38a', blue: '#2f6fde', grey: '#4b5563', orange: '#ef8a2c' };
  let h = '<defs>' + Object.entries(col).map(([k, c]) => `<marker id="ah-${k}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`).join('') + '</defs>';
  for (const a of list) {
    const [x1, y1] = sqXY(a.from), [x2, y2] = sqXY(a.to);
    const cx1 = x1 + .5, cy1 = y1 + .5, cx2 = x2 + .5, cy2 = y2 + .5;
    const len = Math.hypot(cx2 - cx1, cy2 - cy1), sh = .32;
    const ex = cx2 - (cx2 - cx1) / len * sh, ey = cy2 - (cy2 - cy1) / len * sh;
    h += `<line x1="${cx1}" y1="${cy1}" x2="${ex}" y2="${ey}" stroke="${col[a.color]}" stroke-width=".17" stroke-linecap="round" opacity=".85" marker-end="url(#ah-${a.color})"/>`;
  }
  svg.innerHTML = h;
}

function resetHint() { hintStep = 0; hintData = null; hintArrow = null; $('hintbox').hidden = true; $('hint').textContent = L().hint; $('hint').disabled = false; }
function drawLive(move) {
  const dots = sel ? game.moves({ square: sel, verbose: true }) : [];
  draw(game, {
    move,
    highlight: lastMove ? [lastMove.from, lastMove.to] : [],
    sel, dots, hintSq: hintStep >= 2 && hintData ? hintData.from : null,
    arrows: hintArrow ? [hintArrow] : [],
  });
}

// ---------- analysis ----------
function analyze(fen) {
  if (!cache.has(fen)) cache.set(fen, analyzer.go(fen, 'depth 14 movetime 2500'));
  return cache.get(fen);
}

function setEval(cpUser) {
  const p = Math.max(3, Math.min(97, wp(cpUser)));
  $('evalfill').style.height = p + '%';
  const t = Math.abs(cpUser) >= 9000 ? 'M' + Math.ceil((10000 - Math.abs(cpUser)) / 10) : Math.abs(cpUser / 100).toFixed(1);
  const et = $('evaltext');
  et.textContent = t;
  et.style.bottom = cpUser >= 0 ? '4px' : '';
  et.style.top = cpUser >= 0 ? '' : '4px';
  et.style.color = cpUser >= 0 ? '#333' : '#eee';
}

function classify(e) {
  if (e.uci === e.pre.best) return 'best';
  const loss = wp(e.s0) - wp(e.s1);
  e.loss = loss;
  if (loss < 2) return 'best';
  if (loss < 8) return 'good';
  if (loss < 15) return 'inacc';
  if (loss < 25) return 'mistake';
  return 'blunder';
}

// ---------- game flow ----------
let stKey = ['loading'];
function status(k, ...a) { stKey = [k, ...a]; const v = L().st[k]; $('status').textContent = typeof v === 'function' ? v(...a) : v; }

function gameOverInfo() {
  if (!game.isGameOver()) return null;
  let res = 'drawn', why = 'stalemate';
  if (game.isCheckmate()) { res = game.turn() === user ? 'lose' : 'win'; why = 'mate'; }
  else if (game.isStalemate()) why = 'stalemate';
  else if (game.isThreefoldRepetition()) why = 'repetition';
  else if (game.isInsufficientMaterial()) why = 'material';
  else why = 'fifty';
  return { res, why };
}
function showOver() {
  const g = gameOverInfo(); if (!g) return;
  const h = $('overTitle');
  h.textContent = L()[g.res];
  h.className = g.res === 'win' ? 'win' : g.res === 'lose' ? 'lose' : 'draw';
  $('overWhy').textContent = L().end[g.why];
  $('overTally').innerHTML = $('tally').innerHTML;
  $('over').hidden = false;
}
function hideOver() { $('over').hidden = true; }

function turnStatus() {
  if (game.isCheckmate()) return status(game.turn() === user ? 'lost' : 'won');
  if (game.isDraw() || game.isStalemate()) return status('draw');
  if (paused) return status('paused');
  if (game.turn() === user) status(game.inCheck() ? 'inCheck' : 'yourMove');
  else status('thinking');
}

async function newGame() {
  gen++;
  game = new Chess();
  entries = []; sel = null; resetHint(); lastMove = null; paused = false; busy = false;
  closeReview(); hideOver(); $('promo').hidden = true; $('setup').hidden = true;
  buildSquares();
  drawLive();
  renderMoves();
  setEval(0);
  save();
  if (!ready) return;
  if (game.turn() !== user) engineMove(); else { turnStatus(); analyze(game.fen()); }
}

async function userMove(m) {
  const fenBefore = game.fen();
  let mv;
  try { mv = game.move(m); } catch { return false; }
  sel = null; resetHint(); lastMove = mv;
  const e = { san: mv.san, uci: mv.from + mv.to + (mv.promotion || ''), color: mv.color, fenBefore, fenAfter: game.fen(), rating: null };
  entries.push(e);
  drawLive(mv);
  renderMoves();
  save();
  const g = gen;
  busy = true;
  if (game.isGameOver()) {
    e.rating = game.isCheckmate() ? 'best' : 'good';
    busy = false; renderMoves(); turnStatus(); setTimeout(showOver, 600); return true;
  }
  status('checking');
  const pre = await analyze(fenBefore);
  const post = await analyze(e.fenAfter);
  if (g !== gen) return true;
  e.pre = pre; e.post = post; e.s0 = score(pre); e.s1 = -score(post);
  e.rating = classify(e);
  setEval(e.s1);
  renderMoves();
  busy = false;
  if (e.rating === 'mistake' || e.rating === 'blunder') {
    paused = true;
    turnStatus();
    openReview(e, true);
  } else {
    engineMove();
  }
  return true;
}

async function engineMove() {
  if (game.isGameOver() || game.turn() === user) return turnStatus();
  const g = gen;
  busy = true; turnStatus();
  const fenBefore = game.fen();
  const [info] = await Promise.all([opp.go(fenBefore, LEVELS[level].go), sleep(350)]);
  if (g !== gen || !info.best) { busy = false; return; }
  const mv = game.move(parseUci(info.best));
  lastMove = mv; resetHint();
  entries.push({ san: mv.san, uci: info.best, color: mv.color, fenBefore, fenAfter: game.fen(), rating: null });
  busy = false;
  if (!review) drawLive(mv);
  renderMoves(); save(); turnStatus();
  if (game.isGameOver()) setTimeout(showOver, 600);
  if (!game.isGameOver()) analyze(game.fen()).then(a => { if (g === gen && game.fen() === mv.after) setEval(score(a)); });
}

function takeBack() {
  if (busy) return;
  // remove back to before the last user move
  let i = entries.length - 1;
  while (i >= 0 && entries[i].color !== user) i--;
  if (i < 0) return;
  takeBackTo(i);
}
function takeBackTo(i) {
  gen++;
  while (game.history().length > i) game.undo();
  entries.length = i;
  paused = false; busy = false; sel = null; resetHint();
  const h = game.history({ verbose: true });
  lastMove = h[h.length - 1] || null;
  closeReview(); hideOver();
  drawLive(); renderMoves(); save(); turnStatus();
  analyze(game.fen()).then(a => setEval(score(a)));
}

async function hint() {
  if (busy || paused || review || game.turn() !== user || game.isGameOver()) return;
  if (!hintData) {
    const fen = game.fen();
    status('hinting');
    const a = await analyze(fen);
    if (!a.best || fen !== game.fen()) return turnStatus();
    hintData = { ...hintIdea(fen, a), from: a.best.slice(0, 2), to: a.best.slice(2, 4), fen };
    turnStatus();
  }
  hintStep = Math.min(3, hintStep + 1);
  if (hintStep === 3) hintArrow = { from: hintData.from, to: hintData.to, color: 'blue' };
  showHint();
  drawLive();
}
function showHint() {
  if (!hintData || !hintStep) return;
  const H = L().hints, v = H[hintData.k];
  const lines = [typeof v === 'function' ? v(pn(hintData.p)) : v];
  if (hintStep >= 2) lines.push(hintStep === 3 ? H.move + ' ' + uciSan(hintData.fen, hintData.from + hintData.to + (hintData.promo || '')) : H.piece);
  const box = $('hintbox');
  box.textContent = '';
  lines.forEach((t, i) => { const d = document.createElement('div'); d.textContent = t; if (i) d.className = 'sub'; box.appendChild(d); });
  box.hidden = false;
  $('hint').textContent = hintStep === 1 ? L().hint2 : hintStep === 2 ? L().hint3 : L().hint;
  $('hint').disabled = hintStep === 3;
}
// A short, indirect idea behind the engine's best move.
function hintIdea(fen, a) {
  const c = new Chess(fen), me = c.turn(), them = other(me);
  const m = c.move(parseUci(a.best));
  const after = new Chess(c.fen());
  c.undo();
  const p = m.piece;
  if (a.mate !== null && a.mate > 0) return { k: 'mate' };
  const att = c.attackers(m.from, them);
  const cheaperAtt = att.some(s => VAL[c.get(s).type] < VAL[p]);
  if (!m.captured && p !== 'k' && p !== 'p' && att.length && (cheaperAtt || !c.attackers(m.from, me).length)) return { k: 'danger', p };
  if (m.captured && m.captured !== 'p') return !c.attackers(m.to, them).length ? { k: 'loose', p: m.captured } : VAL[m.captured] > VAL[p] ? { k: 'win' } : { k: 'improve', p };
  if (m.captured) return { k: c.attackers(m.to, them).length ? 'win' : 'loose', p: 'p' };
  if (after.inCheck()) return { k: 'check' };
  const tg = attackedBy(after, m.to).filter(s => { const q = after.get(s); return q && q.color === them && (q.type === 'k' || VAL[q.type] > VAL[p] || (!after.attackers(s, them).length && VAL[q.type] > 0)); });
  if (tg.length >= 2) return { k: 'fork' };
  if (m.flags.includes('k') || m.flags.includes('q')) return { k: 'castle' };
  if (m.promotion) return { k: 'promote' };
  const full = c.moveNumber();
  if (p === 'p') {
    const rank = +m.to[1], rel = me === 'w' ? rank : 9 - rank;
    if (rel >= 6) return { k: 'passed' };
    if (full <= 12 && 'cdef'.includes(m.to[0]) && (rel === 4 || rel === 3)) return { k: 'center' };
  }
  if ((p === 'n' || p === 'b') && full <= 15 && m.from[1] === (me === 'w' ? '1' : '8')) return { k: 'develop', p };
  if (p === 'r') return { k: 'rook' };
  if (p === 'q') return { k: 'queen' };
  if (p === 'k') return { k: 'king' };
  return { k: 'improve', p };
}

// ---------- move list ----------
const inProgress = () => entries.length > 0 && !game.isGameOver();
let pick = 'w';
function lockSetup() {
  $('meta').innerHTML = L().meta(L()[user === 'w' ? 'white' : 'black'], L()['lv' + level]);
}
function setPick(c) {
  pick = c;
  for (const b of $('pick').children) b.classList.toggle('on', b.dataset.c === c);
}
// Choose color and strength before a game starts. The engine waits until Start.
function askNewGame(first) {
  hideOver();
  setPick(pick);
  $('level').value = level;
  $('setupWarn').hidden = !inProgress();
  $('setupCancel').hidden = first === true;
  $('setup').hidden = false;
  $('setupStart').focus();
}
function startFromSetup() {
  user = pick === 'r' ? (Math.random() < .5 ? 'w' : 'b') : pick;
  level = +$('level').value;
  if (opp) opp.cmd(`setoption name Skill Level value ${LEVELS[level].skill}`);
  $('setup').hidden = true;
  newGame();
}
function renderMoves() {
  lockSetup();
  const ol = $('moves');
  let h = '';
  const startBlack = entries[0] && entries[0].color === 'b';
  const cells = startBlack ? [null, ...entries] : entries;
  for (let i = 0; i < cells.length; i += 2) {
    h += `<li><span class="n">${i / 2 + 1}.</span>${cell(cells[i], i - (startBlack ? 1 : 0))}${cell(cells[i + 1], i + 1 - (startBlack ? 1 : 0))}</li>`;
  }
  ol.innerHTML = h;
  ol.scrollTop = ol.scrollHeight;
  const c = { best: 0, good: 0, inacc: 0, mistake: 0, blunder: 0 };
  for (const e of entries) if (e.rating) c[e.rating]++;
  $('tally').innerHTML = Object.entries(c).filter(([, n]) => n).map(([k, n]) => `<span class="${k}">${L().tally(n, RATE[k].label)}</span>`).join('');
}
function cell(e, idx) {
  if (!e) return '<span class="mv"></span>';
  const r = e.rating && RATE[e.rating];
  const can = e.color === user && e.pre;
  const pending = e.color === user && !e.rating;
  return `<span class="mv${can ? ' click' : ''}" data-i="${idx}">${e.san}${r ? ` <i class="${r.cls}">${r.sym}</i>` : pending ? ' <i style="color:var(--mute)">…</i>' : ''}</span>`;
}

// ---------- the replay (simulation) ----------
function describe(before, after, mv, ctx) {
  const mine = mv.color === user;
  const o = { mine, san: mv.san, taken: mv.captured && pn(mv.captured), promo: mv.promotion && pn(mv.promotion), why: ctx.why };
  if (after.isCheckmate()) return { text: L().line({ ...o, mated: true }), threats: [kingSq(after, after.turn())] };
  o.check = after.inCheck();
  // threats created by the moved piece
  const enemy = other(mv.color);
  const moved = after.get(mv.to);
  const targets = [];
  if (moved) {
    for (const sq of attackedBy(after, mv.to)) {
      const p = after.get(sq);
      if (!p || p.color !== enemy) continue;
      const undefended = after.attackers(sq, enemy).length === 0;
      if (p.type === 'k' || VAL[p.type] > VAL[moved.type] || (undefended && VAL[p.type] > 0)) targets.push({ sq, p });
    }
  }
  const threats = targets.map(x => x.sq);
  if (targets.length >= 2) o.fork = { piece: pn(moved.type), targets: targets.map(x => pn(x.p.type)) };
  else if (targets.length === 1 && targets[0].p.type !== 'k') o.threat = pn(targets[0].p.type);
  return { text: L().line(o), threats };
}
function kingSq(c, color) { for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color === color) return p.square; }
// squares attacked by the piece on sq (using a copy where the side to move is that piece's owner)
function attackedBy(c, sq) {
  const res = [];
  for (const row of c.board()) for (const p of row) {
    if (!p) continue;
    if (c.attackers(p.square, c.get(sq).color).includes(sq)) res.push(p.square);
  }
  return res;
}

// Why was the user's move bad? Look at what the refutation's first move does.
function whyBad(e) {
  const reply = e.post.pv[0];
  const W = L().why;
  if (e.post.mate !== null && e.post.mate > 0) return W.mate(e.post.mate);
  if (!reply) return '';
  const before = new Chess(e.fenBefore);
  const after = new Chess(e.fenAfter);
  const r = parseUci(reply);
  const victim = after.get(r.to);
  const mover = after.get(r.from);
  const moved = e.uci.slice(2, 4), from = e.uci.slice(0, 2);
  if (victim && victim.color === user) {
    const what = pn(victim.type);
    if (r.to === moved) return after.attackers(moved, user).length ? W.cheaper(moved, what) : W.free(moved, what);
    const defendedBefore = before.attackers(r.to, user);
    if (defendedBefore.includes(from) && after.attackers(r.to, user).length < defendedBefore.length) {
      return W.defender(pn(before.get(from).type), what, r.to, !after.attackers(r.to, user).length);
    }
    if (!after.attackers(r.to, user).length) return W.loose(what, r.to);
    if (mover && VAL[mover.type] < VAL[victim.type]) return W.byCheaper(what, r.to, pn(mover.type));
  }
  return '';
}

function buildFrames(e, scene) {
  const c = new Chess(e.fenBefore);
  const frames = [{ fen: c.fen(), text: scene === 'bad' ? L().introBad(e.san) : L().introGood(uciSan(e.fenBefore, e.pre.best)) }];
  const line = scene === 'bad' ? [e.uci, ...e.post.pv.slice(0, 6)] : e.pre.pv.slice(0, 7);
  const mat0 = material(c, user) - material(c, other(user));
  line.forEach((u, k) => {
    const before = new Chess(c.fen());
    let mv;
    try { mv = c.move(parseUci(u)); } catch { return; }
    if (!mv || frames.length !== k + 1) return;
    const mine = mv.color === user;
    const key = k === 0;
    const color = scene === 'bad' ? (mine ? (key ? 'orange' : 'grey') : 'red') : (mine ? 'green' : 'grey');
    const ctx = { why: scene === 'bad' && key ? whyBad(e) : '' };
    const d = describe(before, c, mv, ctx);
    frames.push({ fen: c.fen(), move: mv, text: d.text, threats: d.threats, arrows: [{ from: mv.from, to: mv.to, color }] });
  });
  const end = new Chess(c.fen());
  const mat1 = material(end, user) - material(end, other(user));
  const dm = mat1 - mat0;
  const sum = scene === 'bad' ? L().sumBad(end.isCheckmate(), dm, fmt(e.s0), fmt(e.s1)) : L().sumGood(end.isCheckmate(), dm, uciSan(e.fenBefore, e.pre.best), fmt(e.s0), fmt(e.s1));
  const last = frames[frames.length - 1];
  frames.push({ fen: last.fen, move: null, text: sum, threats: last.threats, arrows: last.arrows, highlight: last.move ? [last.move.from, last.move.to] : [] });
  return frames;
}
function uciSan(fen, u) { try { return new Chess(fen).move(parseUci(u)).san; } catch { return u; } }

function openReview(e, auto) {
  closeReview();
  review = { e, scene: 'bad', frames: buildFrames(e, 'bad'), i: 0, timer: null, auto, playing: true };
  coachText();
  $('coach').hidden = false;
  $('coach').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  showFrame(true);
  schedule();
}
function coachText() {
  const e = review.e, r = RATE[e.rating];
  $('cBadge').textContent = r.sym; $('cBadge').className = 'badge ' + r.cls;
  $('cTitle').textContent = L().cTitle(r.label, e.san);
  $('cSub').textContent = L().cSub(fmt(e.s0), fmt(e.s1));
  $('tabGood').textContent = L().better(uciSan(e.fenBefore, e.pre.best));
  const latest = entries.lastIndexOf(e) >= entries.length - 2;
  $('retry').hidden = !latest;
  $('cont').textContent = paused ? L().cont : L().back;
}
function closeReview() {
  if (review) clearTimeout(review.timer);
  review = null;
  $('coach').hidden = true;
  $('banner').hidden = true;
}
function setScene(s) {
  if (!review) return;
  clearTimeout(review.timer);
  review.scene = s; review.frames = buildFrames(review.e, s); review.i = 0; review.playing = true;
  showFrame(true); schedule();
}
function showFrame(animate) {
  const rv = review, f = rv.frames[rv.i];
  const c = new Chess(f.fen);
  draw(c, { move: animate ? f.move : null, arrows: f.arrows || [], threats: f.threats || [], highlight: f.highlight || (f.move ? [f.move.from, f.move.to] : []) });
  $('caption').innerHTML = f.text;
  $('dots').innerHTML = rv.frames.map((_, k) => `<i class="${k <= rv.i ? 'on' : ''}"></i>`).join('');
  $('tabBad').classList.toggle('on', rv.scene === 'bad');
  $('tabGood').classList.toggle('on', rv.scene === 'good');
  $('play').textContent = rv.playing ? L().pause : L().play;
  const b = $('banner'); b.hidden = false;
  b.textContent = rv.scene === 'bad' ? L().banBad(rv.e.san) : L().banGood;
  b.classList.toggle('good', rv.scene === 'good');
}
function schedule() {
  const rv = review; if (!rv) return;
  clearTimeout(rv.timer);
  if (!rv.playing) return;
  const f = rv.frames[rv.i];
  const wait = 1100 + Math.min(2600, (f.text.replace(/<[^>]+>/g, '').length) * 28);
  rv.timer = setTimeout(() => {
    if (rv !== review) return;
    if (rv.i < rv.frames.length - 1) { rv.i++; showFrame(true); schedule(); }
    else if (rv.scene === 'bad' && rv.auto) { rv.auto = false; setScene('good'); }
    else { rv.playing = false; showFrame(false); }
  }, wait);
}
function step(d) {
  const rv = review; if (!rv) return;
  rv.playing = false; clearTimeout(rv.timer);
  const ni = Math.max(0, Math.min(rv.frames.length - 1, rv.i + d));
  if (ni === rv.i) return showFrame(false);
  rv.i = ni; showFrame(d > 0);
}
function leaveReview() {
  closeReview();
  drawLive();
  if (paused) { paused = false; engineMove(); } else turnStatus();
}

// ---------- input ----------
let drag = null;
function sqFromEvent(ev) {
  const r = $('board').getBoundingClientRect();
  const x = Math.floor((ev.clientX - r.left) / r.width * 8), y = Math.floor((ev.clientY - r.top) / r.height * 8);
  if (x < 0 || x > 7 || y < 0 || y > 7) return null;
  return xySq(x, y);
}
function canMove() { return ready && !busy && !paused && !review && game.turn() === user && !game.isGameOver(); }
function tryMove(from, to) {
  const ok = game.moves({ square: from, verbose: true }).find(m => m.to === to);
  if (!ok) return false;
  if (ok.promotion) { askPromotion(from, to); return true; }
  userMove({ from, to });
  return true;
}
function askPromotion(from, to) {
  sel = null; drawLive();
  // show the moving pawn on the promotion square while choosing
  const box = $('promo');
  box.textContent = '';
  box.setAttribute('aria-label', L().promoteTo);
  const [x, y] = sqXY(to);
  ['q', 'r', 'b', 'n'].forEach((t, i) => {
    const b = document.createElement('button');
    b.className = 'opt pc ' + user + t;
    b.setAttribute('aria-label', pn(t));
    b.style.left = x * 12.5 + '%';
    b.style.top = (y === 0 ? i : 7 - i) * 12.5 + '%';
    b.onclick = ev => { ev.stopPropagation(); box.hidden = true; userMove({ from, to, promotion: t }); };
    box.appendChild(b);
  });
  box.onclick = () => { box.hidden = true; drawLive(); };
  box.hidden = false;
  box.querySelector('button').focus();
}
$('board').addEventListener('pointerdown', ev => {
  if (!canMove()) return;
  const sq = sqFromEvent(ev); if (!sq) return;
  if (sel && sel !== sq && tryMove(sel, sq)) return;
  const p = game.get(sq);
  if (p && p.color === user) {
    sel = sq; drawLive();
    const el = [...$('pieces').children].find(n => n.dataset.sq === sq);
    if (el) {
      $('board').setPointerCapture(ev.pointerId);
      drag = { from: sq, el, id: ev.pointerId };
      el.classList.add('drag');
      moveDrag(ev);
    }
  } else { sel = null; drawLive(); }
});
function moveDrag(ev) {
  if (!drag) return;
  const r = $('board').getBoundingClientRect(), s = r.width / 8;
  drag.el.style.transform = `translate(${ev.clientX - r.left - s / 2}px,${ev.clientY - r.top - s / 2}px) scale(1.15)`;
}
$('board').addEventListener('pointermove', moveDrag);
$('board').addEventListener('pointerup', ev => {
  if (!drag) return;
  const d = drag; drag = null;
  const sq = sqFromEvent(ev);
  if (sq && sq !== d.from && tryMove(d.from, sq)) return;
  d.el.classList.remove('drag');
  drawLive();
});
$('board').addEventListener('pointercancel', () => { drag = null; drawLive(); });

$('pick').onclick = ev => { const b = ev.target.closest('button'); if (b) setPick(b.dataset.c); };
$('newGame').onclick = askNewGame;
$('setupStart').onclick = startFromSetup;
$('setupCancel').onclick = () => { $('setup').hidden = true; };
$('undo').onclick = takeBack;
$('hint').onclick = hint;
$('tabBad').onclick = () => setScene('bad');
$('tabGood').onclick = () => setScene('good');
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('play').onclick = () => {
  const rv = review; if (!rv) return;
  rv.playing = !rv.playing;
  if (rv.playing && rv.i === rv.frames.length - 1) { rv.i = 0; showFrame(false); }
  $('play').textContent = rv.playing ? L().pause : L().play;
  schedule();
};
$('replay').onclick = () => setScene(review ? review.scene : 'bad');
$('retry').onclick = () => { if (review) takeBackTo(entries.indexOf(review.e)); };
$('cont').onclick = leaveReview;
$('overNew').onclick = askNewGame;
$('overClose').onclick = hideOver;
$('moves').addEventListener('click', ev => {
  const t = ev.target.closest('.mv.click'); if (!t || busy) return;
  const e = entries[+t.dataset.i];
  if (e && e.pre) openReview(e, false);
});
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && !$('promo').hidden) { $('promo').hidden = true; drawLive(); return; }
  if (ev.key === 'Escape' && !$('setup').hidden) { if (!$('setupCancel').hidden) $('setup').hidden = true; return; }
  if (ev.key === 'Escape' && !$('over').hidden) return hideOver();
  if (!review || ev.target.closest('input,select')) return;
  if (ev.key === 'ArrowLeft') step(-1);
  if (ev.key === 'ArrowRight') step(1);
  if (ev.key === 'Escape') leaveReview();
});

// ---------- persistence ----------
function save() {
  try { localStorage.setItem('chess-coach', JSON.stringify({ pgn: game.pgn(), user, level, lang })); } catch {}
}
function restore() {
  try {
    const d = JSON.parse(localStorage.getItem('chess-coach') || 'null');
    if (!d) return;
    user = d.user === 'b' ? 'b' : 'w'; level = d.level ?? 1; if (T[d.lang]) lang = d.lang;
    pick = user;
    if (d.pgn) {
      game.loadPgn(d.pgn);
      const h = game.history({ verbose: true });
      entries = h.map(m => ({ san: m.san, uci: m.from + m.to + (m.promotion || ''), color: m.color, fenBefore: m.before, fenAfter: m.after, rating: null }));
      lastMove = h[h.length - 1] || null;
    }
  } catch { game = new Chess(); entries = []; }
}

// ---------- language ----------
function setLang(l, store = true) {
  lang = l;
  document.documentElement.lang = l;
  document.title = L().title;
  $('langEn').classList.toggle('on', l === 'en'); $('langKo').classList.toggle('on', l === 'ko');
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = L()[el.dataset.t];
  status(...stKey);
  renderMoves();
  if (hintStep) showHint(); else $('hint').textContent = L().hint;
  if (!$('over').hidden) showOver();
  if (review) {
    const i = review.i;
    review.frames = buildFrames(review.e, review.scene); review.i = Math.min(i, review.frames.length - 1);
    coachText(); showFrame(false);
  }
  if (store) save();
}
$('langEn').onclick = () => setLang('en');
$('langKo').onclick = () => setLang('ko');

// ---------- boot ----------
restore();
try { if (!localStorage.getItem('chess-coach') && /^ko\b/.test(navigator.language || '')) lang = 'ko'; } catch {}
setLang(lang, false);
buildSquares();
drawLive();
renderMoves();
(async () => {
  try {
    analyzer = new Engine();
    opp = new Engine();
    await Promise.all([analyzer.init({ Threads: 1, Hash: 32 }), opp.init({ 'Skill Level': LEVELS[level].skill, Hash: 16 })]);
  } catch (err) {
    status('err', err.message);
    return;
  }
  ready = true;
  if (!entries.length) { turnStatus(); askNewGame(true); }
  else if (game.isGameOver()) { turnStatus(); showOver(); }
  else if (game.turn() !== user) engineMove();
  else { turnStatus(); analyze(game.fen()).then(a => setEval(score(a))); }
})();
window.__coach = { get game() { return game; }, get entries() { return entries; }, userMove, get review() { return review; }, newGame };
