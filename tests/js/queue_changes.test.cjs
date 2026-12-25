// Run with: node --test tests/js/queue_changes.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');

const settle = () => new Promise((resolve) => setImmediate(resolve));

function load(fetch) {
    const noop = () => {};
    const context = {
        document: { getElementById: () => null, documentElement: {}, addEventListener: noop },
        window: { addEventListener: noop, setTimeout: (run) => run(), location: { hash: '' } },
        console: { error: noop, warn: noop, log: noop },
        fetch,
        appUrl: (path) => path,
        t: (key) => key,
        API_BASE: '',
        queueList: null,
        mainElement: null,
        queueRemoteSection: null,
        currentQueueState: [],
        queueStateLoaded: false,
        queueRefreshPromise: null,
        queueRefreshPending: false,
        queueChangeSeq: 0,
        queueRequestsInFlight: 0,
        queueRequestChain: Promise.resolve(),
        syncStageControlAvailability: noop,
        syncStageVocalsAvailability: noop,
        syncStageLyricsAvailability: noop,
        updateRemoteNowPlaying: noop,
        syncHomeShelfCards: noop,
        toasts: [],
    };
    context.showQueueToast = (message) => context.toasts.push(message);
    vm.createContext(context);
    vm.runInContext(fs.readFileSync('static/queue/queue-list.js', 'utf8'), context);
    vm.runInContext(fs.readFileSync('static/queue/now-playing.js', 'utf8'), context);
    context.updateMyTurnBanner = noop;
    context.order = () => context.currentQueueState.map((item) => item.id).join(',');
    return context;
}

const queue = () => [
    { id: 1, position: 10, status: 'playing' },
    { id: 2, position: 20, status: 'ready' },
    { id: 3, position: 30, status: 'ready' },
    { id: 4, position: 40, status: 'ready' },
];
const reply = (status, payload) => ({ ok: status < 400, status, json: async () => payload });

test('a move lands where the server would put it, never above the playing song', () => {
    const { getMovedQueuePosition } = load();
    const orderAfter = (id, direction, index) => {
        const position = getMovedQueuePosition(queue(), id, direction, index);
        return position === null ? null : queue()
            .map((item) => (item.id === id ? { ...item, position } : item))
            .sort((a, b) => a.position - b.position)
            .map((item) => item.id)
            .join(',');
    };
    assert.equal(orderAfter(4, 'top'), '1,4,2,3');
    assert.equal(orderAfter(4, 'up'), '1,2,4,3');
    assert.equal(orderAfter(2, 'down'), '1,3,2,4');
    assert.equal(orderAfter(2, 'bottom'), '1,3,4,2');
    assert.equal(orderAfter(2, 'to', 1), '1,3,2,4');
    assert.equal(orderAfter(2, 'up'), null);
    assert.equal(orderAfter(1, 'down'), null);
});

test('a removed song disappears at once and comes back if the server refuses', async () => {
    let answer;
    const page = load((url, options) => (options?.method === 'DELETE'
        ? new Promise((resolve) => { answer = resolve; })
        : Promise.resolve(reply(200, queue()))));
    page.applyQueueState(queue());

    const removal = page.removeSong(3);
    assert.equal(page.order(), '1,2,4');
    await settle();
    answer(reply(500, { detail: 'no' }));
    await removal;
    assert.equal(page.order(), '1,2,3,4');
    assert.deepEqual(page.toasts, ['no']);
});

test('a refresh that started before a change cannot undo it', async () => {
    const loads = [];
    const page = load((url, options) => (options?.method === 'DELETE'
        ? Promise.resolve(reply(200, {}))
        : new Promise((resolve) => loads.push(resolve))));
    page.applyQueueState(queue());

    page.refreshQueue(true);
    await page.removeSong(3);
    loads[0](reply(200, queue()));
    await settle();
    assert.equal(page.order(), '1,2,4');
    assert.equal(loads.length, 2, 'the discarded refresh is repeated');
});

test('the sheet closes on a long pull or a flick, not on a nudge or a push back up', () => {
    const { shouldCloseNowPlaying } = load();
    assert.equal(shouldCloseNowPlaying({ offset: 150, speed: 0 }), true);
    assert.equal(shouldCloseNowPlaying({ offset: 40, speed: 0.8 }), true);
    assert.equal(shouldCloseNowPlaying({ offset: 60, speed: 0.1 }), false);
    assert.equal(shouldCloseNowPlaying({ offset: 150, speed: -0.4 }), false);
});
