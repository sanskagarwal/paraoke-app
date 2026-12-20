// Queue page: YouTube/library search and the result cards.
searchResults.addEventListener('click', async (event) => {
    const optionsButton = event.target.closest('.add-options-btn');
    if (optionsButton) {
        const resultElement = optionsButton.closest('[data-result-source]');
        const addButton = resultElement?.querySelector('.add-to-queue-btn');
        if (resultElement && addButton && !addButton.disabled) {
            openQueueConfigModal(resultElement, addButton);
        }
        return;
    }

    const button = event.target.closest('.add-to-queue-btn');
    if (!button || button.disabled) return;

    const resultElement = button.closest('[data-result-source]');
    if (!resultElement) return;

    const selection = buildQueueSelection(resultElement, button);
    if (selection.source === 'local') {
        await submitQueueItem(selection, button, {
            isKaraoke: false,
            lyricsEnabled: false,
        });
        return;
    }

    await submitQueueItem(selection, button, getOneTapOptions(selection));
});

searchBtn.addEventListener('click', performSearch);
searchInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        performSearch();
    }
});

// Auto-hide search button when typing
searchInput.addEventListener('input', (e) => {
    const hasText = e.target.value.trim().length > 0;
    searchBtn.style.opacity = hasText ? '1' : '0.7';
});

async function performSearch() {
    const query = searchInput.value.trim();
    if (!query) return;

    searchBtn.disabled = true;
    searchBtn.textContent = t('lyrics.searching');
    searchResults.innerHTML = `
        <div class="glass-card p-6 rounded-lg text-center">
            <div class="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full mx-auto mb-3"></div>
            <p class="text-on-surface-variant">${t('queue.searching_local')}</p>
        </div>
    `;

    try {
        // Phase 1: Fetch local results (fast)
        let localResults = [];
        try {
            const localResponse = await fetch(`${API_BASE}/api/search/?q=${encodeURIComponent(query)}&source=local`);
            if (localResponse.ok) {
                localResults = await localResponse.json();
            }
        } catch (error) {
            logger.warn('Local search failed:', error);
            // Continue to YouTube even if local search fails
        }

        // Display local results immediately
        if (localResults.length > 0) {
            displaySearchResults(localResults);
            refreshDemucsHealth().then(() => {
                if (modalSelection) {
                    syncQueueConfigModalUi();
                }
            });
            
            // Update UI to show YouTube is searching
            const loadingDiv = document.createElement('div');
            loadingDiv.className = 'glass-card p-4 rounded-lg text-center';
            loadingDiv.innerHTML = `
                <div class="flex items-center justify-center gap-2">
                    <div class="animate-spin w-4 h-4 border border-primary border-t-transparent rounded-full"></div>
                    <p class="text-xs text-on-surface-variant">${t('queue.searching_youtube_also')}</p>
                </div>
            `;
            searchResults.appendChild(loadingDiv);
        } else {
            // No local results, show YouTube loading message
            searchResults.innerHTML = `
                <div class="glass-card p-6 rounded-lg text-center">
                    <div class="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full mx-auto mb-3"></div>
                    <p class="text-on-surface-variant">${t('queue.searching_youtube')}</p>
                </div>
            `;
        }

        // Phase 2: Fetch YouTube results in background
        let youtubeResults = [];
        try {
            const youtubeResponse = await fetch(`${API_BASE}/api/search/?q=${encodeURIComponent(query)}&source=youtube`);
            if (youtubeResponse.ok) {
                youtubeResults = await youtubeResponse.json();
            }
        } catch (error) {
            logger.error('YouTube search failed:', error);
            // Show just local results if YouTube fails
            if (localResults.length > 0) {
                // Remove the loading indicator
                const loadingDiv = searchResults.querySelector('.glass-card:last-child');
                if (loadingDiv && loadingDiv.querySelector('.animate-spin')) {
                    loadingDiv.remove();
                }
                // Show error message
                const errorDiv = document.createElement('div');
                errorDiv.className = 'bg-tertiary/10 border border-tertiary/20 p-3 rounded-lg text-center';
                errorDiv.innerHTML = `
                    <p class="text-[12px] text-tertiary font-medium">${t('queue.youtube_unavailable')}</p>
                `;
                searchResults.appendChild(errorDiv);
                return;
            } else {
                // No local results and YouTube failed
                throw error;
            }
        }

        // Phase 3: Deduplicate and append YouTube results
        if (youtubeResults.length > 0) {
            // Build set of already-shown result keys
            const shownKeys = new Set();
            localResults.forEach(result => {
                const key = getResultKey(result);
                if (key) shownKeys.add(key);
            });

            // Filter out duplicates from YouTube results
            const uniqueYoutubeResults = youtubeResults.filter(result => {
                const key = getResultKey(result);
                return !key || !shownKeys.has(key);
            });

            if (uniqueYoutubeResults.length > 0) {
                // Remove the loading indicator
                const loadingDiv = searchResults.querySelector('.glass-card:last-child');
                if (loadingDiv && loadingDiv.querySelector('.animate-spin')) {
                    loadingDiv.remove();
                }

                // Append YouTube results
                const combinedResults = [...localResults, ...uniqueYoutubeResults];
                displaySearchResults(combinedResults);
            } else {
                // All YouTube results were duplicates, remove loading indicator
                const loadingDiv = searchResults.querySelector('.glass-card:last-child');
                if (loadingDiv && loadingDiv.querySelector('.animate-spin')) {
                    loadingDiv.remove();
                }
            }
        } else {
            // No YouTube results
            if (localResults.length === 0) {
                // No results from either source
                searchResults.innerHTML = `
                    <div class="text-center py-8">
                        <span class="material-symbols-outlined text-4xl text-on-surface-variant mb-3 block">search_off</span>
                        <p class="text-on-surface-variant">${t('queue.no_results')}</p>
                    </div>
                `;
            } else {
                // Just remove loading indicator for local-only display
                const loadingDiv = searchResults.querySelector('.glass-card:last-child');
                if (loadingDiv && loadingDiv.querySelector('.animate-spin')) {
                    loadingDiv.remove();
                }
            }
        }
    } catch (error) {
        searchResults.innerHTML = `
            <div class="bg-error/10 border border-error/20 p-4 rounded-lg text-center">
                <span class="material-symbols-outlined text-error text-2xl mb-2">error</span>
                <p class="text-error font-medium mb-2">${t('queue.search_failed_detail', { message: error.message })}</p>
                <button class="bg-error text-white px-4 py-2 rounded-full text-sm font-bold hover:brightness-110 active:scale-95 transition-all" onclick="performSearch()">
                    ${t('queue.retry')}
                </button>
            </div>
        `;
        console.error('Search error:', error);
    } finally {
        searchBtn.disabled = false;
        searchBtn.textContent = t('common.search');
    }
}

