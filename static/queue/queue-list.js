// Queue page: Rendering the queue, item actions sheet, drag to reorder, turn banner, tabs and queue state.
queueList?.addEventListener('click', handleQueueItemCardClick);

async function refreshQueue(force = false) {
    // Don't refresh if user is actively searching or typing
    if (!force && (document.activeElement === searchInput || 
        searchInput.value.trim().length > 0 || 
        searchResults.children.length > 0)) {
        return;
    }

    if (queueRefreshPromise) {
        queueRefreshPending = queueRefreshPending || force;
        return queueRefreshPromise;
    }

    queueRefreshPromise = (async () => {
        const changeSeq = queueChangeSeq;
        try {
            const response = await fetch(`${API_BASE}/api/queue/`);
            if (!response.ok) {
                throw new Error(`Queue refresh failed: ${response.status}`);
            }
            const serverQueue = await response.json();
            if (queueRequestsInFlight || changeSeq !== queueChangeSeq) {
                // Something changed while this was loading; showing it would undo that for a moment.
                queueRefreshPending = queueRefreshPending || !queueRequestsInFlight;
                return;
            }
            applyQueueState(serverQueue);
        } catch (error) {
            console.error('Refresh queue error:', error);
        } finally {
            queueRefreshPromise = null;
            if (queueRefreshPending) {
                queueRefreshPending = false;
                window.setTimeout(() => {
                    refreshQueue(true);
                }, 0);
            }
        }
    })();

    return queueRefreshPromise;
}

function updateQueueDisplay(queue) {
    if (!queueList) return;
    if (queueDragState || queueSwipe?.active) {
        queueRenderPendingAfterDrag = true;
        return;
    }
    cancelQueueDragPending();

    const focusedHandleId = queueList.contains(document.activeElement) ? document.activeElement.dataset?.dragHandle : null;
    renderQueueBlocks(getQueueBlocks(queue));
    window.KaraokeTaskProgress?.sync(queueList);
    if (focusedHandleId && document.activeElement?.dataset?.dragHandle !== focusedHandleId) {
        queueList.querySelector(`[data-drag-handle="${focusedHandleId}"]`)?.focus();
    }
    restoreQueueSwipeState();
    updateNowProgressUi();
}

// Everything in the list, in order, as { key, html } for renderQueueBlocks.
function getQueueBlocks(queue) {
    if (queue.length === 0) {
        return [{
            key: 'empty',
            html: `
            <div class="text-center py-12">
                <div class="w-20 h-20 mx-auto mb-4 rounded-full bg-surface-container flex items-center justify-center">
                    <span class="material-symbols-outlined text-4xl text-on-surface-variant">queue_music</span>
                </div>
                <p class="text-on-surface-variant text-lg font-medium">${t('queue.empty')}</p>
                <p class="text-on-surface-variant/60 text-sm">${t('queue.add_started')}</p>
            </div>`,
        }];
    }
    const layout = getQueueLayout(queue);
    const waiting = [...layout.upcoming, ...layout.failed];
    const row = (item) => ({ key: `row-${item.id}`, html: renderQueueStageItem(item, layout) });
    const blocks = [];
    if (layout.playing.length) {
        blocks.push({ key: 'playing', html: `<p class="queue-section-label">${escapeHtml(t('queue.now_playing'))}</p>` });
        blocks.push(...layout.playing.map(row));
    }
    if (waiting.length) {
        blocks.push({ key: 'up-next', html: `<div class="queue-section-header"><p class="queue-section-label">${escapeHtml(t('queue.up_next'))}</p><span class="queue-section-meta">${escapeHtml(upNextSummary(layout.upcoming))}</span></div>` });
        if (canEditQueue && layout.upcoming.length > 1) {
            blocks.push({ key: 'hint', html: `<p class="px-1 text-[11px] text-on-surface-variant/70">${escapeHtml(t('queue.tap_hold_hint'))}</p>` });
        }
        blocks.push(...waiting.map(row));
    }
    return blocks;
}

// "6 songs · ~24 min" — total length of songs still to come.
function upNextSummary(upcoming) {
    const count = upcoming.length;
    const parts = [count === 1 ? t('queue.songs_count_one') : t('queue.songs_count', { count })];
    const seconds = upcoming.reduce((total, item) => total + (Number(item.duration_seconds) || 0), 0);
    if (seconds >= 60) {
        parts.push(t('queue.minutes_total', { minutes: Math.round(seconds / 60) }));
    }
    return parts.join(' · ');
}

// Upcoming songs keep queue order; failed ones are shown last since they can't play.
// "Next" marks the first ready song, because skip promotes the next ready song.
function getQueueLayout(queue) {
    const playing = queue.filter((item) => item.status === 'playing');
    const movable = queue.filter((item) => item.status !== 'playing');
    const upcoming = movable.filter((item) => item.status !== 'failed');
    const failed = movable.filter((item) => item.status === 'failed');
    const nextReady = upcoming.find((item) => item.status === 'ready');
    return {
        playing,
        movable,
        upcoming,
        failed,
        nextReadyId: nextReady ? String(nextReady.id) : null,
        upcomingIndexById: new Map(upcoming.map((item, index) => [String(item.id), index])),
    };
}

// What a left swipe reveals on a row, if anything.
function getQueueSwipeAction(item) {
    if (item.status === 'playing') {
        return null;
    }
    if (item.can_cancel_task) {
        return { icon: 'close', label: t('queue.cancel_task'), run: (button) => cancelTask(item.task_id, button) };
    }
    if (item.can_remove) {
        return { icon: 'delete', label: t('queue.remove'), run: () => removeSong(item.id) };
    }
    return null;
}

