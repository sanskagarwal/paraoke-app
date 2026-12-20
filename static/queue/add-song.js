// Queue page: The add-song sheet (karaoke/lyrics options) and submitting songs to the queue.
function getTitleHints(title) {
    const normalizedTitle = String(title || '').trim();
    return {
        karaokeLike: KARAOKE_TITLE_HINT_RE.test(normalizedTitle),
        lyricsLike: LYRICS_TITLE_HINT_RE.test(normalizedTitle),
    };
}

function getModalTitleHints() {
    return getTitleHints(modalSelection?.title || '');
}

function getModalDefaults() {
    const karaokeAvailable = demucsHealth.healthy;
    const hints = getModalTitleHints();

    if (hints.karaokeLike) {
        return { karaokeEnabled: false, lyricsEnabled: false };
    }

    if (hints.lyricsLike) {
        return { karaokeEnabled: karaokeAvailable, lyricsEnabled: false };
    }

    return { karaokeEnabled: karaokeAvailable, lyricsEnabled: karaokeAvailable };
}

function normalizeWhisperxLanguageCode(value) {
    const normalized = String(value || '').trim().toLowerCase();
    return normalized === 'auto' || normalized === 'default' ? '' : normalized;
}

function inferQueueConfigLyricsFormat() {
    return lyricsManager?.getLyricsSubmissionPayload()?.lyrics_format || null;
}

function parseQueueConfigLineLength(input, fallback, maxValue) {
    const rawValue = String(input?.value ?? '').trim();
    const parsed = Number.parseInt(rawValue, 10);
    if (!Number.isFinite(parsed)) {
        return fallback;
    }
    return Math.max(1, Math.min(maxValue, parsed));
}

function queueConfigLyricsCanAlign() {
    const lyricsEnabled = Boolean(modalKaraokeEnabled && lyricsManager?.state.lyricsEnabled);
    if (!lyricsEnabled || !demucsHealth.healthy) {
        return false;
    }
    const format = inferQueueConfigLyricsFormat();
    return format !== 'json' && !LyricsManager.isWordSyncedFormat(format);
}

