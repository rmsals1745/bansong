const $ = (q, r = document) => r.querySelector(q), NS = 'http://www.w3.org/2000/svg', S = D.s, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; };
const sv = (t, a, x) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (x) e.textContent = x; return e; };
const last = (w) => { const c = w.charCodeAt(w.length - 1); return c >= 44032 && c <= 55203 ? (c - 44032) % 28 : 0; };
const je = (w, a, b) => w + (last(w) && !(b === '로' && last(w) === 8) ? a : b), by = (id) => S.find((s) => s.id === id), page = (id) => R + 's/' + id + '/' + IDX;
const WORD = { back: '안 열림', some: '가끔 열림', ok: '열림', unknown: '모름', wait: '확인 중' };   // 엽서 소인만 반송·주의·도착이라고 찍는다
const today = () => new Date().toLocaleDateString('sv'), day = (d) => +d.slice(5, 7) + '월 ' + +d.slice(8, 10) + '일';
const say = (a, b) => $('#to').replaceChildren(a, ...(b ? [el('small', b)] : []));

/* 메시지에서 링크 찾기. 주소가 가장 길게 맞는 서비스를 고른다(구글 폼은 구글 문서보다 먼저) */
const SHORT = ['naver.me', 'bit.ly', 'me2.do', 'han.gl', 'url.kr', 'tinyurl.com', 'goo.gl', 'kko.to', 'vo.la', 't.co', 'buly.kr'];
function match(host, path) {
  let best = null, len = 0;
  for (const s of S) for (const l of s.h) { const [h, ...p] = l.split('/'), want = '/' + p.join('/'); if ((host === h || host.endsWith('.' + h)) && path.startsWith(want) && l.length > len) { best = s; len = l.length; } }
  return best;
}
function links(text) {
  const out = [], re = /(https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?::\d+)?((?:\/|\?)[^\s<>"'가-힣]*)?/gi; let m;
  while ((m = re.exec(text))) {
    if (text[m.index - 1] === '@') continue;
    const host = m[2].toLowerCase(), s = match(host, m[3] || '/');
    if (!m[1] && !(m[3] && m[3].length > 1) && !s && !host.startsWith('www.')) continue;
    out.push({ u: m[0].replace(/[).,!?;:\]}]+$/, ''), host, s, kind: s ? 'known' : SHORT.includes(host) ? 'short' : 'live' });
  }
  return out;
}

/* 목록에 없는 주소는 그 자리에서 중국 통신사 인터넷으로 열어 본다. 도메인만 보내고 뒤쪽 주소는 보내지 않는다 */
const API = 'https://api.globalping.io/v1/measurements', wait = (t) => new Promise((k) => setTimeout(k, t));
const place = (p) => { const m = (a) => Math.log(Math.tan(Math.PI / 4 + a * Math.PI / 360)), c = 390 / (28.5 * Math.PI / 180); return { x: Math.max(8, (p.longitude - 103) * Math.PI / 180 * c), y: Math.max(14, Math.min(345, (m(42.5) - m(p.latitude)) * c)) }; };
let pace = 600;   // 답이 왔는지 묻는 사이(밀리초)
async function look(host, tell) {   // tell: 도시마다 답이 오는 대로 알려 준다
  let r;
  try {
    r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'http', target: host, inProgressUpdates: true, locations: [{ country: 'CN', limit: 4, tags: ['eyeball-network'] }, { country: 'KR', limit: 1, tags: ['eyeball-network'] }], measurementOptions: { protocol: 'HTTPS', request: { method: 'HEAD', path: '/' } } }) });
  } catch { throw new Error('재는 곳에 닿지 못했어요. 인터넷을 확인하고 다시 눌러 주세요'); }
  if (r.status === 429) throw new Error(`한 시간에 열어 볼 수 있는 만큼 다 썼어요. ${Math.ceil((+r.headers.get('X-RateLimit-Reset') || 3600) / 60)}분 뒤에 다시 해 주세요`);
  if (!r.ok) throw new Error('밖에서 열 수 없는 주소라 재지 못했어요');
  const { id } = await r.json();
  for (let i = 0; i < 50; i++) {
    await wait(pace);
    let d; try { d = await (await fetch(API + '/' + id)).json(); } catch { continue; }
    if (tell) tell(d.results.filter((x) => x.probe.country === 'CN').map((x) => ({ c: D.city[x.probe.city] || x.probe.city, ...place(x.probe), done: x.result.status !== 'in-progress', ok: !!x.result.statusCode && ![403, 451].includes(x.result.statusCode) })));
    if (d.status === 'in-progress') continue;
    const P = d.results.map((x) => ({ kr: x.probe.country === 'KR', c: D.city[x.probe.city] || x.probe.city, ...place(x.probe), code: x.result.statusCode, ok: !!x.result.statusCode && ![403, 451].includes(x.result.statusCode) })), p = P.filter((x) => !x.kr), n = p.filter((x) => x.ok).length;
    const cut = P.some((x) => x.kr && x.code) && !p.some((x) => x.code), v = p.length < 3 || !(cut || P.some((x) => x.kr && x.ok)) ? 'unknown' : n / p.length >= .85 ? 'ok' : n / p.length <= .25 ? 'back' : 'some', out = { v, p };
    return out;
  }
  throw new Error('30초를 기다렸는데 답이 없어요. 다시 눌러 주세요');
}