function renderQueueStageItem(item, layout) {
    const isPlaying = item.status === 'playing';
    const isFailed = item.status === 'failed';
    const isProcessing = ['downloading', 'processing'].includes(item.status);
    const thumbnail = escapeHtml(appUrl(item.thumbnail || '/static/karaoke-icon.png'));
    const canReorder = canEditQueue && !isPlaying && !isFailed;
    let statusHtml = '';
    if (isProcessing) {
        statusHtml = renderQueueProgressBlock(item);
    } else if (!isPlaying && item.status !== 'ready') {
        statusHtml = renderQueueStatusChip(item);
    } else if (String(item.id) === layout.nextReadyId) {
        statusHtml = `<span class="queue-status-chip queue-status-next"><span class="material-symbols-outlined text-[13px]">skip_next</span>${escapeHtml(t('queue.next_chip'))}</span>`;
    }
    const isMine = isMyQueueItem(item);
    const name = isMine
        ? `<span class="queue-mine-chip">${escapeHtml(t('queue.you'))}</span>`
        : (item.requested_by_name ? `<span>${escapeHtml(item.requested_by_name)}</span>` : '');
    const who = name && `${window.ParaokeGuestLooks.badge(item.requested_by_look)}${name}`;
    const subtitle = [who, item.artist ? escapeHtml(item.artist) : ''].filter(Boolean).join('<span aria-hidden="true"> · </span>');
    const duration = Number(item.duration_seconds) > 0 && !isProcessing
        ? `<span class="queue-row-duration">${formatClock(Number(item.duration_seconds))}</span>`
        : '';
    const handle = canReorder
        ? `<button type="button" class="queue-drag-handle" data-drag-handle="${item.id}" aria-label="${escapeHtml(t('queue.drag_handle', { title: item.title }))}" title="${escapeHtml(t('queue.drag_handle', { title: item.title }))}"><span class="material-symbols-outlined">drag_indicator</span></button>`
        : '';
    const swipeAction = getQueueSwipeAction(item);
    const swipeHtml = swipeAction
        ? `<button type="button" class="queue-swipe-action" data-swipe-action tabindex="-1" aria-hidden="true"><span class="material-symbols-outlined">${swipeAction.icon}</span><span class="queue-swipe-action__label">${escapeHtml(swipeAction.label)}</span></button>`
        : '';
    const isTappable = getQueueItemActions(item, layout).length > 0;
    return `
        <article class="queue-item queue-stage-item queue-row ${isPlaying ? 'queue-stage-item-playing' : ''} ${isMine ? 'is-mine' : ''} ${isFailed ? 'opacity-70' : ''} ${isTappable ? 'cursor-pointer' : ''}" data-id="${item.id}" data-media-id="${item.media_id ?? ''}" data-task-id="${item.task_id ?? ''}" data-status="${item.status}" data-draggable="${canReorder ? 'true' : 'false'}" data-swipe="${swipeAction ? 'true' : 'false'}" data-processing-progress="${item.processing_progress ?? ''}" data-processing-label="${escapeHtml(item.processing_label || '')}">
            ${swipeHtml}
            <div class="queue-row__body">
                <div class="queue-cover ${isPlaying ? 'queue-cover-playing' : ''}"><img src="${thumbnail}" alt="" draggable="false" class="pointer-events-none h-full w-full object-cover" onerror="this.parentElement.innerHTML='<span class=\\'material-symbols-outlined text-2xl text-on-surface-variant\\'>music_note</span>'">${isPlaying ? `<span class="queue-playing-equalizer queue-cover-equalizer" aria-label="${escapeHtml(t('queue.playing'))}"><span></span><span></span><span></span></span>` : ''}</div>
                <div class="min-w-0 flex-1">
                    <h4 class="queue-row-title">${escapeHtml(item.title)}</h4>
                    ${subtitle ? `<p class="queue-row-subtitle">${subtitle}</p>` : ''}
                    ${statusHtml}
                </div>
                ${duration || handle ? `<div class="queue-row-trailing">${duration}${handle}</div>` : ''}
            </div>
        </article>`;
}

function getQueueItemActions(item, layout) {
    const actions = [];
    const isPlaying = item.status === 'playing';
    const upcomingIndex = layout.upcomingIndexById.get(String(item.id));
    const isUpcoming = upcomingIndex !== undefined;
    if (isPlaying) {
        actions.push({ icon: 'lyrics', label: t('queue.lyrics_on_phone'), href: appUrl('/queue/lyrics'), primary: true });
    }
    if (canEditQueue && isUpcoming) {
        if (item.status === 'ready') {
            actions.push({ icon: 'play_arrow', label: t('stage.play_now'), primary: true, run: (button) => playQueueItemNow(item.id, button) });
        }
        if (upcomingIndex > 0) {
            actions.push({ icon: 'vertical_align_top', label: t('queue.play_next'), run: () => moveSong(item.id, 'top') });
        }
        if (upcomingIndex < layout.upcoming.length - 1) {
            actions.push({ icon: 'vertical_align_bottom', label: t('queue.move_to_end'), run: () => moveSong(item.id, 'bottom') });
        }
    }
    if (item.can_retry_task) {
        actions.push({ icon: 'refresh', label: t('common.retry'), primary: !actions.some((action) => action.primary), run: (button) => retryTask(item.task_id, button) });
    }
    if (item.can_cancel_task) {
        actions.push({ icon: 'close', label: t('queue.cancel_task'), danger: true, run: (button) => cancelTask(item.task_id, button) });
    } else if (item.can_remove && !isPlaying) {
        actions.push({ icon: 'delete', label: t('queue.remove'), danger: true, run: () => removeSong(item.id) });
    }
    if (isAdminUser) {
        const mediaId = Number(item.media_id);
        const taskId = Number(item.task_id);
        if (['ready', 'completed', 'playing'].includes(item.status) && Number.isFinite(mediaId) && mediaId > 0) {
            actions.push({ icon: 'info', label: t('common.details'), run: () => openQueueMediaItem(mediaId) });
        } else if (Number.isFinite(taskId) && taskId > 0) {
            actions.push({ icon: 'info', label: t('common.details'), run: () => openQueueTaskInMedia(taskId) });
        }
    }
    return actions;
}

