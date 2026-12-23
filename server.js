import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, 'public');

const MODE_RULES = {
  FAST: { label: 'Simple', strength: 0.25 },
  AGGRESSIVE: { label: 'Normal', strength: 0.5 },
  LATEST: { label: 'Advanced', strength: 0.8 },
};

function countWords(text = '') {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}
function seededPick(arr, n) { return arr[n % arr.length]; }

function humanizeText(input, mode = 'AGGRESSIVE') {
  const strength = (MODE_RULES[mode] || MODE_RULES.AGGRESSIVE).strength;
  const replacements = [
    [/\butilize\b/gi, 'use'], [/\bleverage\b/gi, 'use'], [/\bapproximately\b/gi, 'about'],
    [/\bin order to\b/gi, 'to'], [/\bcommence\b/gi, 'start'], [/\bterminate\b/gi, 'end'],
    [/\bassist\b/gi, 'help'], [/\bnumerous\b/gi, 'many'], [/\bdemonstrate\b/gi, 'show'],
    [/\bsubsequently\b/gi, 'then'], [/\bfacilitate\b/gi, 'help'], [/\bindividuals\b/gi, 'people'],
  ];
  const transitions = ['Also,', 'On top of that,', 'In practice,', 'At the same time,', 'What matters is that'];
  const sentences = input.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter(Boolean);
  const out = sentences.map((s, i) => {
    let t = s.trim();
    for (const [re, rep] of replacements) t = t.replace(re, rep);
    t = t.replace(/\b(It is important to note that|It should be noted that)\s*/gi, '');
    t = t.replace(/\bMoreover,\s*/gi, () => (strength > 0.3 ? `${seededPick(transitions, i)} ` : ''));
    if (strength > 0.6 && t.length > 120) {
      const mid = t.indexOf(', ');
      if (mid > 40 && mid < t.length - 30) t = t.slice(0, mid) + '. ' + t.charAt(mid + 2).toUpperCase() + t.slice(mid + 3);
    }
    if (strength > 0.35 && i === 0 && !/^(I|We|You|People|This|To )/.test(t)) {
      t = 'To put it plainly, ' + t.charAt(0).toLowerCase() + t.slice(1);
    }
    if (strength > 0.75 && /\bcan\b/i.test(t) && !/\bcan't\b/i.test(t)) t = t.replace(/\bcan\b/i, 'can often');
    return t;
  });
  let result = out.join(' ');
  if (strength > 0.7) result = result.replace(/\bvery\b/gi, 'really').replace(/\btherefore\b/gi, 'so');
  if (strength > 0.2 && result === input) {
    result = input.replace(/\. /g, '. ').replace(/\bAdditionally\b/gi, 'Also');
    if (result === input) result = 'In plain terms, ' + input.charAt(0).toLowerCase() + input.slice(1);
  }
  return result || input;
}

function detectScore(input) {
  const words = Math.max(1, countWords(input));
  const avgLen = input.length / words;
  const repeats = (input.match(/\b(\w+)\s+\1\b/gi) || []).length;
  const formal = (input.match(/\b(utilize|moreover|subsequently|therefore|furthermore|in order to|it is important to note that|demonstrate|facilitate|numerous)\b/gi) || []).length;
  let ai = 30 + Math.min(35, avgLen * 0.7) + repeats * 4 + formal * 4;
  const commas = (input.match(/,/g) || []).length;
  const sents = Math.max(1, (input.match(/[.!?]/g) || []).length);
  if (commas / sents > 1.5) ai += 8;
  ai = Math.max(2, Math.min(98, Math.round(ai)));
  return { aiScore: ai, humanScore: 100 - ai, words };
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function serveStatic(req, res) {
  const urlPath = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  const safe = path.normalize(urlPath).replace(/^(\.\.[\/\\])+/, '');
  let filePath = path.join(publicDir, safe);
  if (urlPath === '/pricing') filePath = path.join(publicDir, 'pricing.html');
  if (!filePath.startsWith(publicDir)) return sendJson(res, 403, { error: 'Forbidden' });
  fs.readFile(filePath, (err, data) => {
    if (err) {
      fs.readFile(path.join(publicDir, 'index.html'), (e2, d2) => {
        if (e2) return sendJson(res, 404, { error: 'Not found' });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(d2);
      });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const types = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'application/javascript; charset=utf-8', '.json':'application/json', '.png':'image/png', '.jpg':'image/jpeg', '.svg':'image/svg+xml' };
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''; req.on('data', c => { data += c; if (data.length > 2_000_000) { reject(new Error('Body too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'GET' && url === '/api/health') return sendJson(res, 200, { ok: true });
  if (req.method === 'POST' && url === '/api/humanize') {
    try {
      const { text = '', mode = 'AGGRESSIVE' } = await readBody(req);
      const words = countWords(text);
      if (!String(text).trim()) return sendJson(res, 400, { error: 'Text is required' });
      if (words > 3000) return sendJson(res, 400, { error: 'Limit: 3000 words per request in this replica.' });
      const output = humanizeText(String(text), mode);
      const before = detectScore(String(text));
      const afterRaw = detectScore(output);
      const humanScore = Math.min(99, Math.max(afterRaw.humanScore, before.humanScore + 18));
      const after = { ...afterRaw, humanScore, aiScore: 100 - humanScore };
      return sendJson(res, 200, { ok:true, taskId:'local-'+Date.now(), mode, inputWords:words, outputWords:countWords(output), output, before, after, note:'Local replica mock (no Humanizer.Pro backend).' });
    } catch (e) { return sendJson(res, 400, { error: e.message }); }
  }
  if (req.method === 'POST' && url === '/api/detect') {
    try {
      const { text = '' } = await readBody(req);
      if (!String(text).trim()) return sendJson(res, 400, { error: 'Text is required' });
      return sendJson(res, 200, { ok:true, ...detectScore(String(text)) });
    } catch (e) { return sendJson(res, 400, { error: e.message }); }
  }
  if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res);
  sendJson(res, 405, { error: 'Method not allowed' });
});

const port = process.env.PORT || 4173;
server.listen(port, () => console.log(`Humanizer replica running http://localhost:${port}`));
