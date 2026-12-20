// Run with: node --test tests/js/mini_player.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync('static/mini-player.js', 'utf8');

function element() {
    const listeners = {};
    const classes = new Set();
    const attributes = {};
    const icon = { textContent: '' };
    return {
        hidden: true, disabled: false, textContent: '', style: {}, icon, listeners, classes,
        get src() { return attributes.src || ''; },
        set src(value) { attributes.src = value; },
        getAttribute: (name) => attributes[name] ?? null,
        setAttribute: (name, value) => { attributes[name] = String(value); },
        removeAttribute: (name) => { delete attributes[name]; },
        addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
        querySelector: () => icon,
        classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
    };
}

function load(queueResponse) {
    const ids = ['mini-player', 'mini-player-art', 'mini-player-title', 'mini-player-subtitle', 'mini-player-play', 'mini-player-skip', 'mini-player-progress'];
    const elements = Object.fromEntries(ids.map((id) => [id, element()]));
    const docListeners = {};
    const fetches = [];
    const context = {
        document: {
            hidden: false,
            body: element(),
            getElementById: (id) => elements[id] || null,
            addEventListener: (type, fn) => { (docListeners[type] ||= []).push(fn); },
        },
        window: { KaraokeI18n: { t: (key, params) => (params?.name ? `${key}:${params.name}` : key) } },
        fetch: async (url) => {
            fetches.push(url);
            return { ok: true, json: async () => queueResponse };
        },
        setInterval: () => 1,
        clearInterval() {},
    };
    vm.createContext(context);
    vm.runInContext(source, context);
    const ready = async () => {
        docListeners.DOMContentLoaded.forEach((fn) => fn());
        await new Promise((resolve) => setImmediate(resolve));
    };
    return { context, elements, fetches, ready };
}

test('other pages poll the queue and show what is playing', async () => {
    const { elements, fetches, ready, context } = load([
        { status: 'ready', title: 'Next' },
        { status: 'playing', title: 'Kesariya', requested_by_name: 'Elf 🧝', thumbnail: '/media/k.jpg' },
    ]);
    await ready();
    assert.deepEqual(fetches, ['/api/queue/']);
    assert.equal(elements['mini-player'].hidden, false);
    assert.equal(elements['mini-player-title'].textContent, 'Kesariya');
    assert.equal(elements['mini-player-subtitle'].textContent, 'queue.requested_by:Elf 🧝');
    assert.equal(elements['mini-player-art'].src, '/media/k.jpg');
    assert.equal(elements['mini-player-play'].hidden, true, 'no stage controls without the live connection');
    assert.ok(context.document.body.classes.has('has-mini-player'));
});

test('hidden when nothing is playing', async () => {
    const { elements, ready, context } = load([{ status: 'ready', title: 'Next' }]);
    await ready();
    assert.equal(elements['mini-player'].hidden, true);
    assert.ok(!context.document.body.classes.has('has-mini-player'));
});

test('the queue page drives it live with stage controls', async () => {
    const { elements, fetches, ready, context } = load([]);
    let played = 0;
    context.window.ParaokeMiniPlayer.setLive({ onPlayPause: () => { played += 1; }, onSkip() {} });
    await ready();
    assert.equal(fetches.length, 0, 'live pages do not poll');
    context.window.ParaokeMiniPlayer.update({
        title: 'Tum Hi Ho', subtitle: 'Your turn', paused: true, canPlayPause: true, canSkip: false, progress: 0.25,
    });
    assert.equal(elements['mini-player-play'].hidden, false);
    assert.equal(elements['mini-player-play'].icon.textContent, 'play_arrow');
    assert.equal(elements['mini-player-play'].disabled, false);
    assert.equal(elements['mini-player-skip'].disabled, true);
    assert.equal(elements['mini-player-progress'].style.width, '25%');
    elements['mini-player-play'].listeners.click[0]();
    assert.equal(played, 1);
});
