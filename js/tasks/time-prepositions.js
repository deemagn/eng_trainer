import { timePrepositions } from '../../data/time-prepositions.js';

const OPTIONS = ['in', 'at', 'on'];

export function initTimePrepositionsTask(container) {
    let last = null;
    let correctCount = 0;
    let total = 0;

    function onEnter(e) {
        if (!container.isConnected) { document.removeEventListener('keydown', onEnter); return; }
        if (e.key !== 'Enter') return;
        const wrap = container.querySelector('#tp-next-wrap');
        if (wrap && wrap.style.display !== 'none') container.querySelector('#tp-next').click();
    }
    document.addEventListener('keydown', onEnter);

    function loadNext() {
        const pool = timePrepositions.filter(x => x !== last);
        const item = pool[Math.floor(Math.random() * pool.length)];
        last = item;

        container.innerHTML = `
            <div class="tw-wrap">
                <div class="tw-stats">
                    <div class="tw-stat"><span class="tw-stat-label">Верно</span><span class="tw-stat-value">${correctCount} / ${total}</span></div>
                </div>
                <div class="tw-card-scene">
                    <div class="tw-card" id="tp-card">
                        <div class="tw-card-face">
                            <p class="tw-answer-word">${item.text}</p>
                        </div>
                        <div class="tw-card-face tw-card-back">
                            <p class="tw-answer-word">${item.answer} ${item.text}</p>
                        </div>
                    </div>
                </div>
                <div class="tw-options" id="tp-options">
                    ${OPTIONS.map(o => `<button class="tw-option" data-word="${o}">${o}</button>`).join('')}
                </div>
                <div class="tw-next-wrap" id="tp-next-wrap" style="display:none">
                    <button class="tw-next-btn" id="tp-next">Следующее →</button>
                </div>
            </div>`;

        const card      = container.querySelector('#tp-card');
        const optionsEl = container.querySelector('#tp-options');

        optionsEl.querySelectorAll('.tw-option').forEach(btn => {
            btn.addEventListener('click', () => {
                if (card.classList.contains('tw-flipped')) return;
                const ok = btn.dataset.word === item.answer;
                total++;
                if (ok) correctCount++;

                optionsEl.querySelectorAll('.tw-option').forEach(b => {
                    b.disabled = true;
                    if (b.dataset.word === item.answer) b.classList.add('tw-option--correct');
                    else if (b === btn) b.classList.add('tw-option--wrong');
                });
                setTimeout(() => {
                    card.classList.add('tw-flipped', ok ? 'tw-card--correct' : 'tw-card--wrong');
                }, 300);
                setTimeout(() => {
                    optionsEl.style.display = 'none';
                    container.querySelector('#tp-next-wrap').style.display = '';
                }, 900);
            });
        });

        container.querySelector('#tp-next').addEventListener('click', loadNext);
    }

    loadNext();
}
