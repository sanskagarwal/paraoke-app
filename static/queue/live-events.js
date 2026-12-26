// Queue page: Websocket event handlers, Christmas toggle, now-playing progress and queue refresh timer.
// WebSocket event handlers
window.addEventListener('queue_item_added', (event) => {
    if (!upsertQueueItemState(event.detail)) {
        refreshQueue(true);
    }
});

window.addEventListener('queue_item_updated', (event) => {
    if (!upsertQueueItemState(event.detail)) {
        refreshQueue(true);
    }
});

window.addEventListener('queue_item_progress', (event) => {
    if (!patchQueueItemProgressState(event.detail)) {
        refreshQueue(true);
    }
});

window.addEventListener('queue_item_removed', (event) => {
    if (!removeQueueItemState(event.detail?.id)) {
        refreshQueue(true);
        return;
    }
    scheduleProcessingLineRefresh();
});

window.addEventListener('queue_cleared', () => {
    updateQueueState((queue) => queue.filter((item) => item.status === 'playing'));
});

window.addEventListener('current_item_changed', (event) => {
    handleCurrentItemChanged(event.detail);
});

window.addEventListener('queue_item_failed', (event) => {
    const { id, error } = event.detail;
    
    // Show error notification
    const notification = document.createElement('div');
    notification.className = 'fixed bottom-36 right-4 bg-error/90 text-on-error px-4 py-3 rounded-lg shadow-lg max-w-md z-50 animate-slide-in';
    notification.innerHTML = `
        <div class="flex items-start gap-3">
            <span class="material-symbols-outlined">error</span>
            <div>
                <p class="font-medium">${t('queue.processing_failed')}</p>
                <p class="text-sm opacity-90">${escapeHtml(error)}</p>
            </div>
        </div>
    `;
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.transition = 'all 0.3s ease-out';
        notification.style.opacity = '0';
        notification.style.transform = 'translateX(100%)';
        setTimeout(() => notification.remove(), 300);
    }, 5000);
    
    updateQueueState((queue) => queue.map((item) => {
        if (item.id !== Number(id)) {
            return item;
        }
        return {
            ...item,
            status: 'failed',
            error,
            processing_progress: null,
            processing_label: null,
        };
    }));
});

window.addEventListener('stage_state_update', (event) => {
    setNowProgressClock(event.detail);
    const isPaused = event.detail?.is_paused;
    if (typeof isPaused === 'boolean') {
        stageRemotePaused = isPaused;
        updateStageRemotePlayPauseUi();
    }
    const currentTime = event.detail?.current_time;
    if (typeof currentTime === 'number' && Number.isFinite(currentTime)) {
        stageRemoteCurrentTime = Math.max(0, currentTime);
    }
    const vocalsEnabled = event.detail?.vocals_enabled;
    if (typeof vocalsEnabled === 'boolean') {
        stageRemoteVocalsEnabled = vocalsEnabled;
    }
    const vocalsVolume = event.detail?.vocals_volume;
    if (typeof vocalsVolume === 'number' && Number.isFinite(vocalsVolume)) {
        stageRemoteVocalsVolume = Math.max(0, Math.min(1, vocalsVolume));
        if (stageRemoteVocalsVolume > 0) {
            stageRemoteVocalsLastVolume = stageRemoteVocalsVolume;
        }
    }
    const lyricsEnabled = event.detail?.lyrics_enabled;
    if (typeof lyricsEnabled === 'boolean') {
        stageRemoteLyricsEnabled = lyricsEnabled;
    }
    const pitchSemitones = event.detail?.pitch_semitones;
    if (Number.isInteger(pitchSemitones)) {
        stageRemotePitchSemitones = pitchSemitones;
    }
    const tempo = event.detail?.tempo;
    if (typeof tempo === 'number' && Number.isFinite(tempo)) {
        stageRemoteTempo = tempo;
    }
    const lyricsOffsetMs = event.detail?.lyrics_offset_ms;
    if (
        Number.isInteger(lyricsOffsetMs)
        && stageRemoteMediaId !== null
        && event.detail?.lyrics_offset_media_id === stageRemoteMediaId
    ) {
        stageRemoteLyricsOffsetMs = lyricsOffsetMs;
    }
    if (typeof event.detail?.xmas_theme === 'boolean') {
        stageRemoteXmasTheme = event.detail.xmas_theme;
    }
    updateStageRemoteVocalsUi();
    updateStageRemoteLyricsUi();
    updateStageRemoteSeekForwardUi();
    updateStageRemoteXmasUi();
});

function updateStageRemoteXmasUi() {
    const reactionBar = document.getElementById('reaction-bar');
    if (reactionBar) reactionBar.dataset.set = stageRemoteXmasTheme ? 'xmas' : 'party';
    const toggle = document.getElementById('stage-remote-xmas-toggle');
    if (!toggle) {
        return;
    }
    toggle.setAttribute('aria-checked', String(stageRemoteXmasTheme));
    toggle.disabled = !(queueWebSocket && queueWebSocket.isConnected);
}

