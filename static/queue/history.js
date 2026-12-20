// Queue page: Recently played, Surprise me and sing again.
const QUEUE_HISTORY_LIMIT = 5;

// History API is newest-first with repeat plays; show each song once, oldest first.
function uniquePlayedSongs(history, limit) {
    const seen = new Set();
    const unique = [];
    for (const entry of Array.isArray(history) ? history : []) {
        const key = entry.media_id != null ? `m${entry.media_id}` : `t${(entry.title || '').toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        unique.push(entry);
        if (unique.length >= limit) break;
    }
    return unique.reverse();
}
const queueHistoryList = document.getElementById('queue-history-list');
let queueHistoryRefreshTimer = null;

function formatHistoryTime(value) {
    const playedAt = new Date(`${value}${String(value).endsWith('Z') ? '' : 'Z'}`);
    if (Number.isNaN(playedAt.getTime())) {
        return '';
    }
    return playedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function renderPlayHistory(entries) {
    if (!queueHistoryList) {
        return;
    }
    entries = uniquePlayedSongs(entries, QUEUE_HISTORY_LIMIT);
    queueHistoryList.classList.toggle('hidden', !entries.length);
    if (!entries.length) {
        queueHistoryList.innerHTML = '';
        return;
    }
    const clearButton = isAdminUser
        ? `<button type="button" id="queue-history-clear" class="self-end rounded-full px-2 py-0.5 text-[11px] font-bold text-secondary transition-colors hover:bg-secondary/10">${escapeHtml(t('queue.clear_history'))}</button>`
        : '';
    const rows = entries.map((entry) => {
        const thumbnail = escapeHtml(appUrl(entry.thumbnail || '/static/karaoke-icon.png'));
        const details = [
            entry.requested_by_name,
            formatHistoryTime(entry.played_at),
            entry.outcome === 'skipped' ? t('queue.history_skipped') : null,
        ].filter(Boolean).map((part) => escapeHtml(part)).join(' • ');
        return `<article class="queue-history-entry flex items-center gap-3 rounded-xl bg-surface-container px-3 py-2 opacity-70 ${entry.media_id ? 'cursor-pointer' : ''}" data-history-id="${entry.id}">
            <img src="${thumbnail}" alt="" class="h-10 w-10 shrink-0 rounded-lg object-cover" loading="lazy" decoding="async" />
            <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-bold text-on-surface">${escapeHtml(entry.title)}</p>
                <p class="truncate text-[11px] text-on-surface-variant">${[entry.artist ? escapeHtml(entry.artist) : null, details || null].filter(Boolean).join(' • ')}</p>
            </div>
        </article>`;
    }).join('');
    queueHistoryList.innerHTML = `<details id="queue-history-details" class="queue-history" ${queueHistoryExpanded ? 'open' : ''}>
        <summary class="flex min-h-10 items-center justify-between gap-2 rounded-xl px-1">
            <span class="queue-section-label">${escapeHtml(t('queue.played_count', { count: entries.length }))}</span>
            <span class="material-symbols-outlined queue-history-chevron text-on-surface-variant transition-transform">expand_more</span>
        </summary>
        <div class="mt-2 flex flex-col gap-2">${rows}${clearButton}</div>
    </details>`;
    const details = document.getElementById('queue-history-details');
    details?.addEventListener('toggle', () => {
        queueHistoryExpanded = details.open;
    });
    document.getElementById('queue-history-clear')?.addEventListener('click', clearPlayHistory);
    queueHistoryList.querySelectorAll('.queue-history-entry').forEach((row) => {
        const entry = entries.find((candidate) => String(candidate.id) === row.dataset.historyId);
        if (!entry?.media_id) {
            return;
        }
        row.addEventListener('click', () => {
            openQueueItemSheet(entry.title, entry.requested_by_name || entry.artist || '', [
                { icon: 'replay', label: t('queue.sing_again'), primary: true, run: (button) => singHistoryEntryAgain(entry, button) },
            ]);
        });
    });
}

async function refreshPlayHistory() {
    if (!queueHistoryList) {
        return;
    }
    try {
        const response = await fetch(`${API_BASE}/api/queue/history`);
        if (!response.ok) {
            return;
        }
        renderPlayHistory(await response.json());
    } catch (error) {
        logger.warn('Play history refresh failed:', error);
    }
}

function schedulePlayHistoryRefresh() {
    if (queueHistoryRefreshTimer) {
        clearTimeout(queueHistoryRefreshTimer);
    }
    queueHistoryRefreshTimer = setTimeout(refreshPlayHistory, 500);
}

async function queueSurpriseSong(button) {
    button.disabled = true;
    try {
        const pickResponse = await fetch(`${API_BASE}/api/queue/surprise`);
        const pick = await pickResponse.json().catch(() => ({}));
        if (!pickResponse.ok) {
            showQueueToast(pickResponse.status === 404 ? t('queue.surprise_none') : (pick.detail || t('media.queue_failed')));
            return;
        }
        const response = await fetch(`${API_BASE}/api/queue/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                media_item_id: pick.media_item_id,
                title: pick.title,
                artist: pick.artist || undefined,
                is_karaoke: false,
            }),
        });
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            showQueueToast(error.detail || t('media.queue_failed'));
            return;
        }
        const item = await response.json();
        try {
            await fetch(`${API_BASE}/api/queue/${item.id}/process`, { method: 'POST' });
        } catch (processError) {
            logger.warn('Processing trigger failed (will be retried):', processError);
        }
        showQueueToast(t('queue.surprise_added', { title: pick.title }));
        refreshQueue(true);
    } catch (error) {
        showQueueToast(error.message || t('media.queue_failed'));
    } finally {
        button.disabled = false;
    }
}

