// Wejście crona Vercela (vercel.json → crons): codzienne budowanie indeksu USOS.
// Osobny plik, żeby nie zależeć od tego, czy wywołania crona przechodzą przez rewrite /api/:path*.
import { createHandler } from '../../src/server/http.js';

export default createHandler();
