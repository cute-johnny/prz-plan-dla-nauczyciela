// Selektor grup: przycisk z wyszukiwarką (#gbtn, #gpop, #gsearch, #glist) i selekty rok / kierunek / grupa (#y, #k, #g).
import { $, el } from '../../lib/dom.js';
import { state } from './state.js';
import { shortGroup, yearAndMajor } from './format.js';

let docClickBound = false;

/**
 * Buduje listę grup (state.allGroups), wypełnia selekty i podpina zdarzenia selektora.
 * Wartość opcji ma postać „rodzaj:nazwa”: L podgrupa z planu PRZ, C cała grupa ćwiczeniowa.
 * @param {{groupNames: string[], exerciseGroups: {name: string, subgroups: string[]}[], config: object|null,
 *   loadGroup: (group: string, kind: string) => void}} options
 * @returns {{initialGroup: string, initialKind: string, open: () => void, close: () => void}}
 */
export function initGroupPicker({ groupNames, exerciseGroups, config, loadGroup }) {
  state.allGroups.length = 0;
  const naturalCompare = (left, right) => left.localeCompare(right, 'pl', { numeric: true });
  const option = (value, label) => {
    const optionEl = el('option', null, label);
    optionEl.value = value;
    return optionEl;
  };
  const years = [
    ...new Set(
      [...groupNames, ...exerciseGroups.map((exerciseGroup) => exerciseGroup.name)].map(
        (name) => yearAndMajor(name)[0],
      ),
    ),
  ].sort(naturalCompare);
  const majors = (year) =>
    [
      ...new Set(
        [...groupNames, ...exerciseGroups.map((exerciseGroup) => exerciseGroup.name)]
          .filter((name) => yearAndMajor(name)[0] === year)
          .map((name) => yearAndMajor(name)[1]),
      ),
    ].sort(naturalCompare);

  // lista wszystkich pozycji do szybkiego wyszukiwania
  const seenSubgroups = new Set();
  for (const exerciseGroup of [...exerciseGroups].sort((left, right) => naturalCompare(left.name, right.name))) {
    const subgroups = [...exerciseGroup.subgroups].sort(naturalCompare);
    subgroups.forEach((subgroup) => seenSubgroups.add(subgroup));
    if (subgroups.length > 1)
      state.allGroups.push({
        v: 'C:' + exerciseGroup.name,
        name: exerciseGroup.name,
        meta: 'cała: ' + subgroups.map(shortGroup).join(' + '),
      });
    for (const subgroup of subgroups)
      state.allGroups.push({
        v: 'L:' + subgroup,
        name: subgroup,
        meta: 'podgrupa z ' + shortGroup(exerciseGroup.name),
      });
  }
  for (const groupName of [...groupNames].sort(naturalCompare))
    if (!seenSubgroups.has(groupName)) state.allGroups.push({ v: 'L:' + groupName, name: groupName, meta: 'grupa' });

  // opcje selektora grup dla danego roku i kierunku: całe grupy ćwiczeniowe, ich podgrupy i pozostałe grupy
  function groupOptions(year, major) {
    const options = [],
      usedSubgroups = new Set(),
      matches = (name) => {
        const [nameYear, nameMajor] = yearAndMajor(name);
        return nameYear === year && nameMajor === major;
      };
    for (const exerciseGroup of exerciseGroups
      .filter((candidateGroup) => matches(candidateGroup.name))
      .sort((left, right) => naturalCompare(left.name, right.name))) {
      const subgroups = [...exerciseGroup.subgroups].sort(naturalCompare),
        shortName = shortGroup(exerciseGroup.name);
      subgroups.forEach((subgroup) => usedSubgroups.add(subgroup));
      if (subgroups.length === 1) {
        // jedna podgrupa: pokazujemy tylko ją
        options.push(
          option(
            'L:' + subgroups[0],
            shortName + (shortGroup(subgroups[0]) !== shortName ? ' (' + shortGroup(subgroups[0]) + ')' : ''),
          ),
        );
        continue;
      }
      options.push(
        option('C:' + exerciseGroup.name, shortName + ' (cała: ' + subgroups.map(shortGroup).join(' + ') + ')'),
        ...subgroups.map((subgroup) => option('L:' + subgroup, '  ' + shortGroup(subgroup) + ' (z ' + shortName + ')')),
      );
    }
    for (const groupName of groupNames.filter((name) => matches(name) && !usedSubgroups.has(name)).sort(naturalCompare))
      options.push(option('L:' + groupName, shortGroup(groupName)));
    return options;
  }

  const fill = (select, items, wanted) => {
    select.replaceChildren(...items);
    if (wanted && items.some((optionEl) => optionEl.value === wanted)) select.value = wanted;
  };
  const pickMajor = (wantedGroup) => {
    fill($('#g'), groupOptions($('#y').value, $('#k').value), wantedGroup);
  };
  const pickYear = (wantedMajor, wantedGroup) => {
    fill(
      $('#k'),
      majors($('#y').value).map((major) => option(major, major)),
      wantedMajor || $('#k').value,
    );
    pickMajor(wantedGroup);
  };
  const syncSelects = (kind, group) => {
    const [year, major] = yearAndMajor(group);
    if (years.includes(year)) {
      $('#y').value = year;
      pickYear(major, kind + ':' + group);
    }
  };
  const closeGpop = () => {
    const popup = $('#gpop');
    popup.hidden = true;
    $('#gbtn').setAttribute('aria-expanded', 'false');
    $('#gsearch').value = '';
    $('#glist').hidden = true;
  };
  const openGpop = () => {
    const popup = $('#gpop');
    popup.hidden = false;
    $('#gbtn').setAttribute('aria-expanded', 'true');
    $('#gsearch').focus();
  };
  // wartość opcji ma postać „rodzaj:nazwa”, np. „L:…” albo „C:…”
  const chooseVal = (value) => {
    const colon = value.indexOf(':'),
      kind = value.slice(0, colon),
      group = value.slice(colon + 1);
    syncSelects(kind, group);
    closeGpop();
    loadGroup(group, kind);
  };

  // odtwórz zapamiętaną grupę (lub domyślną z /api/config, a bez niej pierwszą z listy)
  let initialKind = 'L',
    initialGroup =
      config && groupNames.includes(config.default_group)
        ? config.default_group
        : [...groupNames].sort(naturalCompare)[0];
  if (config) $('#gsearch').placeholder = 'Szukaj grupy, np. ' + config.default_group + '…';
  try {
    const saved = localStorage.getItem('prz-group');
    if (saved && state.allGroups.some((entry) => entry.v === saved)) {
      const colon = saved.indexOf(':');
      initialKind = saved.slice(0, colon);
      initialGroup = saved.slice(colon + 1);
    }
  } catch {}
  const [initialYear, initialMajor] = yearAndMajor(initialGroup);
  fill(
    $('#y'),
    years.map((year) => option(year, year)),
    initialYear,
  );
  pickYear(initialMajor, initialKind + ':' + initialGroup);

  $('#y').onchange = () => {
    pickYear();
    chooseVal($('#g').value);
  };
  $('#k').onchange = () => {
    pickMajor();
    chooseVal($('#g').value);
  };
  $('#g').onchange = () => chooseVal($('#g').value);

  $('#gbtn').onclick = () => {
    $('#gpop').hidden ? openGpop() : closeGpop();
  };
  // szybkie wyszukiwanie grupy: najwyżej 12 trafień
  $('#gsearch').oninput = () => {
    const query = $('#gsearch').value.trim().toLowerCase(),
      list = $('#glist');
    if (!query) {
      list.hidden = true;
      return;
    }
    const hits = state.allGroups
      .filter((entry) => entry.name.toLowerCase().includes(query) || entry.meta.toLowerCase().includes(query))
      .slice(0, 12);
    list.replaceChildren();
    list.hidden = false;
    if (!hits.length) {
      list.append(el('div', 'muted', 'Brak pasujących grup'));
      return;
    }
    for (const hit of hits) {
      const button = el('button', hit.v === state.groupKind + ':' + state.group ? 'on' : '');
      button.type = 'button';
      button.setAttribute('role', 'option');
      button.append(el('span', null, hit.name), el('small', null, hit.meta));
      button.onclick = () => chooseVal(hit.v);
      list.append(button);
    }
  };
  $('#gsearch').onkeydown = (event) => {
    if (event.key === 'Enter') {
      const first = $('#glist button');
      if (first) {
        event.preventDefault();
        first.click();
      }
    }
  };
  if (!docClickBound) {
    docClickBound = true;
    document.addEventListener('click', (event) => {
      if (!$('#gpop').hidden && !event.target.closest('.gpick-wrap')) closeGpop();
    });
  }

  return { initialGroup, initialKind, open: openGpop, close: closeGpop };
}
