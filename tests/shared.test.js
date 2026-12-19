// public/js/shared/: kod wspólny dla przeglądarki, src/ i tools/. Funkcje tekstowe i reguła „zero DOM, zero node:*”.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { splitPeople, shortSubject, slotStart, slotEnd, tagKind, isLectureGroup, now } from '../public/js/shared/text.js';
import { semesterLabel } from '../src/config.js';

test('text.js: funkcje wspólne', () => {
  assert.deepEqual(splitPeople('Kowalski Jan (FF), Nowak Anna (FM, ZM) ,  Lis Ewa '), ['Kowalski Jan (FF)', 'Nowak Anna (FM, ZM)', 'Lis Ewa']);
  assert.deepEqual(splitPeople(null), []);
  assert.deepEqual(splitPeople(''), []);
  assert.equal(shortSubject('Algebra liniowa (W) - FSI1'), 'Algebra liniowa');
  assert.equal(shortSubject('(W) - X'), '(W) - X', 'pusty wynik: zostaje oryginał');
  assert.equal(slotStart('7:00-7:45'), '7:00');
  assert.equal(slotEnd('7:00-7:45'), '7:45');
  assert.deepEqual(['Wykład', 'Ćwiczenia', 'Laboratorium', 'Projekt'].map(tagKind), ['W', 'C', 'L', 'O']);
  for (const g of ['1FSI-W1', '2FKU-W1', '3FKL-W']) assert.ok(isLectureGroup(g), g);
  for (const g of ['1FSI-L5', '1FSI-C3', '1FSI-W1 x']) assert.ok(!isLectureGroup(g), g);
  assert.match(now(), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
});

test('shared/: bez DOM, localStorage i modułów Node, importy tylko względne', () => {
  const dir = new URL('../public/js/shared/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  assert.ok(files.length >= 2);
  for (const f of files) {
    const code = readFileSync(new URL(f, dir), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/\b(document|window|localStorage|sessionStorage|navigator|process|require)\b/.test(code), f);
    // wszystkie formy: import … from '…' / "…", import '…', import('…')
    const specs = [...code.matchAll(/\b(?:from|import)\s*\(?\s*(['"`])([^'"`]+)\1/g)].map((m) => m[2]);
    for (const spec of specs) assert.match(spec, /^\.\/[\w-]+\.js$/, `${f}: ${spec}`);
  }
});

test('nazwa semestru z adresu źródła', () => {
  assert.equal(semesterLabel('https://pbednarz.strony.prz.edu.pl/rozklad/zima2026/'), 'semestr zimowy 2026/27');
  assert.equal(semesterLabel('https://x/rozklad/lato2027/'), 'semestr letni 2026/27');
  assert.equal(semesterLabel('https://x/rozklad/zima2099/'), 'semestr zimowy 2099/00');
  assert.equal(semesterLabel('https://x/inny/'), '');
});
