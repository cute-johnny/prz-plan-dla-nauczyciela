// Generator tekstur SVG, faviconu oraz makiety układów motywów w VectorCraft i FigCraft.
// Uruchomienie: node tools/build_theme_assets.js (z katalogu prz-plan-api).

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VECTORCRAFT_CLI = 'C:\\Program Files\\ArtCraft\\VectorCraft\\vectorcraft-cli.exe';
const FIGCRAFT_CLI = 'C:\\Program Files\\ArtCraft\\FigCraft\\figcraft-cli.exe';

const TEX_DIR = join(ROOT, 'public', 'textures');
const VC_DIR = join(ROOT, 'design', 'vectorcraft');
const FC_DIR = join(ROOT, 'design', 'figcraft');
const PREV_DIR = join(ROOT, 'design', 'previews');
const FC_PREV_DIR = join(PREV_DIR, 'figcraft-themes');
const TMP_DIR = join(ROOT, 'design', '.tmp');

for (const dir of [TEX_DIR, VC_DIR, FC_DIR, PREV_DIR, FC_PREV_DIR, TMP_DIR]) {
  mkdirSync(dir, { recursive: true });
}

// --- Pomocnicze budowanie komend VectorCraft ---

function vcDoc(width, height, name) {
  return [
    {
      command: 'file.new',
      params: {
        name,
        width,
        height,
        units: 'Pixels',
        backgroundContents: 'transparent',
        colorMode: 'rgb',
      },
    },
  ];
}

function vcStyle({ fill = null, stroke = null, strokeWeight = 1, cap = 'butt', join = 'miter', dash = null, opacity = 100 }) {
  const cmds = [];
  if (fill) {
    cmds.push({ command: 'paint.setFill', params: { color: fill } });
  } else {
    cmds.push({ command: 'paint.setFill', params: { none: true } });
  }
  if (stroke) {
    cmds.push({ command: 'paint.setStroke', params: { color: stroke } });
    const sParams = { weight: strokeWeight, cap, join };
    if (dash) sParams.dash = dash;
    cmds.push({ command: 'stroke.set', params: sParams });
  } else {
    cmds.push({ command: 'paint.setStroke', params: { none: true } });
  }
  if (opacity < 100) {
    cmds.push({ command: 'transparency.set', params: { opacity } });
  }
  return cmds;
}

function vcRect(x, y, width, height, style, radius) {
  const params = { x, y, width, height };
  if (radius !== undefined) params.radius = radius;
  return [{ command: 'shape.rectangle', params }, ...vcStyle(style)];
}

function vcEllipse(x, y, width, height, style) {
  return [{ command: 'shape.ellipse', params: { x, y, width, height } }, ...vcStyle(style)];
}

function vcLine(x1, y1, x2, y2, stroke, strokeWeight = 1, opacity = 100, cap = 'butt', dash = null) {
  return [
    { command: 'shape.line', params: { x1, y1, x2, y2, fill: false } },
    ...vcStyle({ fill: null, stroke, strokeWeight, cap, dash, opacity }),
  ];
}

function vcPath(d, style) {
  return [{ command: 'path.create', params: { d } }, ...vcStyle(style)];
}

function vcFinish(name, svgPath, previewPngPath = null) {
  const cmds = [
    {
      command: 'file.saveAs',
      params: { path: join(VC_DIR, `${name}.vectorcraft`) },
    },
    {
      command: 'document.export',
      params: {
        path: svgPath,
        format: 'svg',
        includeArtboardFill: false,
        svg: { minify: true, decimals: 2 },
      },
    },
  ];
  if (previewPngPath) {
    cmds.push({
      command: 'document.export',
      params: {
        path: previewPngPath,
        format: 'png',
        includeArtboardFill: false,
        scale: 2,
      },
    });
  }
  return cmds;
}

function runVectorCraft(name, cmds) {
  const cmdFile = join(TMP_DIR, `vc-${name}.json`);
  writeFileSync(cmdFile, JSON.stringify(cmds, null, 2), 'utf8');
  execFileSync(VECTORCRAFT_CLI, ['run', '--commands', cmdFile], { stdio: 'pipe' });
}

// --- Definicje 18 tekstur + favicon w VectorCraft ---