const queueItemSheet = document.getElementById('queue-item-sheet');
let queueItemSheetActions = [];

function openQueueItemSheet(title, subtitle, actions) {
    if (!queueItemSheet || !actions.length) {
        return;
    }
    queueItemSheetActions = actions;
    document.getElementById('queue-item-sheet-title').textContent = title || '';
    document.getElementById('queue-item-sheet-subtitle').textContent = subtitle || '';
    document.getElementById('queue-item-sheet-actions').innerHTML = actions.map((action, index) => {
        const tone = action.primary ? 'queue-sheet-action-primary' : action.danger ? 'queue-sheet-action-danger' : '';
        const body = `<span class="material-symbols-outlined">${action.icon}</span><span>${escapeHtml(action.label)}</span>`;
        return action.href
            ? `<a class="queue-sheet-action ${tone}" href="${escapeHtml(action.href)}">${body}</a>`
            : `<button type="button" class="queue-sheet-action ${tone}" data-sheet-action="${index}">${body}</button>`;
    }).join('');
    queueItemSheet.classList.remove('hidden');
    queueItemSheet.classList.add('flex');
}

function closeQueueItemSheet() {
    if (!queueItemSheet) {
        return;
    }
    queueItemSheet.classList.add('hidden');
    queueItemSheet.classList.remove('flex');
    queueItemSheetActions = [];
}

document.getElementById('queue-item-sheet-actions')?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-sheet-action]');
    const action = button ? queueItemSheetActions[Number(button.dataset.sheetAction)] : null;
    if (!action?.run) {
        return;
    }
    button.disabled = true;
    try {
        await action.run(button);
    } finally {
        closeQueueItemSheet();
    }
});
document.getElementById('queue-item-sheet-backdrop')?.addEventListener('click', closeQueueItemSheet);
document.getElementById('queue-item-sheet-cancel')?.addEventListener('click', closeQueueItemSheet);
window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && queueItemSheet && !queueItemSheet.classList.contains('hidden')) {
        closeQueueItemSheet();
    }
});

function openQueueTaskInMedia(taskId) {
    const numericTaskId = Number(taskId);
    if (!Number.isFinite(numericTaskId) || numericTaskId <= 0) {
        return;
    }
    const targetUrl = new URL(appUrl('/media'), window.location.origin);
    targetUrl.searchParams.set('task_id', String(numericTaskId));
    targetUrl.hash = 'media-task-panel';
    window.location.assign(targetUrl.toString());
}

function openQueueMediaItem(mediaId) {
    const numericMediaId = Number(mediaId);
    if (!Number.isFinite(numericMediaId) || numericMediaId <= 0) {
        return;
    }
    const targetUrl = new URL(appUrl('/media'), window.location.origin);
    targetUrl.searchParams.set('media_id', String(numericMediaId));
    window.location.assign(targetUrl.toString());
}

function handleQueueItemCardClick(event) {
    if (!queueList) {
        return;
    }
    if (queueSuppressNextClick) {
        queueSuppressNextClick = false;
        return;
    }
    const queueItem = event.target.closest('.queue-item');
    if (!queueItem || !queueList.contains(queueItem)) {
        return;
    }
    if (event.target.closest('button, a, input, select, textarea, label, [role="button"], [role="slider"]')) {
        return;
    }
    const item = currentQueueState.find((candidate) => String(candidate.id) === queueItem.dataset.id);
    if (!item) {
        return;
    }
    const subtitle = item.requested_by_name || item.artist || '';
    openQueueItemSheet(item.title, subtitle, getQueueItemActions(item, getQueueLayout(currentQueueState)));
}

// Long-press a row to drag it; a quick swipe still scrolls the page.
const QUEUE_DRAG_HOLD_MS = 350;
const QUEUE_DRAG_SLOP_PX = 8;

function cancelQueueDragPending() {
    if (queueDragPending) {
        clearTimeout(queueDragPending.timer);
        queueDragPending = null;
    }
}

function handleQueueDragPointerDown(event) {
    if (!canEditQueue || queueDragState || (event.pointerType === 'mouse' && event.button !== 0)) {
        return;
    }
    const row = event.target.closest('.queue-stage-item[data-draggable="true"]');
    if (!row) {
        return;
    }
    cancelQueueDragPending();
    const pending = { row, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY };
    // The ≡ handle drags straight away; the rest of the row needs a long press so it can still scroll and swipe.
    if (event.target.closest('[data-drag-handle]')) {
        event.preventDefault();
        startQueueDrag(pending);
        return;
    }
    if (event.target.closest('button, a')) {
        return;
    }
    pending.timer = setTimeout(() => {
        if (queueDragPending === pending) {
            queueDragPending = null;
            startQueueDrag(pending);
        }
    }, QUEUE_DRAG_HOLD_MS);
    queueDragPending = pending;
}

