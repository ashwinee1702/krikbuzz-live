// REAL API call (uses quota). Run by hand: node --env-file=../../.env scripts/gemini-smoke.js
import { gemini } from '../src/ai/gemini.js';
console.log(await gemini.generate({ system: 'Reply {"ok":true}.', input: {}, json: true, maxOutputTokens: 256 }));