document.getElementById('stage-remote-xmas-toggle')?.addEventListener('click', () => {
    const sent = queueWebSocket.send({
        type: 'stage_command',
        data: { command: 'set_xmas_theme', source: 'queue', enabled: !stageRemoteXmasTheme },
        timestamp: Date.now(),
    });
    if (!sent) {
        alert(t('queue.stage_offline'));
    }
});

document.querySelectorAll('.xmas-toggle-icon').forEach((element) => {
    element.innerHTML = window.ParaokeReactionIcons?.get('star') || '';
});
document.querySelectorAll('#reaction-bar [data-reaction]').forEach((button) => {
    button.innerHTML = window.ParaokeReactionIcons?.get(button.dataset.reaction) || '';
});

function formatClock(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(total / 60);
    return `${minutes}:${String(total % 60).padStart(2, '0')}`;
}

function setNowProgressClock(detail) {
    if (!detail) {
        return;
    }
    const time = Number.isFinite(detail.estimated_time) ? detail.estimated_time : detail.current_time;
    if (typeof time === 'number' && Number.isFinite(time)) {
        nowProgressClock.time = Math.max(0, time);
        nowProgressClock.at = performance.now();
    }
    if (typeof detail.is_paused === 'boolean') {
        nowProgressClock.paused = detail.is_paused;
    }
    if ('duration' in detail) {
        nowProgressClock.duration = Number.isFinite(detail.duration) && detail.duration > 0 ? detail.duration : null;
    }
    if ('lyrics_start' in detail) {
        nowProgressClock.lyricsStart = Number.isFinite(detail.lyrics_start) && detail.lyrics_start >= 0 ? detail.lyrics_start : null;
    }
    updateNowProgressUi();
}


function renderNowProgressHtml() {
    return `
                <div class="queue-now-progress" hidden>
                    <div class="queue-now-progress-track" role="slider" tabindex="0" aria-label="${escapeHtml(t('queue.song_position'))}" aria-valuemin="0">
                        <div class="queue-now-progress-rail"><div class="queue-now-progress-fill"></div></div>
                        <div class="queue-now-progress-thumb"></div>
                    </div>
                    <span class="queue-now-progress-time"></span>
                </div>
                <button type="button" class="queue-skip-lyrics" hidden><span class="material-symbols-outlined text-base">skip_next</span>${escapeHtml(t('queue.skip_to_lyrics'))}</button>`;
}

function nowProgressPosition() {
    const { duration } = nowProgressClock;
    if (!duration) {
        return 0;
    }
    if (nowProgressScrub) {
        return nowProgressScrub.fraction * duration;
    }
    const tempo = Number.isFinite(stageRemoteTempo) && stageRemoteTempo > 0 ? stageRemoteTempo : 1;
    const elapsed = nowProgressClock.paused ? 0 : (performance.now() - nowProgressClock.at) / 1000 * tempo;
    return Math.min(duration, nowProgressClock.time + elapsed);
}

function scrubFractionFor(event, track) {
    const rect = track.getBoundingClientRect();
    if (!rect.width) {
        return nowProgressScrub?.fraction ?? 0;
    }
    return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
}

function currentScrubTrack() {
    if (nowProgressScrub?.track?.isConnected) {
        return nowProgressScrub.track;
    }
    // The queue row re-renders on updates; find its replacement in the same panel.
    const scope = nowProgressScrub?.inRemote ? '#queue-remote' : '#queue-list';
    return document.querySelector(`${scope} .queue-now-progress-track`);
}

document.addEventListener('pointerdown', (event) => {
    const track = event.target.closest?.('.queue-now-progress-track');
    if (!track || !nowProgressClock.duration || event.button > 0) {
        return;
    }
    if (!canSendStageControl()) {
        return;
    }
    event.preventDefault();
    nowProgressScrub = {
        pointerId: event.pointerId,
        track,
        inRemote: Boolean(track.closest('#queue-remote')),
        fraction: scrubFractionFor(event, track),
    };
    updateNowProgressUi();
});

window.addEventListener('pointermove', (event) => {
    if (!nowProgressScrub || event.pointerId !== nowProgressScrub.pointerId) {
        return;
    }
    const track = currentScrubTrack();
    if (track) {
        nowProgressScrub.track = track;
        nowProgressScrub.fraction = scrubFractionFor(event, track);
        updateNowProgressUi();
    }
});

window.addEventListener('pointerup', (event) => {
    if (!nowProgressScrub || event.pointerId !== nowProgressScrub.pointerId) {
        return;
    }
    const seekTime = nowProgressScrub.fraction * (nowProgressClock.duration || 0);
    nowProgressScrub = null;
    sendStageSeekTo(seekTime);
    updateNowProgressUi();
});

