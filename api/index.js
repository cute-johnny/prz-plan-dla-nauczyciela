// Wejście funkcji Vercela. Wszystkie /api/* trafiają tu przez rewrite z vercel.json (?__path=...).
import { createHandler } from '../src/server/http.js';

export default createHandler();
