// Queue page: QueueWebSocket: live queue/stage updates with reconnect.
// WebSocket connection for real-time queue updates
class QueueWebSocket {
    constructor() {
        this.ws = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 1000; // Start with 1 second
        this.maxReconnectDelay = 8000; // Max 8 seconds
        this.isConnected = false;
        this.isReconnecting = false;
        this.shouldReconnect = true;
        this.lastMessageAt = 0;
        this.lastPingAt = 0;
        this.reconnectTimer = null;
        this.statusIndicator = null;
        this.guestId = ensureGuestId();
        this.tabId = ensureQueueTabId();
        this.heartbeatIntervalMs = window.KaraokeWebSocketLifecycle?.heartbeatIntervalMs || 30000;
        
        this.createStatusIndicator();
        this.lifecycleCleanup = window.KaraokeWebSocketLifecycle?.installPageLifecycle({
            onVisible: () => this.handleVisibleResume(),
            onOnline: () => this.handleVisibleResume(),
            onPageShow: () => this.handlePageShow(),
            onPageHide: () => this.handlePageHide(),
            onOffline: () => {
                if (!this.isConnected) {
                    this.updateStatus('disconnected');
                }
            },
        }) || null;
        this.connect();
    }
    
    createStatusIndicator() {
        // Reuse header status chip so indicator never overlaps controls
        this.statusIndicator = document.getElementById('ws-status');
    }
    
    updateStatus(status, message) {
        if (!this.statusIndicator) return;
        
        this.statusIndicator.textContent = message;
        
        switch (status) {
            case 'connected':
                this.statusIndicator.className = 'inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-primary';
                this.statusIndicator.innerHTML = `<span class="h-1.5 w-1.5 rounded-full bg-primary animate-pulse"></span><span>${t('queue.live')}</span>`;
                this.statusIndicator.style.display = 'inline-flex';
                setTimeout(() => {
                    this.statusIndicator.style.display = 'none';
                }, 3000);
                break;
            case 'reconnecting':
                this.statusIndicator.className = 'inline-flex items-center gap-1.5 rounded-full border border-tertiary/35 bg-tertiary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-tertiary';
                this.statusIndicator.innerHTML = `<span class="material-symbols-outlined text-[12px] animate-spin">sync</span><span>${message}</span>`;
                this.statusIndicator.style.display = 'inline-flex';
                break;
            case 'disconnected':
                this.statusIndicator.className = 'inline-flex items-center gap-1.5 rounded-full border border-error/35 bg-error/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-error';
                this.statusIndicator.innerHTML = `<span class="material-symbols-outlined text-[12px]">portable_wifi_off</span><span>${t('queue.offline')}</span>`;
                this.statusIndicator.style.display = 'inline-flex';
                break;
            case 'fallback':
                this.statusIndicator.className = 'inline-flex items-center gap-1.5 rounded-full border border-outline-variant/40 bg-surface-container-high px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-on-surface-variant';
                this.statusIndicator.innerHTML = `<span class="material-symbols-outlined text-[12px]">schedule</span><span>${t('queue.polling')}</span>`;
                this.statusIndicator.style.display = 'inline-flex';
                break;
        }
        this.updateRemoteControlsState();
    }

    updateRemoteControlsState() {
        const connected = this.ws && this.ws.readyState === WebSocket.OPEN;
        const canControl = connected && stageRemoteCanControl;
        if (stageRemotePlayPauseBtn) stageRemotePlayPauseBtn.disabled = !canControl;
        if (stageRemoteSkipBtn) stageRemoteSkipBtn.disabled = !canControl;
        if (stageRemoteResyncBtn) stageRemoteResyncBtn.disabled = !canControl;
        updateStageRemoteSeekForwardUi();
        updateStageRemoteLyricsUi();
        updateStageRemoteVocalsUi();
        if (stageRemoteStatus) {
            stageRemoteStatus.textContent = connected
                ? (stageRemoteCanControl ? t('queue.connected') : t('queue.stage_controls_limited'))
                : t('queue.offline');
        }
    }

