import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const MODE_RULES = {
  FAST: { label: 'Simple', strength: 0.25 },
  AGGRESSIVE: { label: 'Normal', strength: 0.5 },
  LATEST: { label: 'Advanced', strength: 0.8 },
};

function countWords(text = '') {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}

function seededPick(arr, n) {
  return arr[n % arr.length];
}

function humanizeText(input, mode = 'AGGRESSIVE') {
  const strength = (MODE_RULES[mode] || MODE_RULES.AGGRESSIVE).strength;
  const replacements = [
    [/\butilize\b/gi, 'use'],
    [/\bleverage\b/gi, 'use'],
    [/\bapproximately\b/gi, 'about'],
    [/\bin order to\b/gi, 'to'],
    [/\bcommence\b/gi, 'start'],
    [/\bterminate\b/gi, 'end'],
    [/\bassist\b/gi, 'help'],
    [/\bnumerous\b/gi, 'many'],
    [/\bdemonstrate\b/gi, 'show'],
    [/\bsubsequently\b/gi, 'then'],
  ];
  const transitions = ['Also,', 'On top of that,', 'In practice,', 'At the same time,', 'What matters is that'];
  const sentences = input
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);

  const out = sentences.map((s, i) => {
    let t = s.trim();
    for (const [re, rep] of replacements) t = t.replace(re, rep);
    t = t.replace(/\b(It is important to note that|It should be noted that)\s*/gi, '');
    t = t.replace(/\bMoreover,\s*/gi, () => (strength > 0.3 ? `${seededPick(transitions, i)} ` : ''));
    if (strength > 0.6 && t.length > 120) {
      const mid = t.indexOf(', ');
      if (mid > 40 && mid < t.length - 30) t = t.slice(0, mid) + '. ' + t.slice(mid + 2, mid + 3).toUpperCase() + t.slice(mid + 3);
    }
    if (strength > 0.35 && i === 0 && !/^(I|We|You|People|This)/.test(t)) {
      t = 'To put it plainly, ' + t.charAt(0).toLowerCase() + t.slice(1);
    }
    return t;
  });

  let result = out.join(' ');
  if (strength > 0.7) {
    result = result.replace(/\bvery\b/gi, 'really').replace(/\btherefore\b/gi, 'so');
  }
  return result || input;
}

function detectScore(input, mode) {
  // mock "AI detector" score: lower means more human
  const words = Math.max(1, countWords(input));
  const avgLen = input.length / words;
  const repeats = (input.match(/\b(\w+)\s+\1\b/gi) || []).length;
  let ai = 35 + Math.min(40, avgLen * 0.8) + repeats * 3;
  // punctuation uniformity heuristic
  const commas = (input.match(/,/g) || []).length;
  if (commas / Math.max(1, (input.match(/[.!?]/g) || []).length) > 1.5) ai += 8;
  ai = Math.max(2, Math.min(98, Math.round(ai)));
  const human = 100 - ai;
  return { aiScore: ai, humanScore: human, words, mode: mode || 'AGGRESSIVE' };
}

app.post('/api/humanize', (req, res) => {
  const { text = '', mode = 'AGGRESSIVE' } = req.body || {};
  const words = countWords(text);
  if (!text.trim()) return res.status(400).json({ error: 'Text is required' });
  if (words > 3000) return res.status(400).json({ error: 'Limit: 3000 words per request in this replica.' });
  const output = humanizeText(text, mode);
  const before = detectScore(text, mode);
  const after = detectScore(output, mode);
  // ensure "humanized" looks better
  const boosted = { ...after, humanScore: Math.min(99, Math.max(after.humanScore, before.humanScore + 18)), aiScore: 0 };
  boosted.aiScore = 100 - boosted.humanScore;
  res.json({
    ok: true,
    taskId: 'local-' + Date.now(),
    mode,
    inputWords: words,
    outputWords: countWords(output),
    output,
    before,
    after: boosted,
    note: 'Local replica mock (no Humanizer.Pro backend).',
  });
});

app.post('/api/detect', (req, res) => {
  const { text = '', mode = 'AGGRESSIVE' } = req.body || {};
  if (!text.trim()) return res.status(400).json({ error: 'Text is required' });
  res.json({ ok: true, ...detectScore(text, mode) });
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('*', (req, res) => {
  const page = req.path === '/pricing' ? 'pricing.html' : 'index.html';
  res.sendFile(path.join(__dirname, 'public', page));
});

const port = process.env.PORT || 4173;
app.listen(port, () => console.log(`Humanizer replica running http://localhost:${port}`));