function startQueueDrag(pending) {
    const { row, startY } = pending;
    if (!row.isConnected) {
        return;
    }
    // A long-press turns into a drag; it must not also swipe the row open.
    queueSwipe = null;
    stopQueueSlide(row);
    const rect = row.getBoundingClientRect();
    queueDragState = {
        row,
        pointerId: pending.pointerId,
        grabOffset: startY - rect.top,
        originalNextId: nextDraggableRow(row)?.dataset.id ?? null,
        lastY: startY,
    };
    try {
        row.setPointerCapture?.(pending.pointerId);
    } catch (_) {
        // Pointer may already be gone.
    }
    row.classList.add('is-dragging');
    navigator.vibrate?.(15);
    queueSuppressNextClick = true;
}

function draggableRows() {
    return Array.from(queueList?.querySelectorAll('.queue-stage-item[data-draggable="true"]') || []);
}

function nextDraggableRow(row) {
    const rows = draggableRows();
    return rows[rows.indexOf(row) + 1] || null;
}

function previousDraggableRow(row) {
    const rows = draggableRows();
    return rows[rows.indexOf(row) - 1] || null;
}

function positionDraggedRow(clientY) {
    const { row, grabOffset } = queueDragState;
    const top = clientY - grabOffset;
    // Neighbours glide aside, so compare with where they will settle rather than where they are drawn.
    const middleOf = (neighbor) => queueBlockTop(neighbor) + neighbor.offsetHeight / 2;
    const swapWith = (neighbor, place) => {
        const seenAt = neighbor.getBoundingClientRect().top;
        place();
        slideQueueBlock(neighbor, seenAt);
    };
    let previous = previousDraggableRow(row);
    while (previous && top < middleOf(previous)) {
        const neighbor = previous;
        swapWith(neighbor, () => neighbor.before(row));
        previous = previousDraggableRow(row);
    }
    let next = nextDraggableRow(row);
    while (next && top + row.offsetHeight > middleOf(next)) {
        const neighbor = next;
        swapWith(neighbor, () => neighbor.after(row));
        next = nextDraggableRow(row);
    }
    row.style.transform = `translateY(${top - queueBlockTop(row)}px)`;
}

function handleQueueDragPointerMove(event) {
    if (queueDragPending && event.pointerId === queueDragPending.pointerId) {
        const moved = Math.hypot(event.clientX - queueDragPending.startX, event.clientY - queueDragPending.startY);
        if (moved > QUEUE_DRAG_SLOP_PX) {
            cancelQueueDragPending();
        }
        return;
    }
    if (!queueDragState || event.pointerId !== queueDragState.pointerId) {
        return;
    }
    event.preventDefault();
    queueDragState.lastY = event.clientY;
    positionDraggedRow(event.clientY);
    const edge = 72;
    if (event.clientY < edge) {
        window.scrollBy(0, -12);
    } else if (event.clientY > window.innerHeight - edge) {
        window.scrollBy(0, 12);
    }
}

function finishQueueDrag(event) {
    if (queueDragPending && event.pointerId === queueDragPending.pointerId) {
        cancelQueueDragPending();
        return;
    }
    if (!queueDragState || event.pointerId !== queueDragState.pointerId) {
        return;
    }
    const { row, originalNextId } = queueDragState;
    row.classList.remove('is-dragging');
    const next = nextDraggableRow(row);
    const previous = previousDraggableRow(row);
    const changed = (next?.dataset.id ?? null) !== originalNextId;
    queueDragState = null;
    // Clear the click guard after this event loop turn in case no click follows (touch cancel).
    setTimeout(() => { queueSuppressNextClick = false; }, 400);

    if (changed && event.type !== 'pointercancel') {
        const others = currentQueueState.filter((item) => item.status !== 'playing' && String(item.id) !== row.dataset.id);
        const indexOf = (id) => others.findIndex((item) => String(item.id) === String(id));
        const target = next ? indexOf(next.dataset.id) : indexOf(previous?.dataset.id) + 1;
        if (target >= 0) {
            moveSongTo(row.dataset.id, target);
        }
    }
    queueRenderPendingAfterDrag = false;
    updateQueueDisplay(currentQueueState);
}

if (queueList) {
    queueList.addEventListener('pointerdown', handleQueueDragPointerDown);
    queueList.addEventListener('keydown', (event) => {
        const handle = event.target.closest('[data-drag-handle]');
        if (!handle || !['ArrowUp', 'ArrowDown'].includes(event.key)) {
            return;
        }
        event.preventDefault();
        moveSongStep(handle.dataset.dragHandle, event.key === 'ArrowUp' ? -1 : 1);
    });
    queueList.addEventListener('contextmenu', (event) => {
        if (queueDragPending || queueDragState) event.preventDefault();
    });
    window.addEventListener('pointermove', handleQueueDragPointerMove, { passive: false });
    window.addEventListener('pointerup', finishQueueDrag);
    window.addEventListener('pointercancel', finishQueueDrag);
    // Stop the page from scrolling while a row is being dragged on touch screens.
    window.addEventListener('touchmove', (event) => {
        if (queueDragState) event.preventDefault();
    }, { passive: false });
}

function getMySingerName() {
    return sanitizePresenceValue(getCookieValue('karaoke_singer'), 40)
        || sanitizePresenceValue(mainElement?.dataset.singerName, 40)
        || '';
}

function isMyQueueItem(item) {
    const myName = getMySingerName();
    return Boolean(myName && item?.requested_by_name && item.requested_by_name === myName);
}

