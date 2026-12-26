// Draws the README artwork from live typing stats, once for light mode and once for dark:
//   intro       types itself at my Monkeytype 60s speed, with typos to match my accuracy
//   monkeytype  best speeds on keycaps
//   typeracer   a lemon slice, one segment per race, filled up to my best race
// No dependencies, needs Node 18+. Usage: node scripts/banner.mjs <out-dir>
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const MONKEYTYPE_USER = 'lemonilemon';
const TYPERACER_USER = 'lemonilemon';
const INTRO = ["Hi there 🍉 I'm Jasper, a CS & Finance student at", 'National Taiwan University.'];
const OUT = process.argv[2] ?? 'dist';

// Paper and ink from lemonilemon.csie.org, plus one lemon yellow.
const THEMES = {
  light: { ink: '#17181a', muted: '#6b6b66', line: '#c9c6bd', faint: '#c3c0b7', key: '#fbfaf7', lemon: '#f5d033', pith: '#fdf3bf', typo: '#c8372d' },
  dark: { ink: '#e8e6df', muted: '#9a9a93', line: '#454b55', faint: '#4d535d', key: '#171a20', lemon: '#f2cc2f', pith: '#3a3415', typo: '#ff7b72' },
};

// Outlines of IBM Plex Mono Medium (SIL OFL 1.1), 1000 units per em. Drawing them
// as paths keeps the look the same everywhere: the headers GitHub serves these
// images with can block embedded fonts.
const GLYPHS = JSON.parse(await readFile(new URL('./font/ibm-plex-mono-500.json', import.meta.url), 'utf8'));
const ADVANCE = 0.6; // width of one character, in em

const int = (n) => Math.round(n).toLocaleString('en-US');
const px = (n) => Number(n.toFixed(2));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const glyphId = (char) => `g${char.charCodeAt(0)}`;

// One line of text. x is the left edge, middle or right edge, depending on the anchor.
function text(x, y, size, fill, content, { anchor = 'start', spacing = 0, attrs = '' } = {}) {
  const scale = size / 1000;
  const advance = ADVANCE * 1000 + spacing / scale;
  const width = (content.length * advance - spacing / scale) * scale;
  const start = x - { start: 0, middle: width / 2, end: width }[anchor];
  const uses = Array.from(content, (char, i) =>
    char === ' ' ? '' : `<use href="#${glyphId(char)}"${i ? ` x="${px(i * advance)}"` : ''}/>`);
  return `<g transform="translate(${px(start)} ${px(y)}) scale(${scale})" fill="${fill}"${attrs && ` ${attrs}`}>${uses.join('')}</g>`;
}

