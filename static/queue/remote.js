// Queue page: Stage remote: play/pause, seek, vocals, key/tempo, lyrics controls.
function updateStageRemotePlayPauseUi() {
    if (!stageRemotePlayPauseIcon || !stageRemotePlayPauseLabel) return;
    stageRemotePlayPauseIcon.textContent = stageRemotePaused ? 'play_arrow' : 'pause';
    stageRemotePlayPauseLabel.textContent = stageRemotePaused ? t('common.play') : t('stage.pause');
    updateMiniPlayer();
}

function updateStageRemoteSeekForwardUi() {
    const connected = !!(queueWebSocket && queueWebSocket.isConnected);
    const hasConnectedStage = stageRemoteStageDisplays.length > 0;
    [stageRemoteSeekForwardBtn, stageRemoteSeekBackBtn].forEach((button) => {
        if (button) button.disabled = !connected || !stageRemoteCanControl || !hasConnectedStage;
    });
    updateStageRemoteXmasUi();
}

function updateStageRemoteVocalsUi() {
    const isDisabled = !stageRemoteCanControl || !stageRemoteVocalsAvailable || !(queueWebSocket && queueWebSocket.isConnected);
    const volume = Math.round(stageRemoteVocalsVolume * 100);

    if (stageRemoteVocalsControl) {
        stageRemoteVocalsControl.classList.toggle('opacity-70', isDisabled);
    }

    if (stageRemoteVocalsToggleBtn) {
        stageRemoteVocalsToggleBtn.disabled = isDisabled;
        stageRemoteVocalsToggleBtn.setAttribute('aria-pressed', stageRemoteVocalsEnabled ? 'true' : 'false');
        stageRemoteVocalsToggleBtn.classList.toggle('bg-secondary/15', stageRemoteVocalsEnabled);
        stageRemoteVocalsToggleBtn.classList.toggle('text-secondary', stageRemoteVocalsEnabled);
        stageRemoteVocalsToggleBtn.classList.toggle('bg-surface-container-highest', !stageRemoteVocalsEnabled);
        stageRemoteVocalsToggleBtn.classList.toggle('text-on-surface-variant', !stageRemoteVocalsEnabled);
    }

    if (stageRemoteVocalsToggleIcon) {
        stageRemoteVocalsToggleIcon.textContent = stageRemoteVocalsEnabled ? 'mic' : 'mic_off';
    }

    if (stageRemoteVocalsVolumeSlider) {
        stageRemoteVocalsVolumeSlider.disabled = isDisabled;
        stageRemoteVocalsVolumeSlider.value = String(volume);
        stageRemoteVocalsVolumeSlider.setAttribute('aria-valuetext', `${volume}%`);
    }

    if (stageRemoteVocalsVolumeLabel) {
        stageRemoteVocalsVolumeLabel.textContent = `${volume}%`;
        stageRemoteVocalsVolumeLabel.classList.toggle('text-secondary', stageRemoteVocalsEnabled && volume > 0);
        stageRemoteVocalsVolumeLabel.classList.toggle('text-on-surface-variant', !stageRemoteVocalsEnabled || volume === 0);
    }
    updateStageRemoteKeyTempoUi();
}

function updateStageRemoteKeyTempoUi() {
    const isDisabled = !stageRemoteCanControl || !stageRemoteHasPlayingItem || !(queueWebSocket && queueWebSocket.isConnected);
    stageRemoteKeyTempoControl?.classList.toggle('opacity-70', isDisabled);
    if (stageRemoteKeyValue) {
        stageRemoteKeyValue.textContent = stageRemotePitchSemitones > 0 ? `+${stageRemotePitchSemitones}` : String(stageRemotePitchSemitones);
    }
    if (stageRemoteTempoValue) {
        stageRemoteTempoValue.textContent = `${stageRemoteTempo.toFixed(2)}x`;
    }
    if (stageRemoteKeyDownBtn) stageRemoteKeyDownBtn.disabled = isDisabled || stageRemotePitchSemitones <= -STAGE_PITCH_SEMITONES_LIMIT;
    if (stageRemoteKeyUpBtn) stageRemoteKeyUpBtn.disabled = isDisabled || stageRemotePitchSemitones >= STAGE_PITCH_SEMITONES_LIMIT;
    if (stageRemoteTempoDownBtn) stageRemoteTempoDownBtn.disabled = isDisabled || stageRemoteTempo <= STAGE_TEMPO_MIN + 1e-6;
    if (stageRemoteTempoUpBtn) stageRemoteTempoUpBtn.disabled = isDisabled || stageRemoteTempo >= STAGE_TEMPO_MAX - 1e-6;
    if (stageRemoteLyricsOffsetValue) {
        const seconds = (stageRemoteLyricsOffsetMs / 1000).toFixed(2);
        stageRemoteLyricsOffsetValue.textContent = stageRemoteLyricsOffsetMs > 0 ? `+${seconds}s` : `${seconds}s`;
    }
    stageRemoteLyricsAutoBadge?.classList.toggle('hidden', !stageRemoteLyricsAuto);
    if (stageRemoteLyricsOffsetDownBtn) stageRemoteLyricsOffsetDownBtn.disabled = isDisabled || stageRemoteLyricsOffsetMs <= -LYRICS_OFFSET_LIMIT_MS;
    if (stageRemoteLyricsOffsetUpBtn) stageRemoteLyricsOffsetUpBtn.disabled = isDisabled || stageRemoteLyricsOffsetMs >= LYRICS_OFFSET_LIMIT_MS;
    if (stageRemoteLyricsPositionBtn) stageRemoteLyricsPositionBtn.disabled = isDisabled;
    stageRemoteLyricsLookBtns.forEach((btn) => { btn.disabled = isDisabled; });
}