/* 편지 날리기 */
let raf; const [sx, sy] = [328.4, 89.4];
/* 서울에서 같은 쪽에 있는 도시는 휘는 만큼을 달리해 줄을 부챗살처럼 벌린다 */
function bend(P) {
  const A = [...new Map(P.map((p) => [p.c, Math.atan2(p.y - sy, sx - p.x)]))].sort((a, b) => a[1] - b[1]), B = {}; let n = 0;
  A.forEach(([c, a], i) => { n = i && a - A[i - 1][1] < .22 ? n + 1 : 0; B[c] = .36 - Math.min(n, 2) * .2; }); for (const p of P) p.b = B[p.c];
}
const ctl = (p) => [(sx + p.x) / 2 + (sy - p.y) * p.b, (sy + p.y) / 2 + (p.x - sx) * p.b], at = (p, t) => { const c = ctl(p), u = 1 - t; return [u * u * sx + 2 * u * t * c[0] + t * t * p.x, u * u * sy + 2 * u * t * c[1] + t * t * p.y]; };
function letter(id) {
  const g = sv('g', {}), s = by(id); g.append(sv('rect', { x: -19, y: -13, width: 38, height: 26, rx: 2, fill: '#ffffff', stroke: '#15323a', 'stroke-width': 1.6 }), sv('path', { d: 'M-19 -12L0 3L19 -12', fill: 'none', stroke: '#15323a', 'stroke-width': 1.6 }));
  if (id && s && !s.ic) g.append(sv('text', { class: 'ini', x: 0, y: 6, 'text-anchor': 'middle' }, s.n[0]));
  if (s && s.ic) g.append(sv('image', { href: R + 'logos/' + id + '.webp', x: -8, y: -9, width: 16, height: 16 })); return g;
}
function fly(F, end) {   // F = [{id, p:{c,x,y,ok}}]
  cancelAnimationFrame(raf); bend(F.map((f) => f.p));
  $('#ways').replaceChildren(...F.map(({ p }) => { const c = ctl(p); return sv('path', { class: 'way', d: `M${sx} ${sy}Q${c[0]} ${c[1]} ${p.x} ${p.y}` }); }));
  const put = [], pins = F.map(({ p }) => { const k = [sv('circle', { class: 'pin', cx: p.x, cy: p.y, r: 6 })]; if (put.some((q) => q.c === p.c)) return k; const near = put.find((q) => Math.abs(q.y - p.y) < 20 && Math.abs(q.x - p.x) < 70); put.push(p); if (near) { near.t.textContent += '·' + p.c; p.t = near.t; return k; }   // 바짝 붙은 도시는 이름표를 하나로 묶는다
    const left = p.x > 60 + p.c.length * 7; p.t = sv('text', { x: p.x + (left ? -10 : 10), y: p.y + 5, 'text-anchor': left ? 'end' : 'start' }, p.c); k.push(p.t); return k; });
  $('#pins').replaceChildren(sv('circle', { class: 'pin', cx: sx, cy: sy, r: 6 }), sv('text', { x: sx + 10, y: sy + 22 }, '서울'), ...pins.flat());
  const box = [];   // 여러 날 잰 도시가 많으면 이름이 겹친다. 겹치는 이름은 숨기고 점만 둔다. 도시마다 결과는 아래 「통신사와 횟수 보기」에 있다
  for (const t of $('#pins').querySelectorAll('text:not(.ini)')) { const b = t.getBBox(); if (box.some((q) => b.x < q.x + q.width && q.x < b.x + b.width && b.y < q.y + q.height - 6 && q.y < b.y + b.height - 6)) t.setAttribute('visibility', 'hidden'); else box.push(b); }
  const tone = (p) => p.mix ? 'a' : p.ok ? 'g' : 'r';
  let nb = 0; const back = F.map((f) => f.p.ok ? 0 : nb++);
  const L = F.map((f) => letter(f.id)); $('#let').replaceChildren(...L); const t0 = performance.now(), T = still ? 1 : 1400;
  const step = (now) => {
    let run = false;
    F.forEach(({ p }, i) => {
      const a = Math.max(0, (now - t0 - (still ? 0 : i * Math.min(180, 700 / F.length))) / T), t = a < 1 ? a : p.ok ? 1 : Math.max(0, 2 - a), e = t * t * (3 - 2 * t), [x, y] = at(p, e), home = !p.ok && a >= 2, in_ = p.ok && a >= 1;
      L[i].setAttribute('transform', `translate(${home ? sx + 14 - back[i] * 3 : x + (in_ ? 17 : 0)} ${home ? sy - 38 - back[i] * 3 : y}) rotate(${home ? (back[i] % 2 ? -4 : 4) : in_ ? 0 : Math.sin(a * 9) * 7}) scale(1)`); L[i].setAttribute('opacity', in_ ? 0 : 1);   // 도착한 편지는 점의 색으로 남는다
      if (a >= 1) pins[i][0].setAttribute('class', 'pin ' + (p.mix ? 'a' : p.ok ? 'g' : 'r')); if (a < (p.ok ? 1 : 2)) run = true;
    });
    if (run) { raf = requestAnimationFrame(step); return; }
    F.forEach(({ p }, i) => $('#ways').children[i].setAttribute('class', 'way ' + tone(p)));
    end && end();
  };
  raf = requestAnimationFrame(step);
}
/* 링크 하나를 잰 번수만큼 보낸다. 같은 도시는 이름표 하나로 묶는다. 결과는 줄 색이 말하니 도시 이름만 적고, 한 도시에서 갈렸을 때만 횟수를 붙인다. 서비스 화면은 아래 「통신사와 횟수 보기」에 횟수가 있다 */
function route({ id, p }) {
  const C = {}; for (const x of p) (C[x.c] ||= []).push(x);
  return Object.values(C).flatMap((g) => { const n = opens(g), name = D.page.k !== 's' && n && n < g.length ? `${g[0].c} ${g.length}번 중 ${n}번 열림` : g[0].c; return g.map((x) => ({ id, p: { ...x, x: g[0].x, y: g[0].y, c: name, mix: n > 0 && n < g.length } })); });
}
const post = (it) => fly(route(it));