    clearReconnectTimer() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }

    clearPollingTimers() {
        if (queueRecoveryTimeout) {
            clearTimeout(queueRecoveryTimeout);
            queueRecoveryTimeout = null;
        }
    }

    isSocketStale() {
        return window.KaraokeWebSocketLifecycle?.isSocketStale({
            socket: this.ws,
            lastActivityAt: Math.max(this.lastMessageAt || 0, this.lastPingAt || 0),
            graceMs: 5000,
        }) || false;
    }

    resetReconnectState() {
        this.clearReconnectTimer();
        this.isReconnecting = false;
        this.reconnectAttempts = 0;
        this.reconnectDelay = 1000;
    }

    handlePageShow(event) {
        this.shouldReconnect = true;
        if (!event?.persisted && this.ws && this.ws.readyState === WebSocket.CONNECTING) {
            return;
        }
        if (event?.persisted || !this.ws || this.ws.readyState === WebSocket.CLOSED || this.isSocketStale()) {
            this.reconnectNow('pageshow');
        }
    }

    handlePageHide() {
        this.disconnect({ allowReconnect: false });
    }

    handleVisibleResume() {
        this.shouldReconnect = true;
        if (!document || document.visibilityState !== 'visible') {
            return;
        }
        if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
            return;
        }
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN || this.isSocketStale()) {
            this.reconnectNow('foreground');
        }
    }

    reconnectNow(reason = 'manual') {
        this.shouldReconnect = true;
        logger.log(`[WebSocket] Forcing reconnect due to ${reason}`);
        this.clearReconnectTimer();
        if (this.ws && this.ws.readyState !== WebSocket.CLOSED) {
            try {
                this.ws.close(4000, reason);
            } catch (_) {
                // Best-effort close only.
            }
        }
        this.ws = null;
        this.resetReconnectState();
        this.connect(true);
        if (document.visibilityState === 'visible') {
            startQueueRefresh({ fast: true });
        }
    }

    connect(force = false) {
        if (this.ws && (this.ws.readyState === WebSocket.CONNECTING || this.ws.readyState === WebSocket.OPEN)) {
            if (!force) {
                return;
            }
            try {
                this.ws.close(4000, 'force reconnect');
            } catch (_) {
                // Ignore close failures and create a fresh socket below.
            }
            this.ws = null;
        }

        if (!this.shouldReconnect) {
            return;
        }

        const wsUrl = appWsUrl('/api/queue/ws');
        
        logger.log('[WebSocket] Connecting to', wsUrl);
        this.updateStatus('reconnecting', 'Connecting...');
        
        try {
            this.ws = new WebSocket(wsUrl);
            const socket = this.ws;
            
            this.ws.onopen = () => {
                if (this.ws !== socket) {
                    return;
                }
                logger.log('[WebSocket] Connected');
                this.isConnected = true;
                this.isReconnecting = false;
                this.lastMessageAt = Date.now();
                this.lastPingAt = 0;
                this.resetReconnectState();
                this.updateStatus('connected', `● ${t('queue.live')}`);
                
                // Stop polling when WebSocket is connected
                this.clearPollingTimers();
                if (refreshInterval) {
                    clearInterval(refreshInterval);
                    refreshInterval = null;
                }
                this.send({
                    type: 'client_subscribe',
                    data: { page: 'queue' },
                    timestamp: Date.now(),
                });
                this.sendPresenceHello();
                requestStagePresenceSnapshot();
                void loadRemoteLyricsPresets();
                refreshQueue(true);
            };
            
            this.ws.onmessage = (event) => {
                if (this.ws !== socket) {
                    return;
                }
                try {
                    const message = JSON.parse(event.data);
                    this.lastMessageAt = Date.now();
                    this.handleMessage(message);
                } catch (error) {
                    console.error('[WebSocket] Error parsing message:', error);
                }
            };
            
            this.ws.onerror = (error) => {
                if (this.ws !== socket) {
                    return;
                }
                logger.error('[WebSocket] Error:', error);
            };

            this.ws.onclose = () => {
                if (this.ws !== socket) {
                    return;
                }
                logger.log('[WebSocket] Disconnected');
                this.isConnected = false;
                this.ws = null;
                clearRemoteLyricsApplyPending(t('queue.stage_offline'));
                
                // Attempt reconnection
                if (this.shouldReconnect && this.reconnectAttempts < this.maxReconnectAttempts) {
                    this.reconnect();
                } else if (this.shouldReconnect) {
                    logger.warn('[WebSocket] Max reconnection attempts reached, falling back to polling');
                    this.updateStatus('fallback', 'Using polling');
                    this.fallbackToPolling();
                } else {
                    this.updateStatus('disconnected');
                }
            };
        } catch (error) {
            logger.error('[WebSocket] Connection error:', error);
            if (this.shouldReconnect) {
                this.reconnect();
            }
        }
    }
    
    reconnect() {
        if (!this.shouldReconnect || this.isReconnecting) return;
        
        this.isReconnecting = true;
        this.reconnectAttempts++;
        
        const rawDelay = Math.min(this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1), this.maxReconnectDelay);
        const delay = window.KaraokeWebSocketLifecycle?.withJitter(rawDelay) ?? rawDelay;
        
        logger.log(`[WebSocket] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
        this.updateStatus('reconnecting', `Reconnecting... (${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
        
        this.clearReconnectTimer();
        this.reconnectTimer = setTimeout(() => {
            this.isReconnecting = false;
            this.connect();
        }, delay);
    }
    
    fallbackToPolling() {
        logger.warn('[WebSocket] Falling back to polling mode');
        refreshPresenceFallback();
        startQueueRefresh({ fast: true });
    }

    buildPresencePayload() {
        this.guestId = ensureGuestId();
        this.tabId = ensureQueueTabId();
        return {
            guest_id: this.guestId,
            display_name: getCurrentSingerName(),
            look: getCookieValue('karaoke_look'),
            tab_id: this.tabId,
            page: 'queue',
        };
    }

    sendPresenceHello() {
        return this.send({
            type: 'presence_hello',
            data: this.buildPresencePayload(),
            timestamp: Date.now(),
        });
    }

    sendPresenceUpdate() {
        return this.send({
            type: 'presence_update',
            data: this.buildPresencePayload(),
            timestamp: Date.now(),
        });
    }
    
    handleMessage(message) {
        this.lastMessageAt = Date.now();
        switch (message.type) {
            case 'connected':
                logger.log('[WebSocket] Connection confirmed, active connections:', message.data.connection_count);
                if (message.data && message.data.stage_state) {
                    window.dispatchEvent(new CustomEvent('stage_state_update', { detail: message.data.stage_state }));
                }
                break;
            case 'presence_snapshot':
                queuePresenceUsers = Array.isArray(message.data?.users) ? message.data.users : [];
                renderPresenceList();
                break;
            case 'user_joined':
                upsertPresenceUser(message.data);
                if (message.data?.guest_id && message.data.guest_id !== this.guestId) {
                    showQueueToast(t('queue.user_joined', { name: message.data.display_name || t('common.guest') }));
                }
                break;
            case 'user_updated':
                upsertPresenceUser(message.data);
                break;
            case 'user_left':
                removePresenceUser(message.data?.guest_id);
                break;
            case 'ping':
                // Respond to server ping
                this.lastPingAt = Date.now();
                this.send({ type: 'pong', timestamp: Date.now() });
                break;
            case 'queue_item_added':
                window.dispatchEvent(new CustomEvent('queue_item_added', { detail: message.data }));
                break;
            case 'queue_item_updated':
                window.dispatchEvent(new CustomEvent('queue_item_updated', { detail: message.data }));
                break;
            case 'queue_item_progress':
                window.dispatchEvent(new CustomEvent('queue_item_progress', { detail: message.data }));
                break;
            case 'queue_item_removed':
                window.dispatchEvent(new CustomEvent('queue_item_removed', { detail: message.data }));
                break;
            case 'queue_cleared':
                window.dispatchEvent(new CustomEvent('queue_cleared', { detail: message.data }));
                break;
            case 'lyrics_updated':
                window.dispatchEvent(new CustomEvent('lyrics_updated', { detail: message.data }));
                break;
            case 'history_cleared':
                window.dispatchEvent(new CustomEvent('history_cleared'));
                break;
            case 'current_item_changed':
                window.dispatchEvent(new CustomEvent('current_item_changed', { detail: message.data }));
                break;
            case 'queue_item_failed':
                window.dispatchEvent(new CustomEvent('queue_item_failed', { detail: message.data }));
                break;
            case 'stage_state_update':
                window.dispatchEvent(new CustomEvent('stage_state_update', { detail: message.data }));
                break;
            case 'stage_time_update':
                window.dispatchEvent(new CustomEvent('stage_time_update', { detail: message.data }));
                break;
            case 'stage_presence_snapshot':
                stageRemoteStageDisplays = Array.isArray(message.data?.stages) ? message.data.stages : [];
                renderRemoteStageOptions();
                updateStageRemoteSeekForwardUi();
                break;
            case 'lyrics_settings_ack':
                window.dispatchEvent(new CustomEvent('lyrics_settings_ack', { detail: message.data }));
                break;
            case 'error':
                if (message.data?.detail) {
                    const detail = message.data.detail === 'Not allowed to control this stage item'
                        ? t('queue.stage_control_denied')
                        : message.data.detail;
                    showQueueToast(detail);
                }
                break;
            default:
                logger.log('[WebSocket] Unknown message type:', message.type);
        }
    }
    
    send(data) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify(data));
            return true;
        }
        return false;
    }
    
    disconnect({ allowReconnect = false } = {}) {
        this.shouldReconnect = Boolean(allowReconnect);
        this.clearReconnectTimer();
        this.clearPollingTimers();
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
        this.isConnected = false;
        this.isReconnecting = false;
    }
}