function sendStageKeyTempoCommand(command, payload) {
    if (!queueWebSocket || !stageRemoteCanControl) {
        return;
    }
    const sent = queueWebSocket.send({
        type: 'stage_command',
        data: { command, source: 'queue', ...payload },
        timestamp: Date.now(),
    });
    if (!sent) {
        alert(t('queue.stage_offline'));
    }
}

stageRemoteKeyDownBtn?.addEventListener('click', () => {
    sendStageKeyTempoCommand('set_pitch', { pitch_semitones: Math.max(-STAGE_PITCH_SEMITONES_LIMIT, stageRemotePitchSemitones - 1) });
});
stageRemoteKeyUpBtn?.addEventListener('click', () => {
    sendStageKeyTempoCommand('set_pitch', { pitch_semitones: Math.min(STAGE_PITCH_SEMITONES_LIMIT, stageRemotePitchSemitones + 1) });
});
stageRemoteTempoDownBtn?.addEventListener('click', () => {
    const next = Math.round((stageRemoteTempo - STAGE_TEMPO_STEP) * 100) / 100;
    sendStageKeyTempoCommand('set_tempo', { tempo: Math.max(STAGE_TEMPO_MIN, next) });
});
stageRemoteTempoUpBtn?.addEventListener('click', () => {
    const next = Math.round((stageRemoteTempo + STAGE_TEMPO_STEP) * 100) / 100;
    sendStageKeyTempoCommand('set_tempo', { tempo: Math.min(STAGE_TEMPO_MAX, next) });
});
function nudgeStageRemoteLyricsOffset(deltaMs) {
    const next = Math.max(-LYRICS_OFFSET_LIMIT_MS, Math.min(LYRICS_OFFSET_LIMIT_MS, stageRemoteLyricsOffsetMs + deltaMs));
    sendStageKeyTempoCommand('set_lyrics_offset', { lyrics_offset_ms: next });
}
stageRemoteLyricsOffsetDownBtn?.addEventListener('click', () => nudgeStageRemoteLyricsOffset(-LYRICS_OFFSET_STEP_MS));
stageRemoteLyricsLookBtns.forEach((btn) => btn.addEventListener('click', () => {
    const look = btn.dataset.lyricsLook;
    if (!queueWebSocket?.send({ type: 'stage_command', data: { command: 'set_lyrics_look', look, source: 'queue' }, timestamp: Date.now() })) {
        alert(t('queue.stage_offline'));
        return;
    }
    stageRemoteLyricsLookBtns.forEach((other) => other.classList.toggle('ring-2', other === btn));
    stageRemoteLyricsLookBtns.forEach((other) => other.classList.toggle('ring-primary', other === btn));
}));
stageRemoteLyricsPositionBtn?.addEventListener('click', () => {
    if (!queueWebSocket?.send({ type: 'stage_command', data: { command: 'toggle_lyrics_position', source: 'queue' }, timestamp: Date.now() })) {
        alert(t('queue.stage_offline'));
    }
});
stageRemoteLyricsOffsetUpBtn?.addEventListener('click', () => nudgeStageRemoteLyricsOffset(LYRICS_OFFSET_STEP_MS));

function setStageRemoteLyricsStatus(message) {
    if (stageRemoteLyricsSettingsStatus) {
        stageRemoteLyricsSettingsStatus.textContent = message;
    }
}

function getSelectedRemoteStage() {
    const selectedId = stageRemoteStageSelect?.value || '';
    return stageRemoteStageDisplays.find((stage) => String(stage.stage_id) === selectedId) || null;
}

function getRemoteStageDisplayLabel(stage) {
    return stage?.stage_name || stage?.stage_id || t('stage.display_name_default');
}

