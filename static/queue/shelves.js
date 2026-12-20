// Home shelves: horizontal rows of ready library songs with one-tap add + Undo.

const HOME_SHELF_ACTIVE_STATUSES = new Set(['pending', 'downloading', 'processing', 'ready', 'playing', 'failed']);
const homeShelvesSection = document.getElementById('home-shelves');
let homeShelves = [];
const homeShelfPending = new Set();

function queuedMediaIds() {
    const ids = new Set();
    for (const item of currentQueueState) {
        if (item?.media_id != null && HOME_SHELF_ACTIVE_STATUSES.has(String(item.status || '').toLowerCase())) {
            ids.add(Number(item.media_id));
        }
    }
    return ids;
}

function homeShelfCardHtml(song) {
    const mediaId = Number(song.media_item_id);
    const thumbnail = escapeHtml(appUrl(song.thumbnail || '/static/karaoke-icon.png'));
    return `
        <li class="home-shelf-card" data-media-id="${mediaId}">
            <button type="button" class="home-shelf-card__button" data-home-add="${mediaId}">
                <span class="home-shelf-card__art">
                    <img src="${thumbnail}" alt="" loading="lazy" draggable="false" onerror="this.remove()">
                    <span class="material-symbols-outlined home-shelf-card__fallback">music_note</span>
                    <span class="home-shelf-card__badge"><span class="material-symbols-outlined"></span></span>
                </span>
                <span class="home-shelf-card__title">${escapeHtml(song.title || '')}</span>
                <span class="home-shelf-card__artist"></span>
            </button>
        </li>`;
}

/** Cheap per-card refresh for queue changes: badge icon, subtitle and disabled state only. */
function syncHomeShelfCards() {
    if (!homeShelvesSection || !homeShelves.length) {
        return;
    }
    const queued = queuedMediaIds();
    for (const card of homeShelvesSection.querySelectorAll('.home-shelf-card')) {
        const mediaId = Number(card.dataset.mediaId);
        const song = findHomeShelfSong(mediaId);
        const inQueue = queued.has(mediaId);
        const busy = homeShelfPending.has(mediaId);
        const button = card.querySelector('button');
        const icon = card.querySelector('.home-shelf-card__badge .material-symbols-outlined');
        const label = inQueue ? t('media.in_queue') : t('home.add_song', { title: song?.title || '' });
        card.classList.toggle('is-queued', inQueue);
        button.disabled = inQueue || busy;
        button.setAttribute('aria-label', label);
        button.title = label;
        icon.textContent = inQueue ? 'check' : (busy ? 'progress_activity' : 'add');
        icon.classList.toggle('animate-spin', busy && !inQueue);
        card.querySelector('.home-shelf-card__artist').textContent = inQueue ? t('media.in_queue') : (song?.artist || '');
    }
}

function renderHomeShelves() {
    if (!homeShelvesSection) {
        return;
    }
    homeShelvesSection.classList.toggle('hidden', !homeShelves.length);
    homeShelvesSection.innerHTML = homeShelves.map((shelf) => `
        <div class="home-shelf" data-shelf-key="${escapeHtml(shelf.key)}">
            <div class="home-shelf__header">
                <h3 class="home-shelf__title">${escapeHtml(t(shelf.title_key))}</h3>
                <a class="home-shelf__see-all" href="${escapeHtml(appUrl(shelf.see_all))}">${escapeHtml(t('home.see_all'))}</a>
            </div>
            <ul class="home-shelf__row">${shelf.items.map(homeShelfCardHtml).join('')}</ul>
        </div>`).join('');
    syncHomeShelfCards();
}

async function loadHomeShelves() {
    if (!homeShelvesSection) {
        return;
    }
    try {
        const response = await fetch(`${API_BASE}/api/queue/shelves`);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const payload = await response.json();
        homeShelves = Array.isArray(payload?.shelves) ? payload.shelves.filter((shelf) => shelf?.items?.length) : [];
    } catch (error) {
        logger.warn('Home shelves unavailable:', error);
        homeShelves = [];
    }
    renderHomeShelves();
}

function findHomeShelfSong(mediaId) {
    for (const shelf of homeShelves) {
        const song = shelf.items.find((item) => Number(item.media_item_id) === mediaId);
        if (song) {
            return song;
        }
    }
    return null;
}

async function undoHomeShelfAdd(queueItemId) {
    try {
        const response = await fetch(`${API_BASE}/api/queue/${queueItemId}`, { method: 'DELETE' });
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            throw new Error(error.detail || t('queue.remove_failed'));
        }
        showQueueToast(t('home.removed'));
        refreshQueue(true);
    } catch (error) {
        showQueueToast(error.message || t('queue.remove_failed'));
    }
}

async function addHomeShelfSong(mediaId) {
    const song = findHomeShelfSong(mediaId);
    if (!song || homeShelfPending.has(mediaId)) {
        return;
    }
    homeShelfPending.add(mediaId);
    syncHomeShelfCards();
    try {
        const item = await queueLibrarySong({ mediaItemId: mediaId, title: song.title, artist: song.artist });
        showQueueToast(t('home.added', { title: song.title || '' }), {
            label: t('common.undo'),
            run: () => undoHomeShelfAdd(item.id),
        });
        await refreshQueue(true);
    } catch (error) {
        showQueueToast(error.message || t('media.queue_failed'));
    } finally {
        homeShelfPending.delete(mediaId);
        syncHomeShelfCards();
    }
}

homeShelvesSection?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-home-add]');
    if (button && !button.disabled) {
        addHomeShelfSong(Number(button.dataset.homeAdd));
    }
});