function buildSkyGround() {
  const cmds = vcDoc(64, 64, 'sky-ground');
  // Subtelna siatka pomocnicza co 16px
  for (const pos of [16, 32, 48]) {
    cmds.push(...vcLine(pos, 0, pos, 64, '#c7d1e2', 0.75, 22));
    cmds.push(...vcLine(0, pos, 64, pos, '#c7d1e2', 0.75, 22));
  }
  // Główne linie krawędzi kafelka (0)
  cmds.push(...vcLine(0, 0, 64, 0, '#b8c3d6', 1, 34));
  cmds.push(...vcLine(0, 0, 0, 64, '#b8c3d6', 1, 34));
  // Precyzyjne krzyżyki rejestracyjne (32,32) i narożniki (0,0)
  cmds.push(...vcLine(29, 32, 35, 32, '#1864d9', 1, 28));
  cmds.push(...vcLine(32, 29, 32, 35, '#1864d9', 1, 28));
  cmds.push(...vcLine(0, 0, 3, 0, '#1864d9', 1.2, 30));
  cmds.push(...vcLine(0, 0, 0, 3, '#1864d9', 1.2, 30));
  cmds.push(
    ...vcFinish(
      'sky-ground',
      join(TEX_DIR, 'sky-ground.svg'),
      join(PREV_DIR, 'sky-ground.png'),
    ),
  );
  return cmds;
}

function buildSkyGap() {
  const cmds = vcDoc(16, 16, 'sky-gap');
  // Bezszwowe kreskowanie 45° (linie przekątne z zawijaniem)
  cmds.push(...vcLine(-4, 16, 16, -4, '#7c8aa3', 1, 18));
  cmds.push(...vcLine(0, 20, 20, 0, '#7c8aa3', 1, 18));
  cmds.push(...vcFinish('sky-gap', join(TEX_DIR, 'sky-gap.svg')));
  return cmds;
}

function buildSkyAccent() {
  const cmds = vcDoc(220, 44, 'sky-accent');
  // Linijka kreślarska u góry po prawej + ćwierćokrąg cyrkla
  cmds.push(...vcLine(36, 10, 210, 10, '#9aa7bd', 1, 36));
  for (let x = 44; x <= 204; x += 16) {
    const h = x % 32 === 12 ? 7 : 4;
    cmds.push(...vcLine(x, 10 - h, x, 10, '#9aa7bd', 1, 34));
  }
  cmds.push(...vcPath('M 172 38 A 34 34 0 0 1 206 4', { stroke: '#1864d9', strokeWeight: 1.2, opacity: 24 }));
  cmds.push(...vcEllipse(203, 7, 6, 6, { stroke: '#1864d9', strokeWeight: 1.2, opacity: 32 }));
  cmds.push(...vcFinish('sky-accent', join(TEX_DIR, 'sky-accent.svg')));
  return cmds;
}

function buildTerminalGround() {
  const cmds = vcDoc(48, 48, 'terminal-ground');
  // Matryca mikrokropek co 16px
  for (const x of [8, 24, 40]) {
    for (const y of [8, 24, 40]) {
      if (x === 24 && y === 24) continue;
      cmds.push(...vcEllipse(x - 0.8, y - 0.8, 1.6, 1.6, { fill: '#3a3a3e', opacity: 45 }));
    }
  }
  // Subtelny celownik telemetryczny na środku
  cmds.push(...vcLine(21, 24, 27, 24, '#3b8ef3', 1, 24));
  cmds.push(...vcLine(24, 21, 24, 27, '#3b8ef3', 1, 24));
  // Delikatna pozioma linia skanu
  cmds.push(...vcLine(0, 47.5, 48, 47.5, '#28272c', 1, 40));
  cmds.push(
    ...vcFinish(
      'terminal-ground',
      join(TEX_DIR, 'terminal-ground.svg'),
      join(PREV_DIR, 'terminal-ground.png'),
    ),
  );
  return cmds;
}

function buildTerminalGap() {
  const cmds = vcDoc(12, 12, 'terminal-gap');
  cmds.push(...vcLine(-3, 12, 12, -3, '#585766', 1, 26));
  cmds.push(...vcLine(0, 15, 15, 0, '#585766', 1, 26));
  cmds.push(...vcFinish('terminal-gap', join(TEX_DIR, 'terminal-gap.svg')));
  return cmds;
}

