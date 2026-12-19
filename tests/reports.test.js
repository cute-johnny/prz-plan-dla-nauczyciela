// Raporty: walidacja, link #r= (tools/report_link.js -> dekodowanie jak w przeglądarce).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate, decodeLink, encodeLink } from '../public/js/shared/report-codec.js';

const TOOL = fileURLToPath(new URL('../tools/report_link.js', import.meta.url));

test('walidacja typów i czyszczenie pól', () => {
  assert.equal(validate([]).error, 'raport musi być obiektem JSON');
  assert.equal(validate({ title: 'x' }).error, 'brak pola conclusion');
  assert.equal(validate({ conclusion: 'x', gaps_before: '3' }).error, 'pole gaps_before ma zły typ');
  const { rep } = validate({
    conclusion: 'ok', id: 'nie-uuid', evil: '<script>', checks: ['a', { label: 'b', ok: 'tak' }, 5],
    sources: [{ kind: 'group', name: 'G', url: 5 }, 'x'], proposal: { day: 3 },
  });
  assert.match(rep.id, /^[0-9a-f-]{36}$/);
  assert.equal(rep.evil, undefined);
  assert.deepEqual(rep.checks, [{ label: 'a' }, { label: 'b', ok: null, detail: undefined }]);
  assert.deepEqual(rep.sources, [{ kind: 'group', name: 'G', url: null }]);
  assert.deepEqual(rep.proposal, { day: '3' });
});

test('link: kodowanie i dekodowanie dają ten sam JSON (także polskie znaki)', async () => {
  const rep = { conclusion: 'Możliwy termin: Wtorek A 7:00–8:30, sala L.109. Okienka 4 → 2.', title: 'żółć' };
  const url = await encodeLink(rep, 'http://x');
  assert.match(url, /^http:\/\/x\/raport#r=[A-Za-z0-9_-]+$/);
  assert.deepEqual(await decodeLink(url.split('#r=')[1]), rep);
  await assert.rejects(decodeLink('to-nie-jest-deflate'));
});

test('tools/report_link.js: dowody, źródła i dekodowanie', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'prz-report-'));
  const report = { title: 'Algebra L', group: '1FSI-L5', verdict: 'ok', conclusion: 'Wtorek A 7:00', gaps_before: 4, gaps_after: 2 };
  const gaps = { total: 4, detail: [], sources: [{ kind: 'group', name: '1FSI-L5', url: 'https://pbednarz.strony.prz.edu.pl/a#table_1' }] };
  const srcs = [{ kind: 'group', name: '1FSI-L5', url: 'https://pbednarz.strony.prz.edu.pl/a#table_1' }, { kind: 'room', name: 'L.109', url: null }];
  writeFileSync(join(dir, 'report.json'), JSON.stringify(report));
  writeFileSync(join(dir, 'gaps.json'), JSON.stringify(gaps));
  writeFileSync(join(dir, 'src.json'), JSON.stringify(srcs));
  const url = execFileSync(process.execPath, [TOOL, join(dir, 'report.json'),
    '--call', `/api/groups/1FSI-L5/gaps=${join(dir, 'gaps.json')}`,
    '--call', `/api/sources?group=1FSI-L5&room=L.109=${join(dir, 'src.json')}`,
    '--base', 'https://example.vercel.app/'], { encoding: 'utf8' }).trim();
  assert.match(url, /^https:\/\/example\.vercel\.app\/raport#r=/);
  const got = await decodeLink(url.split('#r=')[1]);
  for (const k of Object.keys(report)) assert.deepEqual(got[k], report[k], k);
  assert.deepEqual(got.calls.map((c) => [c.path, c.query]), [['/api/groups/1FSI-L5/gaps', ''], ['/api/sources', 'group=1FSI-L5&room=L.109']]);
  assert.deepEqual(JSON.parse(got.calls[0].response), gaps);
  assert.deepEqual(got.sources, srcs); // bez duplikatu 1FSI-L5
  assert.deepEqual(validate(got).rep.calls, got.calls);

  writeFileSync(join(dir, 'bad.json'), '{"title":"bez wniosku"}');
  assert.throws(() => execFileSync(process.execPath, [TOOL, join(dir, 'bad.json')], { stdio: 'pipe' }), /brak pola conclusion/);
});