/**
 * Generate a unique key for deduplication based on result properties.
 * Prioritizes video_id (for YouTube links), falls back to normalized title+channel.
 */
function getResultKey(result) {
    if (result.video_id) {
        return `yt:${result.video_id}`;
    }
    if (result.media_item_id) {
        return `local:${result.media_item_id}`;
    }
    // Fallback: normalize title and channel for comparison
    const normalizedTitle = (result.title || '').toLowerCase().trim();
    const normalizedChannel = (result.channel || '').toLowerCase().trim();
    if (normalizedTitle && normalizedChannel) {
        return `title:${normalizedTitle}|${normalizedChannel}`;
    }
    return null;
}

function getYouTubeWatchUrl(videoId) {
    return videoId ? `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}` : null;
}

function renderSearchResultTitle(result, sizeClass) {
    const classes = `font-bold text-on-surface truncate ${sizeClass}`.trim();
    const previewUrl = result.source !== 'local' ? getYouTubeWatchUrl(result.video_id) : null;

    if (previewUrl) {
        return `
            <a
                href="${escapeHtml(previewUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                class="block ${classes} hover:underline underline-offset-2"
            >
                ${escapeHtml(result.title)}
            </a>
        `;
    }

    return `<h4 class="${classes}">${escapeHtml(result.title)}</h4>`;
}

function renderAddButtons(result) {
    const addButton = `<button class="add-to-queue-btn inline-flex min-h-10 items-center gap-1 rounded-full bg-primary px-4 text-sm font-black text-on-primary transition-all hover:brightness-110 active:scale-95 shrink-0" type="button"><span class="material-symbols-outlined text-base">add</span>${escapeHtml(t('queue.add'))}</button>`;
    if (!isAdminUser || result.source === 'local') {
        return addButton;
    }
    const optionsLabel = escapeHtml(t('queue.add_options'));
    return `<div class="flex shrink-0 items-center gap-1">
        ${addButton}
        <button class="add-options-btn inline-flex h-10 w-10 items-center justify-center rounded-full bg-surface-container-highest text-on-surface-variant transition-colors hover:text-primary" type="button" aria-label="${optionsLabel}" title="${optionsLabel}"><span class="material-symbols-outlined text-lg">more_horiz</span></button>
    </div>`;
}

