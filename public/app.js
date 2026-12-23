const $ = (s, el=document) => el.querySelector(s);
const $$ = (s, el=document) => [...el.querySelectorAll(s)];

function countWords(text='') {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}

function setOutput(text) {
  const out = $('#output');
  if (!text) {
    out.classList.add('placeholder');
    out.textContent = 'Your humanized content will appear here.';
  } else {
    out.classList.remove('placeholder');
    out.textContent = text;
  }
}

async function postJSON(url, body) {
  const res = await fetch(url, {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body)});
  const data = await res.json().catch(()=> ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function currentMode() {
  return $('.mode.active')?.dataset.mode || 'AGGRESSIVE';
}

function updateMeta(extra='') {
  const text = $('#input').value;
  const words = countWords(text);
  $('#meta').textContent = (words ? `${words} words` : '0 words') + (extra ? ` • ${extra}` : '');
}

function showScores(before, after) {
  const row = $('#scores');
  if (!before || !after) { row.innerHTML=''; return; }
  row.innerHTML = `
    <span class="score-pill warn">Before: ${before.humanScore}% human / ${before.aiScore}% AI</span>
    <span class="score-pill good">After: ${after.humanScore}% human / ${after.aiScore}% AI</span>
    <span class="score-pill">Mode: ${$('.mode.active')?.textContent || 'Normal'}</span>
  `;
}

function wireTool() {
  const input = $('#input');
  if (!input) return;
  const sample = `Artificial intelligence has become increasingly important in modern society. It is important to note that AI systems can process large amounts of data and subsequently generate outputs that are useful for numerous applications. Moreover, organizations utilize these tools in order to improve efficiency and demonstrate innovation across many sectors.`;

  $('#btn-sample')?.addEventListener('click', () => { input.value = sample; updateMeta('sample loaded'); input.focus(); syncEmpty(); });
  $('#btn-paste')?.addEventListener('click', async () => {
    try { input.value = await navigator.clipboard.readText(); updateMeta('pasted'); syncEmpty(); }
    catch { alert('Clipboard permission denied. Paste manually (Ctrl+V).'); input.focus(); }
  });

  $$('.mode').forEach(m => m.addEventListener('click', () => {
    $$('.mode').forEach(x=>x.classList.remove('active'));
    m.classList.add('active');
    updateMeta(`${m.textContent} mode`);
  }));

  function syncEmpty(){ $('#empty-actions').style.display = input.value.trim() ? 'none' : 'flex'; }
  input.addEventListener('input', () => { updateMeta(); syncEmpty(); });
  syncEmpty(); updateMeta();

  $('#btn-humanize').addEventListener('click', async () => {
    const text = input.value.trim();
    if (!text) return alert('Paste or type some text first.');
    const btn = $('#btn-humanize'); const old = btn.textContent;
    btn.disabled = true; btn.textContent = 'Humanizing...'; $('#btn-detect').disabled = true;
    updateMeta('working...');
    try {
      const data = await postJSON('/api/humanize', { text, mode: currentMode() });
      setOutput(data.output);
      showScores(data.before, data.after);
      updateMeta(`${data.outputWords} words output`);
    } catch (e) { alert(e.message); updateMeta('error'); }
    finally { btn.disabled = false; btn.textContent = old; $('#btn-detect').disabled = false; }
  });

  $('#btn-detect').addEventListener('click', async () => {
    const text = input.value.trim();
    if (!text) return alert('Paste or type some text first.');
    const btn = $('#btn-detect'); const old = btn.textContent;
    btn.disabled = true; btn.textContent = 'Checking...';
    try {
      const data = await postJSON('/api/detect', { text, mode: currentMode() });
      showScores(data, data);
      updateMeta(`AI score ${data.aiScore}%`);
    } catch (e) { alert(e.message); }
    finally { btn.disabled = false; btn.textContent = old; }
  });

  $('#btn-copy').addEventListener('click', async () => {
    const t = $('#output').classList.contains('placeholder') ? '' : $('#output').textContent;
    if (!t) return;
    await navigator.clipboard.writeText(t).catch(()=>{});
    const b = $('#btn-copy'); b.textContent='Copied!'; setTimeout(()=>b.textContent='Copy', 1200);
  });

  $('#btn-clear').addEventListener('click', () => { input.value=''; setOutput(''); showScores(); updateMeta(); syncEmpty(); });
}

function wireFaq() {
  $$('.faq-q').forEach(btn => btn.addEventListener('click', () => {
    const item = btn.closest('.faq-item');
    const ans = item.querySelector('.faq-a');
    const open = ans.classList.contains('open');
    $$('.faq-a').forEach(a=>a.classList.remove('open'));
    $$('.faq-q .pm').forEach(p=>p.textContent='+');
    if (!open) { ans.classList.add('open'); btn.querySelector('.pm').textContent='−'; }
  }));
}

function wireDetectors() {
  const tabs = $$('.det-tab');
  const slides = $$('.det-slide');
  if (!tabs.length) return;
  tabs.forEach((tab, i) => tab.addEventListener('click', () => {
    tabs.forEach(t=>t.classList.remove('active'));
    slides.forEach(s=>s.classList.remove('active'));
    tab.classList.add('active');
    slides[i]?.classList.add('active');
  }));
}

document.addEventListener('DOMContentLoaded', () => { wireTool(); wireFaq(); wireDetectors(); });
