// Zapytania do API; wywołania z kluczem trafiają do dowodów raportu (state.apiCalls).
import { J as fetchJson } from '../../lib/dom.js';
import { now } from '../../shared/text.js';
import { state } from './state.js';

/** Pobiera JSON z API; z podanym kluczem slot zapisuje wywołanie i odpowiedź w state.apiCalls. */
export const apiGet = async (url, slot) => {
  const data = await fetchJson(url);
  if (slot) {
    const queryStart = url.indexOf('?');
    state.apiCalls[slot] = {
      time: now(),
      path: queryStart < 0 ? url : url.slice(0, queryStart),
      query: queryStart < 0 ? '' : url.slice(queryStart + 1),
      response: JSON.stringify(data).slice(0, 20000),
      parsed: data,
    };
  }
  return data;
};