function syncQueueConfigAlignControls() {
    const lyricsEnabled = Boolean(modalKaraokeEnabled && lyricsManager?.state.lyricsEnabled);
    const lyricsText = lyricsManager?.getSubmissionText() || '';
    const lyricsFormat = inferQueueConfigLyricsFormat();
    const lyricsState = lyricsManager?.state.lyricsState || 'idle';
    const canAlign = queueConfigLyricsCanAlign();

    if (!lyricsEnabled || !demucsHealth.healthy || lyricsFormat === 'json' || LyricsManager.isWordSyncedFormat(lyricsFormat)) {
        if (!modalConfigInitializing) {
            modalAlignLyricsEnabled = false;
            modalAlignLyricsAutoEnabled = false;
            modalProcessLyricsLinesEnabled = false;
        }
    } else if (
        lyricsFormat === 'lrc' &&
        lyricsManager?.state.alignLyricsRequested &&
        !modalAlignLyricsAutoEnabled &&
        !modalConfigInitializing
    ) {
        // Restoring Musixmatch LRC explicitly re-enables the default WhisperX path.
        modalAlignLyricsEnabled = true;
        modalAlignLyricsAutoEnabled = true;
    } else if (modalAlignLyricsAutoEnabled && lyricsEnabled) {
        modalAlignLyricsEnabled = true;
    }

    if (queueConfigAlignToggle) {
        queueConfigAlignToggle.disabled = !canAlign;
        queueConfigAlignToggle.classList.toggle('opacity-50', !canAlign);
        queueConfigAlignToggle.classList.toggle('cursor-not-allowed', !canAlign);
        updateModalToggleAppearance(queueConfigAlignToggle, modalAlignLyricsEnabled, 'bg-primary');
    }

    if (queueConfigAlignDetail) {
        if (!lyricsEnabled) {
            queueConfigAlignDetail.textContent = t('lyrics.enable_first');
        } else if (!demucsHealth.healthy) {
            queueConfigAlignDetail.textContent = t('lyrics.align_demucs_unavailable');
        } else if (lyricsFormat === 'json') {
            queueConfigAlignDetail.textContent = t('lyrics.align_json_unsupported');
        } else if (LyricsManager.isWordSyncedFormat(lyricsFormat)) {
            queueConfigAlignDetail.textContent = t('lyrics.align_xml_skipped');
        } else if (!lyricsText) {
            queueConfigAlignDetail.textContent = t('lyrics.align_requires_text');
        } else {
            queueConfigAlignDetail.textContent = t('queue.whisperx_align_short');
        }
    }

    if (queueConfigLyricsLanguageInput) {
        queueConfigLyricsLanguageInput.disabled = !canAlign || !modalAlignLyricsEnabled;
        queueConfigLyricsLanguageInput.classList.toggle('opacity-60', queueConfigLyricsLanguageInput.disabled);
    }

    const canProcessLines = Boolean(canAlign && modalAlignLyricsEnabled);
    if (!canProcessLines && !modalConfigInitializing) {
        modalProcessLyricsLinesEnabled = false;
    } else if (canProcessLines && modalProcessLyricsLinesAutoEnabled) {
        modalProcessLyricsLinesEnabled = true;
    }

    if (queueConfigLineProcessingToggle) {
        queueConfigLineProcessingToggle.disabled = !canProcessLines;
        queueConfigLineProcessingToggle.classList.toggle('opacity-50', !canProcessLines);
        queueConfigLineProcessingToggle.classList.toggle('cursor-not-allowed', !canProcessLines);
        updateModalToggleAppearance(queueConfigLineProcessingToggle, modalProcessLyricsLinesEnabled, 'bg-secondary');
    }

    if (queueConfigLineProcessingDetail) {
        if (!lyricsEnabled) {
            queueConfigLineProcessingDetail.textContent = t('lyrics.enable_first');
        } else if (!demucsHealth.healthy) {
            queueConfigLineProcessingDetail.textContent = t('lyrics.align_demucs_unavailable');
        } else if (lyricsFormat === 'json') {
            queueConfigLineProcessingDetail.textContent = t('queue.process_lyrics_lines_json_unsupported');
        } else if (LyricsManager.isWordSyncedFormat(lyricsFormat)) {
            queueConfigLineProcessingDetail.textContent = t('lyrics.align_xml_skipped');
        } else if (!lyricsText) {
            queueConfigLineProcessingDetail.textContent = t('lyrics.align_requires_text');
        } else {
            queueConfigLineProcessingDetail.textContent = t('queue.rewrap_detail_short');
        }
    }

    if (queueConfigMaxLineLengthInput) {
        queueConfigMaxLineLengthInput.disabled = !canProcessLines || !modalProcessLyricsLinesEnabled;
    }
    if (queueConfigMaxLineLengthCjkInput) {
        queueConfigMaxLineLengthCjkInput.disabled = !canProcessLines || !modalProcessLyricsLinesEnabled;
    }
}

/**
 * Initialize lyrics manager for the queue modal
 */
function initializeLyricsManager() {
    if (lyricsManager) return;

    lyricsManager = new LyricsManager({ apiBase: API_BASE });
    lyricsUIAdapter = new LyricsUIAdapter(lyricsManager, {
        titleInput: '#queue-config-lyrics-title',
        artistInput: '#queue-config-lyrics-artist',
        textarea: '#queue-config-lyrics-textarea',
        stateLabel: '#queue-config-lyrics-state',
        providerLabel: '#queue-config-lyrics-provider',
        helpText: '#queue-config-lyrics-help',
        searchBtn: '#queue-config-lyrics-search-btn',
        uploadBtn: '#queue-config-lyrics-upload-btn',
        downgradeBtn: '#queue-config-lyrics-downgrade-btn',
        upgradeHint: '#queue-config-lyrics-upgrade-hint',
        fileInput: '#queue-config-lyrics-file',
        googleLink: '#queue-config-lyrics-google-link',
        panel: '#queue-config-lyrics-panel',
    });

    lyricsUIAdapter.initialize();
    lyricsManager.on(() => {
        syncQueueConfigModalUi();
        syncNoLyricsOptions();
    });
}

function syncNoLyricsOptions() {
    const options = document.getElementById('queue-config-no-lyrics-options');
    if (!options) return;
    const state = lyricsManager?.state;
    const noLyrics = Boolean(state?.lyricsEnabled)
        && ['not_found', 'error'].includes(state?.lyricsState)
        && !lyricsManager.getSubmissionText();
    options.classList.toggle('hidden', !noLyrics);
}