function renderRemoteStageOptions() {
    if (!stageRemoteStageSelect) return;
    const previousValue = stageRemoteStageSelect.value;
    stageRemoteStageSelect.innerHTML = '';

    if (!stageRemoteStageDisplays.length) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = t('queue.stage_no_displays');
        stageRemoteStageSelect.appendChild(option);
        setStageRemoteLyricsStatus(t('queue.stage_no_displays'));
        updateStageRemoteLyricsUi();
        return;
    }

    const requireSelection = stageRemoteStageDisplays.length > 1;
    if (requireSelection) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = t('queue.stage_choose_display');
        stageRemoteStageSelect.appendChild(option);
    }

    stageRemoteStageDisplays.forEach((stage) => {
        const option = document.createElement('option');
        option.value = stage.stage_id;
        option.textContent = stage.connection_count > 1
            ? t('queue.stage_display_with_tabs', {
                name: getRemoteStageDisplayLabel(stage),
                count: stage.connection_count,
            })
            : getRemoteStageDisplayLabel(stage);
        stageRemoteStageSelect.appendChild(option);
    });

    const hasPrevious = stageRemoteStageDisplays.some((stage) => stage.stage_id === previousValue);
    if (hasPrevious) {
        stageRemoteStageSelect.value = previousValue;
    } else if (!requireSelection) {
        stageRemoteStageSelect.value = stageRemoteStageDisplays[0].stage_id;
    } else {
        stageRemoteStageSelect.value = '';
    }

    setStageRemoteLyricsStatus(
        requireSelection ? t('queue.stage_lyrics_choose_target') : t('queue.stage_lyrics_ready')
    );
    updateStageRemoteLyricsUi();
}

function renderRemoteLyricsPresetOptions() {
    if (!stageRemoteLyricsPresetSelect) return;
    const previousValue = stageRemoteLyricsPresetSelect.value;
    stageRemoteLyricsPresetSelect.innerHTML = '';

    const emptyOption = document.createElement('option');
    emptyOption.value = '';
    emptyOption.textContent = t('queue.stage_lyrics_no_preset');
    stageRemoteLyricsPresetSelect.appendChild(emptyOption);

    stageRemoteLyricsPresets.forEach((preset) => {
        const option = document.createElement('option');
        option.value = String(preset.id);
        option.textContent = preset.name;
        stageRemoteLyricsPresetSelect.appendChild(option);
    });

    if (Array.from(stageRemoteLyricsPresetSelect.options).some((option) => option.value === previousValue)) {
        stageRemoteLyricsPresetSelect.value = previousValue;
    }
    syncRemoteLyricsControls(getSelectedRemoteLyricsPreset()?.settings || {});
}

function getSelectedRemoteLyricsPreset() {
    const presetId = Number(stageRemoteLyricsPresetSelect?.value || 0);
    if (presetId <= 0) {
        return null;
    }
    return stageRemoteLyricsPresets.find((preset) => Number(preset.id) === presetId) || null;
}

async function loadRemoteLyricsPresets() {
    if (!isAdminUser || !stageRemoteLyricsPresetSelect) return;
    try {
        const response = await fetch(QUEUE_LYRICS_PRESETS_API, { credentials: 'same-origin' });
        if (!response.ok) {
            throw new Error(`Failed to load presets (${response.status})`);
        }
        stageRemoteLyricsPresets = await response.json();
    } catch (error) {
        stageRemoteLyricsPresets = [];
        setStageRemoteLyricsStatus(t('queue.stage_lyrics_presets_failed'));
    }
    renderRemoteLyricsPresetOptions();
}

function updateRemoteLyricsSliderLabels() {
    if (stageRemoteLyricsSizeValue && stageRemoteLyricsSizeSlider) {
        stageRemoteLyricsSizeValue.textContent = `${Number(stageRemoteLyricsSizeSlider.value).toFixed(1)}vw`;
    }
    if (stageRemoteLyricsWidthValue && stageRemoteLyricsWidthSlider) {
        stageRemoteLyricsWidthValue.textContent = `${Math.round(Number(stageRemoteLyricsWidthSlider.value))}%`;
    }
}

function syncRemoteLyricsControls(settings = {}) {
    if (stageRemoteLyricsSizeSlider && typeof settings.sizeVw === 'number' && Number.isFinite(settings.sizeVw)) {
        stageRemoteLyricsSizeSlider.value = String(settings.sizeVw);
    }
    if (stageRemoteLyricsWidthSlider && typeof settings.lineWidthPct === 'number' && Number.isFinite(settings.lineWidthPct)) {
        stageRemoteLyricsWidthSlider.value = String(Math.round(settings.lineWidthPct));
    }
    if (stageRemoteLyricsBackgroundEnabledToggle && typeof settings.backgroundMediaEnabled === 'boolean') {
        stageRemoteLyricsBackgroundEnabled = settings.backgroundMediaEnabled;
        stageRemoteLyricsBackgroundEnabledToggle.checked = settings.backgroundMediaEnabled;
    }
    updateRemoteLyricsSliderLabels();
}