function buildTerminalAccent() {
  const cmds = vcDoc(220, 44, 'terminal-accent');
  // Narożnik HUD + podziałka częstotliwości + szewrony
  cmds.push(...vcPath('M 192 6 L 214 6 L 214 28', { stroke: '#3b8ef3', strokeWeight: 1.5, opacity: 38 }));
  cmds.push(...vcLine(60, 12, 184, 12, '#585766', 1, 36));
  for (let i = 0; i <= 12; i++) {
    const x = 64 + i * 10;
    const h = i % 4 === 0 ? 7 : 3.5;
    cmds.push(...vcLine(x, 12, x, 12 + h, i % 4 === 0 ? '#3b8ef3' : '#585766', 1, i % 4 === 0 ? 40 : 32));
  }
  cmds.push(...vcPath('M 42 8 L 47 12 L 42 16', { stroke: '#3b8ef3', strokeWeight: 1.4, opacity: 38 }));
  cmds.push(...vcPath('M 48 8 L 53 12 L 48 16', { stroke: '#3b8ef3', strokeWeight: 1.4, opacity: 24 }));
  cmds.push(...vcFinish('terminal-accent', join(TEX_DIR, 'terminal-accent.svg')));
  return cmds;
}

function buildPastelGround() {
  const cmds = vcDoc(128, 128, 'pastel-ground');
  // Delikatna linia papeterii
  cmds.push(...vcLine(0, 32, 128, 32, '#dfd9cb', 0.8, 28));
  cmds.push(...vcLine(0, 96, 128, 96, '#dfd9cb', 0.8, 28));
  // Organiczne włókna papieru bawełnianego (deterministyczne)
  const fibers = [
    'M 14 18 Q 20 15 26 19',
    'M 78 12 Q 83 17 90 14',
    'M 42 54 Q 48 50 53 56',
    'M 104 48 Q 112 52 118 47',
    'M 22 88 Q 28 93 34 87',
    'M 68 78 Q 74 74 79 81',
    'M 94 112 Q 101 108 108 114',
    'M 48 118 Q 54 123 61 119',
  ];
  for (let i = 0; i < fibers.length; i++) {
    cmds.push(
      ...vcPath(fibers[i], {
        stroke: i % 2 === 0 ? '#c4bca8' : '#b8ad96',
        strokeWeight: 0.9,
        cap: 'round',
        opacity: 24,
      }),
    );
  }
  const flecks = [
    [12, 42, 2.2, '#b8ad96', 22],
    [56, 22, 1.8, '#c4bca8', 24],
    [114, 24, 2.0, '#b8ad96', 20],
    [34, 72, 1.6, '#c44e42', 14],
    [88, 66, 2.2, '#c4bca8', 24],
    [16, 110, 1.8, '#cc8a12', 14],
    [76, 104, 2.0, '#b8ad96', 22],
    [118, 86, 1.6, '#c4bca8', 24],
  ];
  for (const [x, y, sz, color, op] of flecks) {
    cmds.push(...vcEllipse(x, y, sz, sz, { fill: color, opacity: op }));
  }
  cmds.push(
    ...vcFinish(
      'pastel-ground',
      join(TEX_DIR, 'pastel-ground.svg'),
      join(PREV_DIR, 'pastel-ground.png'),
    ),
  );
  return cmds;
}

function buildPastelGap() {
  const cmds = vcDoc(16, 16, 'pastel-gap');
  cmds.push(...vcLine(-4, 16, 16, -4, '#8e8470', 0.9, 18));
  cmds.push(...vcLine(0, 20, 20, 0, '#8e8470', 0.9, 18));
  cmds.push(...vcEllipse(7, 7, 2, 2, { fill: '#8e8470', opacity: 16 }));
  cmds.push(...vcFinish('pastel-gap', join(TEX_DIR, 'pastel-gap.svg')));
  return cmds;
}

function buildPastelAccent() {
  const cmds = vcDoc(200, 44, 'pastel-accent');
  // Podwójna linia introligatorska + rombowy fleuron
  cmds.push(...vcLine(30, 10, 190, 10, '#c44e42', 1.1, 28));
  cmds.push(...vcLine(52, 14, 190, 14, '#cc8a12', 0.8, 30));
  cmds.push(...vcPath('M 184 6 L 190 12 L 184 18 L 178 12 Z', { stroke: '#c44e42', strokeWeight: 1.1, opacity: 32 }));
  cmds.push(...vcEllipse(182.5, 10.5, 3, 3, { fill: '#cc8a12', opacity: 34 }));
  cmds.push(...vcFinish('pastel-accent', join(TEX_DIR, 'pastel-accent.svg')));
  return cmds;
}