function renderQueueStatusChip(item) {
    const status = getStatusInfo(item.status);
    if (item.status === 'failed') {
        return `<span class="queue-status-chip queue-status-failed">${status.icon}${escapeHtml(t('queue.status_failed_plain'))}</span>`;
    }
    if (item.status === 'ready') {
        return `<span class="queue-status-chip queue-status-ready">${status.icon}${escapeHtml(t('queue.status_ready_plain'))}</span>`;
    }
    const ahead = Number(item.processing_ahead);
    if (item.status === 'pending' && Number.isFinite(ahead)) {
        const label = ahead > 0 ? t('queue.waiting_ahead', { count: ahead }) : t('queue.getting_ready');
        return `<span class="queue-status-chip queue-status-waiting"><span class="material-symbols-outlined text-[13px]">${ahead > 0 ? 'hourglass_top' : 'auto_fix_high'}</span>${escapeHtml(label)}</span>`;
    }
    return `<span class="queue-status-chip queue-status-waiting">${escapeHtml(status.label)}</span>`;
}

function updateMyTurnBanner(queue) {
    const banner = document.getElementById('queue-my-turn');
    if (!banner) {
        return;
    }
    const playing = queue.find((item) => item.status === 'playing');
    const upcoming = queue.filter((item) => !['playing', 'failed', 'completed'].includes(item.status));
    const myIndex = upcoming.findIndex(isMyQueueItem);
    let state = 'none';
    let text = t('queue.turn_none');
    if (playing && isMyQueueItem(playing)) {
        state = 'singing';
        text = t('queue.turn_singing');
    } else if (myIndex === 0) {
        state = 'next';
        text = t('queue.turn_next');
    } else if (myIndex > 0) {
        state = 'in_n';
        text = t('queue.turn_in_n', { count: myIndex + 1 });
    }
    banner.dataset.turnState = state;
    banner.textContent = text;
    banner.classList.toggle('text-primary', state === 'singing' || state === 'next');
    banner.classList.toggle('text-on-surface-variant', state === 'none' || state === 'in_n');
}

function updateRemoteNowPlaying(queue) {
    const playing = queue.find((item) => item.status === 'playing');
    const titleEl = document.getElementById('remote-now-title');
    const singerEl = document.getElementById('remote-now-singer');
    const lyricsLink = document.getElementById('remote-lyrics-link');
    if (titleEl) {
        titleEl.textContent = playing ? playing.title : t('queue.nothing_playing');
    }
    if (singerEl) {
        singerEl.textContent = playing
            ? (isMyQueueItem(playing)
                ? t('queue.turn_singing')
                : playing.requested_by_name
                    ? t('queue.requested_by', { name: playing.requested_by_name })
                    : (playing.artist || ''))
            : '';
    }
    const lookEl = document.getElementById('remote-now-look');
    if (lookEl) {
        lookEl.innerHTML = playing?.requested_by_name ? window.ParaokeGuestLooks.badge(playing.requested_by_look) : '';
    }
    lyricsLink?.classList.toggle('hidden', !playing);
    updateMiniPlayer();
}