function requestStagePresenceSnapshot() {
    if (!queueWebSocket) return false;
    return queueWebSocket.send({
        type: 'stage_presence_request',
        data: {},
        timestamp: Date.now(),
    });
}

function setRemoteLyricsSettingsPanelOpen(open) {
    stageRemoteLyricsSettingsOpen = Boolean(open);
    if (stageRemoteLyricsSettingsPanel) {
        stageRemoteLyricsSettingsPanel.classList.toggle('hidden', !stageRemoteLyricsSettingsOpen);
    }
    if (stageRemoteLyricsSettingsBtn) {
        stageRemoteLyricsSettingsBtn.setAttribute('aria-expanded', stageRemoteLyricsSettingsOpen ? 'true' : 'false');
    }
    if (stageRemoteLyricsSettingsOpen) {
        updateRemoteLyricsSliderLabels();
        requestStagePresenceSnapshot();
        void loadRemoteLyricsPresets();
    }
    updateStageRemoteLyricsUi();
}

function clearRemoteLyricsApplyPending(message = '') {
    window.clearTimeout(stageRemoteLyricsAckTimer);
    stageRemoteLyricsApplyPending = false;
    stageRemoteLyricsPendingStageId = null;
    if (message) {
        setStageRemoteLyricsStatus(message);
    }
    updateStageRemoteLyricsUi();
}

function updateStageRemoteLyricsUi() {
    const connected = !!(queueWebSocket && queueWebSocket.isConnected);
    const canUseLyricsControl = connected && stageRemoteCanControl;
    const canOpenSettings = canUseLyricsControl && isAdminUser;
    const selectedStage = getSelectedRemoteStage();
    const canApplySettings = canOpenSettings
        && stageRemoteStageDisplays.length > 0
        && Boolean(selectedStage)
        && !stageRemoteLyricsApplyPending;

    if (stageRemoteLyricsSettingsBtn) {
        stageRemoteLyricsSettingsBtn.disabled = isAdminUser
            ? !canOpenSettings
            : (!canUseLyricsControl || !stageRemoteLyricsAvailable);
    }
    if (stageRemoteLyricsToggleIcon) {
        stageRemoteLyricsToggleIcon.textContent = isAdminUser
            ? (stageRemoteLyricsSettingsOpen ? 'close' : 'tune')
            : (stageRemoteLyricsEnabled ? 'subtitles' : 'subtitles_off');
    }
    if (stageRemoteLyricsToggleLabel) {
        stageRemoteLyricsToggleLabel.textContent = isAdminUser
            ? t('stage.lyrics_settings')
            : (stageRemoteLyricsAvailable ? (stageRemoteLyricsEnabled ? t('stage.lyrics_on') : t('stage.lyrics_off')) : t('stage.no_lyrics'));
    }
    if (stageRemoteStageRefreshBtn) {
        stageRemoteStageRefreshBtn.disabled = !connected;
    }
    if (stageRemoteStageSelect) {
        stageRemoteStageSelect.disabled = !canOpenSettings || stageRemoteStageDisplays.length === 0 || stageRemoteLyricsApplyPending;
    }
    if (stageRemoteLyricsPresetSelect) {
        stageRemoteLyricsPresetSelect.disabled = !canOpenSettings || stageRemoteLyricsApplyPending;
    }
    if (stageRemoteLyricsEnabledToggle) {
        stageRemoteLyricsEnabledToggle.disabled = !canOpenSettings || stageRemoteLyricsApplyPending;
        stageRemoteLyricsEnabledToggle.checked = stageRemoteLyricsEnabled;
    }
    if (stageRemoteLyricsBackgroundEnabledToggle) {
        stageRemoteLyricsBackgroundEnabledToggle.disabled = !canOpenSettings
            || stageRemoteLyricsApplyPending
            || !selectedStage;
        stageRemoteLyricsBackgroundEnabledToggle.checked = stageRemoteLyricsBackgroundEnabled;
    }
    if (stageRemoteLyricsSizeSlider) {
        stageRemoteLyricsSizeSlider.disabled = !canOpenSettings || stageRemoteLyricsApplyPending;
    }
    if (stageRemoteLyricsWidthSlider) {
        stageRemoteLyricsWidthSlider.disabled = !canOpenSettings || stageRemoteLyricsApplyPending;
    }
    if (stageRemoteLyricsApplyBtn) {
        stageRemoteLyricsApplyBtn.disabled = !canApplySettings;
    }
    if (stageRemoteLyricsOverrideBtn) {
        stageRemoteLyricsOverrideBtn.disabled = !canApplySettings;
    }
}

