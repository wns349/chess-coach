// All user-facing text, in English and Korean.
const jong = w => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0; };
const j = (w, a, b) => w + (jong(w) ? a : b); // Korean particle after a word: j(w,'을','를')
const andEn = l => l.length < 3 ? l.join(' and ') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
const andKo = l => l.slice(0, -1).map(w => j(w, '과', '와')).join(' ') + (l.length > 1 ? ' ' : '') + l[l.length - 1];
const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const T = {
  en: {
    title: 'Chess coach',
    sub: 'Play the engine. When you slip, watch what your move allows, then see the better one.',
    white: 'White', black: 'Black',
    lv0: 'Beginner', lv1: 'Casual', lv2: 'Club', lv3: 'Strong',
    newGame: 'New game', hint: 'Hint', hint2: 'More hint', hint3: 'Show move', undo: 'Take back',
    tabBad: 'What happens', better: s => `Better: ${s}`, replay: 'Replay', play: 'Play', pause: 'Pause',
    retry: 'Take back and retry', cont: 'Keep playing', back: 'Back to game',
    tip: 'Tap any rated move of yours to replay it.',
    seeBoard: 'See the board',
    confirmBody: 'The game in progress will be lost.', confirmNo: 'Keep playing',
    playAs: 'Play as', random: 'Random', strength: 'Engine strength', start: 'Start',
    meta: (c, l) => `You play <b>${c}</b> · ${l}`,
    source: 'Source on GitHub', license: 'Free and open source (GPL-3.0). Engine: Stockfish.',
    win: 'You win!', lose: 'You lose', drawn: 'Draw',
    end: { mate: 'by checkmate', stalemate: 'by stalemate', repetition: 'by threefold repetition', material: 'not enough pieces to mate', fifty: 'by the 50-move rule' },
    promoteTo: 'Promote to',
    st: {
      loading: 'Loading engine…', lost: 'Checkmate. The engine wins.', won: 'Checkmate. You win!', draw: 'Draw.',
      paused: 'Game paused. Watch the replay, then retry or keep playing.',
      yourMove: 'Your move.', inCheck: 'Your move. You are in check.', thinking: 'Engine is thinking…',
      checking: 'Checking your move…', hinting: 'Thinking of a hint…', err: m => 'Could not start the chess engine: ' + m,
    },
    rate: { best: 'Best move', good: 'Good move', inacc: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' },
    tally: (n, label) => pl(n, label.toLowerCase()),
    cTitle: (label, san) => `${label}: ${san}`,
    cSub: (a, b) => `Position went from ${a} to ${b} for you.`,
    mate: (good, n) => (good ? 'you mate' : 'you get mated') + ` in ${n}`,
    pn: { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' },
    line(o) {
      const own = o.mine ? 'their' : 'your';
      let t = `<b>${o.mine ? 'You' : 'They'} play ${o.san}</b>`;
      const ex = [];
      if (o.taken) ex.push(`taking ${own} ${o.taken}`);
      if (o.promo) ex.push(`promoting to a ${o.promo}`);
      if (ex.length) t += ', ' + ex.join(' and ');
      if (o.mated) return t + '. <b>Checkmate.</b>';
      if (o.check) t += ', with check';
      t += '.';
      if (o.fork) t += ` The ${o.fork.piece} now attacks ${own} ${andEn(o.fork.targets)} at once. <b>That's a fork</b>: only one can be saved.`;
      else if (o.threat) t += ` It goes after ${own} ${o.threat}.`;
      return o.why ? t + ' ' + o.why : t;
    },
    why: {
      mate: n => `<b>This allows a forced checkmate in ${n}.</b>`,
      cheaper: (sq, p) => `But ${sq} is attacked by a cheaper piece, so your ${p} is not safe there.`,
      free: (sq, p) => `But nothing defends ${sq}, so your ${p} can simply be taken.`,
      defender: (d, p, sq, hanging) => `But your ${d} was guarding your ${p} on ${sq}. Moving it away leaves the ${p} ${hanging ? 'hanging' : 'under-protected'}.`,
      loose: (p, sq) => `But it leaves your ${p} on ${sq} unprotected.`,
      byCheaper: (p, sq, by) => `But your ${p} on ${sq} can be won by a cheaper ${by}.`,
    },
    introBad: san => `Here is the position before your move. Watch what <b>${san}</b> allows.`,
    introGood: b => `Back to the same position. Let's try <b>${b}</b> instead.`,
    mat: dm => dm === 0 ? 'material stays level' : dm > 0 ? `you come out ${pl(dm, 'point')} of material ahead` : `you end up ${pl(-dm, 'point')} of material down`,
    sumBad: (mated, dm, a, b) => (mated ? '<b>Result: checkmate.</b> ' : `<b>Result:</b> ${T.en.mat(dm)}. `) + `The position went from <b>${a}</b> to <b>${b}</b> for you.`,
    sumGood: (mated, dm, best, a, b) => (mated ? '<b>Result: you deliver checkmate.</b> ' : `<b>Result:</b> ${T.en.mat(dm)}. `) + `With ${best} you keep <b>${a}</b> instead of <b>${b}</b>.`,
    banBad: san => `Simulation: what ${san} allows`,
    banGood: 'Simulation: the better move',
    hints: {
      mate: 'There is a checkmate here. Look at every check.',
      danger: p => `Your ${p} is in danger.`,
      loose: p => `Their ${p} is not well protected.`,
      win: 'You can win material here.',
      check: 'A check is strong here.',
      fork: 'One piece can attack two things at once.',
      castle: 'Get your king to safety.',
      promote: 'A pawn can become a queen.',
      passed: 'Push your passed pawn.',
      center: 'Claim the center with a pawn.',
      develop: p => `Bring a ${p} into the game.`,
      rook: 'Put a rook on a more open file.',
      queen: 'Your queen has a better square.',
      king: 'Your king wants a better square.',
      improve: p => `Find a better square for a ${p}.`,
      piece: 'This is the piece to move.',
      move: 'Best move:',
    },
  },
  ko: {
    title: '체스 코치',
    sub: '엔진과 대국하세요. 실수하면 그 수가 무엇을 허용하는지, 그리고 더 좋은 수를 보여 드립니다.',
    white: '백', black: '흑',
    lv0: '입문', lv1: '캐주얼', lv2: '클럽', lv3: '강함',
    newGame: '새 게임', hint: '힌트', hint2: '힌트 더 보기', hint3: '정답 보기', undo: '무르기',
    tabBad: '이렇게 됩니다', better: s => `더 좋은 수: ${s}`, replay: '다시 보기', play: '재생', pause: '일시정지',
    retry: '무르고 다시 두기', cont: '계속 두기', back: '게임으로 돌아가기',
    tip: '평가가 붙은 내 수를 누르면 다시 볼 수 있어요.',
    seeBoard: '보드 보기',
    confirmBody: '진행 중인 게임은 사라져요.', confirmNo: '계속 두기',
    playAs: '내 색', random: '랜덤', strength: '엔진 강도', start: '시작',
    meta: (c, l) => `나: <b>${c}</b> · ${l}`,
    source: 'GitHub에서 소스 보기', license: '무료 오픈소스 (GPL-3.0). 엔진: Stockfish.',
    win: '승리!', lose: '패배', drawn: '무승부',
    end: { mate: '체크메이트', stalemate: '스테일메이트', repetition: '3회 동형 반복', material: '메이트할 기물 부족', fifty: '50수 규칙' },
    promoteTo: '승격할 기물',
    st: {
      loading: '엔진 불러오는 중…', lost: '체크메이트. 엔진이 이겼습니다.', won: '체크메이트. 당신이 이겼습니다!', draw: '무승부입니다.',
      paused: '게임이 멈췄어요. 리플레이를 본 뒤 다시 두거나 계속 두세요.',
      yourMove: '당신 차례입니다.', inCheck: '당신 차례입니다. 체크 상태예요.', thinking: '엔진이 생각 중…',
      checking: '수를 분석하는 중…', hinting: '힌트를 찾는 중…', err: m => '체스 엔진을 시작하지 못했습니다: ' + m,
    },
    rate: { best: '최선의 수', good: '좋은 수', inacc: '부정확한 수', mistake: '실수', blunder: '블런더' },
    tally: (n, label) => `${label} ${n}`,
    cTitle: (label, san) => `${label}: ${san}`,
    cSub: (a, b) => `평가치: ${a} → ${b}`,
    mate: (good, n) => good ? `${n}수 안에 메이트 가능` : `${n}수 안에 메이트 당함`,
    pn: { p: '폰', n: '나이트', b: '비숍', r: '룩', q: '퀸', k: '킹' },
    line(o) {
      const own = o.mine ? '상대' : '내';
      let t = `<b>${o.mine ? '내 수' : '상대 수'}: ${o.san}</b>.`;
      if (o.taken) t += ` ${own} ${j(o.taken, '을', '를')} 잡습니다.`;
      if (o.promo) t += ` 폰이 ${o.promo}${o.promo === '룩' ? '으로' : '로'} 승격합니다.`;
      if (o.mated) return t + ' <b>체크메이트.</b>';
      if (o.check) t += ' 체크!';
      if (o.fork) t += ` 이 ${j(o.fork.piece, '이', '가')} ${own} ${j(andKo(o.fork.targets), '을', '를')} 동시에 공격합니다. <b>포크예요</b>: 하나만 살릴 수 있어요.`;
      else if (o.threat) t += ` ${own} ${j(o.threat, '을', '를')} 노립니다.`;
      return o.why ? t + ' ' + o.why : t;
    },
    why: {
      mate: n => `<b>${n}수 만에 강제 체크메이트를 허용합니다.</b>`,
      cheaper: (sq, p) => `하지만 ${sq} 칸은 더 싼 기물이 공격하고 있어서 ${j(p, '이', '가')} 안전하지 않아요.`,
      free: (sq, p) => `하지만 ${sq} 칸을 지키는 기물이 없어서 ${j(p, '을', '를')} 그냥 잃게 됩니다.`,
      defender: (d, p, sq, hanging) => `하지만 ${j(d, '이', '가')} ${sq}의 ${j(p, '을', '를')} 지키고 있었어요. 자리를 떠나면서 ${j(p, '이', '가')} ${hanging ? '무방비 상태가 됩니다' : '충분히 보호받지 못합니다'}.`,
      loose: (p, sq) => `하지만 ${sq}의 ${j(p, '이', '가')} 무방비 상태가 됩니다.`,
      byCheaper: (p, sq, by) => `하지만 ${sq}의 ${j(p, '을', '를')} 더 싼 ${j(by, '이', '가')} 잡을 수 있어요.`,
    },
    introBad: san => `내 수 직전의 포지션입니다. <b>${san}</b> 이후에 어떻게 되는지 보세요.`,
    introGood: b => `같은 포지션으로 돌아갑니다. 이번엔 <b>${b}</b> 수를 둬 볼게요.`,
    mat: dm => dm === 0 ? '기물 득실은 없습니다' : dm > 0 ? `기물 ${dm}점 이득입니다` : `기물 ${-dm}점 손해입니다`,
    sumBad: (mated, dm, a, b) => (mated ? '<b>결과: 체크메이트.</b> ' : `<b>결과:</b> ${T.ko.mat(dm)}. `) + `평가치 <b>${a}</b> → <b>${b}</b>.`,
    sumGood: (mated, dm, best, a, b) => (mated ? '<b>결과: 내가 체크메이트합니다.</b> ' : `<b>결과:</b> ${T.ko.mat(dm)}. `) + `${best} 수라면 평가치 <b>${a}</b> 유지 (내가 둔 수: <b>${b}</b>).`,
    banBad: san => `시뮬레이션: ${san} 이후`,
    banGood: '시뮬레이션: 더 좋은 수',
    hints: {
      mate: '체크메이트가 있어요. 체크를 모두 살펴보세요.',
      danger: p => `내 ${j(p, '이', '가')} 위험해요.`,
      loose: p => `상대 ${j(p, '이', '가')} 제대로 보호받지 못하고 있어요.`,
      win: '기물을 얻을 수 있는 기회예요.',
      check: '여기선 체크가 강력해요.',
      fork: '한 기물로 두 곳을 동시에 공격할 수 있어요.',
      castle: '킹을 안전한 곳으로 옮기세요.',
      promote: '폰이 퀸이 될 수 있어요.',
      passed: '통과한 폰을 밀어 보세요.',
      center: '폰으로 중앙을 차지하세요.',
      develop: p => `${j(p, '을', '를')} 전개하세요.`,
      rook: '룩을 더 열린 파일로 옮기세요.',
      queen: '퀸에게 더 좋은 자리가 있어요.',
      king: '킹에게 더 좋은 자리가 있어요.',
      improve: p => `${p}에게 더 좋은 자리를 찾아 주세요.`,
      piece: '이 기물을 움직이세요.',
      move: '최선의 수:',
    },
  },
};