document.getElementById('surprise-btn')?.addEventListener('click', (event) => {
    queueSurpriseSong(event.currentTarget);
});

async function singHistoryEntryAgain(entry, button) {
    if (!entry?.media_id) {
        return;
    }
    button.disabled = true;
    try {
        const response = await fetch(`${API_BASE}/api/queue/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                media_item_id: entry.media_id,
                title: entry.title,
                artist: entry.artist,
                is_karaoke: entry.is_karaoke,
            }),
        });
        if (response.status === 409) {
            const error = await response.json().catch(() => ({}));
            showQueueToast(error.detail || t('media.queue_failed'));
            return;
        }
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            throw new Error(error.detail || t('media.queue_failed'));
        }
        const item = await response.json();
        try {
            await fetch(`${API_BASE}/api/queue/${item.id}/process`, { method: 'POST' });
        } catch (processError) {
            logger.warn('Processing trigger failed (will be retried):', processError);
        }
        showQueueToast(t('queue.sing_again_added'));
        refreshQueue(true);
    } catch (error) {
        alert(error.message);
    } finally {
        button.disabled = false;
    }
}

async function clearPlayHistory() {
    if (!confirm(t('queue.confirm_clear_history'))) {
        return;
    }
    try {
        const response = await fetch(`${API_BASE}/api/queue/history`, { method: 'DELETE' });
        if (!response.ok) {
            throw new Error(`Clear history failed: ${response.status}`);
        }
        renderPlayHistory([]);
    } catch (error) {
        logger.warn('Clear history failed:', error);
        alert(t('queue.clear_history_failed'));
    }
}

window.addEventListener('current_item_changed', schedulePlayHistoryRefresh);
window.addEventListener('history_cleared', () => renderPlayHistory([]));
window.addEventListener('lyrics_updated', (event) => {
    const mediaId = event.detail?.media_id;
    if (mediaId === stageRemoteLyricsRedoMediaId) {
        stageRemoteLyricsRedoMediaId = null;
        stageRemoteLyricsFixMessage = event.detail?.updated ? t('queue.lyrics_redo_done') : t('queue.lyrics_redo_none');
    }
    refreshQueue(true);
});