function syncStageControlAvailability(queue) {
    if (isAdminUser) {
        stageRemoteCanControl = true;
    } else {
        const playingItem = Array.isArray(queue) ? queue.find((item) => item.status === 'playing') : null;
        stageRemoteCanControl = Boolean(playingItem && playingItem.can_control_stage);
    }
    queueWebSocket?.updateRemoteControlsState();
}

function syncStageVocalsAvailability(queue) {
    const playingItem = Array.isArray(queue) ? queue.find((item) => item.status === 'playing') : null;
    stageRemoteHasPlayingItem = Boolean(playingItem);
    const playingMediaId = playingItem?.media_id ?? null;
    if (playingMediaId !== stageRemoteMediaId) {
        stageRemoteMediaId = playingMediaId;
        stageRemoteLyricsOffsetMs = Number(playingItem?.lyrics_offset_ms) || 0;
    }
    stageRemoteLyricsAuto = Boolean(playingItem?.lyrics_auto);
    const nextPlayingItemId = playingItem?.id ?? null;
    if (nextPlayingItemId !== stageRemotePlayingItemId) {
        // Drop the previous song's clock until the stage reports the new one.
        nowProgressClock.duration = null;
        nowProgressClock.lyricsStart = null;
        nowProgressScrub = null;
    }
    stageRemotePlayingItemId = nextPlayingItemId;
    stageRemoteLyricsHidden = Boolean(playingItem?.lyrics_hidden);
    updateReactionBar();
    updateNowProgressUi();
    stageRemoteVocalsAvailable = Boolean(playingItem && playingItem.vocals_path);
    if (!stageRemoteVocalsAvailable) {
        stageRemoteVocalsEnabled = false;
    }
    updateStageRemoteVocalsUi();
    updateStageRemoteLyricsFixUi();
}

function updateStageRemoteLyricsFixUi() {
    if (!stageRemoteLyricsFix) {
        return;
    }
    stageRemoteLyricsFix.classList.toggle('hidden', stageRemotePlayingItemId === null);
    const redoing = stageRemoteMediaId !== null && stageRemoteLyricsRedoMediaId === stageRemoteMediaId;
    if (stageRemoteLyricsFixStatus) {
        stageRemoteLyricsFixStatus.textContent = redoing
            ? t('queue.lyrics_redoing')
            : (stageRemoteLyricsFixMessage || t('queue.lyrics_wrong'));
    }
    if (stageRemoteLyricsRedoBtn) {
        stageRemoteLyricsRedoBtn.disabled = redoing || !stageRemoteVocalsAvailable;
    }
    if (stageRemoteLyricsHideIcon) {
        stageRemoteLyricsHideIcon.textContent = stageRemoteLyricsHidden ? 'subtitles' : 'subtitles_off';
    }
    if (stageRemoteLyricsHideLabel) {
        stageRemoteLyricsHideLabel.textContent = stageRemoteLyricsHidden ? t('queue.lyrics_show') : t('queue.lyrics_hide');
    }
}

async function redoStageRemoteLyrics() {
    if (stageRemotePlayingItemId === null || !confirm(t('queue.confirm_lyrics_redo'))) {
        return;
    }
    stageRemoteLyricsRedoMediaId = stageRemoteMediaId;
    stageRemoteLyricsFixMessage = '';
    updateStageRemoteLyricsFixUi();
    try {
        const response = await fetch(`${API_BASE}/api/queue/${stageRemotePlayingItemId}/lyrics/redo`, { method: 'POST' });
        if (!response.ok) {
            throw new Error(`Redo lyrics failed: ${response.status}`);
        }
    } catch (error) {
        logger.warn('Redo lyrics failed:', error);
        stageRemoteLyricsRedoMediaId = null;
        stageRemoteLyricsFixMessage = t('queue.lyrics_redo_failed');
        updateStageRemoteLyricsFixUi();
    }
}

async function toggleStageRemoteLyricsHidden() {
    if (stageRemotePlayingItemId === null) {
        return;
    }
    const hidden = !stageRemoteLyricsHidden;
    if (stageRemoteLyricsHideBtn) stageRemoteLyricsHideBtn.disabled = true;
    try {
        const response = await fetch(`${API_BASE}/api/queue/${stageRemotePlayingItemId}/lyrics/hidden`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ hidden }),
        });
        if (!response.ok) {
            throw new Error(`Hide lyrics failed: ${response.status}`);
        }
        stageRemoteLyricsHidden = hidden;
        stageRemoteLyricsFixMessage = '';
    } catch (error) {
        logger.warn('Hide lyrics failed:', error);
        stageRemoteLyricsFixMessage = t('queue.lyrics_hide_failed');
    } finally {
        if (stageRemoteLyricsHideBtn) stageRemoteLyricsHideBtn.disabled = false;
        updateStageRemoteLyricsFixUi();
    }
}