function buildNightGround() {
  const cmds = vcDoc(160, 160, 'night-ground');
  // Siatka południków i łuk orbitalny
  cmds.push(...vcLine(0, 80, 160, 80, '#1e1e22', 0.8, 55));
  cmds.push(...vcLine(80, 0, 80, 160, '#1e1e22', 0.8, 55));
  cmds.push(...vcEllipse(20, 20, 120, 120, { stroke: '#3b93ff', strokeWeight: 0.75, opacity: 12 }));
  // Gwiazdy
  const stars = [
    [18, 26, 1.5, '#7ec0ff', 30],
    [54, 14, 1.2, '#ffffff', 22],
    [126, 34, 1.6, '#7ec0ff', 32],
    [36, 112, 1.3, '#ffffff', 20],
    [142, 92, 1.4, '#7ec0ff', 28],
    [108, 138, 1.2, '#ffffff', 22],
    [14, 144, 1.4, '#7ec0ff', 24],
  ];
  for (const [x, y, sz, color, op] of stars) {
    cmds.push(...vcEllipse(x, y, sz, sz, { fill: color, opacity: op }));
  }
  // 4-ramienna gwiazda nawigacyjna w (80,80)
  cmds.push(...vcLine(75, 80, 85, 80, '#7ec0ff', 1, 26));
  cmds.push(...vcLine(80, 75, 80, 85, '#7ec0ff', 1, 26));
  cmds.push(
    ...vcFinish(
      'night-ground',
      join(TEX_DIR, 'night-ground.svg'),
      join(PREV_DIR, 'night-ground.png'),
    ),
  );
  return cmds;
}

function buildNightGap() {
  const cmds = vcDoc(16, 16, 'night-gap');
  cmds.push(...vcLine(-4, 16, 16, -4, '#3b93ff', 0.9, 16));
  cmds.push(...vcLine(0, 20, 20, 0, '#3b93ff', 0.9, 16));
  cmds.push(...vcFinish('night-gap', join(TEX_DIR, 'night-gap.svg')));
  return cmds;
}

function buildNightAccent() {
  const cmds = vcDoc(240, 56, 'night-accent');
  cmds.push(...vcPath('M 140 48 A 76 76 0 0 1 232 10', { stroke: '#3b93ff', strokeWeight: 1, opacity: 28 }));
  cmds.push(...vcPath('M 168 48 A 52 52 0 0 1 228 16', { stroke: '#7ec0ff', strokeWeight: 0.9, opacity: 22 }));
  cmds.push(...vcLine(210, 12, 222, 12, '#7ec0ff', 1, 34));
  cmds.push(...vcLine(216, 6, 216, 18, '#7ec0ff', 1, 34));
  cmds.push(...vcEllipse(184, 18, 2.5, 2.5, { fill: '#7ec0ff', opacity: 32 }));
  cmds.push(...vcFinish('night-accent', join(TEX_DIR, 'night-accent.svg')));
  return cmds;
}

function buildPixelDarkGround() {
  const cmds = vcDoc(32, 32, 'pixel-dark-ground');
  // Paski skanowania CRT co 4px + piksele Bayera 2x2
  for (let y = 0; y < 32; y += 4) {
    cmds.push(...vcRect(0, y, 32, 1, { fill: '#ffffff', opacity: 2.5 }));
  }
  const dots = [
    [4, 6, '#181818'],
    [20, 2, '#222222'],
    [12, 14, '#181818'],
    [26, 18, '#222222'],
    [6, 24, '#181818'],
    [18, 28, '#1a1a1a'],
  ];
  for (const [x, y, color] of dots) {
    cmds.push(...vcRect(x, y, 2, 2, { fill: color, opacity: 90 }));
  }
  cmds.push(
    ...vcFinish(
      'pixel-dark-ground',
      join(TEX_DIR, 'pixel-dark-ground.svg'),
      join(PREV_DIR, 'pixel-dark-ground.png'),
    ),
  );
  return cmds;
}

function buildPixelDarkGap() {
  const cmds = vcDoc(8, 8, 'pixel-dark-gap');
  cmds.push(...vcRect(0, 0, 2, 2, { fill: '#262626', opacity: 75 }));
  cmds.push(...vcRect(4, 4, 2, 2, { fill: '#262626', opacity: 75 }));
  cmds.push(...vcFinish('pixel-dark-gap', join(TEX_DIR, 'pixel-dark-gap.svg')));
  return cmds;
}

function buildPixelDarkAccent() {
  const cmds = vcDoc(120, 24, 'pixel-dark-accent');
  // Blokowe wskaźniki 8-bitowe
  const blocks = [
    [76, 8, 4, 4, '#5a5a5a', 45],
    [84, 8, 4, 4, '#5a5a5a', 55],
    [92, 8, 4, 4, '#e4e4e4', 30],
    [100, 8, 4, 4, '#e4e4e4', 45],
    [108, 8, 6, 4, '#e4e4e4', 55],
    [110, 14, 4, 4, '#5a5a5a', 45],
  ];
  for (const [x, y, w, h, color, op] of blocks) {
    cmds.push(...vcRect(x, y, w, h, { fill: color, opacity: op }));
  }
  cmds.push(...vcFinish('pixel-dark-accent', join(TEX_DIR, 'pixel-dark-accent.svg')));
  return cmds;
}