window.addEventListener('pointercancel', (event) => {
    if (nowProgressScrub && event.pointerId === nowProgressScrub.pointerId) {
        nowProgressScrub = null;
        updateNowProgressUi();
    }
});

document.addEventListener('keydown', (event) => {
    const track = event.target.closest?.('.queue-now-progress-track');
    if (!track || !nowProgressClock.duration) {
        return;
    }
    const step = event.key === 'ArrowRight' ? NOW_PROGRESS_KEY_STEP_SECONDS : event.key === 'ArrowLeft' ? -NOW_PROGRESS_KEY_STEP_SECONDS : 0;
    if (!step) {
        return;
    }
    event.preventDefault();
    sendStageSeekTo(Math.min(nowProgressClock.duration, nowProgressPosition() + step));
});

document.addEventListener('click', (event) => {
    const button = event.target.closest?.('.queue-skip-lyrics');
    if (!button || nowProgressClock.lyricsStart === null) {
        return;
    }
    sendStageSeekTo(nowProgressClock.lyricsStart - SKIP_TO_LYRICS_LEAD_SECONDS);
});

function updateNowProgressUi() {
    const remoteSlot = document.getElementById('remote-now-progress');
    if (remoteSlot && !remoteSlot.childElementCount) {
        remoteSlot.innerHTML = renderNowProgressHtml();
    }
    const { duration, lyricsStart } = nowProgressClock;
    const visible = Boolean(duration) && stageRemoteHasPlayingItem;
    const position = nowProgressPosition();
    const percent = visible ? `${(position / duration) * 100}%` : '0%';
    const label = visible ? `${formatClock(position)} / ${formatClock(duration)}` : '';
    document.querySelectorAll('.queue-now-progress').forEach((element) => {
        element.hidden = !visible;
        element.classList.toggle('is-scrubbing', Boolean(nowProgressScrub));
        if (!visible) {
            return;
        }
        element.querySelector('.queue-now-progress-fill').style.width = percent;
        element.querySelector('.queue-now-progress-thumb').style.left = percent;
        element.querySelector('.queue-now-progress-time').textContent = label;
        const track = element.querySelector('.queue-now-progress-track');
        track.setAttribute('aria-valuemax', String(Math.round(duration)));
        track.setAttribute('aria-valuenow', String(Math.round(position)));
        track.setAttribute('aria-valuetext', label);
    });
    const showSkip = visible
        && !nowProgressScrub
        && lyricsStart !== null
        && lyricsStart - position > SKIP_TO_LYRICS_MIN_GAP_SECONDS;
    document.querySelectorAll('.queue-skip-lyrics').forEach((button) => {
        button.hidden = !showSkip;
    });
    updateMiniPlayer();
}

window.addEventListener('stage_time_update', (event) => {
    setNowProgressClock(event.detail);
    const currentTime = event.detail?.current_time;
    if (typeof currentTime === 'number' && Number.isFinite(currentTime)) {
        stageRemoteCurrentTime = Math.max(0, currentTime);
    }
    const isPaused = event.detail?.is_paused;
    if (typeof isPaused === 'boolean') {
        stageRemotePaused = isPaused;
        updateStageRemotePlayPauseUi();
    }
    updateStageRemoteSeekForwardUi();
});

window.addEventListener('lyrics_settings_ack', (event) => {
    const detail = event.detail || {};
    if (!stageRemoteLyricsApplyPending) {
        return;
    }
    if (detail.stage_id !== stageRemoteLyricsPendingStageId) {
        return;
    }
    if (detail.applied_settings) {
        syncRemoteLyricsControls(detail.applied_settings);
    } else if (detail.size_vw !== undefined || detail.line_width_pct !== undefined || detail.background_media_enabled !== undefined) {
        syncRemoteLyricsControls({
            sizeVw: detail.size_vw,
            lineWidthPct: detail.line_width_pct,
            backgroundMediaEnabled: detail.background_media_enabled,
        });
    }
    const stageName = getRemoteStageDisplayLabel(getSelectedRemoteStage());
    clearRemoteLyricsApplyPending(
        detail.ok
            ? t('queue.stage_lyrics_applied', { name: stageName })
            : (detail.error || t('queue.stage_lyrics_apply_failed'))
    );
});

function startQueueRefresh({ fast = false } = {}) {
    const intervalMs = fast ? 5000 : 15000;
    if (refreshInterval) clearInterval(refreshInterval);
    refreshInterval = setInterval(() => {
        if (document.visibilityState === 'visible') {
            refreshQueue();
            refreshPresenceFallback();
        }
    }, intervalMs);

    if (queueRecoveryTimeout) {
        clearTimeout(queueRecoveryTimeout);
        queueRecoveryTimeout = null;
    }

    if (fast) {
        queueRecoveryTimeout = setTimeout(() => {
            if (!queueWebSocket || !queueWebSocket.isConnected) {
                startQueueRefresh({ fast: false });
            }
        }, 30000);
    }
}