stageRemoteLyricsRedoBtn?.addEventListener('click', redoStageRemoteLyrics);
stageRemoteLyricsHideBtn?.addEventListener('click', toggleStageRemoteLyricsHidden);

function syncStageLyricsAvailability(queue) {
    const playingItem = Array.isArray(queue) ? queue.find((item) => item.status === 'playing') : null;
    stageRemoteLyricsAvailable = Boolean(playingItem && playingItem.lyrics_path);
    if (!stageRemoteLyricsAvailable) {
        stageRemoteLyricsEnabled = false;
    }
    updateStageRemoteLyricsUi();
}

function canSendStageControl() {
    if (stageRemoteCanControl) {
        return true;
    }
    alert(t('queue.stage_control_denied'));
    return false;
}


if (stageRemotePlayPauseBtn) {
    stageRemotePlayPauseBtn.addEventListener('click', () => {
        if (!queueWebSocket) return;
        if (!canSendStageControl()) return;
        const command = stageRemotePaused ? 'play' : 'pause';
        const sent = queueWebSocket.send({
            type: 'stage_command',
            data: {
                command,
                source: 'queue',
            },
            timestamp: Date.now(),
        });
        if (!sent) {
            alert(t('queue.stage_offline'));
            return;
        }
        stageRemotePaused = !stageRemotePaused;
        updateStageRemotePlayPauseUi();
    });
}

if (stageRemoteSkipBtn) {
    stageRemoteSkipBtn.addEventListener('click', () => {
        if (!queueWebSocket) return;
        if (!canSendStageControl()) return;
        const sent = queueWebSocket.send({
            type: 'stage_command',
            data: {
                command: 'skip',
                source: 'queue',
            },
            timestamp: Date.now(),
        });
        if (!sent) {
            alert(t('queue.stage_offline'));
        }
    });
}

if (stageRemoteResyncBtn) {
    stageRemoteResyncBtn.addEventListener('click', () => {
        if (!queueWebSocket) return;
        if (!canSendStageControl()) return;
        const sent = queueWebSocket.send({
            type: 'stage_command',
            data: {
                command: 'resync',
                source: 'queue',
            },
            timestamp: Date.now(),
        });
        if (!sent) {
            alert(t('queue.stage_offline'));
        }
    });
}

function sendStageSeekRelative(offsetSeconds) {
    if (!queueWebSocket) return;
    if (!canSendStageControl()) return;
    const sent = queueWebSocket.send({
        type: 'stage_command',
        data: {
            command: 'seek_relative',
            source: 'queue',
            offset_seconds: offsetSeconds,
            is_paused: stageRemotePaused,
        },
        timestamp: Date.now(),
    });
    if (!sent) {
        alert(t('queue.stage_offline'));
    }
}

function sendStageSeekTo(seekTime) {
    if (!queueWebSocket) return false;
    if (!canSendStageControl()) return false;
    const sent = queueWebSocket.send({
        type: 'stage_command',
        data: {
            command: 'seek',
            source: 'queue',
            seek_time: Math.max(0, seekTime),
            is_paused: stageRemotePaused,
        },
        timestamp: Date.now(),
    });
    if (!sent) {
        alert(t('queue.stage_offline'));
        return false;
    }
    nowProgressClock.time = Math.max(0, seekTime);
    nowProgressClock.at = performance.now();
    updateNowProgressUi();
    return true;
}

const STAGE_REMOTE_SEEK_STEP_SECONDS = 20;
stageRemoteSeekForwardBtn?.addEventListener('click', () => sendStageSeekRelative(STAGE_REMOTE_SEEK_STEP_SECONDS));
stageRemoteSeekBackBtn?.addEventListener('click', () => sendStageSeekRelative(-STAGE_REMOTE_SEEK_STEP_SECONDS));

function sendStageLyricsEnabled(nextEnabled, { requireLyricsTrack = false } = {}) {
    if (!queueWebSocket) return false;
    if (!canSendStageControl()) return false;
    if (requireLyricsTrack && !stageRemoteLyricsAvailable) {
        alert(t('queue.no_lyrics_track'));
        return false;
    }
    const sent = queueWebSocket.send({
        type: 'stage_command',
        data: {
            command: 'set_lyrics_enabled',
            source: 'queue',
            lyrics_enabled: Boolean(nextEnabled),
        },
        timestamp: Date.now(),
    });
    if (!sent) {
        alert(t('queue.stage_offline'));
        return false;
    }
    stageRemoteLyricsEnabled = Boolean(nextEnabled);
    updateStageRemoteLyricsUi();
    return true;
}