function buildPixelLightGround() {
  const cmds = vcDoc(16, 16, 'pixel-light-ground');
  // Klasyczny 1-bitowy wzór pulpitu System 7 (2x2 piksele)
  const coords = [
    [0, 0, '#cfcfcf'],
    [8, 0, '#c6c6c6'],
    [4, 4, '#cfcfcf'],
    [12, 4, '#cfcfcf'],
    [0, 8, '#c6c6c6'],
    [8, 8, '#cfcfcf'],
    [4, 12, '#cfcfcf'],
    [12, 12, '#c6c6c6'],
  ];
  for (const [x, y, color] of coords) {
    cmds.push(...vcRect(x, y, 2, 2, { fill: color, opacity: 70 }));
  }
  cmds.push(
    ...vcFinish(
      'pixel-light-ground',
      join(TEX_DIR, 'pixel-light-ground.svg'),
      join(PREV_DIR, 'pixel-light-ground.png'),
    ),
  );
  return cmds;
}

function buildPixelLightGap() {
  const cmds = vcDoc(8, 8, 'pixel-light-gap');
  cmds.push(...vcRect(0, 0, 2, 2, { fill: '#a8a8a8', opacity: 50 }));
  cmds.push(...vcRect(4, 4, 2, 2, { fill: '#a8a8a8', opacity: 50 }));
  cmds.push(...vcFinish('pixel-light-gap', join(TEX_DIR, 'pixel-light-gap.svg')));
  return cmds;
}

function buildPixelLightAccent() {
  const cmds = vcDoc(120, 24, 'pixel-light-accent');
  // Klasyczne paski tytułowe Mac 1-bit
  for (let y = 6; y <= 14; y += 3) {
    cmds.push(...vcRect(52, y, 58, 1, { fill: '#141414', opacity: 22 }));
  }
  cmds.push(...vcRect(112, 6, 4, 4, { fill: '#141414', opacity: 32 }));
  cmds.push(...vcFinish('pixel-light-accent', join(TEX_DIR, 'pixel-light-accent.svg')));
  return cmds;
}

function buildFavicon() {
  const cmds = vcDoc(32, 32, 'favicon');
  // Zaokrąglona baza siatki planu PRZ
  cmds.push(...vcRect(2, 2, 28, 28, { fill: '#f3f5f9', stroke: '#111318', strokeWeight: 2.2 }, 5));
  // Linie podziału siatki
  cmds.push(...vcLine(11.5, 3, 11.5, 29, '#9aa7bd', 1.5, 85));
  cmds.push(...vcLine(3, 11.5, 29, 11.5, '#9aa7bd', 1.5, 85));
  // Aktywny blok zajęć w prawym dolnym kwadrancie
  cmds.push(...vcRect(14.5, 14.5, 11.5, 11.5, { fill: '#1864d9' }, 2.5));
  cmds.push(
    ...vcFinish(
      'favicon',
      join(ROOT, 'public', 'favicon.svg'),
      join(PREV_DIR, 'favicon.png'),
    ),
  );
  return cmds;
}

function validateSvg(svgPath) {
  const raw = readFileSync(svgPath, 'utf8');
  if (!raw.includes('<svg') || !raw.includes('viewBox=')) {
    throw new Error(`Nieprawidłowy SVG (brak viewBox): ${svgPath}`);
  }
  if (Buffer.byteLength(raw, 'utf8') > 8192) {
    throw new Error(`SVG przekracza 8 KB (${Buffer.byteLength(raw, 'utf8')} B): ${svgPath}`);
  }
  // Sprawdź czy nie ma białego nieprzezroczystego tła pokrywającego cały artboard
  if (/fill="#ffffff"\s+width="100%"/i.test(raw)) {
    throw new Error(`Wykryto niepożądane białe tło w ${svgPath}`);
  }
}

// --- Faza 2: Makieta 6 motywów w FigCraft ---

