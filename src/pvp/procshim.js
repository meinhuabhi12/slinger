// server/pvp.js (bundled into the client for the practice range) reads process.env for test flags; browsers have no process
const g = typeof globalThis !== 'undefined' ? globalThis : window;
if (!g.process) g.process = { env: {} };
else if (!g.process.env) g.process.env = {};
