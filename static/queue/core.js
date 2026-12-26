// Queue page: Shared config, DOM references, page state, cookies, presence and toast.
// Files in static/queue/ are classic scripts sharing one global scope; see main.js for load order.
const API_BASE = window.KaraokeURLs?.basePath || "";
const appUrl = window.KaraokeURLs?.appUrl || ((path) => path);
const appWsUrl = window.KaraokeURLs?.appWsUrl || ((path) => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}${path}`;
});
const t = window.KaraokeI18n?.t?.bind(window.KaraokeI18n) || ((key, params = {}) => key);
const WS_DEBUG = window.KARAOKE_WS_DEBUG === true;

// Simple logger for frontend debugging
const logger = {
    log: (...args) => {
        if (WS_DEBUG) {
            console.log(...args);
        }
    },
    warn: (...args) => console.warn(...args),
    error: (...args) => console.error(...args),
};

// Lyrics manager instance for queue modal
let lyricsManager = null;
let lyricsUIAdapter = null;

// Search functionality
const searchInput = document.getElementById('search-input');
const searchBtn = document.getElementById('search-btn');
const searchResults = document.getElementById('search-results');
const queueList = document.getElementById('queue-list');
const mainElement = document.querySelector('main[data-is-admin]');
const isAdminUser = mainElement?.dataset.isAdmin === 'true';
const canEditQueue = isAdminUser || mainElement?.dataset.canEditQueue === 'true';
const queuePresenceList = document.getElementById('queue-presence-list');
const queuePresenceCount = document.getElementById('queue-presence-count');
const queueRemoteSection = document.getElementById('queue-remote');
const stageRemoteStatus = document.getElementById('stage-remote-status');
const stageRemotePlayPauseBtn = document.getElementById('stage-remote-play-pause-btn');
const stageRemotePlayPauseIcon = document.getElementById('stage-remote-play-pause-icon');
const stageRemotePlayPauseLabel = document.getElementById('stage-remote-play-pause-label');
const stageRemoteSkipBtn = document.getElementById('stage-remote-skip-btn');
const stageRemoteResyncBtn = document.getElementById('stage-remote-resync-btn');
const stageRemoteSeekForwardBtn = document.getElementById('stage-remote-seek-forward-btn');
const stageRemoteSeekBackBtn = document.getElementById('stage-remote-seek-back-btn');
const stageRemoteLyricsSettingsBtn = document.getElementById('stage-remote-lyrics-settings-btn');
const stageRemoteLyricsToggleIcon = document.getElementById('stage-remote-lyrics-toggle-icon');
const stageRemoteLyricsToggleLabel = document.getElementById('stage-remote-lyrics-toggle-label');
const stageRemoteLyricsSettingsPanel = document.getElementById('stage-remote-lyrics-settings-panel');
const stageRemoteLyricsSettingsStatus = document.getElementById('stage-remote-lyrics-settings-status');
const stageRemoteStageRefreshBtn = document.getElementById('stage-remote-stage-refresh-btn');
const stageRemoteStageSelect = document.getElementById('stage-remote-stage-select');
const stageRemoteLyricsPresetSelect = document.getElementById('stage-remote-lyrics-preset-select');
const stageRemoteLyricsSizeSlider = document.getElementById('stage-remote-lyrics-size-slider');
const stageRemoteLyricsSizeValue = document.getElementById('stage-remote-lyrics-size-value');
const stageRemoteLyricsWidthSlider = document.getElementById('stage-remote-lyrics-width-slider');
const stageRemoteLyricsWidthValue = document.getElementById('stage-remote-lyrics-width-value');
const stageRemoteLyricsEnabledToggle = document.getElementById('stage-remote-lyrics-enabled-toggle');
const stageRemoteLyricsBackgroundEnabledToggle = document.getElementById('stage-remote-lyrics-background-enabled-toggle');
const stageRemoteLyricsApplyBtn = document.getElementById('stage-remote-lyrics-apply-btn');
const stageRemoteLyricsOverrideBtn = document.getElementById('stage-remote-lyrics-override-btn');
const stageRemoteVocalsControl = document.getElementById('stage-remote-vocals-control');
const stageRemoteVocalsToggleBtn = document.getElementById('stage-remote-vocals-toggle-btn');
const stageRemoteVocalsToggleIcon = document.getElementById('stage-remote-vocals-toggle-icon');
const stageRemoteVocalsVolumeSlider = document.getElementById('stage-remote-vocals-volume-slider');
const stageRemoteVocalsVolumeLabel = document.getElementById('stage-remote-vocals-volume-label');
const stageRemoteKeyTempoControl = document.getElementById('stage-remote-keytempo-control');
const stageRemoteKeyDownBtn = document.getElementById('stage-remote-key-down-btn');
const stageRemoteKeyUpBtn = document.getElementById('stage-remote-key-up-btn');
const stageRemoteKeyValue = document.getElementById('stage-remote-key-value');
const stageRemoteTempoDownBtn = document.getElementById('stage-remote-tempo-down-btn');
const stageRemoteTempoUpBtn = document.getElementById('stage-remote-tempo-up-btn');
const stageRemoteTempoValue = document.getElementById('stage-remote-tempo-value');
const stageRemoteLyricsOffsetDownBtn = document.getElementById('stage-remote-lyrics-offset-down-btn');
const stageRemoteLyricsPositionBtn = document.getElementById('stage-remote-lyrics-position-btn');
const stageRemoteLyricsLookBtns = Array.from(document.querySelectorAll('[data-lyrics-look]'));
const stageRemoteLyricsOffsetUpBtn = document.getElementById('stage-remote-lyrics-offset-up-btn');
const stageRemoteLyricsOffsetValue = document.getElementById('stage-remote-lyrics-offset-value');
const stageRemoteLyricsAutoBadge = document.getElementById('stage-remote-lyrics-auto-badge');
const stageRemoteLyricsFix = document.getElementById('stage-remote-lyrics-fix');
const stageRemoteLyricsFixStatus = document.getElementById('stage-remote-lyrics-fix-status');
const stageRemoteLyricsRedoBtn = document.getElementById('stage-remote-lyrics-redo-btn');
const stageRemoteLyricsHideBtn = document.getElementById('stage-remote-lyrics-hide-btn');
const stageRemoteLyricsHideIcon = document.getElementById('stage-remote-lyrics-hide-icon');
const stageRemoteLyricsHideLabel = document.getElementById('stage-remote-lyrics-hide-label');
const LYRICS_OFFSET_STEP_MS = 250;
const LYRICS_OFFSET_LIMIT_MS = 10000;
const STAGE_PITCH_SEMITONES_LIMIT = 6;
const STAGE_TEMPO_MIN = 0.75;
const STAGE_TEMPO_MAX = 1.25;
const STAGE_TEMPO_STEP = 0.05;
const queueConfigModal = document.getElementById('queue-config-modal');
const queueConfigModalBackdrop = document.getElementById('queue-config-modal-backdrop');
const queueConfigCloseBtn = document.getElementById('queue-config-close-btn');
const queueConfigCancelBtn = document.getElementById('queue-config-cancel-btn');
const queueConfigConfirmBtn = document.getElementById('queue-config-confirm-btn');
const queueConfigSongThumb = document.getElementById('queue-config-song-thumb');
const queueConfigSongTitle = document.getElementById('queue-config-song-title');
const queueConfigSongChannel = document.getElementById('queue-config-song-channel');
const queueConfigKaraokeToggle = document.getElementById('queue-config-karaoke-toggle');
const queueConfigKaraokeStatus = document.getElementById('queue-config-karaoke-status');
const queueConfigKaraokeDetail = document.getElementById('queue-config-karaoke-detail');
const queueConfigLyricsToggle = document.getElementById('queue-config-lyrics-toggle');
const queueConfigLyricsDetail = document.getElementById('queue-config-lyrics-detail');
const queueConfigAlignToggle = document.getElementById('queue-config-align-toggle');
const queueConfigAlignDetail = document.getElementById('queue-config-align-detail');
const queueConfigLineProcessingToggle = document.getElementById('queue-config-line-processing-toggle');
const queueConfigLineProcessingDetail = document.getElementById('queue-config-line-processing-detail');
const queueConfigMaxLineLengthInput = document.getElementById('queue-config-max-line-length');
const queueConfigMaxLineLengthCjkInput = document.getElementById('queue-config-max-line-length-cjk');
const queueConfigLyricsLanguageInput = document.getElementById('queue-config-lyrics-language-code');
const queueToast = document.getElementById('queue-toast');
const queueToastText = document.getElementById('queue-toast-text');
const queueToastAction = document.getElementById('queue-toast-action');
const QUEUE_LYRICS_PRESETS_API = appUrl('/api/lyrics-presets/');
const QUEUE_CONFIRM_DEFAULT_HTML = `<span class="material-symbols-outlined text-base" style="font-variation-settings: 'FILL' 1">add_circle</span>${t('common.add_to_queue')}`;
const QUEUE_CONFIRM_LOADING_HTML = `<span class="material-symbols-outlined animate-spin text-base">sync</span>${t('lyrics.searching_providers')}`;
const KARAOKE_TITLE_HINT_RE = /\b(karaoke|ktv|sing[-\s]?along|off[-\s]?vocal|no[-\s]?vocal|instrumental|noraebang)\b/i;
const LYRICS_TITLE_HINT_RE = /\b(lyrics?|lyric\s+video|with\s+lyrics)\b/i;
let nowPlayingOpenedInPage = false;
let stageRemotePaused = false;
let stageRemoteLyricsEnabled = true;
let stageRemoteHasPlayingItem = false;
let stageRemotePitchSemitones = 0;
let stageRemoteTempo = 1.0;
let stageRemoteMediaId = null;
let stageRemoteLyricsOffsetMs = 0;
let stageRemoteLyricsAuto = false;
let stageRemotePlayingItemId = null;
let stageRemoteLyricsHidden = false;
let stageRemoteLyricsRedoMediaId = null;
let stageRemoteLyricsFixMessage = '';
let stageRemoteLyricsBackgroundEnabled = true;
let stageRemoteLyricsAvailable = false;
let stageRemoteCanControl = isAdminUser;
let stageRemoteVocalsEnabled = true;
let stageRemoteVocalsVolume = Number(window.KARAOKE_STAGE_VOCALS_VOLUME_DEFAULT);
stageRemoteVocalsVolume = Number.isFinite(stageRemoteVocalsVolume)
    ? Math.max(0, Math.min(1, stageRemoteVocalsVolume))
    : 1.0;
let stageRemoteVocalsLastVolume = stageRemoteVocalsVolume > 0 ? stageRemoteVocalsVolume : 1.0;
let stageRemoteVocalsAvailable = false;
let stageRemoteCurrentTime = null;
// Now-playing progress: last stage clock report, extrapolated locally between reports.
const nowProgressClock = { time: 0, at: 0, paused: true, duration: null, lyricsStart: null };
// Only offer "Skip to lyrics" when the intro still has this many seconds left.
const SKIP_TO_LYRICS_MIN_GAP_SECONDS = 10;
// Land a little before the first line so the singer gets the stage countdown.
const SKIP_TO_LYRICS_LEAD_SECONDS = 3;
const NOW_PROGRESS_KEY_STEP_SECONDS = 5;
let nowProgressScrub = null;
let stageRemoteStageDisplays = [];
let stageRemoteLyricsPresets = [];
let stageRemoteLyricsSettingsOpen = false;
let stageRemoteLyricsApplyPending = false;
let stageRemoteLyricsAckTimer = null;
let stageRemoteLyricsPendingStageId = null;
let demucsHealth = { healthy: true, detail: t('settings.engine_unknown') };
let modalSelection = null;
let modalKaraokeEnabled = false;
let modalAlignLyricsEnabled = false;
let modalAlignLyricsAutoEnabled = false;
let modalProcessLyricsLinesEnabled = false;
let modalProcessLyricsLinesAutoEnabled = false;
let modalConfigInitializing = false;
let queueToastTimer = null;
let queuePresenceUsers = [];
let currentQueueState = [];
let stageRemoteXmasTheme = document.getElementById('reaction-bar')?.dataset.set === 'xmas';
let queueHistoryExpanded = false;
let queueDragState = null;
let queueDragPending = null;
let queueRenderPendingAfterDrag = false;
let queueSuppressNextClick = false;
// Row being swiped (queue-swipe.js) and the row left open with its Remove button showing.
let queueSwipe = null;
let queueSwipeOpenId = null;
let queueStateLoaded = false;
let refreshInterval = null;
let queueRecoveryTimeout = null;
let queueRefreshPromise = null;
let queueRefreshPending = false;
// Local changes shown before the server confirms them; a refresh that overlaps one is discarded.
let queueChangeSeq = 0;
let queueRequestsInFlight = 0;
let queueRequestChain = Promise.resolve();

function getCookieValue(name) {
    const match = document.cookie
        .split('; ')
        .find((cookie) => cookie.startsWith(`${name}=`));
    return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : '';
}

function sanitizePresenceValue(value, maxLength = 80) {
    return String(value || '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function setCookieValue(name, value, maxAge = 31536000) {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${maxAge}; Path=/; SameSite=Lax${secure}`;
}

