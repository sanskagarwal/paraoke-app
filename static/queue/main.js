// Queue page: Startup: runs last so every file above is loaded before anything connects or refreshes.
syncQueueTabFromHash();

if (window.location.pathname === appUrl('/queue') || window.location.pathname === appUrl('/')) {
    queueWebSocket = new QueueWebSocket();
    window.queueWebSocket = queueWebSocket;
}

window.setInterval(() => {
    if (!document.hidden) {
        updateNowProgressUi();
    }
}, 1000);

refreshDemucsHealth();
updateStageRemotePlayPauseUi();
updateStageRemoteVocalsUi();
refreshQueue(true);

// Pause refresh during search interactions
searchInput.addEventListener('focus', () => {
    if (refreshInterval) clearInterval(refreshInterval);
});

searchInput.addEventListener('blur', () => {
    // Only resume if not connected via WebSocket
    if (!queueWebSocket || !queueWebSocket.isConnected) {
        setTimeout(startQueueRefresh, 2000);
    }
});

// Clear search results when input is cleared
searchInput.addEventListener('input', (e) => {
    if (e.target.value.trim() === '') {
        searchResults.innerHTML = '';
    }
});

refreshPlayHistory();
loadHomeShelves();