document.getElementById('queue-config-karaoke-search-btn')?.addEventListener('click', () => {
    const title = document.getElementById('queue-config-lyrics-title')?.value.trim() || modalSelection?.title || '';
    const artist = document.getElementById('queue-config-lyrics-artist')?.value.trim() || '';
    if (!title) return;
    searchInput.value = `${title} ${artist} karaoke`.replace(/\s+/g, ' ').trim();
    closeQueueConfigModal();
    performSearch();
    searchInput.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

async function refreshDemucsHealth() {
    try {
        const response = await fetch(`${API_BASE}/api/settings/demucs-health`);
        if (!response.ok) {
            throw new Error(t('queue.demucs_health_failed'));
        }
        demucsHealth = await response.json();
    } catch (error) {
        demucsHealth = { healthy: false, detail: String(error.message || t('queue.demucs_unavailable')) };
    }
}

function updateModalToggleAppearance(toggleButton, enabled, accentClass = 'bg-primary') {
    if (!toggleButton) return;
    const knob = toggleButton.querySelector('span');
    toggleButton.setAttribute('aria-checked', enabled ? 'true' : 'false');
    toggleButton.classList.toggle(accentClass, enabled);
    toggleButton.classList.toggle('bg-surface-container-highest', !enabled);
    if (knob) {
        knob.classList.toggle('translate-x-5', enabled);
        knob.classList.toggle('bg-white', enabled);
        knob.classList.toggle('bg-on-surface-variant', !enabled);
    }
}

/** Convert yt-dlp duration strings ("4:05", "1:02:03") or numbers to whole seconds. */
function parseDurationSeconds(value) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        return Math.round(value);
    }
    if (typeof value !== 'string' || !/^\d+(:\d{1,2}){0,2}$/.test(value.trim())) {
        return null;
    }
    const seconds = value.trim().split(':').reduce((total, part) => total * 60 + Number(part), 0);
    return seconds > 0 ? seconds : null;
}

function buildQueueSelection(resultElement, triggerButton) {
    return {
        source: resultElement.dataset.resultSource || 'youtube',
        videoId: resultElement.dataset.videoId || null,
        mediaItemId: resultElement.dataset.mediaItemId || null,
        title: resultElement.dataset.title || '',
        channel: resultElement.dataset.channel || '',
        durationSeconds: Number.parseInt(resultElement.dataset.durationSeconds || '', 10) || null,
        thumbnail: resultElement.dataset.thumbnail || appUrl('/static/karaoke-icon.png'),
        triggerButton,
    };
}

function syncQueueSongTitleLink() {
    if (!queueConfigSongTitle || !modalSelection) return;

    const previewUrl = getYouTubeWatchUrl(modalSelection.videoId);
    queueConfigSongTitle.textContent = modalSelection.title || t('queue.selected_song');
    queueConfigSongTitle.title = previewUrl ? t('queue.open_youtube') : '';

    if (previewUrl) {
        queueConfigSongTitle.href = previewUrl;
        queueConfigSongTitle.classList.remove('cursor-default', 'pointer-events-none');
        queueConfigSongTitle.classList.add('cursor-pointer');
    } else {
        queueConfigSongTitle.removeAttribute('href');
        queueConfigSongTitle.removeAttribute('title');
        queueConfigSongTitle.classList.remove('cursor-pointer');
        queueConfigSongTitle.classList.add('cursor-default', 'pointer-events-none');
    }
}

function syncQueueConfirmState() {
    if (!queueConfigConfirmBtn) return;

    const lyricsState = lyricsManager?.state.lyricsState || 'idle';
    const lyricsRequired = Boolean(lyricsManager?.state.lyricsEnabled);
    const ready = !lyricsRequired
        || ['resolved', 'not_found', 'error', 'manual'].includes(lyricsState)
        || Boolean(lyricsManager?.getSubmissionText());
    const waiting = lyricsRequired && lyricsState === 'loading';
    const disabled = waiting || (lyricsRequired && !ready);

    queueConfigConfirmBtn.disabled = disabled;
    queueConfigConfirmBtn.setAttribute('aria-disabled', disabled ? 'true' : 'false');
    queueConfigConfirmBtn.setAttribute('aria-busy', waiting ? 'true' : 'false');
    queueConfigConfirmBtn.title = waiting
        ? t('queue.lyrics_resolving')
        : lyricsRequired && !ready
            ? t('queue.resolve_before_continue')
            : t('queue.add_song_to_queue');

    queueConfigConfirmBtn.classList.toggle('bg-primary', !disabled);
    queueConfigConfirmBtn.classList.toggle('text-on-primary', !disabled);
    queueConfigConfirmBtn.classList.toggle('bg-surface-container-highest', disabled);
    queueConfigConfirmBtn.classList.toggle('text-on-surface-variant', disabled);

    queueConfigConfirmBtn.innerHTML = waiting ? QUEUE_CONFIRM_LOADING_HTML : QUEUE_CONFIRM_DEFAULT_HTML;
}