/** Queue a library song and start preparing it. Throws an Error carrying the HTTP `status`. */
async function queueLibrarySong({ mediaItemId, title, artist, isKaraoke = false }) {
    const response = await fetch(`${API_BASE}/api/queue/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            media_item_id: mediaItemId,
            title,
            artist: artist || undefined,
            is_karaoke: isKaraoke,
        }),
    });
    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw Object.assign(new Error(error.detail || t('media.queue_failed')), { status: response.status });
    }
    const item = await response.json();
    showAddedQueueItem(item);
    return item;
}

// Show a song the server just accepted, and start preparing it without holding up the page.
function showAddedQueueItem(item) {
    if (!queueStateLoaded || !upsertQueueItemState(item)) {
        refreshQueue(true);
    }
    fetch(`${API_BASE}/api/queue/${item.id}/process`, { method: 'POST' }).catch((processError) => {
        logger.warn('Processing trigger failed (will be retried):', processError);
    });
}

// "remote" opens the Now Playing sheet over the queue; anything else shows the queue.
function setQueueTab(tab) {
    const nextTab = tab === 'remote' ? 'remote' : 'queue';
    if (mainElement && mainElement.dataset.activeTab !== nextTab) {
        mainElement.dataset.activeTab = nextTab;
        if (nextTab === 'remote') {
            slideNowPlayingIn();
        } else {
            slideNowPlayingAway();
        }
    }
    document.documentElement.classList.toggle('now-playing-open', nextTab === 'remote');
}

function syncQueueTabFromHash() {
    setQueueTab(window.location.hash.replace('#', ''));
}

window.addEventListener('hashchange', () => {
    const wasOpen = mainElement?.dataset.activeTab === 'remote';
    syncQueueTabFromHash();
    const isOpen = mainElement?.dataset.activeTab === 'remote';
    // Opened by a tap on this page, so closing can go back instead of stacking history.
    nowPlayingOpenedInPage = isOpen && (wasOpen ? nowPlayingOpenedInPage : true);
});


window.addEventListener('karaoke:singer-name-changed', () => {
    if (!queueStateLoaded) {
        return;
    }
    updateQueueDisplay(currentQueueState);
    updateMyTurnBanner(currentQueueState);
    updateRemoteNowPlaying(currentQueueState);
});

function getStatusInfo(status) {
    switch(status) {
        case 'playing':
            return {
                icon: '<span class="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>',
                label: t('queue.playing'),
                bgClass: 'bg-primary/10 border border-primary/20',
                textClass: 'text-primary'
            };
        case 'processing':
            return {
                icon: '<span class="material-symbols-outlined text-[12px] text-tertiary animate-spin">auto_fix_high</span>',
                label: t('queue.processing_ai'),
                bgClass: 'bg-tertiary/10 border border-tertiary/20',
                textClass: 'text-tertiary'
            };
        case 'downloading':
            return {
                icon: '<span class="material-symbols-outlined text-[12px] text-tertiary animate-pulse">download</span>',
                label: t('queue.downloading'),
                bgClass: 'bg-tertiary/10 border border-tertiary/20',
                textClass: 'text-tertiary'
            };
        case 'failed':
            return {
                icon: '<span class="material-symbols-outlined text-[12px] text-error">error</span>',
                label: t('common.failed'),
                bgClass: 'bg-error/10 border border-error/20',
                textClass: 'text-error'
            };
        case 'ready':
            return {
                icon: '<span class="w-1.5 h-1.5 rounded-full bg-secondary"></span>',
                label: t('common.ready'),
                bgClass: 'bg-secondary/10 border border-secondary/20',
                textClass: 'text-secondary'
            };
        default:
            return {
                icon: '',
                label: t('queue.in_queue'),
                bgClass: 'bg-on-surface/5 border border-on-surface/10',
                textClass: 'text-on-surface-variant'
            };
    }
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function getQueueProgressLabel(item) {
    if (!isAdminUser) {
        return t('queue.getting_ready');
    }
    const label = item?.processing_label_key
        ? t(item.processing_label_key, item.processing_label_args || {})
        : (item?.processing_label || item?.processing_stage || t('queue.processing_ai'));
    const stepIndex = Number(item?.processing_step_index);
    const stepTotal = Number(item?.processing_step_total);
    if (Number.isFinite(stepIndex) && Number.isFinite(stepTotal) && stepIndex > 0 && stepTotal > 0) {
        return t('task.progress_step', {
            label,
            current: stepIndex,
            total: stepTotal,
        });
    }
    return label;
}

function renderQueueProgressBlock(item) {
    const isActive = ['downloading', 'processing'].includes(item.status);
    if (!isActive) {
        return '';
    }
    const progressValue = item.processing_progress;
    const percent = Number.isFinite(Number(progressValue)) ? Number(progressValue) : 0;
    const label = getQueueProgressLabel(item);
    const mode = item.processing_mode || '';
    const separator = mode === 'indeterminate' ? '' : ' • ';
    return `
        <div class="mt-2 max-w-xs" data-task-progress-key="queue-${item.id}" data-task-progress-status="${escapeHtml(item.status)}" data-task-progress-stage="${escapeHtml(item.processing_stage || '')}" data-task-progress-mode="${escapeHtml(mode)}" data-task-progress-reported-percent="${Math.max(0, Math.min(100, percent))}" data-task-progress-label="${escapeHtml(label)}">
            <div class="h-1.5 overflow-hidden rounded-full bg-surface-container-highest" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.max(0, Math.min(100, percent))}">
                <div class="h-full rounded-full bg-tertiary transition-all duration-300 ease-out" data-task-progress-fill style="width: ${Math.max(0, Math.min(100, percent))}%"></div>
            </div>
            <p class="mt-1 text-[10px] text-on-surface-variant"><span data-task-progress-label-text>${escapeHtml(label)}</span><span data-task-progress-separator>${separator}</span><span data-task-progress-percent-text class="${mode === 'indeterminate' ? 'hidden' : ''}">${escapeHtml(String(percent))}%</span></p>
        </div>
    `;
}

function normalizeQueueItem(item) {
    if (!item || typeof item !== 'object') {
        return null;
    }
    return {
        ...item,
        id: Number(item.id),
        position: Number.isFinite(Number(item.position)) ? Number(item.position) : 0,
    };
}

function sortQueueItems(queue) {
    return [...queue].sort((a, b) => {
        const positionDelta = Number(a?.position || 0) - Number(b?.position || 0);
        if (positionDelta !== 0) {
            return positionDelta;
        }
        return Number(a?.id || 0) - Number(b?.id || 0);
    });
}

function applyQueueState(queue, { render = true } = {}) {
    const normalized = Array.isArray(queue)
        ? sortQueueItems(queue.map(normalizeQueueItem).filter(Boolean))
        : [];
    currentQueueState = normalized;
    queueStateLoaded = true;
    syncStageControlAvailability(currentQueueState);
    syncStageVocalsAvailability(currentQueueState);
    syncStageLyricsAvailability(currentQueueState);
    if (render) {
        updateQueueDisplay(currentQueueState);
    }
    updateMyTurnBanner(currentQueueState);
    updateRemoteNowPlaying(currentQueueState);
    syncHomeShelfCards();
}

function updateQueueState(mutator, options = {}) {
    queueChangeSeq += 1;
    const snapshot = sortQueueItems(currentQueueState.map((item) => ({ ...item })));
    const nextQueue = mutator(snapshot);
    applyQueueState(Array.isArray(nextQueue) ? nextQueue : snapshot, options);
}

function upsertQueueItemState(item) {
    const normalized = normalizeQueueItem(item);
    if (!normalized) {
        return false;
    }
    let needsLineRefresh = false;
    updateQueueState((queue) => {
        const index = queue.findIndex((entry) => entry.id === normalized.id);
        if (index >= 0) {
            const previous = queue[index];
            const merged = { ...previous, ...normalized };
            if (normalized.processing_ahead == null && previous.processing_ahead != null && merged.status === previous.status) {
                merged.processing_ahead = previous.processing_ahead;
            }
            needsLineRefresh = merged.status !== previous.status
                || (merged.status === 'pending' && merged.position !== previous.position);
            queue[index] = merged;
        } else {
            queue.push(normalized);
            needsLineRefresh = true;
        }
        return queue;
    });
    if (needsLineRefresh) {
        scheduleProcessingLineRefresh();
    }
    return true;
}

let processingLineRefreshTimer = null;

// Websocket payloads don't carry each song's place in the processing line, so re-fetch it.
function scheduleProcessingLineRefresh() {
    if (processingLineRefreshTimer) {
        clearTimeout(processingLineRefreshTimer);
    }
    processingLineRefreshTimer = setTimeout(() => {
        processingLineRefreshTimer = null;
        refreshQueue(true);
    }, 800);
}

function patchQueueItemProgressState(item) {
    if (!item || typeof item !== 'object') {
        return false;
    }
    const normalizedId = Number(item.id);
    if (!Number.isFinite(normalizedId)) {
        return false;
    }
    const index = currentQueueState.findIndex((entry) => entry.id === normalizedId);
    if (index < 0) {
        return false;
    }
    currentQueueState[index] = {
        ...currentQueueState[index],
        ...item,
        id: normalizedId,
    };
    const updated = currentQueueState[index];
    invalidateQueueRow(normalizedId);
    const queueItem = queueList?.querySelector(`.queue-item[data-id="${normalizedId}"]`);
    const progressNode = queueItem?.querySelector('[data-task-progress-key]');
    if (!progressNode) {
        updateQueueDisplay(currentQueueState);
        return true;
    }
    const percent = Number.isFinite(Number(updated.processing_progress))
        ? Math.max(0, Math.min(100, Number(updated.processing_progress)))
        : 0;
    const mode = updated.processing_mode || '';
    const label = getQueueProgressLabel(updated);
    queueItem.dataset.status = updated.status || '';
    queueItem.dataset.processingProgress = String(percent);
    queueItem.dataset.processingLabel = label;
    progressNode.dataset.taskProgressStatus = updated.status || '';
    progressNode.dataset.taskProgressStage = updated.processing_stage || '';
    progressNode.dataset.taskProgressMode = mode;
    progressNode.dataset.taskProgressReportedPercent = String(percent);
    progressNode.dataset.taskProgressLabel = label;
    const labelNode = progressNode.querySelector('[data-task-progress-label-text]');
    const separatorNode = progressNode.querySelector('[data-task-progress-separator]');
    if (labelNode) labelNode.textContent = label;
    if (separatorNode) separatorNode.textContent = mode === 'indeterminate' ? '' : ' • ';
    window.KaraokeTaskProgress?.sync(queueItem);
    return true;
}

function removeQueueItemState(itemId) {
    const normalizedId = Number(itemId);
    if (!Number.isFinite(normalizedId)) {
        return false;
    }
    updateQueueState((queue) => queue.filter((item) => item.id !== normalizedId));
    return true;
}

function handleCurrentItemChanged(eventDetail) {
    const currentId = Number(eventDetail?.id);
    const previousId = Number(eventDetail?.previous_id);
    const hasCurrentId = Number.isFinite(currentId) && currentId > 0;
    const hasPreviousId = Number.isFinite(previousId) && previousId > 0;

    if (hasCurrentId && !currentQueueState.some((item) => item.id === currentId)) {
        refreshQueue(true);
        return;
    }

    updateQueueState((queue) => queue
        .filter((item) => !(hasPreviousId && item.id === previousId && item.id !== currentId))
        .map((item) => {
            if (hasCurrentId && item.id === currentId) {
                return { ...item, status: 'playing' };
            }
            if (item.status === 'playing' && item.id !== currentId) {
                return { ...item, status: 'ready' };
            }
            return item;
        }));
}

async function playQueueItemNow(itemId, button) {
    if (button) button.disabled = true;
    try {
        const response = await fetch(window.KaraokeURLs.appUrl(`/api/queue/skip-to/${itemId}`), { method: 'POST' });
        if (!response.ok) {
            const payload = await response.json().catch(() => ({}));
            alert(payload?.detail || t('queue.play_now_failed'));
            return;
        }
        await refreshQueue(true);
    } catch (error) {
        console.error('Error playing queue item:', error);
        alert(t('queue.play_now_failed'));
    } finally {
        if (button) button.disabled = false;
    }
}

function moveSongStep(songId, step) {
    const layout = getQueueLayout(currentQueueState);
    const index = layout.upcomingIndexById.get(String(songId));
    const neighbor = index === undefined ? null : layout.upcoming[index + step];
    if (!neighbor) {
        return;
    }
    const others = layout.movable.filter((item) => String(item.id) !== String(songId));
    const neighborIndex = others.findIndex((item) => item.id === neighbor.id);
    return moveSongTo(songId, step < 0 ? neighborIndex : neighborIndex + 1);
}

function moveSongTo(songId, index) {
    return moveSong(songId, 'to', index);
}

/**
 * Show a queue change straight away, then send it. Requests go out one at a time so quick moves
 * reach the server in order. Resolves to null, or to { status, message } after rolling back.
 */
async function runQueueChange({ apply, rollback, request, failureMessage }) {
    queueRequestsInFlight += 1;
    if (queueStateLoaded) {
        updateQueueState(apply);
    }
    const sent = queueRequestChain.then(request);
    queueRequestChain = sent.catch(() => {});
    let failure = null;
    try {
        const response = await sent;
        if (!response.ok) {
            const payload = await response.json().catch(() => ({}));
            const detail = typeof payload?.detail === 'string' ? payload.detail : '';
            failure = { status: response.status, message: detail || failureMessage };
        }
    } catch (error) {
        console.error('Queue change failed:', error);
        failure = { status: 0, message: failureMessage };
    }
    queueRequestsInFlight -= 1;
    queueChangeSeq += 1;
    if (failure && failure.status !== 404 && queueStateLoaded) {
        updateQueueState(rollback);
    }
    // A move can renumber the whole queue; reload so later moves use server order.
    refreshQueue(true);
    return failure;
}

function deleteQueueSong(songId) {
    const id = Number(songId);
    const removed = currentQueueState.find((item) => item.id === id);
    return runQueueChange({
        apply: (queue) => queue.filter((item) => item.id !== id),
        rollback: (queue) => (removed && !queue.some((item) => item.id === id) ? [...queue, removed] : queue),
        request: () => fetch(appUrl(`/api/queue/${id}`), { method: 'DELETE' }),
        failureMessage: t('queue.remove_failed'),
    });
}

async function removeSong(songId) {
    const failure = await deleteQueueSong(songId);
    // 404: someone else removed it first, which is what was asked for.
    if (failure && failure.status !== 404) {
        showQueueToast(failure.message);
    }
}

/** The position that puts a song where the server will, or null when it would not move. */
function getMovedQueuePosition(queue, songId, direction, index = null) {
    const movable = queue.filter((item) => item.status !== 'playing');
    const from = movable.findIndex((item) => item.id === songId);
    if (from < 0) {
        return null;
    }
    const others = movable.filter((item) => item.id !== songId);
    const wanted = { up: from - 1, down: from + 1, top: 0, bottom: others.length, to: index ?? others.length }[direction];
    const target = Math.max(0, Math.min(wanted, others.length));
    if (target === from) {
        return null;
    }
    const rest = queue.filter((item) => item.id !== songId);
    if (target === others.length) {
        return Math.max(...rest.map((item) => item.position)) + 1;
    }
    const after = others[target];
    const before = rest[rest.indexOf(after) - 1];
    return before ? (before.position + after.position) / 2 : after.position - 1;
}

async function moveSong(songId, direction, index = null) {
    const id = Number(songId);
    const previous = currentQueueState.find((item) => item.id === id)?.position;
    const position = getMovedQueuePosition(currentQueueState, id, direction, index);
    if (queueStateLoaded && position === null) {
        return;
    }
    const withPosition = (value) => (queue) => queue.map((item) => (item.id === id ? { ...item, position: value } : item));
    const failure = await runQueueChange({
        apply: withPosition(position),
        rollback: withPosition(previous),
        request: () => fetch(appUrl(`/api/queue/${id}/move`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(index === null ? { direction } : { direction, index }),
        }),
        failureMessage: t('queue.move_failed'),
    });
    if (failure) {
        showQueueToast(failure.message);
    }
}

async function cancelTask(taskId, button) {
    const numericTaskId = Number(taskId);
    if (!Number.isFinite(numericTaskId) || numericTaskId <= 0) {
        return;
    }

    const actionButton = button || null;
    const originalHtml = actionButton?.innerHTML || "";
    if (actionButton) {
        actionButton.disabled = true;
        actionButton.setAttribute("aria-busy", "true");
        actionButton.title = t('queue.canceling');
        actionButton.setAttribute("aria-label", t('queue.canceling'));
        actionButton.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px]">sync</span>';
    }

    try {
        const response = await fetch(window.KaraokeURLs.appUrl(`/api/tasks/${numericTaskId}/cancel`), {
            method: "POST",
        });
        if (!response.ok) {
            let detail = t('queue.cancel_task_failed');
            try {
                const payload = await response.json();
                if (payload?.detail) {
                    detail = payload.detail;
                }
            } catch (_) {
                // Keep fallback text.
            }
            throw new Error(detail);
        }

        refreshQueue(true);
    } catch (error) {
        console.error('Error canceling task:', error);
        alert(error instanceof Error ? error.message : t('queue.cancel_task_failed'));
        if (actionButton) {
            actionButton.disabled = false;
            actionButton.removeAttribute("aria-busy");
            actionButton.title = t('queue.cancel_task');
            actionButton.setAttribute("aria-label", t('queue.cancel_task'));
            actionButton.innerHTML = originalHtml || `<span class="material-symbols-outlined">close</span>`;
        }
    }
}

async function retryTask(taskId, button) {
    const numericTaskId = Number(taskId);
    if (!Number.isFinite(numericTaskId) || numericTaskId <= 0) {
        return;
    }
    const actionButton = button || null;
    const originalHtml = actionButton?.innerHTML || "";
    if (actionButton) {
        actionButton.disabled = true;
        actionButton.setAttribute("aria-busy", "true");
        actionButton.title = t('queue.retrying');
        actionButton.setAttribute("aria-label", t('queue.retrying'));
        actionButton.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px]">sync</span>';
    }
    try {
        const response = await fetch(window.KaraokeURLs.appUrl(`/api/tasks/${numericTaskId}/retry`), {
            method: "POST",
        });
        if (!response.ok) {
            let detail = t('queue.retry_task_failed');
            try {
                const payload = await response.json();
                if (payload?.detail) {
                    detail = payload.detail;
                }
            } catch (_) {
                // Keep fallback text.
            }
            throw new Error(detail);
        }
        refreshQueue(true);
    } catch (error) {
        console.error('Error retrying task:', error);
        alert(error instanceof Error ? error.message : t('queue.retry_task_failed'));
        if (actionButton) {
            actionButton.disabled = false;
            actionButton.removeAttribute("aria-busy");
            actionButton.title = t('common.retry');
            actionButton.setAttribute("aria-label", t('common.retry'));
            actionButton.innerHTML = originalHtml || '<span class="material-symbols-outlined">refresh</span>';
        }
    }
}

window.moveSong = moveSong;
window.playQueueItemNow = playQueueItemNow;
window.openQueueMediaItem = openQueueMediaItem;
window.openQueueTaskInMedia = openQueueTaskInMedia;
window.cancelTask = cancelTask;
window.retryTask = retryTask;