const THEME_SPECS = [
  {
    id: 'sky',
    title: 'Klasyczny (sky)',
    subtitle: 'Architectural Blueprint & Drafting Sheet',
    ground: '#f3f5f9',
    surface: '#ffffff',
    raised: '#eef1f6',
    border: '#b8c3d6',
    text: '#111318',
    muted: '#555c6b',
    hue: '#1864d9',
    kw: '#dcebff',
    kwb: '#1d6ef0',
    kc: '#fae0ee',
    kcb: '#c93d84',
    kl: '#fef0c7',
    klb: '#d98a0b',
    gapBg: '#eef2f8',
    gapB: '#7c8aa3',
    radius: 6,
  },
  {
    id: 'terminal',
    title: 'Terminal (ciemny)',
    subtitle: 'Precision Data-Terminal & Telemetry HUD',
    ground: '#171719',
    surface: '#131217',
    raised: '#212023',
    border: '#222224',
    text: '#ffffff',
    muted: '#989aa0',
    hue: '#3b8ef3',
    kw: '#132338',
    kwb: '#3b93ff',
    kc: '#2a1527',
    kcb: '#e066a8',
    kl: '#2b210e',
    klb: '#f2b632',
    gapBg: '#19181e',
    gapB: '#585766',
    radius: 6,
  },
  {
    id: 'pastel',
    title: 'Ciepły papier (pastel)',
    subtitle: 'Editorial Archival Cotton Stationery',
    ground: '#f4f2ec',
    surface: '#fcfbf7',
    raised: '#ebe7dd',
    border: '#dfd9cb',
    text: '#1b1916',
    muted: '#5e584e',
    hue: '#c44e42',
    kw: '#dce9fa',
    kwb: '#276fd1',
    kc: '#f8e0db',
    kcb: '#c44e42',
    kl: '#faecc4',
    klb: '#cc8a12',
    gapBg: '#f4f1e8',
    gapB: '#8e8470',
    radius: 8,
  },
  {
    id: 'night',
    title: 'Noc (night)',
    subtitle: 'OLED Midnight Observatory & Star Chart',
    ground: '#000000',
    surface: '#111113',
    raised: '#1b1b1f',
    border: '#1e1e22',
    text: '#ffffff',
    muted: '#a0a2a8',
    hue: '#3b93ff',
    kw: '#0e1d30',
    kwb: '#3b93ff',
    kc: '#261023',
    kcb: '#e368ab',
    kl: '#261c0a',
    klb: '#f5b832',
    gapBg: '#141418',
    gapB: '#545462',
    radius: 6,
  },
  {
    id: 'pixel-dark',
    title: 'Pixel (ciemny)',
    subtitle: 'Retro 8-Bit CRT Workstation',
    ground: '#050505',
    surface: '#0a0a0a',
    raised: '#0f0f0f',
    border: '#333333',
    text: '#e4e4e4',
    muted: '#7a7a7a',
    hue: '#e4e4e4',
    kw: '#0c1c30',
    kwb: '#4da3ff',
    kc: '#240e22',
    kcb: '#eb6cb5',
    kl: '#241b08',
    klb: '#f7bc38',
    gapBg: '#070707',
    gapB: '#555555',
    radius: 0,
  },
  {
    id: 'pixel-light',
    title: 'Pixel (jasny)',
    subtitle: 'Classic 1-Bit Mac System 7 Stipple',
    ground: '#e4e4e4',
    surface: '#f6f6f6',
    raised: '#ededed',
    border: '#141414',
    text: '#141414',
    muted: '#6f6f6f',
    hue: '#141414',
    kw: '#d9ebff',
    kwb: '#1868e0',
    kc: '#fce0f0',
    kcb: '#cf3888',
    kl: '#fff0c2',
    klb: '#d98b08',
    gapBg: '#efefef',
    gapB: '#6f6f6f',
    radius: 0,
  },
];

