// Pomocnicze funkcje DOM i fetch dla stron (tylko przeglądarka).
export const $ = (s) => document.querySelector(s);
export const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
export const J = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' → ' + r.status); return r.json(); };
