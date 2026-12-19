// Raport ze skanu: budowa i zapis.
import { $, el } from '../../lib/dom.js';
import * as reports from '../../lib/report-storage.js';
import { encodeLink } from '../../shared/report-codec.js';
import { state } from './state.js';
import { buildReport } from './logic.js';

/** Buduje raport z bieżącego skanu (state.scan + wybrany kandydat) i zapisuje go lub pokazuje link. */
export async function saveReport() {
  const report = buildReport(state.scan, {
    selected: state.selected,
    scanGroup: state.scanGroup,
    apiCalls: state.apiCalls,
  });
  const linkBox = $('#rlink');
  linkBox.replaceChildren();
  const saveResult = reports.add(report);
  if (saveResult.error) {
    linkBox.textContent = 'Błąd zapisu: ' + saveResult.error;
    return;
  }
  const link = el('a');
  link.target = '_blank';
  if (saveResult.saved) {
    link.textContent = 'Raport zapisany →';
    link.href = '/raport?id=' + saveResult.rep.id;
    linkBox.append(link);
  } else {
    link.textContent = 'Pokaż raport (link)';
    link.href = await encodeLink(saveResult.rep);
    linkBox.append(link);
  }
}