function buildFigCraftShowcase() {
  const W = 640;
  const H = 420;
  const GAP = 40;
  const outFig = join(FC_DIR, 'theme-layouts.figcraft');

  // Krok 1: utwórz 6 ramek i odczytaj ich prawdziwe ID z wyniku figcraft-cli
  const frameCmds = THEME_SPECS.map((t, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    return {
      command: 'frame.create',
      params: {
        name: `theme-${t.id}`,
        x: col * (W + GAP),
        y: row * (H + GAP),
        width: W,
        height: H,
        props: { fill: t.ground, clip: true },
      },
    };
  });
  const framesScript = join(TMP_DIR, 'figcraft-frames.json');
  writeFileSync(framesScript, JSON.stringify(frameCmds, null, 2), 'utf8');
  const framesOut = execFileSync(
    FIGCRAFT_CLI,
    ['run', framesScript, '--no-system-fonts', '--out', outFig],
    { encoding: 'utf8' },
  );
  const frameIds = framesOut
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line).result.id);

  // Krok 2: wypełnij każdą ramkę elementami układu
  const cmds = [];
  THEME_SPECS.forEach((t, idx) => {
    const frameVar = frameIds[idx];

    // 2. Pasek nawigacji (.bar)
    cmds.push({
      command: 'shape.rectangle',
      params: {
        parent: frameVar,
        name: `${t.id}-bar`,
        x: 0,
        y: 0,
        width: W,
        height: 44,
        props: { fill: t.surface, stroke: t.border, strokeWeight: 1 },
      },
    });
    // Linia akcentu paska
    cmds.push({
      command: 'shape.rectangle',
      params: {
        parent: frameVar,
        name: `${t.id}-bar-accent`,
        x: 0,
        y: t.id === 'sky' ? 0 : 42,
        width: W,
        height: 2,
        props: { fill: t.hue },
      },
    });
    cmds.push({
      command: 'text.create',
      params: {
        parent: frameVar,
        x: 20,
        y: 14,
        text: 'Plan PRZ',
        props: { fontSize: 13, fontStyle: 'Bold', fill: t.text },
      },
    });
    cmds.push({
      command: 'text.create',
      params: {
        parent: frameVar,
        x: 110,
        y: 15,
        text: 'Plan zajęć   Raporty   Dokumentacja',
        props: { fontSize: 11, fill: t.muted },
      },
    });

    // 3. Nagłówek grupy
    cmds.push({
      command: 'text.create',
      params: {
        parent: frameVar,
        x: 24,
        y: 62,
        text: `1FSI-L5 · ${t.title}`,
        props: { fontSize: 18, fontStyle: 'Bold', fill: t.text },
      },
    });
    cmds.push({
      command: 'text.create',
      params: {
        parent: frameVar,
        x: 24,
        y: 88,
        text: t.subtitle,
        props: { fontSize: 11, fill: t.muted },
      },
    });

    // 4. Karta tygodnia (.card.cur)
    const cardX = 24;
    const cardY = 114;
    const cardW = 592;
    const cardH = 246;
    cmds.push({
      command: 'shape.rectangle',
      params: {
        parent: frameVar,
        name: `${t.id}-card`,
        x: cardX,
        y: cardY,
        width: cardW,
        height: cardH,
        props: {
          fill: t.surface,
          stroke: t.border,
          strokeWeight: t.id.startsWith('pixel') ? 2 : 1.5,
          cornerRadius: t.radius,
        },
      },
    });
    // Górny pasek akcentu karty
    cmds.push({
      command: 'shape.rectangle',
      params: {
        parent: frameVar,
        name: `${t.id}-card-top`,
        x: cardX,
        y: cardY,
        width: cardW,
        height: 3,
        props: { fill: t.hue },
      },
    });
    // Nagłówek karty
    cmds.push({
      command: 'text.create',
      params: {
        parent: frameVar,
        x: cardX + 16,
        y: cardY + 14,
        text: 'Tydzień B  ·  teraz',
        props: { fontSize: 13, fontStyle: 'Bold', fill: t.text },
      },
    });

    // Kafelki zajęć w siatce
    const tiles = [
      { x: cardX + 24, y: cardY + 52, w: 124, h: 66, bg: t.kc, br: t.kcb, title: 'ALGA · Ćwiczenia', sub: '7:45–10:15 · P.15' },
      { x: cardX + 160, y: cardY + 52, w: 124, h: 98, bg: t.kw, br: t.kwb, title: 'ALGA · Wykład', sub: '8:45–11:15 · S.2' },
      { x: cardX + 296, y: cardY + 52, w: 124, h: 66, bg: t.kl, br: t.klb, title: 'Tech. inf. · Lab', sub: '10:30–12:00 · L.109' },
      { x: cardX + 432, y: cardY + 52, w: 136, h: 66, bg: t.kw, br: t.kwb, title: 'Fizyka · Wykład', sub: '10:30–12:00 · S.2' },
      { x: cardX + 24, y: cardY + 130, w: 124, h: 66, bg: t.kw, br: t.kwb, title: 'Analiza · Wykład', sub: '11:15–13:45 · S.2' },
      { x: cardX + 296, y: cardY + 130, w: 124, h: 66, bg: t.kl, br: t.klb, title: 'Analiza · Lab', sub: '12:15–13:45 · L.110' },
    ];
    for (const tile of tiles) {
      cmds.push({
        command: 'shape.rectangle',
        params: {
          parent: frameVar,
          x: tile.x,
          y: tile.y,
          width: tile.w,
          height: tile.h,
          props: { fill: tile.bg, cornerRadius: t.radius ? 4 : 0 },
        },
      });
      cmds.push({
        command: 'shape.rectangle',
        params: {
          parent: frameVar,
          x: tile.x,
          y: tile.y,
          width: 3,
          height: tile.h,
          props: { fill: tile.br },
        },
      });
      cmds.push({
        command: 'text.create',
        params: {
          parent: frameVar,
          x: tile.x + 10,
          y: tile.y + 12,
          text: tile.title,
          props: { fontSize: 10.5, fontStyle: 'Bold', fill: t.text },
        },
      });
      cmds.push({
        command: 'text.create',
        params: {
          parent: frameVar,
          x: tile.x + 10,
          y: tile.y + 30,
          text: tile.sub,
          props: { fontSize: 9.5, fill: t.muted },
        },
      });
    }

    // Okienko (gap)
    cmds.push({
      command: 'shape.rectangle',
      params: {
        parent: frameVar,
        x: cardX + 160,
        y: cardY + 160,
        width: 124,
        height: 44,
        props: {
          fill: t.gapBg,
          stroke: t.gapB,
          strokeWeight: 1.5,
          dashes: [8, 4],
          cornerRadius: t.radius ? 4 : 0,
        },
      },
    });
    cmds.push({
      command: 'text.create',
      params: {
        parent: frameVar,
        x: cardX + 178,
        y: cardY + 176,
        text: 'Okienko 45 min',
        props: { fontSize: 10, fontStyle: 'Bold', fill: t.muted },
      },
    });

    // 5. Pasek próbek palety u dołu ramki
    const swatches = [t.ground, t.surface, t.hue, t.kwb, t.kcb, t.klb];
    swatches.forEach((hex, sIdx) => {
      cmds.push({
        command: 'shape.rectangle',
        params: {
          parent: frameVar,
          x: 24 + sIdx * 24,
          y: 378,
          width: 18,
          height: 18,
          props: { fill: hex, stroke: t.border, strokeWeight: 1, cornerRadius: t.radius ? 3 : 0 },
        },
      });
    });
    cmds.push({
      command: 'text.create',
      params: {
        parent: frameVar,
        x: 184,
        y: 381,
        text: `Tekstury: ${t.id}-ground.svg · ${t.id}-gap.svg · ${t.id}-accent.svg`,
        props: { fontSize: 10, fill: t.muted },
      },
    });
  });

  const scriptFile = join(TMP_DIR, 'figcraft-themes.json');
  writeFileSync(scriptFile, JSON.stringify(cmds, null, 2), 'utf8');
  execFileSync(FIGCRAFT_CLI, ['run', '--in', outFig, scriptFile, '--no-system-fonts', '--out', outFig], { stdio: 'pipe' });
  execFileSync(FIGCRAFT_CLI, ['export', outFig, '--no-system-fonts', '--format', 'png', '--scale', '1', '--out', FC_PREV_DIR], {
    stdio: 'pipe',
  });
  return outFig;
}