function ensureGuestId() {
    const current = sanitizePresenceValue(getCookieValue('karaoke_guest_id'));
    if (current) {
        return current;
    }
    const guestId = (window.crypto?.randomUUID?.() || `guest-${Date.now()}-${Math.random().toString(16).slice(2)}`).slice(0, 80);
    setCookieValue('karaoke_guest_id', guestId);
    return guestId;
}

function ensureQueueTabId() {
    const current = sanitizePresenceValue(sessionStorage.getItem('karaoke_queue_tab_id'));
    if (current) {
        setCookieValue('karaoke_queue_tab_id', current);
        return current;
    }
    const tabId = (window.crypto?.randomUUID?.() || `tab-${Date.now()}-${Math.random().toString(16).slice(2)}`).slice(0, 80);
    sessionStorage.setItem('karaoke_queue_tab_id', tabId);
    setCookieValue('karaoke_queue_tab_id', tabId);
    return tabId;
}

function getCurrentSingerName() {
    const labelName = sanitizePresenceValue(document.getElementById('queue-singer-name')?.textContent, 40);
    const cookieName = sanitizePresenceValue(getCookieValue('karaoke_singer'), 40);
    const datasetName = sanitizePresenceValue(mainElement?.dataset.singerName, 40);
    return cookieName || datasetName || labelName || t('common.guest');
}