async function openQueueConfigModal(resultElement, triggerButton) {
    if (!queueConfigModal || !queueConfigConfirmBtn) {
        await submitQueueItem(buildQueueSelection(resultElement, triggerButton), triggerButton, {
            isKaraoke: false,
            lyricsEnabled: false,
        });
        return;
    }

    initializeLyricsManager();
    modalSelection = buildQueueSelection(resultElement, triggerButton);

    const defaults = getModalDefaults();
    modalKaraokeEnabled = defaults.karaokeEnabled;
    modalAlignLyricsAutoEnabled = Boolean(defaults.karaokeEnabled && defaults.lyricsEnabled);
    modalAlignLyricsEnabled = modalAlignLyricsAutoEnabled;
    modalProcessLyricsLinesAutoEnabled = modalAlignLyricsAutoEnabled;
    modalProcessLyricsLinesEnabled = modalProcessLyricsLinesAutoEnabled;
    modalConfigInitializing = true;
    lyricsManager.reset();
    lyricsManager.setMetadata(modalSelection.title || '', '', modalSelection.title || '', modalSelection.channel || '', modalSelection.durationSeconds || null);
    lyricsManager.setEnabled(defaults.lyricsEnabled);
    if (queueConfigLyricsLanguageInput) {
        queueConfigLyricsLanguageInput.value = '';
    }
    if (queueConfigMaxLineLengthInput) {
        queueConfigMaxLineLengthInput.value = '36';
    }
    if (queueConfigMaxLineLengthCjkInput) {
        queueConfigMaxLineLengthCjkInput.value = '12';
    }

    syncQueueSongTitleLink();
    if (queueConfigSongChannel) queueConfigSongChannel.textContent = modalSelection.channel || '';
    if (queueConfigSongThumb) {
        queueConfigSongThumb.src = modalSelection.thumbnail;
        queueConfigSongThumb.onerror = () => {
            queueConfigSongThumb.src = appUrl('/static/karaoke-icon.png');
        };
    }

    queueConfigConfirmBtn.disabled = false;
    queueConfigConfirmBtn.setAttribute('aria-disabled', 'false');
    queueConfigConfirmBtn.setAttribute('aria-busy', 'false');
    queueConfigConfirmBtn.title = t('queue.add_song_to_queue');
    queueConfigConfirmBtn.classList.remove('bg-secondary', 'text-white', 'bg-error', 'bg-surface-container-highest', 'text-on-surface-variant');
    queueConfigConfirmBtn.classList.add('bg-primary', 'text-on-primary');
    queueConfigConfirmBtn.innerHTML = QUEUE_CONFIRM_DEFAULT_HTML;
    queueConfigModal.classList.remove('hidden');
    queueConfigModal.classList.add('flex');
    document.body.classList.add('overflow-hidden');

    syncQueueConfigModalUi();
    modalConfigInitializing = false;
    window.setTimeout(() => {
        if (!modalSelection || !modalKaraokeEnabled || !lyricsManager?.state.lyricsEnabled) {
            return;
        }
        if (modalAlignLyricsAutoEnabled) {
            modalAlignLyricsEnabled = true;
            syncQueueConfigAlignControls();
        }
    }, 0);

    if (lyricsManager.state.lyricsEnabled && modalKaraokeEnabled && lyricsManager.shouldAutoResolve()) {
        lyricsManager.resolve('auto').catch((error) => {
            console.error('Lyrics auto-resolve failed:', error);
        });
    }

    refreshDemucsHealth().then(() => {
        if (modalSelection) {
            syncQueueConfigModalUi();
        }
    });
}