function svg(width, height, alt, css, body) {
  const used = Object.keys(GLYPHS).filter((char) => body.includes(`#${glyphId(char)}"`));
  const defs = used.map((char) => `<path id="${glyphId(char)}" d="${GLYPHS[char]}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(alt)}">
<style>
${css}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.moving{display:none}}
</style>
<defs>${defs}</defs>
${body}
</svg>
`;
}

// The best run over the given number of seconds.
const best = (profile, seconds) =>
  (profile.data.personalBests.time[seconds] ?? []).reduce((a, b) => (b.wpm > a.wpm ? b : a), { wpm: 0, acc: 100 });

function intro({ monkeytype }, t) {
  const { wpm, acc } = best(monkeytype, '60');
  const tick = 60 / (wpm * 5); // a "word" is five keystrokes
  const [size, left, top, leading] = [28, 0, 34, 44];
  const step = size * ADVANCE;

  // Lay the characters out on the grid. An emoji takes two cells.
  const chars = INTRO.flatMap((line, row) => {
    let col = 0;
    return Array.from(line, (char) => {
      const cell = { char, x: left + col * step, y: top + row * leading, wide: char.length > 1 };
      col += cell.wide ? 2 : 1;
      return cell;
    });
  });

  // Replay it key by key. A typo costs three extra ticks: the wrong key, noticing it, backspace.
  const typos = Math.round(chars.length * (1 - acc / 100));
  const letters = chars.flatMap((c, i) => (/[a-z]/.test(c.char) ? [i] : []));
  const wrong = new Set(Array.from({ length: typos }, (_, i) => letters[Math.floor(((i + 0.62) * letters.length) / typos)]));
  const caret = [];
  const marks = chars.map((c, i) => {
    const at = (cell) => `${px(cell.x)} ${cell.y}`;
    const next = { x: c.x + step * (c.wide ? 2 : 1), y: c.y };
    let slip;
    caret.push(at(c));
    if (wrong.has(i)) {
      const from = px(caret.length * tick);
      caret.push(at(next), at(next), at(c));
      const key = String.fromCharCode(((c.char.charCodeAt(0) - 97 + 1) % 26) + 97);
      const when = `style="animation-duration:${px(2 * tick)}s;animation-delay:${from}s"`;
      slip = { when, mark: text(c.x, c.y, size, t.typo, key, { attrs: `class="slip" ${when}` }) };
    }
    if (c.char === ' ') return '';
    const done = `style="animation-duration:${px(caret.length * tick)}s"`;
    if (c.wide) return `<text class="wait" x="${px(c.x)}" y="${c.y}" font-size="${size - 4}" ${done}>${c.char}</text>`;
    const letter = text(c.x, c.y, size, t.ink, c.char, { attrs: `class="type" ${done}` });
    // The right letter steps aside while the wrong one is showing.
    return slip ? `<g class="gone" ${slip.when}>${letter}</g>${slip.mark}` : letter;
  });

  const last = chars.at(-1);
  const end = `${px(last.x + step)} ${last.y}`;
  caret.push(end);
  const total = px(caret.length * tick);
  const css = `.type{animation:type 1s}
.wait{animation:wait 1s}
.gone{animation:gone 1s}
.slip{opacity:0;animation:slip 1s step-end}
.caret{animation:blink 1.06s step-end ${total}s infinite}
@keyframes type{from,to{fill:${t.faint}}}
@keyframes wait{from,to{opacity:.35}}
@keyframes gone{from,to{opacity:0}}
@keyframes slip{from,to{opacity:1}}
@keyframes blink{50%{opacity:0}}`;
  const body = `${marks.join('')}
<g class="moving" transform="translate(${end})"><animateTransform attributeName="transform" type="translate" calcMode="discrete" dur="${total}s" values="${caret.join(';')}"/><rect class="caret" x="0" y="-24" width="3" height="31" rx="1" fill="${t.lemon}"/></g>`;
  return svg(840, 90, INTRO.join(' '), css, body);
}

// Both cards draw inside the same box, so they line up side by side and stacked.
const CARD = { width: 410, height: 196, left: 1, right: 391, top: 38, bottom: 186 };

function heading(left, right, name, note, t) {
  return `${text(left, 20, 13, t.muted, name.toUpperCase(), { spacing: 1 })}${text(right, 20, 13, t.muted, note, { anchor: 'end' })}`;
}

function monkeytypeCard({ monkeytype }, t) {
  const { completedTests, timeTyping } = monkeytype.data.typingStats;
  const modes = ['15', '30', '60', '120'].map((s) => [s, int(best(monkeytype, s).wpm)]);
  const { left, right, top: y, bottom } = CARD;
  const [gap, drop, bar] = [10, 5, 42];
  const width = right - left;
  const size = (width - 3 * gap) / 4;

  // A keycap: the part that moves sits on a base that stays put.
  const key = (x, top, width, height, fill, i, content) =>
    `<rect x="${x}" y="${top + drop}" width="${width}" height="${height}" rx="9" fill="${t.key}" stroke="${t.line}" stroke-width="1.25"/>
<g class="key" style="animation-delay:${px(0.6 + i * 0.28)}s"><rect x="${x}" y="${top}" width="${width}" height="${height}" rx="9" fill="${fill}" stroke="${t.ink}" stroke-width="1.25"/>${content}</g>`;

  const keys = modes.map(([seconds, wpm], i) => {
    const x = left + i * (size + gap);
    return key(x, y, size, 84, t.key, i,
      text(x + 12, y + 24, 13, t.muted, `${seconds}s`) +
      text(x + size / 2, y + 62, 30, t.ink, wpm, { anchor: 'middle' }));
  });
  const line = `${int(completedTests)} tests, ${int(timeTyping / 3600)} hours`;
  const barTop = bottom - drop - bar;
  keys.push(key(left, barTop, width, bar, t.key, 4, text(left + width / 2, barTop + 26, 15, t.ink, line, { anchor: 'middle' })));

  const alt = `Monkeytype best speeds: ${modes.map(([s, wpm]) => `${wpm} wpm over ${s}s`).join(', ')}. ${line} of typing.`;
  const css = `.key{animation:press 6s ease-out infinite}
@keyframes press{0%,3.5%,100%{transform:none}1.4%{transform:translateY(${drop - 1}px)}}`;
  return svg(CARD.width, CARD.height, alt, css, heading(left, right, 'Monkeytype', 'best wpm', t) + keys.join(''));
}

function typeracerCard({ typeracer }, t) {
  const { recentAvgWpm, bestGameWpm, cg, gamesWon, recentScores } = typeracer.tstats;
  const { left, right, top, bottom } = CARD;
  const rind = (bottom - top) / 2;
  const [cx, cy, full, core] = [left + rind, top + rind, rind - 10, 5];
  const column = 201; // in line with the third keycap
  const slice = 360 / recentScores.length;

  // A segment with rounded outer corners, pointing away from the centre along +x.
  const wedge = (radius) => {
    const half = ((slice / 2 - 1.6) * Math.PI) / 180;
    const at = (r, a) => `${px(r * Math.cos(a))} ${px(r * Math.sin(a))}`;
    const soft = half * 0.72;
    return `M${core} 0L${at(radius * 0.9, -half)}Q${at(radius, -half)} ${at(radius, -soft)}A${radius} ${radius} 0 0 1 ${at(radius, soft)}Q${at(radius, half)} ${at(radius * 0.9, half)}Z`;
  };

  // Oldest race at twelve o'clock, then clockwise.
  const segments = recentScores.map((wpm, i) => {
    const juice = px(Math.min(wpm / bestGameWpm, 1) * full);
    return `<g transform="translate(${cx} ${cy}) rotate(${px(-90 + (i + 0.5) * slice)})"><path d="${wedge(full)}" fill="${t.pith}"/><path class="juice" style="animation-delay:${px(0.3 + i * 0.18)}s" d="${wedge(juice)}" fill="${t.lemon}"/></g>`;
  });

  const rows = [['best', int(bestGameWpm)], ['races', int(cg)], ['wins', int(gamesWon)]].map(([label, value], i) => {
    const y = bottom - (2 - i) * 29;
    return text(column, y, 15, t.muted, label) + text(right, y, 15, t.ink, value, { anchor: 'end' });
  });

  const alt = `TypeRacer: ${int(recentAvgWpm)} wpm over the last ${recentScores.length} races, best race ${int(bestGameWpm)} wpm, ${int(cg)} races, ${int(gamesWon)} wins.`;
  const css = `.juice{animation:fill .7s cubic-bezier(.2,.8,.3,1) backwards}
@keyframes fill{from{transform:scale(0)}}`;
  const body = `${heading(left, right, 'TypeRacer', `last ${recentScores.length} races`, t)}
<circle cx="${cx}" cy="${cy}" r="${rind}" fill="none" stroke="${t.ink}" stroke-width="1.25"/>
<circle cx="${cx}" cy="${cy}" r="${rind - 4}" fill="none" stroke="${t.lemon}" stroke-width="5"/>
${segments.join('')}
${text(column, top + 31, 44, t.ink, int(recentAvgWpm))}${text(column + 62, top + 31, 15, t.muted, 'wpm')}
<path d="M${column} ${top + 56}H${right}" stroke="${t.line}"/>
${rows.join('')}`;
  return svg(CARD.width, CARD.height, alt, css, body);
}

async function getJson(url) {
  const res = await fetch(url, {
    headers: { 'user-agent': 'github.com/lemonilemon/lemonilemon' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res.json();
}

const sources = {
  monkeytype: `https://api.monkeytype.com/users/${MONKEYTYPE_USER}/profile`,
  typeracer: `https://data.typeracer.com/users?id=tr:${TYPERACER_USER}`,
};
const drawings = { intro: [intro, 'monkeytype'], monkeytype: [monkeytypeCard, 'monkeytype'], typeracer: [typeracerCard, 'typeracer'] };

const stats = {};
for (const [name, url] of Object.entries(sources)) {
  stats[name] = await getJson(url).catch((error) => console.warn(`::warning::${name}: ${error.message}`));
}

await mkdir(OUT, { recursive: true });
for (const [name, [draw, source]] of Object.entries(drawings)) {
  for (const [mode, theme] of Object.entries(THEMES)) {
    const file = `${name}-${mode}.svg`;
    let image;
    if (stats[source]) {
      image = draw(stats, theme);
    } else {
      // The output branch is replaced on every run, so carry the previous
      // drawing over instead of leaving a broken image in the README.
      const old = await fetch(`https://raw.githubusercontent.com/${process.env.GITHUB_REPOSITORY}/output/${file}`);
      if (!old.ok) throw new Error(`${name}: no stats and no previous drawing to keep`);
      image = await old.text();
    }
    await writeFile(join(OUT, file), image);
  }
}