function renderPresenceList() {
    if (!queuePresenceList || !queuePresenceCount) {
        return;
    }

    if (!queuePresenceUsers.length) {
        queuePresenceCount.textContent = t('queue.no_one_here');
        queuePresenceList.innerHTML = `<p class="text-sm text-on-surface-variant">${t('queue.presence_waiting')}</p>`;
        return;
    }

    queuePresenceCount.textContent = t('queue.people_here_count', { count: queuePresenceUsers.length });
    queuePresenceList.innerHTML = queuePresenceUsers.map((user) => `
        <span class="inline-flex items-center gap-2 rounded-full border border-outline-variant/20 bg-surface-container-highest px-3 py-2 text-sm font-semibold text-on-surface">
            ${window.ParaokeGuestLooks.badge(user.look) || '<span class="h-2 w-2 rounded-full bg-primary"></span>'}
            <span>${escapeHtml(user.display_name || t('common.guest'))}</span>
            ${user.connection_count > 1 ? `<span class="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">x${user.connection_count}</span>` : ''}
        </span>
    `).join('');
}

function upsertPresenceUser(user) {
    if (!user || !user.guest_id) {
        return;
    }
    const nextUser = {
        guest_id: user.guest_id,
        display_name: sanitizePresenceValue(user.display_name, 40) || t('common.guest'),
        look: user.look || null,
        joined_at: user.joined_at || null,
        connection_count: Number.isFinite(Number(user.connection_count)) ? Number(user.connection_count) : 1,
    };
    const index = queuePresenceUsers.findIndex((entry) => entry.guest_id === nextUser.guest_id);
    if (index >= 0) {
        queuePresenceUsers[index] = { ...queuePresenceUsers[index], ...nextUser };
    } else {
        queuePresenceUsers.push(nextUser);
    }
    queuePresenceUsers.sort((a, b) => {
        const joinedA = String(a.joined_at || '');
        const joinedB = String(b.joined_at || '');
        if (joinedA !== joinedB) {
            return joinedA.localeCompare(joinedB);
        }
        return String(a.display_name || '').localeCompare(String(b.display_name || ''));
    });
    renderPresenceList();
}

