import { testWords } from '../data/test-words.js';
import { fetchLearnedWords, addLearnedWord, removeLearnedWord } from './api.js';

const PROGRESS_KEY = 'tw-progress';          // старое локальное хранилище (миграция)
const PROGRESS_CAT = 'test-words-progress';  // прогресс в аккаунте: строки 'id:stage:s1:s2'
const S1_PASS = 2;
const S2_PASS = 4;
const S3_PASS = 10;   // верных ответов подряд на этапе 3 до авто-«выучено»

function loadProgress() {
    try { return JSON.parse(localStorage.getItem(PROGRESS_KEY)) || {}; } catch { return {}; }
}
function encodeState(id, s) { return `${id}:${s.stage}:${s.s1}:${s.s2}:${s.s3 || 0}`; }
function rank(s) { return s.stage * 1000000 + s.s1 * 10000 + s.s2 * 100 + (s.s3 || 0); }
function getState(id, progress) {
    return progress[id] || { stage: 1, s1: 0, s2: 0, s3: 0 };
}
// '**phrase**' в примере -> жирный
function exampleHTML(t) {
    return t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
}
// Кнопка не должна забирать фокус у поля ввода (иначе на телефоне закрывается клавиатура)
function keepFocus(btn, input) {
    btn.addEventListener('mousedown',  e => e.preventDefault());
    btn.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    btn.addEventListener('click', () => input.focus());
}
function norm(s) {
    return s.toLowerCase().replace(/’/g, "'").replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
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
    let progress = {};
    const stored = {};   // id -> строка, которая сейчас лежит в аккаунте
    let saveChain = Promise.resolve();

    for (const str of await fetchLearnedWords(PROGRESS_CAT)) {
        const [id, stage, s1, s2, s3] = str.split(':');
        const st = { stage: +stage, s1: +s1, s2: +s2, s3: +(s3 || 0) };
        if (!id || [st.stage, st.s1, st.s2].some(isNaN)) continue;
        if (!progress[id] || rank(st) > rank(progress[id])) {
            if (stored[id]) removeLearnedWord(PROGRESS_CAT, stored[id]);   // убираем дубль
            progress[id] = st; stored[id] = str;
        } else {
            removeLearnedWord(PROGRESS_CAT, str);
        }
    }

    function persist(id) {
        const next = encodeState(id, progress[id]);
        const prev = stored[id];
        if (next === prev) return;
        stored[id] = next;
        saveChain = saveChain.then(async () => {
            await addLearnedWord(PROGRESS_CAT, next);
            if (prev) await removeLearnedWord(PROGRESS_CAT, prev);
        });
    }

    // Миграция прогресса, накопленного локально до появления синхронизации
    const legacy = loadProgress();
    for (const id of Object.keys(legacy)) {
        if (!progress[id] || rank(legacy[id]) > rank(progress[id])) {
            progress[id] = legacy[id];
            persist(id);
        }
    }
    try { localStorage.removeItem(PROGRESS_KEY); } catch {}

    const FAV_CAT = 'test-words-fav';
    const favs = await fetchLearnedWords(FAV_CAT);

    let phase3On = localStorage.getItem('tw-phase3') !== '0';

    function getPool() {
        return testWords.filter(w => !learned.has(String(w.id)) &&
            (phase3On || getState(w.id, progress).stage < 3));
    }

    function stageLabel(id) {
        const s = getState(id, progress);
        if (s.stage === 1) return `Уровень 1 &nbsp;·&nbsp; ${s.s1}/${S1_PASS}`;
        if (s.stage === 2) return `Уровень 2 &nbsp;·&nbsp; ${s.s2}/${S2_PASS}`;
        return 'Уровень 3';
    }

    // Этап 3: верный ответ без подсказки +1, неверный или с подсказкой -1 (не ниже 0)
    function recordStage3(id, counted) {
        const s = getState(id, progress);
        s.s3 = counted ? (s.s3 || 0) + 1 : Math.max(0, (s.s3 || 0) - 1);
        progress[id] = s;
        persist(id);
        return s.s3;
    }

    function recordCorrect(id) {
        const s = getState(id, progress);
        if (s.stage === 1)      { s.s1++; if (s.s1 >= S1_PASS) s.stage = 2; }
        else if (s.stage === 2) { s.s2++; if (s.s2 >= S2_PASS) s.stage = 3; }
        progress[id] = s;
        persist(id);
    }

    // Card HTML — only definition inside, interaction is outside
    function cardHTML(word) {
        return `
            ${statsHTML()}
            <div class="tw-card-scene">
                <div class="tw-card" id="tw-card">
                    <div class="tw-card-face">
                        <p class="tw-definition">${word.definition}</p>
                    </div>
                    <div class="tw-card-face tw-card-back">
                        <p class="tw-answer-word">${word.word}</p>
                        ${word.example ? `<p class="tw-example">${exampleHTML(word.example)}</p>` : ''}
                    </div>
                </div>
            </div>`;
    }

    // ── Session counters ──────────────────────────────────────
    let sessionCorrect = 0;
    let streak = 0;
    let hintUsed = false;

    function statsHTML() {
        return `
            <div class="tw-topbar">
                <button class="tw-list-btn" id="tw-fulllist">Full list</button>
                <label class="tw-toggle">
                    <input type="checkbox" id="tw-phase3" ${phase3On ? 'checked' : ''}>
                    <span class="tw-toggle-track"><span class="tw-toggle-knob"></span></span>
                    <span class="tw-toggle-label">Phase 3</span>
                </label>
            </div>
            <div class="tw-stats">
                <div class="tw-stat"><span class="tw-stat-label">За сессию</span><span class="tw-stat-value" id="tw-stat-session">${sessionCorrect}</span></div>
                <div class="tw-stat"><span class="tw-stat-label">Подряд</span><span class="tw-stat-value" id="tw-stat-streak">${streak}</span></div>
            </div>`;
    }
    function updateStats() {
        const a = container.querySelector('#tw-stat-session');
        const b = container.querySelector('#tw-stat-streak');
        if (a) a.textContent = sessionCorrect;
        if (b) b.textContent = streak;
    }
    function useHint() {
        hintUsed = true;
        streak = 0;
        updateStats();
    }

    function flipCard(card, correct) {
        if (correct) { sessionCorrect++; if (!hintUsed) streak++; } else { streak = 0; }
        updateStats();
        setTimeout(() => {
            card.classList.add('tw-flipped', correct ? 'tw-card--correct' : 'tw-card--wrong');
        }, 300);
    }

    // ── Stage 1: Multiple Choice ──────────────────────────────
    function renderStage1(word) {
        const others  = shuffle(testWords.filter(w => w.id !== word.id));
        const options = shuffle([word.word, ...others.slice(0, 2).map(w => w.word)]);

        container.innerHTML = `
            <div class="tw-wrap">
                ${cardHTML(word)}
                <div class="tw-options" id="tw-options">
                    ${options.map(o => `<button class="tw-option" data-word="${o}">${o}</button>`).join('')}
                </div>
                <div class="tw-next-wrap" id="tw-next-wrap" style="display:none">
                    <button class="tw-next-btn" id="tw-next">Следующее →</button>
                </div>
            </div>`;

        const card      = container.querySelector('#tw-card');
        const optionsEl = container.querySelector('#tw-options');

        optionsEl.querySelectorAll('.tw-option').forEach(btn => {
            btn.addEventListener('click', () => {
                if (card.classList.contains('tw-flipped')) return;
                const isCorrect = btn.dataset.word === word.word;

                optionsEl.querySelectorAll('.tw-option').forEach(b => {
                    b.disabled = true;
                    if (b.dataset.word === word.word) b.classList.add('tw-option--correct');
                    else if (b === btn) b.classList.add('tw-option--wrong');
                });

                if (isCorrect) recordCorrect(word.id);
                flipCard(card, isCorrect);

                setTimeout(() => {
                    optionsEl.style.display = 'none';
                    container.querySelector('#tw-next-wrap').style.display = '';
                }, 900);
            });
        });

        container.querySelector('#tw-next').addEventListener('click', loadNext);
    }

    // ── Stage 2: Letter Boxes ─────────────────────────────────
    function renderStage2(word) {
        const spaced       = word.word.replace(/-/g, ' ');
        const letters      = spaced.split('');
        const nonSpaceIdxs = letters.map((ch, i) => ch !== ' ' ? i : -1).filter(i => i >= 0);
        const nonSpaceChars = nonSpaceIdxs.map(i => letters[i]);
        let hintedCount = 0;

        function buildBoxesHTML(inputVal) {
            let userIdx = 0;
            let html = '', open = false;
            letters.forEach((ch, i) => {
                if (ch === ' ') {
                    if (open) { html += '</span>'; open = false; }
                    html += '<span class="tw-box-space"></span>';
                    return;
                }
                if (!open) { html += '<span class="tw-word">'; open = true; }
                if (nonSpaceIdxs.indexOf(i) < hintedCount) {
                    html += `<span class="tw-box tw-box--hinted">${ch}</span>`;
                } else {
                    const c = inputVal[userIdx++] || '';
                    html += `<span class="tw-box${c ? ' tw-box--filled' : ''}">${c}</span>`;
                }
            });
            if (open) html += '</span>';
            return html;
        }

        container.innerHTML = `
            <div class="tw-wrap">
                ${cardHTML(word)}
                <div id="tw-interact">
                    <div class="tw-boxes" id="tw-boxes">${buildBoxesHTML('')}</div>
                    <input id="tw-input" class="tw-hidden-input" type="text"
                        name="tw-answer" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
                        inputmode="text" enterkeyhint="done" data-form-type="other" data-lpignore="true" aria-autocomplete="none">
                    <div class="tw-row-actions">
                        <button class="tw-hint-btn" id="tw-hint" title="Подсказка">${HINT_ICON}</button>
                        <button class="tw-submit-btn" id="tw-submit">Проверить</button>
                    </div>
                </div>
                <div class="tw-next-wrap" id="tw-next-wrap" style="display:none">
                    <button class="tw-next-btn" id="tw-next">Следующее →</button>
                </div>
            </div>`;

        const card    = container.querySelector('#tw-card');
        const input   = container.querySelector('#tw-input');
        const boxesEl = container.querySelector('#tw-boxes');
        const interact = container.querySelector('#tw-interact');

        container.querySelector('#tw-boxes').addEventListener('click', () => input.focus());
        setTimeout(() => input.focus(), 50);

        function refresh() {
            const val = input.value.replace(/’/g, "'").replace(/[^a-zA-Z']/g, '');
            input.value = val;
            boxesEl.innerHTML = buildBoxesHTML(val);
        }
        input.addEventListener('input', refresh);

        keepFocus(container.querySelector('#tw-hint'), input);
        container.querySelector('#tw-hint').addEventListener('click', () => {
            if (hintedCount >= nonSpaceChars.length) return;
            useHint();
            hintedCount++;
            refresh();
        });

        function checkAnswer() {
            if (card.classList.contains('tw-flipped')) return;
            const val = input.value.replace(/’/g, "'").replace(/[^a-zA-Z']/g, '');

            let combined = '';
            let userIdx = 0;
            for (let ni = 0; ni < nonSpaceChars.length; ni++) {
                combined += ni < hintedCount ? nonSpaceChars[ni] : (val[userIdx++] ?? '');
            }
            let full = '', cIdx = 0;
            for (const ch of letters) {
                full += ch === ' ' ? ' ' : (combined[cIdx++] ?? '');
            }

            const isCorrect = full.toLowerCase().trim() === spaced.toLowerCase().trim();
            if (isCorrect) recordCorrect(word.id);

            boxesEl.querySelectorAll('.tw-box').forEach(b =>
                b.classList.add(isCorrect ? 'tw-box--correct' : 'tw-box--wrong'));

            flipCard(card, isCorrect);
            setTimeout(() => {
                interact.style.display = 'none';
                container.querySelector('#tw-next-wrap').style.display = '';
            }, 900);
        }

        container.querySelector('#tw-submit').addEventListener('click', checkAnswer);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') checkAnswer(); });
        container.querySelector('#tw-next').addEventListener('click', loadNext);
    }

    // ── Stage 3: Free Input ───────────────────────────────────
    function renderStage3(word) {
        let hintRevealed = 0;
        let answered = false;

        container.innerHTML = `
            <div class="tw-wrap">
                ${cardHTML(word)}
                <div id="tw-interact">
                    <input id="tw-input" class="tw-free-input" type="text"
                        placeholder="Введите фразовый глагол…"
                        name="tw-answer" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
                        inputmode="text" enterkeyhint="done" data-form-type="other" data-lpignore="true" aria-autocomplete="none">
                    <p class="tw-hint-text" id="tw-hint-text"></p>
                    <div class="tw-row-actions">
                        <button class="tw-hint-btn" id="tw-hint" title="Подсказка">${HINT_ICON}</button>
                        <button class="tw-submit-btn" id="tw-submit">Проверить</button>
                    </div>
                </div>
                <div class="tw-next-wrap" id="tw-next-wrap" style="display:none">
                    <div class="tw-s3-counter" id="tw-s3-counter"></div>
                    <button class="tw-next-btn" id="tw-next">Следующее →</button>
                </div>
            </div>`;

        const card     = container.querySelector('#tw-card');
        const input    = container.querySelector('#tw-input');
        const hintText = container.querySelector('#tw-hint-text');
        const interact = container.querySelector('#tw-interact');
        setTimeout(() => input.focus(), 50);

        keepFocus(container.querySelector('#tw-hint'), input);
        container.querySelector('#tw-hint').addEventListener('click', () => {
            const spaced = word.word.replace(/-/g, ' ');
            useHint();
            hintRevealed = Math.min(hintRevealed + 1, spaced.length);
            const shown  = spaced.substring(0, hintRevealed);
            const dashes = spaced.substring(hintRevealed).replace(/[^ ]/g, '_');
            hintText.textContent = shown + dashes;
        });

        function checkAnswer() {
            if (answered) return;
            answered = true;
            const isCorrect = norm(input.value) === norm(word.word);
            const count = recordStage3(word.id, isCorrect && !hintUsed);
            const done  = count >= S3_PASS;
            if (done) {
                learned.add(String(word.id));
                addLearnedWord('test-words', String(word.id));
            }

            flipCard(card, isCorrect);
            setTimeout(() => {
                interact.style.display = 'none';
                container.querySelector('#tw-next-wrap').style.display = '';
                const counter = container.querySelector('#tw-s3-counter');
                counter.textContent = done ? `${S3_PASS}/${S3_PASS} · Выучено ✓` : `${count}/${S3_PASS}`;
                counter.classList.toggle('tw-s3-counter--done', done);
            }, 900);
        }

        container.querySelector('#tw-submit').addEventListener('click', checkAnswer);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') checkAnswer(); });
        container.querySelector('#tw-next').addEventListener('click', loadNext);
    }

    // ── All learned ───────────────────────────────────────────
    function renderComplete() {
        const msg = phase3On ? 'Все слова выучены! 🎉'
            : 'Все оставшиеся слова на этапе 3. Включите Phase 3, чтобы продолжить.';
        container.innerHTML = `<div class="tw-wrap">${statsHTML()}<p class="tw-empty">${msg}</p></div>`;
    }

    // ── Entry ─────────────────────────────────────────────────
    let lastWordId = null;
    const seenIds = new Set();

    function loadNext() {
        const pool = getPool();
        if (pool.length === 0) { renderComplete(); return; }
        // В рамках сессии слова не повторяются; когда все показаны — новый круг
        let candidates = pool.filter(w => !seenIds.has(w.id));
        if (candidates.length === 0) {
            seenIds.clear();
            candidates = pool.length > 1 ? pool.filter(w => w.id !== lastWordId) : pool;
        }
        const word = candidates[Math.floor(Math.random() * candidates.length)];
        seenIds.add(word.id);
        lastWordId = word.id;
        hintUsed = false;
        const stage = getState(word.id, progress).stage;
        if (stage === 1) renderStage1(word);
        else if (stage === 2) renderStage2(word);
        else renderStage3(word);
    }

    document.addEventListener('keydown', function onEnter(e) {
        if (e.key !== 'Enter') return;
        // Don't fire when focus is on a text input
        if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
        const nextBtn = container.querySelector('#tw-next');
        if (nextBtn && nextBtn.closest('#tw-next-wrap')?.style.display !== 'none') {
            nextBtn.click();
        }
    });

    // ── Full list modal ───────────────────────────────────────
    function rowHTML(w, badge) {
        const on = favs.has(String(w.id));
        return `<div class="tw-list-row">
            <button class="tw-star${on ? ' tw-star--on' : ''}" data-id="${w.id}" title="Избранное">${on ? '★' : '☆'}</button>
            ${badge ? `<span class="tw-list-badge">${badge}</span>` : ''}
            <span class="tw-list-word">${w.word}</span>
            <button class="tw-info" title="Определение" aria-label="Определение">i</button>
            <p class="tw-list-def" hidden>${w.definition}</p>
        </div>`;
    }

    function openFullList() {
        const inProgress = testWords
            .filter(w => !learned.has(String(w.id)))
            .map(w => ({ w, stage: getState(w.id, progress).stage }))
            .sort((a, b) => a.stage - b.stage || a.w.id - b.w.id);
        const done = testWords.filter(w => learned.has(String(w.id)));

        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay tw-overlay';
        overlay.innerHTML = `
            <div class="modal">
                <div class="modal-header">
                    <h3>Весь список — ${testWords.length} слов</h3>
                    <button class="modal-close">✕</button>
                </div>
                <div class="tw-progress-bar" title="${inProgress.length} / ${done.length}">
                    <div class="tw-progress-blue"  style="width:${(inProgress.length / testWords.length * 100).toFixed(2)}%"></div>
                    <div class="tw-progress-green" style="width:${(done.length / testWords.length * 100).toFixed(2)}%"></div>
                </div>
                <div class="tw-tabs">
                    <button class="tw-tab tw-tab--blue tw-tab--active" data-tab="progress">In progress: ${inProgress.length}</button>
                    <button class="tw-tab tw-tab--green" data-tab="learned">Learned: ${done.length}</button>
                </div>
                <div class="modal-body" id="tw-list-body">
                    <div class="tw-panel" data-panel="progress">
                        ${inProgress.map(x => rowHTML(x.w, 'Phase ' + x.stage)).join('') || '<p class="tw-list-empty">Пусто</p>'}
                    </div>
                    <div class="tw-panel" data-panel="learned" hidden>
                        ${done.map(w => rowHTML(w, '')).join('') || '<p class="tw-list-empty">Пока нет выученных слов</p>'}
                    </div>
                </div>
            </div>`;

        function close() {
            overlay.classList.remove('open');
            document.body.style.overflow = '';
            document.removeEventListener('keydown', onKey);
            setTimeout(() => { overlay.remove(); container.style.visibility = ''; }, 300);
        }
        function onKey(e) { if (e.code === 'Escape') close(); }
        document.addEventListener('keydown', onKey);

        overlay.addEventListener('click', e => {
            if (e.target === overlay || e.target.closest('.modal-close')) { close(); return; }
            const tab = e.target.closest('.tw-tab');
            if (tab) {
                overlay.querySelectorAll('.tw-tab').forEach(t => t.classList.toggle('tw-tab--active', t === tab));
                overlay.querySelectorAll('.tw-panel').forEach(pn => { pn.hidden = pn.dataset.panel !== tab.dataset.tab; });
                overlay.querySelector('#tw-list-body').scrollTop = 0;
                return;
            }
            const info = e.target.closest('.tw-info');
            if (info) {
                const def = info.parentElement.querySelector('.tw-list-def');
                def.hidden = !def.hidden;
                info.classList.toggle('tw-info--on', !def.hidden);
                return;
            }
            const star = e.target.closest('.tw-star');
            if (!star) return;
            const id = star.dataset.id;
            const on = !favs.has(id);
            if (on) { favs.add(id); addLearnedWord(FAV_CAT, id); }
            else    { favs.delete(id); removeLearnedWord(FAV_CAT, id); }
            overlay.querySelectorAll(`.tw-star[data-id="${id}"]`).forEach(b => {
                b.classList.toggle('tw-star--on', on);
                b.textContent = on ? '★' : '☆';
            });
        });
        document.body.appendChild(overlay);
        document.body.style.overflow = 'hidden';
        container.style.visibility = 'hidden';   // 3D-карточка под окном мигает при скролле (compositing bug)
        requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.add('open')));
    }

    container.addEventListener('click', e => {
        if (e.target.closest('#tw-fulllist')) openFullList();
    });

    container.addEventListener('change', e => {
        if (e.target.id !== 'tw-phase3') return;
        phase3On = e.target.checked;
        try { localStorage.setItem('tw-phase3', phase3On ? '1' : '0'); } catch {}
        lastWordId = null;
        loadNext();
    });

    loadNext();
}