function closeQueueConfigModal() {
    if (!queueConfigModal) return;
    if (lyricsManager) {
        lyricsManager.reset();
    }
    if (queueConfigLyricsLanguageInput) {
        queueConfigLyricsLanguageInput.value = '';
        queueConfigLyricsLanguageInput.disabled = false;
    }
    if (queueConfigMaxLineLengthInput) {
        queueConfigMaxLineLengthInput.value = '36';
        queueConfigMaxLineLengthInput.disabled = false;
    }
    if (queueConfigMaxLineLengthCjkInput) {
        queueConfigMaxLineLengthCjkInput.value = '12';
        queueConfigMaxLineLengthCjkInput.disabled = false;
    }
    queueConfigModal.classList.add('hidden');
    queueConfigModal.classList.remove('flex');
    document.body.classList.remove('overflow-hidden');
    modalSelection = null;
    modalKaraokeEnabled = false;
    modalAlignLyricsEnabled = false;
    modalAlignLyricsAutoEnabled = false;
    modalProcessLyricsLinesEnabled = false;
    modalProcessLyricsLinesAutoEnabled = false;
    modalConfigInitializing = false;
}

async function addToQueueFromModal(selection, buttonElement) {
    return submitQueueItem(selection, buttonElement, {
        isKaraoke: modalKaraokeEnabled,
        lyricsEnabled: Boolean(lyricsManager?.state.lyricsEnabled),
    });
}

function syncQueueConfigModalUi() {
    const karaokeAvailable = demucsHealth.healthy;
    const titleHints = getModalTitleHints();
    if (!karaokeAvailable) {
        modalKaraokeEnabled = false;
    }

    if (queueConfigKaraokeToggle) {
        queueConfigKaraokeToggle.disabled = !karaokeAvailable;
        queueConfigKaraokeToggle.classList.toggle('opacity-50', !karaokeAvailable);
        queueConfigKaraokeToggle.classList.toggle('cursor-not-allowed', !karaokeAvailable);
    }
    if (queueConfigKaraokeStatus) {
        queueConfigKaraokeStatus.classList.toggle('hidden', karaokeAvailable);
    }
    if (queueConfigKaraokeDetail) {
        if (!karaokeAvailable) {
            queueConfigKaraokeDetail.textContent = t('queue.demucs_offline', { detail: demucsHealth.detail });
        } else if (titleHints.karaokeLike) {
            queueConfigKaraokeDetail.textContent = t('queue.karaoke_already_short');
        } else {
            queueConfigKaraokeDetail.textContent = t('queue.karaoke_detail_short');
        }
    }

    updateModalToggleAppearance(queueConfigKaraokeToggle, modalKaraokeEnabled, 'bg-tertiary');

    const lyricsEnabled = modalKaraokeEnabled;
    if (!lyricsEnabled && lyricsManager?.state.lyricsEnabled) {
        lyricsManager.setEnabled(false);
    }

    if (queueConfigLyricsToggle) {
        queueConfigLyricsToggle.disabled = !lyricsEnabled;
        queueConfigLyricsToggle.classList.toggle('opacity-50', !lyricsEnabled);
        queueConfigLyricsToggle.classList.toggle('cursor-not-allowed', !lyricsEnabled);
    }
    
    if (lyricsManager) {
        updateModalToggleAppearance(queueConfigLyricsToggle, lyricsManager.state.lyricsEnabled, 'bg-secondary');
    }

    if (queueConfigLyricsDetail) {
        if (titleHints.lyricsLike) {
            queueConfigLyricsDetail.textContent = t('queue.lyrics_already_short');
        } else {
            queueConfigLyricsDetail.textContent = t('queue.lyrics_detail_short');
        }
    }
    syncQueueConfigAlignControls();

    syncQueueConfirmState();
    if (modalAlignLyricsAutoEnabled && modalKaraokeEnabled && lyricsManager?.state.lyricsEnabled) {
        window.requestAnimationFrame(() => {
            if (!modalSelection || !modalAlignLyricsAutoEnabled || !modalKaraokeEnabled || !lyricsManager?.state.lyricsEnabled) {
                return;
            }
            modalAlignLyricsEnabled = true;
            syncQueueConfigAlignControls();
            syncQueueConfirmState();
        });
    }
}