function sendStageBackgroundEnabled(nextEnabled) {
    if (!queueWebSocket) return false;
    if (!canSendStageControl()) return false;

    const selectedStage = getSelectedRemoteStage();
    if (!selectedStage) {
        setStageRemoteLyricsStatus(t('queue.stage_lyrics_choose_target'));
        updateStageRemoteLyricsUi();
        return false;
    }

    const sent = queueWebSocket.send({
        type: 'stage_command',
        data: {
            command: 'set_background_media_enabled',
            source: 'queue',
            target_stage_id: selectedStage.stage_id,
            background_media_enabled: Boolean(nextEnabled),
        },
        timestamp: Date.now(),
    });
    if (!sent) {
        alert(t('queue.stage_offline'));
        return false;
    }

    stageRemoteLyricsBackgroundEnabled = Boolean(nextEnabled);
    stageRemoteLyricsApplyPending = true;
    stageRemoteLyricsPendingStageId = selectedStage.stage_id;
    setStageRemoteLyricsStatus(t('queue.stage_lyrics_applying', { name: getRemoteStageDisplayLabel(selectedStage) }));
    updateStageRemoteLyricsUi();
    window.clearTimeout(stageRemoteLyricsAckTimer);
    stageRemoteLyricsAckTimer = window.setTimeout(() => {
        clearRemoteLyricsApplyPending(t('queue.stage_lyrics_apply_timeout'));
    }, 7000);
    return true;
}

function sendRemoteLyricsApply({ override = false } = {}) {
    if (!queueWebSocket) return false;
    if (!canSendStageControl()) return false;

    const selectedStage = getSelectedRemoteStage();
    if (!selectedStage) {
        setStageRemoteLyricsStatus(t('queue.stage_lyrics_choose_target'));
        updateStageRemoteLyricsUi();
        return false;
    }

    const presetId = Number(stageRemoteLyricsPresetSelect?.value || 0) || null;

    const lyricsEnabled = Boolean(stageRemoteLyricsEnabledToggle?.checked);
    const backgroundMediaEnabled = Boolean(stageRemoteLyricsBackgroundEnabledToggle?.checked);
    const payload = {
        command: 'apply_lyrics_settings',
        source: 'queue',
        target_stage_id: selectedStage.stage_id,
        lyrics_enabled: lyricsEnabled,
        background_media_enabled: backgroundMediaEnabled,
        preset_id: presetId,
        override: Boolean(override),
    };

    if (override) {
        const sizeVw = Number(stageRemoteLyricsSizeSlider?.value || 4.5);
        const lineWidthPct = Number(stageRemoteLyricsWidthSlider?.value || 85);
        payload.size_vw = Number.isFinite(sizeVw) ? sizeVw : 4.5;
        payload.line_width_pct = Number.isFinite(lineWidthPct) ? Math.round(lineWidthPct) : 85;
    }

    const sent = queueWebSocket.send({
        type: 'stage_command',
        data: payload,
        timestamp: Date.now(),
    });
    if (!sent) {
        setStageRemoteLyricsStatus(t('queue.stage_offline'));
        return false;
    }

    stageRemoteLyricsApplyPending = true;
    stageRemoteLyricsPendingStageId = selectedStage.stage_id;
    setStageRemoteLyricsStatus(t('queue.stage_lyrics_applying', { name: getRemoteStageDisplayLabel(selectedStage) }));
    updateStageRemoteLyricsUi();
    window.clearTimeout(stageRemoteLyricsAckTimer);
    stageRemoteLyricsAckTimer = window.setTimeout(() => {
        clearRemoteLyricsApplyPending(t('queue.stage_lyrics_apply_timeout'));
    }, 7000);
    return true;
}

if (stageRemoteLyricsSettingsBtn) {
    stageRemoteLyricsSettingsBtn.addEventListener('click', () => {
        if (!isAdminUser) {
            sendStageLyricsEnabled(!stageRemoteLyricsEnabled, { requireLyricsTrack: true });
            return;
        }
        if (!queueWebSocket) return;
        if (!canSendStageControl()) return;
        setRemoteLyricsSettingsPanelOpen(!stageRemoteLyricsSettingsOpen);
    });
}

stageRemoteStageRefreshBtn?.addEventListener('click', () => {
    if (!requestStagePresenceSnapshot()) {
        setStageRemoteLyricsStatus(t('queue.stage_offline'));
    } else {
        setStageRemoteLyricsStatus(t('queue.stage_lyrics_refreshing'));
    }
});

