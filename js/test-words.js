import { testWords } from '../data/test-words.js';
import { fetchLearnedWords, addLearnedWord } from './api.js';

const PROGRESS_KEY = 'tw-progress';
const S1_PASS = 2;
const S2_PASS = 4;

function loadProgress() {
    try { return JSON.parse(localStorage.getItem(PROGRESS_KEY)) || {}; } catch { return {}; }
}

function saveProgress(p) {
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch {}
}

function getState(id, progress) {
    return progress[id] || { stage: 1, s1: 0, s2: 0 };
}

function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

const HINT_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M9 18h6M10 22h4"/>
    <path d="M12 2a7 7 0 0 1 7 7c0 2.38-1.19 4.47-3 5.74V17a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-2.26C6.19 13.47 5 11.38 5 9a7 7 0 0 1 7-7z"/>
</svg>`;

export async function initTestWords(container) {
    let learned  = await fetchLearnedWords('test-words');
    let progress = loadProgress();

    function getPool() {
        return testWords.filter(w => !learned.has(String(w.id)));
    }

    function stageLabel(id) {
        const s = getState(id, progress);
        if (s.stage === 1) return `Уровень 1 &nbsp;·&nbsp; ${s.s1}/${S1_PASS}`;
        if (s.stage === 2) return `Уровень 2 &nbsp;·&nbsp; ${s.s2}/${S2_PASS}`;
        return 'Уровень 3';
    }

    function recordCorrect(id) {
        const s = getState(id, progress);
        if (s.stage === 1) { s.s1++; if (s.s1 >= S1_PASS) s.stage = 2; }
        else if (s.stage === 2) { s.s2++; if (s.s2 >= S2_PASS) s.stage = 3; }
        progress[id] = s;
        saveProgress(progress);
    }

    function metaHTML(word) {
        return `<div class="tw-meta">
            <span class="tw-stage-badge tw-stage-badge--${getState(word.id, progress).stage}">${stageLabel(word.id)}</span>
            <span class="tw-pool-count">${getPool().length} слов</span>
        </div>`;
    }

    function flipCard(card, correct) {
        setTimeout(() => {
            card.classList.add('tw-flipped', correct ? 'tw-card--correct' : 'tw-card--wrong');
        }, correct ? 400 : 200);
    }

    // ── Stage 1: Multiple Choice ──────────────────────────────
    function renderStage1(word) {
        const others  = shuffle(testWords.filter(w => w.id !== word.id));
        const options = shuffle([word.word, ...others.slice(0, 3).map(w => w.word)]);

        container.innerHTML = `
            <div class="tw-wrap">
                ${metaHTML(word)}
                <div class="tw-card-scene">
                    <div class="tw-card" id="tw-card">
                        <div class="tw-card-face tw-card-front">
                            <p class="tw-definition">${word.definition}</p>
                            <div class="tw-options" id="tw-options">
                                ${options.map(o => `<button class="tw-option" data-word="${o}">${o}</button>`).join('')}
                            </div>
                        </div>
                        <div class="tw-card-face tw-card-back">
                            <p class="tw-answer-word">${word.word}</p>
                            <p class="tw-answer-def">${word.definition}</p>
                        </div>
                    </div>
                </div>
                <div class="tw-next-wrap" id="tw-next-wrap" style="visibility:hidden">
                    <button class="tw-next-btn" id="tw-next">Следующее →</button>
                </div>
            </div>`;

        const card = container.querySelector('#tw-card');

        container.querySelectorAll('.tw-option').forEach(btn => {
            btn.addEventListener('click', () => {
                if (card.classList.contains('tw-flipped')) return;
                const isCorrect = btn.dataset.word === word.word;

                container.querySelectorAll('.tw-option').forEach(b => {
                    b.disabled = true;
                    if (b.dataset.word === word.word) b.classList.add('tw-option--correct');
                    else if (b === btn) b.classList.add('tw-option--wrong');
                });

                if (isCorrect) recordCorrect(word.id);
                flipCard(card, isCorrect);

                setTimeout(() => {
                    container.querySelector('#tw-next-wrap').style.visibility = '';
                }, 800);
            });
        });

        container.querySelector('#tw-next').addEventListener('click', loadNext);
    }

    // ── Stage 2: Letter Boxes ─────────────────────────────────
    function renderStage2(word) {
        const letters       = word.word.split('');
        const nonSpaceIdxs  = letters.map((ch, i) => ch !== ' ' ? i : -1).filter(i => i >= 0);
        const nonSpaceChars = nonSpaceIdxs.map(i => letters[i]);
        let hintedCount = 0;

        function buildBoxesHTML(inputVal) {
            let userIdx = 0;
            return letters.map((ch, i) => {
                if (ch === ' ') return '<span class="tw-box-space"></span>';
                const nsIdx = nonSpaceIdxs.indexOf(i);
                if (nsIdx < hintedCount) {
                    return `<span class="tw-box tw-box--hinted">${ch}</span>`;
                }
                const userChar = inputVal[userIdx] || '';
                userIdx++;
                return `<span class="tw-box${userChar ? ' tw-box--filled' : ''}">${userChar}</span>`;
            }).join('');
        }

        container.innerHTML = `
            <div class="tw-wrap">
                ${metaHTML(word)}
                <div class="tw-card-scene">
                    <div class="tw-card" id="tw-card">
                        <div class="tw-card-face tw-card-front">
                            <p class="tw-definition">${word.definition}</p>
                            <div class="tw-boxes" id="tw-boxes">${buildBoxesHTML('')}</div>
                            <input id="tw-input" class="tw-hidden-input" type="text"
                                autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">
                            <div class="tw-row-actions">
                                <button class="tw-hint-btn" id="tw-hint" title="Подсказка">${HINT_ICON}</button>
                                <button class="tw-submit-btn" id="tw-submit">Проверить</button>
                            </div>
                        </div>
                        <div class="tw-card-face tw-card-back">
                            <p class="tw-answer-word">${word.word}</p>
                            <p class="tw-answer-def">${word.definition}</p>
                        </div>
                    </div>
                </div>
                <div class="tw-next-wrap" id="tw-next-wrap" style="visibility:hidden">
                    <button class="tw-next-btn" id="tw-next">Следующее →</button>
                </div>
            </div>`;

        const card    = container.querySelector('#tw-card');
        const input   = container.querySelector('#tw-input');
        const boxesEl = container.querySelector('#tw-boxes');

        boxesEl.addEventListener('click', () => input.focus());
        setTimeout(() => input.focus(), 50);

        function refresh() {
            const val = input.value.replace(/[^a-zA-Z'-]/g, '');
            input.value = val;
            boxesEl.innerHTML = buildBoxesHTML(val);
        }

        input.addEventListener('input', refresh);

        container.querySelector('#tw-hint').addEventListener('click', () => {
            if (hintedCount >= nonSpaceChars.length) return;
            hintedCount++;
            refresh();
        });

        function checkAnswer() {
            if (card.classList.contains('tw-flipped')) return;
            const val = input.value.replace(/[^a-zA-Z'-]/g, '');

            // Build full answer from hinted + typed chars
            let combined = '';
            let userIdx  = 0;
            for (let nsIdx = 0; nsIdx < nonSpaceChars.length; nsIdx++) {
                if (nsIdx < hintedCount) {
                    combined += nonSpaceChars[nsIdx];
                } else {
                    combined += val[userIdx] ?? '';
                    userIdx++;
                }
            }
            // Re-insert spaces
            let full = '';
            let cIdx = 0;
            for (const ch of letters) {
                if (ch === ' ') full += ' ';
                else full += combined[cIdx++] ?? '';
            }

            const isCorrect = full.toLowerCase().trim() === word.word.toLowerCase().trim();
            if (isCorrect) recordCorrect(word.id);

            // Colour boxes
            boxesEl.querySelectorAll('.tw-box').forEach((box, i) => {
                box.classList.add(isCorrect ? 'tw-box--correct' : 'tw-box--wrong');
            });

            flipCard(card, isCorrect);
            setTimeout(() => {
                container.querySelector('#tw-next-wrap').style.visibility = '';
            }, 800);
        }

        container.querySelector('#tw-submit').addEventListener('click', checkAnswer);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') checkAnswer(); });
        container.querySelector('#tw-next').addEventListener('click', loadNext);
    }

    // ── Stage 3: Free Input ───────────────────────────────────
    function renderStage3(word) {
        let hintRevealed = 0;
        let answered     = false;

        container.innerHTML = `
            <div class="tw-wrap">
                ${metaHTML(word)}
                <div class="tw-card-scene">
                    <div class="tw-card" id="tw-card">
                        <div class="tw-card-face tw-card-front">
                            <p class="tw-definition">${word.definition}</p>
                            <input id="tw-input" class="tw-free-input" type="text"
                                placeholder="Введите фразовый глагол…"
                                autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">
                            <p class="tw-hint-text" id="tw-hint-text"></p>
                            <div class="tw-row-actions">
                                <button class="tw-hint-btn" id="tw-hint" title="Подсказка">${HINT_ICON}</button>
                                <button class="tw-submit-btn" id="tw-submit">Проверить</button>
                            </div>
                        </div>
                        <div class="tw-card-face tw-card-back">
                            <p class="tw-answer-word">${word.word}</p>
                            <p class="tw-answer-def">${word.definition}</p>
                        </div>
                    </div>
                </div>
                <div class="tw-next-wrap" id="tw-next-wrap" style="visibility:hidden">
                    <button class="tw-learned-btn" id="tw-learned" style="display:none">✓ Выучено</button>
                    <button class="tw-next-btn" id="tw-next">Следующее →</button>
                </div>
            </div>`;

        const card      = container.querySelector('#tw-card');
        const input     = container.querySelector('#tw-input');
        const hintText  = container.querySelector('#tw-hint-text');
        setTimeout(() => input.focus(), 50);

        container.querySelector('#tw-hint').addEventListener('click', () => {
            hintRevealed = Math.min(hintRevealed + 1, word.word.length);
            const shown = word.word.substring(0, hintRevealed);
            const dashes = word.word.substring(hintRevealed).replace(/[^ ]/g, '_');
            hintText.textContent = shown + dashes;
        });

        function checkAnswer() {
            if (answered) return;
            answered = true;

            const isCorrect = input.value.trim().toLowerCase() === word.word.toLowerCase();
            if (isCorrect) recordCorrect(word.id);

            flipCard(card, isCorrect);
            setTimeout(() => {
                const nextWrap = container.querySelector('#tw-next-wrap');
                nextWrap.style.visibility = '';
                if (isCorrect) {
                    const learnedBtn = container.querySelector('#tw-learned');
                    learnedBtn.style.display = '';
                    learnedBtn.addEventListener('click', async () => {
                        await addLearnedWord('test-words', String(word.id));
                        learned.add(String(word.id));
                        loadNext();
                    });
                }
            }, 800);
        }

        container.querySelector('#tw-submit').addEventListener('click', checkAnswer);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') checkAnswer(); });
        container.querySelector('#tw-next').addEventListener('click', loadNext);
    }

    // ── All learned ───────────────────────────────────────────
    function renderComplete() {
        container.innerHTML = `
            <div class="tw-wrap">
                <p class="tw-empty">Все слова выучены! 🎉</p>
            </div>`;
    }

    // ── Entry ─────────────────────────────────────────────────
    function loadNext() {
        const pool = getPool();
        if (pool.length === 0) { renderComplete(); return; }

        const word  = pool[Math.floor(Math.random() * pool.length)];
        const stage = getState(word.id, progress).stage;

        if (stage === 1) renderStage1(word);
        else if (stage === 2) renderStage2(word);
        else renderStage3(word);
    }

    loadNext();
}
