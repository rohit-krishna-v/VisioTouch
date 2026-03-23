// ─────────────────────────────────────────────────────────────────
//  IMPORTANT: No Braille conversion here.
//  All encoding is done by the Python backend.
//  This file only:
//    1. Sends text/files to the backend
//    2. Receives token arrays from the backend
//    3. Renders the dot cells from those tokens
// ─────────────────────────────────────────────────────────────────

const SERVER = 'http://127.0.0.1:5000'; // ← change to your laptop IP

// ── State ─────────────────────────────────────────────────────────
let tokens = [];   // [{char, pattern, label, type}, ...]
let cur = 0;
let rowMode = 1;
let playing = false;
let playTimer = null;
let playSpeed = 700;
let selectedFile = null;
let fullText = '';

// Dot rendering order: col1-top, col2-top, col1-mid, col2-mid, col1-bot, col2-bot
// Maps to pattern index [0,3,1,4,2,5]
const DOT_ORDER = [0, 3, 1, 4, 2, 5];

// Colour per token type (purely visual, no logic)
const TYPE_COLOR = {
    letter: '#666',
    capital: '#aaa',
    cap_indicator: '#534AB7',
    num_indicator: '#854F0B',
    number: '#085041',
    punct: '#993C1D',
    space: 'transparent',
};

// ── Display rendering ─────────────────────────────────────────────
function buildDisplay() {
    const wrap = document.getElementById('displayWrap');
    wrap.innerHTML = '';
    if (!tokens.length) return;

    if (rowMode === 1) {
        const row = makeRow(tokens, 0);
        wrap.appendChild(row);
    } else {
        const row1 = makeRow(tokens.slice(0, 30), 0);
        const row2 = makeRow(tokens.slice(30), 30);
        row1.style.marginBottom = '6px';
        row1.classList.add('wrap-row');
        row2.classList.add('wrap-row');
        wrap.appendChild(row1);
        wrap.appendChild(row2);
    }

    updateInfo();
    scrollToCur();
}

function makeRow(toks, offset) {
    const row = document.createElement('div');
    row.className = 'b-row';
    toks.forEach((tok, i) => row.appendChild(makeCell(tok, offset + i)));
    return row;
}

function makeCell(tok, idx) {
    const cell = document.createElement('div');
    cell.className = 'bcell' + (idx === cur ? ' cur' : '');
    cell.id = 'cell' + idx;
    cell.onclick = () => { cur = idx; buildDisplay(); };

    // Dot grid — pattern comes from backend, no JS encoding here
    const dg = document.createElement('div');
    dg.className = 'dot-grid';
    DOT_ORDER.forEach(pos => {
        const d = document.createElement('div');
        d.className = 'dot' + (tok.pattern[pos] === '1' ? ' up' : '');
        dg.appendChild(d);
    });

    // Character label
    const lbl = document.createElement('div');
    lbl.className = 'clabel';
    lbl.style.color = TYPE_COLOR[tok.type] || '#555';
    lbl.textContent = tok.label || '';

    cell.appendChild(dg);
    cell.appendChild(lbl);
    return cell;
}

function updateInfo() {
    const tok = tokens[cur] || {};
    document.getElementById('iChar').textContent =
        tok.char === ' ' ? '[space]' : (tok.char || '—');
    document.getElementById('iPos').textContent =
        tokens.length ? (cur + 1) + ' / ' + tokens.length : '—';
    document.getElementById('iPat').textContent =
        tok.pattern || '——';
}

function scrollToCur() {
    const el = document.getElementById('cell' + cur);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
}

// ── Navigation ────────────────────────────────────────────────────
function cNext() { if (cur < tokens.length - 1) { cur++; buildDisplay(); } }
function cPrev() { if (cur > 0) { cur--; buildDisplay(); } }

function wNext() {
    let i = cur + 1;
    while (i < tokens.length && tokens[i].type !== 'space') i++;
    while (i < tokens.length && tokens[i].type === 'space') i++;
    cur = Math.min(i, tokens.length - 1);
    buildDisplay();
}

function wPrev() {
    let i = cur - 1;
    while (i > 0 && tokens[i].type === 'space') i--;
    while (i > 0 && tokens[i - 1].type !== 'space') i--;
    cur = Math.max(i, 0);
    buildDisplay();
}

function setRow(m) {
    rowMode = m;
    document.getElementById('r1').className = 'rtbtn' + (m === 1 ? ' sel' : '');
    document.getElementById('r2').className = 'rtbtn' + (m === 2 ? ' sel' : '');
    buildDisplay();
}

function togglePlay() {
    playing = !playing;
    document.getElementById('playBtn').textContent = playing ? '⏸ Pause' : '▶ Play';
    if (playing) {
        playTimer = setInterval(() => {
            if (cur < tokens.length - 1) { cur++; buildDisplay(); }
            else {
                playing = false;
                clearInterval(playTimer);
                document.getElementById('playBtn').textContent = '▶ Play';
            }
        }, playSpeed);
    } else {
        clearInterval(playTimer);
    }
}

function setSpeed(v) {
    playSpeed = 1100 - v * 100;
    document.getElementById('speedV').textContent = v;
    if (playing) {
        clearInterval(playTimer);
        playTimer = setInterval(() => {
            if (cur < tokens.length - 1) { cur++; buildDisplay(); }
            else { playing = false; clearInterval(playTimer); }
        }, playSpeed);
    }
}

