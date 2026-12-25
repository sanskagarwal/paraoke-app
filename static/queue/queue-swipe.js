// Queue page: swipe a row left to reveal Remove (or Cancel while it is being prepared), like a phone music queue.
// Swiping only reveals the button; removing still takes a tap, so a stray swipe can't drop someone's song.

const QUEUE_SWIPE_SLOP_PX = 10;
const QUEUE_SWIPE_REVEAL_PX = 96;

function queueSwipeRows() {
    return Array.from(queueList?.querySelectorAll('.queue-row[data-swipe="true"]') || []);
}

function setQueueRowSwipe(row, offset, { animate = true } = {}) {
    row.classList.toggle('is-swiping', !animate);
    row.classList.toggle('is-swiped', offset < 0);
    row.style.setProperty('--swipe', `${offset}px`);
}

function closeQueueSwipe({ except = null } = {}) {
    for (const row of queueSwipeRows()) {
        if (row !== except && row.classList.contains('is-swiped')) {
            setQueueRowSwipe(row, 0);
        }
    }
    if (!except) {
        queueSwipeOpenId = null;
    }
}

// A changed row is redrawn; keep the open one open.
function restoreQueueSwipeState() {
    if (!queueSwipeOpenId) {
        return;
    }
    const row = queueList?.querySelector(`.queue-row[data-swipe="true"][data-id="${queueSwipeOpenId}"]`);
    if (row) {
        setQueueRowSwipe(row, -QUEUE_SWIPE_REVEAL_PX, { animate: false });
        requestAnimationFrame(() => row.classList.remove('is-swiping'));
    } else {
        queueSwipeOpenId = null;
    }
}

function handleQueueSwipePointerDown(event) {
    if (queueDragState || (event.pointerType === 'mouse' && event.button !== 0)) {
        return;
    }
    const row = event.target.closest('.queue-row');
    if (!row?.classList.contains('is-swiped')) {
        closeQueueSwipe();
    }
    if (!row || row.dataset.swipe !== 'true' || event.target.closest('[data-drag-handle], [data-swipe-action]')) {
        return;
    }
    queueSwipe = {
        row,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        base: row.classList.contains('is-swiped') ? -QUEUE_SWIPE_REVEAL_PX : 0,
        offset: 0,
        active: false,
    };
}

function handleQueueSwipePointerMove(event) {
    if (!queueSwipe || event.pointerId !== queueSwipe.pointerId) {
        return;
    }
    if (queueDragState) {
        queueSwipe = null;
        return;
    }
    const dx = event.clientX - queueSwipe.startX;
    const dy = event.clientY - queueSwipe.startY;
    if (!queueSwipe.active) {
        if (Math.abs(dy) > QUEUE_SWIPE_SLOP_PX && Math.abs(dy) > Math.abs(dx)) {
            queueSwipe = null;
            return;
        }
        if (Math.abs(dx) <= QUEUE_SWIPE_SLOP_PX || Math.abs(dx) < Math.abs(dy) * 1.2) {
            return;
        }
        queueSwipe.active = true;
        cancelQueueDragPending();
        queueSuppressNextClick = true;
    }
    event.preventDefault();
    const maxReveal = queueSwipe.row.getBoundingClientRect().width * 0.6;
    queueSwipe.offset = Math.max(-maxReveal, Math.min(0, queueSwipe.base + dx));
    setQueueRowSwipe(queueSwipe.row, queueSwipe.offset, { animate: false });
}

function finishQueueSwipe(event) {
    if (!queueSwipe || event.pointerId !== queueSwipe.pointerId) {
        return;
    }
    const { row, active, offset, base } = queueSwipe;
    queueSwipe = null;
    if (!active) {
        return;
    }
    setTimeout(() => { queueSuppressNextClick = false; }, 400);
    const open = event.type !== 'pointercancel'
        ? offset < -QUEUE_SWIPE_REVEAL_PX / 2
        : base < 0;
    setQueueRowSwipe(row, open ? -QUEUE_SWIPE_REVEAL_PX : 0);
    queueSwipeOpenId = open ? row.dataset.id : null;
    if (open) {
        navigator.vibrate?.(10);
    }
    if (queueRenderPendingAfterDrag) {
        queueRenderPendingAfterDrag = false;
        updateQueueDisplay(currentQueueState);
    }
}

async function runQueueSwipeAction(button) {
    const row = button.closest('.queue-row');
    const item = currentQueueState.find((candidate) => String(candidate.id) === row?.dataset.id);
    const action = item ? getQueueSwipeAction(item) : null;
    if (!action) {
        return;
    }
    button.disabled = true;
    queueSwipeOpenId = null;
    try {
        await action.run(button);
    } finally {
        button.disabled = false;
        // The row can outlive the action (cancel), so close it and redraw its button.
        setQueueRowSwipe(row, 0);
        invalidateQueueRow(item.id);
    }
}

if (queueList) {
    queueList.addEventListener('pointerdown', handleQueueSwipePointerDown);
    queueList.addEventListener('click', (event) => {
        if (queueSuppressNextClick) {
            // The click that ends a swipe; handleQueueItemCardClick swallows and clears it.
            return;
        }
        const button = event.target.closest('[data-swipe-action]');
        if (button) {
            event.stopPropagation();
            runQueueSwipeAction(button);
        } else if (event.target.closest('.queue-row.is-swiped')) {
            // A tap on an open row just closes it.
            event.stopPropagation();
            closeQueueSwipe();
        }
    }, true);
    window.addEventListener('pointermove', handleQueueSwipePointerMove, { passive: false });
    window.addEventListener('pointerup', finishQueueSwipe);
    window.addEventListener('pointercancel', finishQueueSwipe);
    document.addEventListener('pointerdown', (event) => {
        if (queueSwipeOpenId && !queueList.contains(event.target)) {
            closeQueueSwipe();
        }
    });
}