stageRemoteStageSelect?.addEventListener('change', updateStageRemoteLyricsUi);
stageRemoteLyricsPresetSelect?.addEventListener('change', () => {
    syncRemoteLyricsControls(getSelectedRemoteLyricsPreset()?.settings || {});
    updateStageRemoteLyricsUi();
});
stageRemoteLyricsEnabledToggle?.addEventListener('change', () => {
    const nextEnabled = Boolean(stageRemoteLyricsEnabledToggle.checked);
    if (!sendStageLyricsEnabled(nextEnabled)) {
        stageRemoteLyricsEnabledToggle.checked = stageRemoteLyricsEnabled;
    }
});
stageRemoteLyricsBackgroundEnabledToggle?.addEventListener('change', () => {
    const nextEnabled = Boolean(stageRemoteLyricsBackgroundEnabledToggle.checked);
    if (!sendStageBackgroundEnabled(nextEnabled)) {
        stageRemoteLyricsBackgroundEnabledToggle.checked = stageRemoteLyricsBackgroundEnabled;
    }
});
let stageRemoteLyricsSlidersTouched = false;
[stageRemoteLyricsSizeSlider, stageRemoteLyricsWidthSlider].forEach((slider) => {
    slider?.addEventListener('input', () => {
        stageRemoteLyricsSlidersTouched = true;
        updateRemoteLyricsSliderLabels();
    });
});

// Without a preset there is nothing else to apply, so the sliders always count.
stageRemoteLyricsApplyBtn?.addEventListener('click', () => {
    const hasPreset = Number(stageRemoteLyricsPresetSelect?.value || 0) > 0;
    if (sendRemoteLyricsApply({ override: stageRemoteLyricsSlidersTouched || !hasPreset })) {
        stageRemoteLyricsSlidersTouched = false;
    }
});

stageRemoteLyricsOverrideBtn?.addEventListener('click', () => {
    sendRemoteLyricsApply({ override: true });
});

function sendStageVocalsVolume(nextVolume) {
    if (!queueWebSocket || !stageRemoteCanControl || !stageRemoteVocalsAvailable) {
        return false;
    }

    const clampedVolume = Math.max(0, Math.min(1, nextVolume));
    const commands = [];

    if (clampedVolume > 0 && !stageRemoteVocalsEnabled) {
        commands.push({
            command: 'set_vocals_enabled',
            payload: { vocals_enabled: true },
        });
    }

    commands.push({
        command: 'set_vocals_volume',
        payload: { vocals_volume: clampedVolume },
    });

    if (clampedVolume === 0 && stageRemoteVocalsEnabled) {
        commands.push({
            command: 'set_vocals_enabled',
            payload: { vocals_enabled: false },
        });
    }

    let sent = false;
    commands.forEach(({ command, payload }) => {
        sent = queueWebSocket.send({
            type: 'stage_command',
            data: {
                command,
                source: 'queue',
                ...payload,
            },
            timestamp: Date.now(),
        }) || sent;
    });

    if (sent) {
        stageRemoteVocalsVolume = clampedVolume;
        if (clampedVolume > 0) {
            stageRemoteVocalsLastVolume = clampedVolume;
            stageRemoteVocalsEnabled = true;
        } else {
            stageRemoteVocalsEnabled = false;
        }
        updateStageRemoteVocalsUi();
    }

    return sent;
}

function toggleStageVocalsEnabled() {
    if (!queueWebSocket) return false;
    if (!canSendStageControl()) return false;
    if (!stageRemoteVocalsAvailable) {
        alert(t('queue.no_vocals_track'));
        return false;
    }

    const nextEnabled = !stageRemoteVocalsEnabled;
    const fallbackVolume = stageRemoteVocalsLastVolume > 0 ? stageRemoteVocalsLastVolume : 1.0;
    const nextVolume = nextEnabled && stageRemoteVocalsVolume <= 0 ? fallbackVolume : stageRemoteVocalsVolume;

    const sent = queueWebSocket.send({
        type: 'stage_command',
        data: {
            command: 'set_vocals_enabled',
            source: 'queue',
            vocals_enabled: nextEnabled,
        },
        timestamp: Date.now(),
    });

    if (!sent) {
        alert(t('queue.stage_offline'));
        return false;
    }

    stageRemoteVocalsEnabled = nextEnabled;
    if (nextEnabled && nextVolume !== stageRemoteVocalsVolume) {
        stageRemoteVocalsVolume = nextVolume;
        if (nextVolume > 0) {
            stageRemoteVocalsLastVolume = nextVolume;
        }
        queueWebSocket.send({
            type: 'stage_command',
            data: {
                command: 'set_vocals_volume',
                source: 'queue',
                vocals_volume: nextVolume,
            },
            timestamp: Date.now(),
        });
    }
    updateStageRemoteVocalsUi();
    return true;
}

if (stageRemoteVocalsToggleBtn) {
    stageRemoteVocalsToggleBtn.addEventListener('click', () => {
        toggleStageVocalsEnabled();
    });
}

if (stageRemoteVocalsVolumeSlider) {
    stageRemoteVocalsVolumeSlider.addEventListener('input', () => {
        const nextVolume = Number(stageRemoteVocalsVolumeSlider.value) / 100;
        const sent = sendStageVocalsVolume(Number.isFinite(nextVolume) ? nextVolume : stageRemoteVocalsVolume);
        if (!sent) {
            updateStageRemoteVocalsUi();
        }
    });
}