/* 첫 화면 */
let text = '', items = [], turn = 0, cutOne = false;
const icon = (it) => { const w = el('span', null, 'stamp'), s = it.s; if (s && s.ic) { const i = el('img'); i.src = R + 'logos/' + s.id + '.webp'; i.alt = ''; i.width = i.height = 34; w.append(i); } else w.append(el('i', (s ? s.n : it.host)[0].toUpperCase())); w.setAttribute('aria-hidden', 'true'); return w; };
const nm = (it) => it.s ? it.s.n : it.host, bad = (it) => it.v === 'back' || it.v === 'some', opens = (p) => p.filter((x) => x.ok).length;
const told = () => items.some(bad) && !items.some((x) => x.now || x.tried || x.kind === 'live') ? items.find(bad).s.d : '';   // 기록만 보여 줄 때 상태 글이 말하는 날짜. 같은 날짜는 줄에서 뺀다
const when = (it) => { const C = [...new Set(it.p.map((x) => x.c))], d = it.kind === 'live' || it.now ? '방금' : it.s.d; return `${d === told() ? '' : d + ', '}${C[0]}${C.length > 1 ? ` 등 ${C.length}곳` : ''}`; };
function why(it, calm) {   // calm: 모두 열릴 때. 결과는 도착 소인이 말하니 언제 어디서 쟀는지만 적는다
  if (it.err) return it.err;
  if (it.v === 'wait') return '지금 중국 네 곳에서 열어 보고 있어요';
  if (it.kind === 'short') return '짧은 주소라 어디로 가는지 몰라요. 열어서 나온 긴 주소를 넣어 주세요';
  if (it.v === 'unknown') return '한국에서도 안 열려서 판단하지 못했어요';
  const o = opens(it.p), n = it.p.length;
  if (o && o < n) return `중국에서 ${n}번 중 ${o}번 열림\n${when(it)}`;
  return `${when(it)}에서 ${calm ? '열어 봄' : o ? `${n}번 모두 열림` : `${n}번 열어 봄`}`;   // 안 열렸다는 말은 소인과 빨간 줄이 한다
}
/* 대신 쓸 서비스에 똑같은 값은 목록 위에 한 번만 적는다 → [위에 적을 글, 줄마다 남길 글]. t = [AI 답 수, 열어 본 수, 덧붙일 말]. build.py 의 together 와 같다 */
function together(A) {
  let [r, c] = [0, 1].map((k) => A.length > 1 && A[0].t[k] && A.every((a) => a.t[k] === A[0].t[k])); r = r && A.every((a) => a.q === A[0].q); const all = A.length === 2 ? '둘 다 ' : '셋 다 ', here = A.length === 2 ? '아래 두 곳은 ' : '아래 세 곳은 ';
  return [c ? here + A[0].t[1] + ' 열렸어요. ' : '', A.map(({ t, q }) => [!r && q === A[0].q && t[0] && t[0] + '이 추천', !c && t[1] && t[1] + ' 열림', t[2]].filter(Boolean).join('\n')), r ? all + A[0].t[0] + '에 나왔어요. ' : ''];
}
/* 메시지 칸의 지금 글을 기준으로 맞춘다. 글에서 지운 링크는 목록에서도 빠진다. 새로 적은 링크가 있으면 false */
function sync() {
  text = $('textarea').value; const left = links(text).map((x) => x.u);
  items = items.filter((x) => { const i = left.indexOf(x.u); if (i >= 0) left.splice(i, 1); return i >= 0; });
  return !left.length;
}
/* 손으로 고치는 동안: 이미 확인한 링크만 남았으면 결과를 그대로 쓰고, 새 링크가 있으면 다시 확인하라고 한다 */
function typed() {
  const n = items.length, was = cutOne; ++turn; cutOne = false; items = items.filter((x) => x.v !== 'wait'); const same = sync();
  if (items.length !== n || was) draw(); if (!text.trim() || !links(text).length) { stop(); return; }
  closing(); if (!same) { main_(true); say('아직 안 열어 본 링크가 있어요'); }
}
/* 링크를 메시지에서 뺀다. write 면 뺀 자리에 커서를 두고 바로 적게 한다 */
function cutLink(it, write) {
  const T = $('textarea'); sync(); if (!items.includes(it)) { draw(); return; } const at = text.indexOf(it.u); text = text.replace(it.u, '').replace(/[ \t]+\n/g, '\n'); items = items.filter((x) => x !== it); T.value = text; cutOne = !write; draw();
  if (items.length) closing(); else idle();
  if (!write && items.length) { if (!items.some(bad)) $('#st').scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' }); return; }
  edit(true); main_(true); T.focus({ preventScroll: true }); T.setSelectionRange(at, at); $('form').scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  if (write) say('여기에 글로 적어 주세요', D.how[it.s && it.s.g] || '링크에 있던 내용을 적으면 돼요'); else say('링크를 모두 뺐어요', '앞뒤 말이 어색하면 고쳐 주세요');
}
/* 막힌 링크를 바꾸는 판. 다시 올리기 어려운 것(영상, 지도, 대신할 곳이 없는 것)은 글로 적는 길을 앞에 두고 새 링크는 접어 둔다 */
function fixer(it) {
  const d = el('div', null, 'how'), alts = it.s && D.alt[it.s.g] ? D.alt[it.s.g].filter((a) => a.id !== it.s.id).slice(0, 2) : [], first = !alts.length || D.first.includes(it.s.g);
  const write = el('button', '링크 빼고 글로 적기', 'b2'); write.type = 'button'; write.onclick = () => cutLink(it, true);
  const tip = [el('p', '링크 없이 보내는 법', 'tt'), el('p', (it.s && D.how[it.s.g]) || '내용을 메시지에 붙이거나 화면을 캡처해 보내세요.', 'tip'), write];
  const box = first ? el('details', null, 'fold') : d; if (first) { box.append(el('summary', '새 링크로 바꾸기')); d.append(...tip, box); }
  let src = '';
  if (alts.length) {
    const ul = el('ul'), [top, rest, both] = together(alts);
    box.append(el('p', it.s.g === '영상' ? '내가 찍은 영상이면 새 링크로' : '새 링크로 바꾸기', 'tt'), el('p', top + '하나를 열어 다시 올리고, 받은 공유 링크를 아래에 붙여넣으세요.', 'tip'), ul);
    for (const [i, alt] of alts.entries()) { const li = el('li'), a = el('a', null, 'go2'), n = el('span', by(alt.id).n); if (rest[i]) n.append(el('small', rest[i])); a.href = 'https://' + alt.open; a.target = '_blank'; a.rel = 'noopener'; a.append(icon({ s: by(alt.id) }), n, el('b', '열기')); li.append(a); ul.append(li); }
    if (alts[0].q) { src = el('p', `AI에게 「${D.u[alts[0].q][1]}」라고 물은 답을 셌어요. ${both}출처: `, 'src2'); const s = src, g = el('a', 'GenRank.com의 이 질문'); g.href = D.u[alts[0].q][0]; s.append(g, ', ' + D.w); }
  }
  const cut = el('button', '이 링크 빼기', 'b3'); cut.type = 'button'; cut.onclick = () => cutLink(it);
  const id = 'f' + items.indexOf(it), lab = el('label', nm(it) + ' 대신 넣을 새 링크'), inp = el('input'), out = el('output'); lab.htmlFor = inp.id = id; inp.placeholder = '여기에 붙여넣으세요'; inp.inputMode = 'url'; inp.autocomplete = 'off';
  inp.oninput = async () => {
    const n = links(inp.value)[0]; if (!n) { out.textContent = inp.value.trim() ? '주소를 못 찾았어요' : ''; return; }
    if (n.kind === 'short' && n.host === 'naver.me' && alts.some((a) => a.id === 'mybox')) { n.s = by('mybox'); n.kind = 'known'; }
    await judge2(n, out); if (!inp.isConnected || links(inp.value)[0]?.u !== n.u) return;
    if (n.v !== 'ok') { out.textContent = n.err || (bad(n) ? `${nm(n)}도 중국에서 안 열리는 곳이 있어요. 다른 링크를 넣어 주세요` : why(n)); return; }
    sync(); if (!items.includes(it)) { typed(); return; } text = text.replace(it.u, n.u); $('textarea').value = text; edit(false); Object.assign(it, { s: n.s, err: '', ...n }); draw(); closing(); $('#st').scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
  };
  const ft = el('div', null, 'ft'); ft.append(cut); if (alts[0] && alts[0].q) { const l = el('a', 'AI 추천 답 보기', 'b3'); l.href = R + 'q/' + alts[0].q + '/' + IDX; ft.append(l); }
  if (src) box.append(src); box.append(lab, inp, out); if (!first) d.append(...tip); d.append(ft); return d;   // 출처는 고르는 목록 바로 아래에 둔다. 칸 밑에 두면 칸 설명처럼 읽힌다
}
async function judge(it) {
  if (it.kind === 'known' && !it.now) { it.v = it.s.v; it.p = it.s.p; }
  else if (it.kind === 'short' || it.kind === 'over') { it.v = 'unknown'; it.p = []; }
  else try { Object.assign(it, await look(it.host)); } catch (e) { it.v = 'unknown'; it.p = []; it.err = e.message; }
}
/* 바꿔 넣은 새 링크: 기록에서 열리던 곳이면 지금도 열리는지 그 자리에서 한 번 더 연다. 못 열어 보면 기록을 쓴다 */
async function judge2(n, out) {
  if (n.kind === 'known' && n.s.v !== 'ok') return judge(n);
  if (n.kind === 'known' || n.kind === 'live') out.textContent = '중국 네 곳에서 열어 보고 있어요';
  if (n.kind !== 'known') return judge(n);
  try { const r = await look(n.s.b); if (r.v !== 'unknown') { Object.assign(n, r, { now: true }); return; } } catch {} await judge(n);
}
/* 지금 중국에서 열어 보기: 링크마다 편지를 중국 네 곳으로 보내고, 도시마다 답이 오는 대로 도착과 반송을 적는다. 답이 없는 편지는 몇 초째인지 세다가 서울로 돌아온다 */
let raf2;
async function live() {
  const my = ++turn, L = [], box = $('#lv'), was = new Map(); done = true;
  for (const it of items) if (it.kind === 'known' || it.kind === 'live') { const t = it.s ? it.s.b : it.host, same = L.find((x) => x.t === t); if (same) same.its.push(it); else if (L.length < 8) L.push({ t, its: [it], P: [] }); }
  if (!L.length) { closing(); return; }
  for (const l of L) for (const it of l.its) { was.set(it, { v: it.v, p: it.p }); it.v = 'wait'; }
  $('#pa').hidden = true; box.hidden = false; edit(false); main_('fly'); paint(); say('지금 중국에서 열어 보는 중'); const t0 = performance.now(), sky = heaven(L, t0);
  const rows = () => $('#lr').replaceChildren(...L.map((l) => {   // 도시마다 찍힌 도장은 지도가 말한다. 여기는 링크마다 한 줄로 모은다
    const r = el('li'), P = l.P, n = P.filter((x) => x.done).length, o = P.filter((x) => x.ok).length, sec = Math.round((performance.now() - t0) / 1000), end = P.length && n === P.length;
    r.append(icon(l.its[0]), el('b', nm(l.its[0])), l.err ? el('span', '못 열어 봄', 'dim') : !end ? el('span', sec > 3 && P.length ? `${P.length - n}곳에서 ${sec}초째 답 없음` : '보내는 중', 'dim') : el('span', o === n ? `${n}번 모두 도착` : o ? `${n}번 중 ${o}번 도착` : `${n}번 모두 반송`, o === n ? 'ok' : o ? 'some' : 'back')); return r;
  }));
  rows(); box.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'end' }); const tick = setInterval(() => my === turn ? rows() : clearInterval(tick), 500);
  let miss = '';
  await Promise.all(L.map(async (l) => {
    try { const r = await look(l.t, (P) => { l.P = P; }); if (my !== turn) return; if (r.v === 'unknown' && was.get(l.its[0]).v !== 'wait') throw new Error('한국에서도 답이 없어 판단하지 못했어요'); for (const it of l.its) Object.assign(it, r, { now: true }); }
    catch (e) { if (my !== turn) return; l.err = miss = e.message; for (const it of l.its) { const w = was.get(it); Object.assign(it, w.v === 'wait' ? { v: 'unknown', p: [], err: e.message } : w, { tried: true }); } }
    paint(); rows();
  }));
  clearInterval(tick); if (my !== turn) return; await sky; if (my !== turn) return; rows(); draw(); closing();
  if (miss && items.some((x) => x.tried && x.kind === 'known')) say('지금은 다 열어 보지 못했어요', miss + '. 마지막으로 잰 기록을 보여 드려요');
}
/* 지도 위의 편지. 답이 올 때까지 도시 곁에 떠 있다가 로고를 가리지 않게 편지 위(북쪽 도시는 아래)에 도장이 찍힌다. 안 열린 편지는 서울로 돌아와 아래 지도처럼 바다에 서비스별로 모인다 */
function heaven(L, t0) {
  cancelAnimationFrame(raf2); const [W, N, B] = ['#lways', '#lpins', '#llet'].map((q) => $(q)), F = [], C = []; for (const x of [W, N, B]) x.replaceChildren(); B.after(N); let names = false; const home_ = [], k_ = L.length > 3 ? .8 : 1, cap = sv('text', { x: 382, y: 184, 'text-anchor': 'end', visibility: 'hidden' }, '돌아온 편지');
  N.append(sv('circle', { class: 'pin', cx: sx, cy: sy, r: 6 }), sv('text', { x: sx + 10, y: sy + 24 }, '서울'), cap);
  return new Promise((fin) => {
    const step = (now) => {
      L.forEach((l, i) => l.P.forEach((p, j) => {
        let f = F.find((q) => q.l === l && q.j === j);
        if (!f) { let c = C.find((q) => q.c === p.c); if (!c) { c = { c: p.c, x: p.x, y: p.y, S: [] }; C.push(c); bend(C); c.w = sv('path', { class: 'way', d: (() => { const k = ctl(c); return `M${sx} ${sy}Q${k[0]} ${k[1]} ${c.x} ${c.y}`; })() }); c.k = sv('circle', { class: 'pin', cx: c.x, cy: c.y, r: 6 }); W.append(c.w); N.append(c.k); names = true; }
          const g = letter(l.its[0].s ? l.its[0].s.id : null); if (!l.its[0].s) g.append(sv('text', { class: 'ini', x: 0, y: 6, 'text-anchor': 'middle' }, l.t[0].toUpperCase())); f = { l, j, c, g, at: now + (still ? 0 : F.length * 90), n: c.S.length }; c.S.push(f); F.push(f); B.append(g); }
        if (p.done && !f.end) { f.end = Math.max(now, f.at + (still ? 1 : 1300)); f.ok = p.ok; if (!p.ok) { if (!home_.includes(l)) home_.push(l); f.h = F.filter((q) => q.l === l && q !== f && q.h != null).length; } }
        if (f.end && !f.mark && now >= f.end) {   // 답이 온 도시에서 편지에 도장을 찍는다
          const m = sv('g', { class: 'hit', color: p.ok ? '#17703a' : '#c22f1f' }); f.mark = sv('g', { transform: `translate(0 ${f.c.y < 100 ? 30 : -30})` }); m.append(sv('circle', { r: 23, fill: '#fffdf4', stroke: 'currentColor', 'stroke-width': 2.6 }), sv('text', { class: 'pmt', x: 0, y: 7, 'text-anchor': 'middle' }, p.ok ? '도착' : '반송')); f.mark.append(m); f.g.append(f.mark); f.g.setAttribute('data-in', p.ok); f.g.querySelector('rect').setAttribute('stroke', p.ok ? '#17703a' : '#c22f1f'); f.g.querySelector('rect').setAttribute('stroke-width', 2.6); }
      }));
      if (names) { names = false; N.querySelectorAll('.nm').forEach((e) => e.remove()); const put = []; for (const c of C) { const n = put.find((q) => Math.abs(q.y - c.y) < 22 && Math.abs(q.x - c.x) < 80); if (n) { n.t.textContent += '·' + c.c; continue; } const left = c.x > 60 + c.c.length * 7; c.t = sv('text', { class: 'nm', x: c.x + (left ? -12 : 12), y: c.y + 6, 'text-anchor': left ? 'end' : 'start' }, c.c); N.append(c.t); put.push(c); } }
      let run = L.some((l) => !l.err && (!l.P.length || l.P.some((p) => !p.done)));
      for (const f of F) {
        const T = still ? 1 : 1300, a = Math.min(1, Math.max(0, (now - f.at) / T)), b = f.end && !f.ok ? Math.min(1, Math.max(0, (now - f.end - (still ? 0 : 800)) / T)) : 0, t = b ? 1 - b : a, e = t * t * (3 - 2 * t), [x, y] = at(f.c, e), home = b >= 1, hov = a >= 1 && !b, stay = f.c.S.filter((q) => !q.left), half = (stay.length - 1) * 22 * k_, want = Math.max(25 + half, Math.min(365 - half, f.c.x)) - f.c.x - half + stay.indexOf(f) * 44 * k_, gone = F.length > 12 && f.end && f.ok && now >= f.end + 900, dy = (f.c.y < 100 ? -26 : 26) + (f.end && now > f.end ? 0 : Math.sin(now / 260 + f.n) * 3);
        if (b) f.left = true; f.o = f.o == null || still ? want : f.o + (want - f.o) * .15;
        const n = home_.indexOf(f.l), d = f.end && !f.ok ? Math.min(1, Math.max(0, (now - f.end - (still ? 0 : 800) - T) / (still ? 1 : 350))) : 0, [hx, hy] = home ? [304 + n % 2 * 50 + f.h * 2, 212 + Math.floor(n / 2) * (home_.length > 4 ? 42 : 74) - f.h * 2] : [x, y];
        if (home && f.mark) { cap.removeAttribute('visibility'); if (f.h < f.l.top || home_.length > 4) f.mark.setAttribute('visibility', 'hidden'); else { f.l.top = f.h; f.mark.setAttribute('transform', 'translate(0 30)'); } }   // 서비스마다 맨 위 편지에만 반송 도장을 남긴다
        f.g.setAttribute('transform', `translate(${home ? x + (hx - x) * d : hov ? x + f.o : x} ${home ? y + (hy - y) * d : y - (hov ? dy : 0)}) rotate(${home || (f.end && now > f.end && !b) ? 0 : Math.sin(now / 180 + f.n) * 5}) scale(${home ? .92 : k_})`);
        f.g.setAttribute('opacity', gone ? 0 : 1); f.seen = f.end && now >= f.end; if (a < 1 || (f.end && (f.ok ? now < f.end + (still ? 1 : 950) : d < 1))) run = true;
      }
      for (const c of C) { const S = c.S.filter((f) => f.seen); if (!S.length || S.length < c.S.length) continue; const o = S.filter((f) => f.ok).length, v = o === S.length ? 'g' : !o ? 'r' : 'a'; c.k.setAttribute('class', 'pin ' + v); c.w.setAttribute('class', 'way ' + v); }
      if (run && performance.now() - t0 < 40000) raf2 = requestAnimationFrame(step); else fin();
    };
    raf2 = requestAnimationFrame(step); document.addEventListener('visibilitychange', () => document.hidden && fin(), { once: true });
  });
}
function closing() {
  done = true; $('#pa').classList.remove('fly'); main_(); paint();
  const b = items.filter(bad), w = items.filter((x) => x.v === 'wait'), u = items.filter((x) => x.v === 'unknown');
  if (w.length) say('처음 보는 주소를 열어 보는 중', w.map(nm).join(', ') + '. 10초쯤 걸려요');
  else if (told()) say(`${told()}에는 링크 ${b.length}개가 안 열렸어요`);   // 기록만 본 것이니 언제 잰 것인지 밝힌다
  else if (b.length) say(`바꿀 링크 ${b.length}개`);   // 안 열린다는 말은 빨간 줄이 한다
  else if (u.length) say('아직 모르는 링크가 있어요', u.map(nm).join(', '));
  else if (cutOne) say('앞뒤 말을 읽어 보세요', '뺀 링크를 가리키던 말이 남아 있을 수 있어요');
  else if (items.length === 1 && opens(items[0].p) < items[0].p.length) say(`${items[0].p.length}번 중 ${opens(items[0].p)}번 열렸어요`, '보낸 뒤 열리는지 물어보세요');
  else say((items.length > 1 ? '모두 ' : '') + `중국에서 열리는 ${items.some((x) => x.kind === 'live') ? '사이트' : '서비스'}예요`);   // 링크를 직접 열어 보지는 않으니 잰 것만 말한다
}
function draw() {
  const P = $('#pa'), b = items.filter(bad), w = items.some((x) => x.v === 'wait'), k = [];
  P.hidden = !items.length;   // 링크가 없을 때는 엽서와 상태 글이 이미 말한다
  if (!items.length) return;
  const ul = el('ul', null, 'rows'); let first = true;
  const same = (x, y) => x.s && x.s === y.s && x.v === y.v && !bad(x), url = (x) => x.u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 28) + '\n';
  const shown = items.filter((it, i) => !items.slice(0, i).some((x) => same(x, it)));   // 같은 서비스의 열리는 링크는 한 칸에 모은다
  const calm = items.every((x) => x.v === 'ok'), once = calm && shown.length > 1 && shown.every((x) => opens(x.p) === x.p.length && when(x) === when(shown[0])) ? when(shown[0]) : '';   // 잰 날짜와 곳이 모두 같으면 목록 아래에 한 번만 적는다
  const twin = items.some((x, i) => x.s && items.findIndex((y) => y.s === x.s) < i);   // 같은 서비스가 둘이면 모든 줄에 주소를 적어 가린다
  for (const it of shown) {
    const li = el('li'), r = el(bad(it) ? 'summary' : 'div', null, 'rw'), t = el('span', nm(it)), sub = ((twin ? (bad(it) ? [it] : items.filter((x) => x === it || same(x, it))).map(url).join('') : '') + (once || (bad(it) && it.now) ? '' : why(it, calm))).trim();   // 방금 잰 안 열리는 링크는 위 표가 결과를 말한다
    if (sub) t.append(el('small', sub)); r.append(icon(it), t); if (it.v === 'unknown' || it.v === 'wait') r.append(el('b', WORD[it.v], 'v ' + it.v));
    if (bad(it)) { const d = el('details'); d.open = first; first = false; it.d = d; d.name = 'fix'; d.append(r, fixer(it)); li.append(d); } else { li.append(r); if (it.kind === 'short') { const a = el('button', '긴 주소로 바꿔 적기', 'b3'); a.type = 'button'; a.onclick = () => $('#edit').click(); li.append(a); } if (it.err && it.kind !== 'over') { const a = el('button', '다시 보내 보기', 'b3'); a.type = 'button'; a.onclick = () => go(); li.append(a); } }
    ul.append(li);
  }
  if (b.length) k.push(el('h2', '이렇게 바꾸세요'));   // 바꾸는 카드에 제목을 둔다. 개수는 상태 글과 소인이 말하니 할 일만 적는다. 붙여넣기 단추 위에 두면 단추와 따로 논다
  k.push(ul); if (!w && items.some((x) => x.p.length)) k.push(el('p', (once ? '서비스 주소를 ' + once + '에서 열어 봤어요. ' : '') + '보낼 링크까지 열어 보지는 않았어요. 공유 설정이나 받는 사람 인터넷에 따라 다를 수 있어요.', 'dim'));
  if (cutOne) { const e = el('button', '앞뒤 말 고치기', 'b3'); e.type = 'button'; e.onclick = () => $('#edit').click(); k.push(e); }
  const acts = el('div', null, 'acts');   // 글 복사는 엽서 아래 큰 단추 하나뿐이다
  if (navigator.share && !b.length && !w) { const s = el('button', '바로 보내기', 'b2'); s.type = 'button'; s.onclick = () => navigator.share({ text }).catch(() => {}); acts.append(s); }
  if (!w) { const ask = el('button', '확인 질문 복사', 'b2'), line = '보낸 링크 열리나요? 안 열리면 말해 주세요. 다른 방법으로 다시 보낼게요.'; ask.type = 'button'; ask.onclick = async () => { try { await navigator.clipboard.writeText(line); ask.textContent = '복사했어요'; } catch { ask.textContent = line; } }; acts.append(ask); }
  const known = items.filter((x) => x.s); if (known.length && !w) { const s = el('button', '편지함에 넣기', 'b2'); s.type = 'button'; s.onclick = () => { keep(known.map((x) => x.s.id)); s.textContent = '넣었어요'; s.disabled = true; }; acts.append(s); }
  k.push(acts); P.replaceChildren(...k); paint();
}
/* 엽서에 메시지를 적는다. 링크는 서비스 이름으로 줄여 적고, 안 열리는 것에 빨간 줄을 긋는다. 누르면 바꾸는 판이 열린다 */
let done = false, sample = '';
const postmark = (it) => { const g = sv('svg', { class: 'pm ' + it.v, viewBox: '0 0 50 50', 'aria-hidden': 'true' }); g.append(sv('circle', { cx: 25, cy: 25, r: 23, 'stroke-width': 2.4 }), sv('circle', { cx: 25, cy: 25, r: 18.5, 'stroke-width': 1 }), sv('text', { x: 25, y: 30.5, 'text-anchor': 'middle' }, { back: '반송', some: '주의', ok: '도착' }[it.v])); return g; };
function paint() {
  const out = []; let rest = text;
  for (const it of items) {
    const i = rest.indexOf(it.u); if (i < 0) continue; out.push(rest.slice(0, i)); rest = rest.slice(i + it.u.length).replace(/^ (?=(에서|에|으로|로|이고|은|는|이|가|을|를|와|과)(\s|$))/, '');   // 주소 뒤에 띄운 조사는 이름에 붙여 적는다
    const a = el('button', nm(it) + ' 링크', 'ln ' + (done ? it.v : 'wait')); a.type = 'button'; if (done) a.setAttribute('aria-label', `${nm(it)} 링크, ${WORD[it.v]}`);
    a.onclick = () => { if (it.d) it.d.open = true; (it.d || $('#pa')).scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' }); }; out.push(a);
  }
  $('#msg').replaceChildren(...out, rest); $('#msg').className = text.length > 220 ? 'long' : '';
  $('#st').replaceChildren(...items.map((it, i) => { const w = el('div', null, 'sp'); w.append(icon(it)); if (done && it.v !== 'wait' && it.v !== 'unknown') { const m = postmark(it); m.style.animationDelay = i * .16 + 's'; w.append(m); } return w; }));
}
function edit(on) { $('#ex').textContent = text === sample ? '예시 메시지예요' : text.trim() ? '내가 넣은 글, 받는 곳 중국' : '받는 곳 중국'; $('textarea').hidden = !on; $('#msg').hidden = on; $('#edit').hidden = on; }
/* 가장 큰 단추는 지금 할 일 하나: 고치는 중이면 열어 보기, 바꿀 것이 있으면 바꿀 링크 보기, 다 열리거나 링크가 없으면 글 복사 */
function main_(typing) {
  const now = $('textarea').value, b = $('form .two').lastElementChild, p = $('#paste'), none = !now.trim(), away = typing === 'fly';
  const fresh = !items.some((x) => x.now || x.tried) && items.some((x) => x.kind === 'known' || x.kind === 'live'), act = none || away ? '' : !links(now).length ? 'copy' : !typing && items.length && !items.some((x) => x.v === 'wait') && fresh ? 'live' : typing || !items.length || items.some((x) => x.v === 'wait') ? '' : items.some(bad) ? 'fix' : items.every((x) => x.v === 'ok') ? 'copy' : '';
  b.textContent = { live: '지금 중국에서 열어 보기', fix: '바꿀 링크 보기', copy: '글 복사' }[act] || '지금 중국에서 열어 보기'; b.dataset.act = act; b.disabled = none || away; b.className = none || away ? 'b2' : 'b1'; p.className = none ? 'b1' : 'b2';
}
function stop() { done = false; $('#st').replaceChildren(); $('#pa').classList.remove('fly'); main_(true); if (text.trim()) say('링크가 없으니 그대로 보내도 돼요'); else $('#to').replaceChildren(); }   // 빈 엽서의 안내글과 「붙여넣기」 단추가 이미 말한다
function idle() { edit(true); stop(); }
async function go(now) {   // now: 넣은 글은 기록을 보지 않고 바로 중국에서 연다. 예시는 마지막 기록을 먼저 보여 준다
  const my = ++turn; $('#lv').hidden = true; cutOne = false; done = false; text = $('textarea').value; items = links(text);
  const far = [...new Set(items.filter((x) => x.kind === 'live').map((x) => x.host))].slice(8);   // 그 자리에서 재는 주소는 한 번에 여덟 곳까지. 넘은 것은 빼지 않고 안 쟀다고 말한다
  for (const it of items) if (it.kind === 'live' && far.includes(it.host)) { it.kind = 'over'; it.err = '처음 보는 주소는 한 번에 여덟 곳까지만 열어 봐요. 이 링크는 따로 넣어 주세요'; }
  if (!items.length) { draw(); idle(); return; }
  for (const it of items) if (it.kind === 'live') { it.v = 'wait'; it.p = []; } else await judge(it);
  if (now) { draw(); live(); return; }
  draw(); edit(false); main_('fly'); $('#pa').classList.add('fly'); say(`링크 ${items.length}개 확인 중`); const w = items.filter((x) => x.v === 'wait');
  await wait(still ? 0 : 1100); if (my !== turn) return; closing();
  if (w.length) { await Promise.all(w.map(judge)); if (my !== turn) return; draw(); closing(); }
}

/* 편지함: 어떤 서비스를 언제 보냈는지만 이 휴대폰에 남긴다. 메시지 글은 남기지 않는다 */
const BOX = 'bansong.box', load = () => { try { return JSON.parse(localStorage.getItem(BOX)) || []; } catch { return []; } }, save = (b) => { try { localStorage.setItem(BOX, JSON.stringify(b)); } catch { say('이 브라우저는 편지함을 저장하지 못해요'); } };
const changed = (r) => Object.keys(r.v).filter((id) => by(id) && by(id).v !== r.v[id]);
function keep(ids) { const v = {}; ids.forEach((id) => { v[id] = by(id).v; }); const key = Object.keys(v).sort().join(); save([{ at: today(), v }, ...load().filter((r) => Object.keys(r.v).sort().join() !== key)].slice(0, 12)); box(); }
const pks = (ids, was = {}) => { const d = el('div', null, 'pks'); d.append(...ids.map((id) => { const w = el('span', by(id).n + ' ', 'pk'); if (was[id] && was[id] !== by(id).v) { w.className = 'pk chg'; w.append(el('span', WORD[was[id]]), ' → '); } w.append(el('b', WORD[by(id).v], by(id).v)); return w; })); return d; };
function box() {
  const B = load(), ul = $('#bx'); if (!ul) return; $('#cal').hidden = !B.length;
  ul.replaceChildren(...(B.length ? B.map((r, i) => {
    const li = el('li'), x = el('button', '이 묶음 빼기', 'b3'); x.type = 'button'; x.setAttribute('aria-label', '편지함에서 빼기'); x.onclick = () => { const b = load(); b.splice(i, 1); save(b); box(); };
    li.append(pks(Object.keys(r.v).filter(by), r.v), el('p', day(r.at) + '에 넣음'));
    li.append(x); return li;
  }) : [el('li', '자주 보내는 링크를 넣어 두면, 다음에 왔을 때 바뀐 것을 알려 줘요.')]));
  const n = [...new Set(B.flatMap(changed))]; $('#news').hidden = !n.length; $('#lead').hidden = n.length > 0; $('#news').textContent = `편지함 결과 ${n.length}개가 바뀌었어요`;
}
function calendar() {
  const d = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10).replace(/-/g, ''), t = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//bansong//ko', 'BEGIN:VEVENT', 'UID:bansong-' + Date.now(), 'DTSTAMP:' + d + 'T000000Z', 'DTSTART:' + d + 'T000000Z', 'DURATION:PT10M', 'RRULE:FREQ=WEEKLY', 'SUMMARY:중국에 보내는 링크 다시 확인', 'URL:' + location.href.split(/[?#]/)[0], 'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:중국에 보내는 링크 다시 확인', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = el('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/calendar' })); a.download = '링크-다시-확인.ics'; a.click();
}


