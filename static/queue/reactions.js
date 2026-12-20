// Queue page: Reaction bar on the phone.
const REACTION_CLIENT_COOLDOWN_MS = 350;
let lastReactionSentAt = 0;

function updateReactionBar() {
    const bar = document.getElementById('reaction-bar');
    if (!bar) return;
    bar.classList.toggle('hidden', !stageRemoteHasPlayingItem);
    document.body.classList.toggle('has-reaction-bar', stageRemoteHasPlayingItem);
}

document.getElementById('reaction-bar')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-reaction]');
    if (!button) return;
    const now = Date.now();
    if (now - lastReactionSentAt < REACTION_CLIENT_COOLDOWN_MS) return;
    const sent = queueWebSocket?.send({
        type: 'reaction',
        data: { reaction: button.dataset.reaction, name: getCurrentSingerName() },
    });
    if (!sent) return;
    lastReactionSentAt = now;
    popReactionButton(button);
});

const REACTION_POP_COLORS = ['#ff4d6d', '#ffd84f', '#3ce36a', '#9fe7ff', '#ffffff'];

function popReactionButton(button) {
    button.classList.remove('is-sent');
    // Restart the pop animation on quick repeat taps.
    void button.offsetWidth;
    button.classList.add('is-sent');
    window.setTimeout(() => button.classList.remove('is-sent'), 450);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const burst = document.createElement('span');
    burst.className = 'reaction-bar__burst';
    for (let index = 0; index < 8; index += 1) {
        const angle = (index / 8) * Math.PI * 2 + Math.random() * 0.4;
        const distance = 22 + Math.random() * 12;
        const dot = document.createElement('span');
        dot.style.background = REACTION_POP_COLORS[index % REACTION_POP_COLORS.length];
        dot.style.setProperty('--dx', `${(Math.cos(angle) * distance).toFixed(1)}px`);
        dot.style.setProperty('--dy', `${(Math.sin(angle) * distance).toFixed(1)}px`);
        burst.appendChild(dot);
    }
    button.appendChild(burst);
    window.setTimeout(() => burst.remove(), 600);
}