// --- Wykonanie ---

const vcTasks = [
  ['sky-ground', buildSkyGround()],
  ['sky-gap', buildSkyGap()],
  ['sky-accent', buildSkyAccent()],
  ['terminal-ground', buildTerminalGround()],
  ['terminal-gap', buildTerminalGap()],
  ['terminal-accent', buildTerminalAccent()],
  ['pastel-ground', buildPastelGround()],
  ['pastel-gap', buildPastelGap()],
  ['pastel-accent', buildPastelAccent()],
  ['night-ground', buildNightGround()],
  ['night-gap', buildNightGap()],
  ['night-accent', buildNightAccent()],
  ['pixel-dark-ground', buildPixelDarkGround()],
  ['pixel-dark-gap', buildPixelDarkGap()],
  ['pixel-dark-accent', buildPixelDarkAccent()],
  ['pixel-light-ground', buildPixelLightGround()],
  ['pixel-light-gap', buildPixelLightGap()],
  ['pixel-light-accent', buildPixelLightAccent()],
  ['favicon', buildFavicon()],
];

for (const [name, cmds] of vcTasks) {
  runVectorCraft(name, cmds);
  const svgOut = name === 'favicon' ? join(ROOT, 'public', 'favicon.svg') : join(TEX_DIR, `${name}.svg`);
  validateSvg(svgOut);
}
console.log(`VectorCraft: wygenerowano i zweryfikowano ${vcTasks.length} plików SVG.`);

const figOut = buildFigCraftShowcase();
console.log(`FigCraft: zapisano ${figOut} oraz podglądy w ${FC_PREV_DIR}.`);

if (existsSync(TMP_DIR)) {
  rmSync(TMP_DIR, { recursive: true, force: true });
}