/* 첫 장면: 질문 하나에 AI 답이 권한 서비스가 우표로 붙고 소인이 찍힌다. 지도가 보이면 권한 횟수만큼 편지를 날리고, 안 열리는 서비스의 편지는 서울로 돌아와 쌓인다 */
let qi = 0, now_ = null;
const seen = typeof IntersectionObserver === 'function' ? new IntersectionObserver((E) => { if (E.at(-1).isIntersecting && now_) { const q = now_; now_ = null; flock(q); } }, { threshold: .2 }) : null;
function scene(q) {
  cancelAnimationFrame(raf); for (const k of ['#ways', '#pins', '#let']) $(k).replaceChildren();
  const sum = (f) => q.c.reduce((n, [id, m]) => n + (f(by(id)) ? m : 0), 0), sn = $('#sn');
  $('#sq').textContent = q.t; $('#sr').textContent = `AI가 권한 ${sum(() => 1)}번 중 ${sum((s) => s.v === 'back')}번은 중국에서 안 열리는 곳이에요`; $('a', sn).href = q.u;
  sn.firstChild.textContent = `AI 답 ${q.a}편에 나온 서비스를 셌어요.${q.o ? ` 중국에서 재 보지 않은 서비스 ${q.o}개는 빼고 셌어요.` : ''}`;
  $('#ss').replaceChildren(...q.c.map(([id], i) => {   // 누르면 그 서비스 링크가 든 메시지를 아래 엽서에 넣어, 바꾸는 데까지 이어 준다
    const s = by(id), b = el('button'), w = el('span', null, 'sp'), m = postmark({ v: s.v }); b.type = 'button'; b.setAttribute('aria-label', `${{ back: '반송', some: '주의', ok: '도착' }[s.v]} ${s.n}, ${WORD[s.v]}. 이 서비스 링크를 메시지에 넣어 보기`);
    m.style.animationDelay = .3 + i * .16 + 's'; w.append(icon({ s }), m); const n = el('span', s.n, 'ln ' + s.v); n.style.animationDelay = m.style.animationDelay; b.append(w, n);
    b.onclick = () => { if ($('textarea').value !== sample && $('textarea').value.trim()) { location.href = page(id); return; }   // 넣어 둔 글이 있으면 지우지 않고 그 서비스 화면으로 간다
      sample = $('textarea').value = `이거 받아 봐 https://${s.h[0]}`; go(); $('#f').scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); }; return b; }));
  const h = $('.sc .res'); h.style.animation = 'none'; h.offsetWidth; h.style.animation = still ? 'none' : `show .3s ${.4 + q.c.length * .16}s both`;   // 마지막 소인이 찍힌 뒤에 결과를 말한다
  now_ = q; if (seen) { seen.unobserve($('.sc .map')); seen.observe($('.sc .map')); } else flock(q);
}
/* 가까운 도시는 하나만 써서 점과 이름이 겹치지 않게 하고, 열린 도시와 안 열린 도시를 되도록 가른다. 돌아온 편지는 한국 아래 바다에 서비스별로 모은다 */
function flock(q) {
  const F = [], N = [], lead = (p) => p.x > 60 + p.c.length * 7, near = (p) => N.find((c) => c.c === p.c || Math.hypot(c.x - p.x, (c.y - p.y) * 2) <= 60 || (Math.abs(c.y - p.y) < 20 && Math.abs(c.x - p.x) < 110 && lead(c) !== lead(p)));   // lead: 이름이 점 왼쪽에 온다. 두 이름이 마주 보고 겹치는 도시는 하나만
  for (const [id, m] of q.c) {   // 잰 결과를 그대로 그린다. 도시는 자리만 보고 고르고, 열렸는지는 보지 않는다
    const all = by(id).p, P = all.filter((p) => { const c = near(p); if (!c) N.push({ ...p }); return !c || c.c === p.c; }), U = P.length ? P : all.slice(0, 1).map((p) => ({ ...p, x: near(p).x, y: near(p).y, c: near(p).c }));
    for (let k = 0; k < m; k++) F.push({ id, v: U[k % U.length].ok ? 'g' : 'r', p: U[k % U.length], o: (F.length * 7) % 25 });
  }
  for (const f of F) { f.k = F.filter((x) => x.id === f.id && x.v === 'r').indexOf(f); }
  for (const c of N) { const V = new Set(F.filter((f) => f.p.c === c.c).map((f) => f.v)); c.v = V.size > 1 ? 'a' : [...V][0]; }
  for (let n = N.length; n--;) if (!N[n].v) N.splice(n, 1);
  bend(F.map((f) => f.p)); F.sort((a, b) => a.o - b.o);   // 서비스가 섞여 날아가게
  const back = q.c.filter(([id]) => F.some((f) => f.id === id && f.v === 'r')), spot = (id, k) => { const n = back.findIndex(([x]) => x === id); return [304 + (n % 2) * 50 + k * 2, 212 + Math.floor(n / 2) * 42 - k * 2]; };
  $('#ways').replaceChildren(...F.map(({ p }) => { const c = ctl(p); return sv('path', { class: 'way', d: `M${sx} ${sy}Q${c[0]} ${c[1]} ${p.x} ${p.y}` }); }));
  const pins = N.map((p) => sv('circle', { class: 'pin', cx: p.x, cy: p.y, r: 6 })), cap = sv('text', { x: 382, y: 184, 'text-anchor': 'end', visibility: 'hidden' }, '돌아온 편지');
  $('#pins').replaceChildren(sv('circle', { class: 'pin', cx: sx, cy: sy, r: 5 }), ...pins); const names = [...N.map((p) => { const l = lead(p); return sv('text', { x: p.x + (l ? -11 : 11), y: p.y + 6, 'text-anchor': l ? 'end' : 'start' }, p.c); }), sv('text', { x: sx + 8, y: sy + 26 }, '서울'), cap];   // 이름은 날아가는 편지보다 위에 그려 늘 읽힌다
  const L = F.map((f) => letter(f.id)), t0 = performance.now(), T = still ? 1 : 1500; $('#let').replaceChildren(...F.map((f, i) => [f.k, L[i]]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), ...names);
  const step = (now) => {
    let run = false;
    F.forEach(({ id, p, v, k }, i) => {
      const r = v === 'r', a = Math.max(0, (now - t0 - (still ? 0 : i * 70)) / T), t = a < 1 ? a : r ? Math.max(0, 2 - a) : 1, [x, y] = at(p, t * t * (3 - 2 * t)), d = Math.min(1, Math.max(0, (a - 2) * 4)), [hx, hy] = r ? spot(id, k) : [x, y];
      L[i].setAttribute('transform', `translate(${x + (hx - x) * d} ${y + (hy - y) * d}) rotate(${(1 - d) * Math.sin(a * 9 + i) * 7}) scale(${.72 + d * .2})`); L[i].setAttribute('opacity', !r && a >= 1 ? 0 : 1);
      if (a >= 1) { const n = N.findIndex((c) => c.c === p.c); $('#ways').children[i].setAttribute('class', 'way ' + N[n].v);   // 줄은 겹쳐 그려지니 도시의 색과 같게 한다
        pins[n].setAttribute('class', 'pin ' + N[n].v); } if (a < (r ? 2.25 : 1)) run = true;
    });
    if (run) raf = requestAnimationFrame(step); else if (back.length) cap.removeAttribute('visibility');
  };
  raf = requestAnimationFrame(step);
}
if (D.page.k === 'home') {
  const T = $('textarea'), q = new URLSearchParams(location.search), given = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join('\n');
  sample = T.value;
  if (given) { T.value = given.slice(0, 4000); history.replaceState(null, '', location.pathname); }   // 다른 앱의 「공유」에서 넘어온 글
  T.onfocus = () => { if (T.value === sample) T.select(); };
  T.oninput = typed;
  $('#edit').onclick = () => { edit(true); main_(true); T.focus(); };
  $('form .two').lastElementChild.onclick = async (e) => { const b = e.currentTarget, a = b.dataset.act; if (!a) return; e.preventDefault(); if (a === 'live') live(); else if (a === 'fix') $('#pa').scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); else try { await navigator.clipboard.writeText(T.value); b.textContent = '복사했어요'; } catch { edit(true); T.select(); say('글을 골라 뒀어요', '길게 눌러 복사해 주세요'); } };
  $('form').onsubmit = (e) => { e.preventDefault(); go(true); };
  $('#paste').onclick = async () => { try { T.value = await navigator.clipboard.readText(); go(true); } catch { edit(true); main_(true); T.focus(); T.select(); say('붙여넣기를 직접 해 주세요', '브라우저가 복사한 글을 읽지 못하게 했어요'); } };
  $('#cal').onclick = calendar; box(); go(!!given);
  scene(D.qs[0]); $('#nq').onclick = () => { qi = (qi + 1) % D.qs.length; scene(D.qs[qi]); };
} else {
  const s = by(D.page.ids[0]); if (s && s.p.length) post(s);
}
