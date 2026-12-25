// Queue page: keeps rows on screen between updates, so only changed rows are redrawn and the rest slide into place.
const QUEUE_SLIDE_MS = 240;
const QUEUE_SLIDE_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
let queueBlocks = new Map(); // key -> { html, node }; one entry per row, heading or hint

function prefersReducedMotion() {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

// Where a block sits in the layout, ignoring any slide or drag that is moving it right now.
function queueBlockTop(node) {
    return queueList.getBoundingClientRect().top + queueList.clientTop + node.offsetTop;
}

function stopQueueSlide(node) {
    for (const animation of node.getAnimations?.() || []) {
        if (animation.id === 'queue-slide') {
            animation.cancel();
        }
    }
}

/** Slide a block from the viewport position it was last seen at to where it is now. */
function slideQueueBlock(node, fromTop) {
    stopQueueSlide(node);
    const distance = fromTop - queueBlockTop(node);
    if (Math.abs(distance) < 1 || prefersReducedMotion()) {
        return;
    }
    node.animate(
        [{ transform: `translateY(${distance}px)` }, { transform: 'none' }],
        { id: 'queue-slide', duration: QUEUE_SLIDE_MS, easing: QUEUE_SLIDE_EASING },
    );
}

// Live progress edits a row in place; forget its markup so the next render redraws it.
function invalidateQueueRow(itemId) {
    const block = queueBlocks.get(`row-${itemId}`);
    if (block) {
        block.html = null;
    }
}

function createQueueBlock(html) {
    const template = document.createElement('template');
    template.innerHTML = html.trim();
    return template.content.firstElementChild;
}

function fadeOutQueueBlock(node, { top, left, width }) {
    node.classList.add('is-leaving');
    node.removeAttribute('data-id');
    node.dataset.draggable = 'false';
    node.dataset.swipe = 'false';
    node.setAttribute('aria-hidden', 'true');
    Object.assign(node.style, { top: `${top}px`, left: `${left}px`, width: `${width}px` });
    queueList.append(node);
    const animation = node.animate(
        [{ opacity: 1 }, { opacity: 0, transform: 'scale(0.96)' }],
        { duration: 160, easing: 'ease-out', fill: 'forwards' },
    );
    animation.onfinish = () => node.remove();
    animation.oncancel = () => node.remove();
}

/** Show `blocks` ([{ key, html }], in order), reusing the nodes whose markup did not change. */
function renderQueueBlocks(blocks) {
    const previous = queueBlocks;
    const animate = previous.size > 0 && !document.hidden && !prefersReducedMotion();
    if (!previous.size) {
        queueList.replaceChildren(); // server-rendered rows
    }

    const before = new Map();
    for (const [key, { node }] of previous) {
        before.set(key, {
            seenAt: node.getBoundingClientRect().top,
            dropped: node.style.transform !== '',
            top: node.offsetTop,
            left: node.offsetLeft,
            width: node.offsetWidth,
        });
    }

    const wanted = new Set(blocks.map(({ key }) => key));
    for (const [key, { node }] of previous) {
        node.style.transform = ''; // a dropped row keeps its drag offset until it has been measured
        if (wanted.has(key)) {
            continue;
        }
        if (animate) {
            fadeOutQueueBlock(node, before.get(key));
        } else {
            node.remove();
        }
    }

    queueBlocks = new Map();
    let last = null;
    for (const { key, html } of blocks) {
        const kept = previous.get(key);
        const node = kept?.html === html ? kept.node : createQueueBlock(html);
        if (kept && kept.node !== node) {
            kept.node.replaceWith(node);
        }
        const expected = last ? last.nextElementSibling : queueList.firstElementChild;
        if (node !== expected) {
            queueList.insertBefore(node, expected);
        }
        queueBlocks.set(key, { html, node });
        last = node;
    }

    if (!animate) {
        return;
    }
    for (const [key, { node }] of queueBlocks) {
        const old = before.get(key);
        if (!old) {
            node.animate(
                [{ offset: 0, opacity: 0, transform: 'translateY(0.75rem)' }],
                { duration: QUEUE_SLIDE_MS, easing: QUEUE_SLIDE_EASING },
            );
        } else if (old.dropped || old.top !== node.offsetTop || previous.get(key).node !== node) {
            // An untouched row may still be finishing an earlier slide; leave that running.
            slideQueueBlock(node, old.seenAt);
        }
    }
}