async function submitQueueItem(selection, buttonElement, options = {}) {
    const source = selection?.source || 'youtube';
    const videoId = selection?.videoId || null;
    const mediaItemId = selection?.mediaItemId || null;
    const isKaraoke = Boolean(options.isKaraoke);
    const lyricsEnabled = Boolean(options.lyricsEnabled && isKaraoke && lyricsManager);
    
    // Get title/artist from manager if available, otherwise fall back to selection
    const title = lyricsEnabled && lyricsManager.state.title 
        ? lyricsManager.state.title 
        : (selection?.title || '');
    const artist = lyricsEnabled && lyricsManager.state.artist 
        ? lyricsManager.state.artist 
        : (selection?.channel || '');
    
    const lyricsText = lyricsEnabled ? lyricsManager.getSubmissionText() : '';
    const lyricsFormat = lyricsText ? inferQueueConfigLyricsFormat() : null;
    const alignLyrics = Boolean(lyricsEnabled && modalAlignLyricsEnabled && lyricsText && lyricsFormat !== 'json' && !LyricsManager.isWordSyncedFormat(lyricsFormat));
    const processLyricsLines = Boolean(alignLyrics && modalProcessLyricsLinesEnabled);
    const whisperxAlignLanguageOverride = alignLyrics
        ? normalizeWhisperxLanguageCode(queueConfigLyricsLanguageInput?.value)
        : '';
    const maxLineLength = processLyricsLines
        ? parseQueueConfigLineLength(queueConfigMaxLineLengthInput, 36, 200)
        : null;
    const maxLineLengthCjk = processLyricsLines
        ? parseQueueConfigLineLength(queueConfigMaxLineLengthCjkInput, 12, 100)
        : null;
    const button = buttonElement || queueConfigConfirmBtn;
    if (!button) {
        throw new Error('Missing add-to-queue trigger button');
    }

    if (isKaraoke && !demucsHealth.healthy) {
        alert(t('queue.karaoke_unavailable', { detail: demucsHealth.detail }));
        return;
    }

    const originalButtonHtml = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<span class="material-symbols-outlined text-sm animate-spin">sync</span>';

    try {
        const payload = {
            title: title,
            artist: artist,
            is_karaoke: isKaraoke,
        };
        if (isKaraoke && lyricsEnabled && lyricsText) {
            payload.lyrics_text = lyricsText;
            payload.lyrics_format = lyricsFormat;
            payload.align_lyrics = alignLyrics;
            payload.process_lyrics_lines = processLyricsLines;
            if (processLyricsLines) {
                payload.max_line_length = maxLineLength;
                payload.max_line_length_cjk = maxLineLengthCjk;
            }
            if (whisperxAlignLanguageOverride) {
                payload.whisperx_align_language_override = whisperxAlignLanguageOverride;
            }
        }
        if (source === 'local' && mediaItemId) {
            payload.media_item_id = Number(mediaItemId);
        } else if (videoId) {
            payload.youtube_id = videoId;
        } else {
            throw new Error('Missing media source identifier');
        }
        if (options.autoLyrics && isKaraoke && !payload.lyrics_text) {
            payload.auto_lyrics = true;
            if (selection?.durationSeconds) {
                payload.duration_seconds = selection.durationSeconds;
            }
        }

        const response = await fetch(`${API_BASE}/api/queue/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
        });

        if (response.status === 409) {
            const error = await response.json().catch(() => ({}));
            showQueueToast(error.detail || t('media.queue_failed'));
            button.innerHTML = originalButtonHtml;
            button.disabled = false;
            closeQueueConfigModal();
            return;
        }
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || t('media.queue_failed'));
        }

        const item = await response.json();

        // Trigger processing
        try {
            await fetch(`${API_BASE}/api/queue/${item.id}/process`, {
                method: 'POST',
            });
        } catch (processError) {
            console.warn('Processing trigger failed (will be retried):', processError);
        }

        button.innerHTML = '<span class="material-symbols-outlined text-sm">check</span>';
        button.classList.remove('bg-primary', 'text-on-primary');
        button.classList.add('bg-secondary', 'text-white');
        showQueueToast(t('queue.added_toast', { title: item.title || title }));

        setTimeout(() => {
            // Clear search results after successful add
            searchInput.value = '';
            searchResults.innerHTML = '';
            closeQueueConfigModal();
        }, 1000);
    } catch (error) {
        button.innerHTML = '<span class="material-symbols-outlined text-sm">error</span>';
        button.classList.remove('bg-primary', 'text-on-primary');
        button.classList.add('bg-error', 'text-white');
        console.error('Add to queue error:', error);
        
        // Show error message
        alert(t('queue.add_failed_detail', { message: error.message }));
        
        // Reset button after 2 seconds
        setTimeout(() => {
            button.innerHTML = originalButtonHtml;
            button.disabled = false;
            button.classList.remove('bg-error', 'text-white');
            button.classList.add('bg-primary', 'text-on-primary');
        }, 2000);
    }
}

if (queueConfigKaraokeToggle) {
    queueConfigKaraokeToggle.addEventListener('click', () => {
        if (queueConfigKaraokeToggle.disabled) return;
        modalKaraokeEnabled = !modalKaraokeEnabled;
        if (!modalKaraokeEnabled) {
            modalAlignLyricsEnabled = false;
            modalAlignLyricsAutoEnabled = false;
        } else if (lyricsManager?.state.lyricsEnabled) {
            modalAlignLyricsEnabled = true;
            modalAlignLyricsAutoEnabled = true;
        }
        if (modalKaraokeEnabled && getModalTitleHints().karaokeLike) {
            showQueueToast(t('queue.karaoke_already'));
        }
        syncQueueConfigModalUi();
    });
}

if (queueConfigAlignToggle) {
    queueConfigAlignToggle.addEventListener('click', () => {
        if (queueConfigAlignToggle.disabled || !lyricsManager) return;
        modalAlignLyricsEnabled = !modalAlignLyricsEnabled;
        modalAlignLyricsAutoEnabled = modalAlignLyricsEnabled;
        if (!modalAlignLyricsEnabled) {
            modalProcessLyricsLinesEnabled = false;
        }
        lyricsManager.setAlignLyricsRequested(modalAlignLyricsEnabled);
        syncQueueConfigModalUi();
    });
}

if (queueConfigLineProcessingToggle) {
    queueConfigLineProcessingToggle.addEventListener('click', () => {
        if (queueConfigLineProcessingToggle.disabled || !lyricsManager) return;
        modalProcessLyricsLinesEnabled = !modalProcessLyricsLinesEnabled;
        modalProcessLyricsLinesAutoEnabled = false;
        syncQueueConfigModalUi();
    });
}

if (queueConfigLyricsToggle) {
    queueConfigLyricsToggle.addEventListener('click', () => {
        if (queueConfigLyricsToggle.disabled || !lyricsManager) return;
        const newEnabled = !lyricsManager.state.lyricsEnabled;
        if (newEnabled && modalSelection) {
            lyricsManager.setMetadata(modalSelection.title || '', '', modalSelection.title || '', modalSelection.channel || '', modalSelection.durationSeconds || null);
        }
        lyricsManager.setEnabled(newEnabled);
        modalAlignLyricsEnabled = Boolean(newEnabled);
        modalAlignLyricsAutoEnabled = Boolean(newEnabled);
        modalProcessLyricsLinesAutoEnabled = Boolean(newEnabled);
        modalProcessLyricsLinesEnabled = modalProcessLyricsLinesAutoEnabled;

        if (newEnabled) {
            if (getModalTitleHints().lyricsLike) {
                showQueueToast(t('queue.lyrics_already'));
            }
            if (lyricsManager.shouldAutoResolve()) {
                lyricsManager.resolve('auto');
            }
        }

        syncQueueConfigModalUi();
    });
}

if (queueConfigConfirmBtn) {
    queueConfigConfirmBtn.addEventListener('click', async () => {
        if (!modalSelection) return;
        await addToQueueFromModal(modalSelection, queueConfigConfirmBtn);
    });
}

if (queueConfigCloseBtn) {
    queueConfigCloseBtn.addEventListener('click', closeQueueConfigModal);
}

if (queueConfigCancelBtn) {
    queueConfigCancelBtn.addEventListener('click', closeQueueConfigModal);
}

if (queueConfigModalBackdrop) {
    queueConfigModalBackdrop.addEventListener('click', closeQueueConfigModal);
}

window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && queueConfigModal && !queueConfigModal.classList.contains('hidden')) {
        closeQueueConfigModal();
    }
});