function removePresenceUser(guestId) {
    queuePresenceUsers = queuePresenceUsers.filter((user) => user.guest_id !== guestId);
    renderPresenceList();
}

async function refreshPresenceFallback() {
    try {
        const response = await fetch(`${API_BASE}/api/queue/presence`);
        if (!response.ok) {
            throw new Error(`Presence refresh failed: ${response.status}`);
        }
        const payload = await response.json();
        queuePresenceUsers = Array.isArray(payload.users) ? payload.users : [];
        renderPresenceList();
    } catch (error) {
        logger.warn('Presence fallback refresh failed:', error);
    }
}

function hideQueueToast() {
    queueToast.classList.remove('opacity-100', 'translate-y-0');
    queueToast.classList.add('opacity-0', 'translate-y-3');
    queueToastAction?.classList.add('hidden');
}

/** Show a short message; `action` ({ label, run }) adds a button such as Undo and keeps it up longer. */
function showQueueToast(message, action = null) {
    if (!queueToast || !queueToastText) {
        return;
    }

    queueToastText.textContent = message;
    if (queueToastAction) {
        queueToastAction.classList.toggle('hidden', !action);
        queueToastAction.textContent = action?.label || '';
        queueToastAction.onclick = action
            ? () => {
                hideQueueToast();
                action.run();
            }
            : null;
    }
    queueToast.classList.remove('opacity-0', 'translate-y-3');
    queueToast.classList.add('opacity-100', 'translate-y-0');

    if (queueToastTimer) {
        clearTimeout(queueToastTimer);
    }
    queueToastTimer = setTimeout(hideQueueToast, action ? 5000 : 2200);
}

// Live connection, created in main.js once every queue script has loaded.
let queueWebSocket = null;