function getOneTapOptions(selection) {
    const hints = getTitleHints(selection?.title || '');
    const isKaraoke = Boolean(demucsHealth.healthy && !hints.karaokeLike);
    return { isKaraoke, lyricsEnabled: false, autoLyrics: isKaraoke && !hints.lyricsLike };
}

function displaySearchResults(results) {
    if (results.length === 0) {
        searchResults.innerHTML = `
            <div class="text-center py-8">
                <span class="material-symbols-outlined text-4xl text-on-surface-variant mb-3 block">search_off</span>
                <p class="text-on-surface-variant">${t('queue.no_results')}</p>
            </div>
        `;
        return;
    }

    searchResults.innerHTML = results.map(result => {
        const isDownloaded = result.source === 'local' || result.downloaded;
        const source = escapeHtml(result.source || 'youtube');
        const videoId = escapeHtml(result.video_id || '');
        const mediaItemId = result.media_item_id ?? '';
        const title = escapeHtml(result.title || '');
        const channel = escapeHtml(result.channel || '');
        const durationSeconds = parseDurationSeconds(result.duration);
        const thumbnail = escapeHtml(appUrl(result.thumbnail || '/static/karaoke-icon.png'));

        if (isDownloaded) {
            return `
                <div
                    class="bg-surface-container-lowest hover:bg-surface-container-low p-3 rounded-lg transition-all border border-outline-variant/10"
                    data-result-source="${source}"
                    data-video-id="${videoId}"
                    data-media-item-id="${mediaItemId}"
                    data-title="${title}"
                    data-channel="${channel}"
                    data-duration-seconds="${durationSeconds ?? ''}"
                    data-thumbnail="${thumbnail}"
                >
                    <div class="flex items-center gap-3">
                        <div class="relative w-12 h-12 rounded-md overflow-hidden shrink-0">
                            <img src="${thumbnail}" alt="${title}" class="w-full h-full object-cover" onerror="this.parentElement.innerHTML='<div class=\\'w-full h-full bg-surface-container-highest flex items-center justify-center\\'><span class=\\'material-symbols-outlined text-on-surface-variant\\'>music_note</span></div>'">
                        </div>
                        <div class="flex-1 min-w-0">
                            ${renderSearchResultTitle(result, 'text-xs')}
                            <p class="text-[11px] text-on-surface-variant truncate">${channel}</p>
                            <div class="mt-1 flex items-center gap-1.5">
                                ${result.source === 'local' ? `
                                    <div class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-primary/10 border border-primary/20">
                                        <span class="material-symbols-outlined text-[9px] text-primary">library_music</span>
                                        <span class="text-[7px] font-bold uppercase tracking-tighter text-primary">Local</span>
                                    </div>
                                ` : ''}
                                <div class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-secondary/10 border border-secondary/20">
                                    <span class="material-symbols-outlined text-[9px] text-secondary">download_done</span>
                                    <span class="text-[7px] font-bold uppercase tracking-tighter text-secondary">${t('common.ready')}</span>
                                </div>
                            </div>
                        </div>
                        ${renderAddButtons(result)}
                    </div>
                </div>
            `;
        }

        return `
            <div
                class="bg-surface-container-low hover:bg-surface-container p-4 rounded-lg transition-all"
                data-result-source="${source}"
                data-video-id="${videoId}"
                data-media-item-id="${mediaItemId}"
                data-title="${title}"
                data-channel="${channel}"
                data-duration-seconds="${durationSeconds ?? ''}"
                data-thumbnail="${thumbnail}"
            >
                <div class="flex items-center gap-4">
                    <div class="relative w-20 h-14 rounded-md overflow-hidden shrink-0">
                        <img src="${thumbnail}" alt="${title}" class="w-full h-full object-cover" onerror="this.parentElement.innerHTML='<div class=\\'w-full h-full bg-surface-container-highest flex items-center justify-center\\'><span class=\\'material-symbols-outlined text-on-surface-variant\\'>music_note</span></div>'">
                    </div>
                    <div class="flex-1 min-w-0">
                        ${renderSearchResultTitle(result, 'text-sm')}
                        <p class="text-xs text-on-surface-variant truncate">${channel}</p>
                        ${result.duration ? `<p class="text-xs text-on-surface-variant/60">${escapeHtml(result.duration)}</p>` : ''}
                    </div>
                    ${renderAddButtons(result)}
                </div>
            </div>
        `;
    }).join('');
}