// ── Helpers ───────────────────────────────────────────────────────
function setStatus(msg, type = '') {
    const el = document.getElementById('status');
    el.textContent = msg;
    el.className = 'status ' + type;
}

function showDisplay(data) {
    // Receive token array from backend, store, render
    tokens = data.tokens || [];
    cur = 0;

    document.getElementById('displayCard').style.display = 'block';
    document.getElementById('summarizeBtn').disabled = false;
    document.getElementById('speakBtn').disabled = false;
    document.getElementById('downloadBtn').disabled = false;

    if (data.full_text) {
        fullText = data.full_text;
        document.getElementById('textOut').textContent = data.full_text;
        document.getElementById('textCard').style.display = 'block';
    }

    buildDisplay();
}

// ── File handling ─────────────────────────────────────────────────
function onFile(input) {
    selectedFile = input.files[0];
    document.getElementById('fname').textContent = selectedFile.name;
    document.getElementById('uploadBtn').disabled = false;
    setStatus('File ready: ' + selectedFile.name, 'ok');
}

function onDrop(e) {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f) {
        selectedFile = f;
        document.getElementById('fname').textContent = f.name;
        document.getElementById('uploadBtn').disabled = false;
    }
}

// ── API calls — ALL conversion done server-side ───────────────────

async function convertText() {
    const text = document.getElementById('directText').value.trim();
    if (!text) { setStatus('Please enter some text', 'err'); return; }

    setStatus('Sending to backend for conversion...', 'info');

    try {
        const res = await fetch(SERVER + '/convert', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text }),
        });
        const data = await res.json();

        if (data.error) { setStatus(data.error, 'err'); return; }

        showDisplay(data);
        setStatus(
            'Converted by Python backend — ' +
            data.displayed + ' cells shown (of ' + data.total_chars + ' total)',
            'ok'
        );

    } catch (e) {
        // No client-side fallback — show a clear error instead
        setStatus(
            'Cannot reach backend at ' + SERVER +
            ' — make sure Python server is running on the same WiFi.',
            'err'
        );
    }
}

async function downloadBraille() {
    const text = fullText || document.getElementById('directText').value.trim();
    if (!text) { setStatus('No text to download', 'err'); return; }

    setStatus('Preparing download...', 'info');

    try {
        const res = await fetch(SERVER + '/download_braille', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text }),
        });
        
        if (!res.ok) throw new Error('Download failed');
        
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = (selectedFile ? selectedFile.name.replace(/\.[^/.]+$/, "") : "converted") + "_braille.txt";
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        setStatus('Download started', 'ok');
    } catch (e) {
        setStatus('Download failed — check server', 'err');
    }
}

async function uploadFile() {
    if (!selectedFile) { setStatus('No file selected', 'err'); return; }

    setStatus('Uploading to backend...', 'info');
    const form = new FormData();
    form.append('file', selectedFile);

    try {
        const res = await fetch(SERVER + '/upload', { method: 'POST', body: form });
        const data = await res.json();

        if (data.error) { setStatus(data.error, 'err'); return; }

        showDisplay(data);
        setStatus(
            'Backend processed file — ' +
            data.displayed + ' of ' + data.total_chars + ' cells shown',
            'ok'
        );

    } catch (e) {
        setStatus('Upload failed — check server and WiFi', 'err');
    }
}

async function summarize() {
    const text = fullText || document.getElementById('directText').value.trim();
    if (!text) { setStatus('No text to summarize', 'err'); return; }

    setStatus('Summarizing on backend...', 'info');

    try {
        const res = await fetch(SERVER + '/summarize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text }),
        });
        const data = await res.json();

        if (data.error) { setStatus(data.error, 'err'); return; }

        // Update the text preview to show the summary
        document.getElementById('textOut').textContent = 'Summary: ' + data.summary;
        document.getElementById('textCard').style.display = 'block';

        tokens = data.tokens || [];
        cur = 0;
        buildDisplay();
        setStatus('Summary converted by Python backend', 'ok');

    } catch (e) {
        setStatus('Summarize failed — check server', 'err');
    }
}

async function speak() {
    const text = (
        document.getElementById('textOut').textContent ||
        document.getElementById('directText').value
    ).substring(0, 500);

    setStatus('Sending to backend TTS...', 'info');

    try {
        await fetch(SERVER + '/speak', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text }),
        });
        setTimeout(() => setStatus('Done speaking', 'ok'), 2500);
    } catch (e) {
        setStatus('Speak failed — check server', 'err');
    }
}

// ── Hardware status check ─────────────────────────────────────────
async function checkStatus() {
    try {
        const res = await fetch(SERVER + '/status', {
            signal: AbortSignal.timeout(3000),
        });
        const data = await res.json();
        const badge = document.getElementById('hwBadge');
        if (data.arduino_connected) {
            badge.textContent = 'Arduino connected';
            badge.style.color = '#22c55e';
            badge.style.borderColor = '#2a4a2a';
        } else {
            badge.textContent = 'Software mode';
            badge.style.color = '#7f77dd';
            badge.style.borderColor = '#2a2a4a';
        }
    } catch {
        const badge = document.getElementById('hwBadge');
        badge.textContent = 'Server offline';
        badge.style.color = '#e05a5a';
    }
}

checkStatus();
