// Ustawienia aplikacji z /api/config (semestr, domyślna grupa, adres źródła PRZ). Jedno źródło prawdy: src/config.js.
let pending;
/**
 * @returns {Promise<{semester_label: string, default_group: string, src_base: string} | null>}
 * null, gdy API nie odpowiada w 3 s (strony działają wtedy bez tych ustawień).
 */
export const loadConfig = () => (pending ??= fetch('/api/config', { signal: AbortSignal.timeout(3000) })
  .then((r) => (r.ok ? r.json() : null)).catch(() => null));

/** Wpisuje nazwę semestru do nagłówka strony (element z atrybutem data-semester). */
export async function showSemester() {
  const cfg = await loadConfig();
  for (const e of document.querySelectorAll('[data-semester]')) e.textContent = cfg?.semester_label ?? '';
}
