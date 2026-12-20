import isElectron from 'is-electron';
import { nanoid } from 'nanoid/non-secure';
import { useEffect, useState } from 'react';

import {
    findExistingServerLockServer,
    normalizeServerUrl,
} from '/@/renderer/features/action-required/utils/server-lock';
import {
    isServerLock,
    isSsoEnabled,
} from '/@/renderer/features/action-required/utils/window-properties';
import { getServerById, useAuthStore, useAuthStoreActions } from '/@/renderer/store';
import { logger } from '/@/renderer/utils/logger';
import { ServerListItemWithCredential } from '/@/shared/types/domain-types';
import { ServerType, toServerType } from '/@/shared/types/types';

const PROXY_SSO_CREDENTIAL = 'proxy-sso';

/**
 * Signs the web client in using the trusted identity exposed by a reverse proxy.
 *
 * The proxy forwards the authenticated Navidrome username in the
 * `X-Forwarded-User-Pref-Username` header. The Feishin container exposes it at
 * `/sso/session`. API calls stay same-origin and are proxied to Navidrome by the
 * reverse proxy, which supplies `Remote-User` for Navidrome's external auth.
 */
export const useProxySso = (): boolean => {
    const enabled = isSsoEnabled() && !isElectron();
    const [ready, setReady] = useState(!enabled);
    const { addServer, deleteServer, setCurrentServer, updateServer } = useAuthStoreActions();

    useEffect(() => {
        if (!enabled) {
            setReady(true);
            return;
        }

        let cancelled = false;

        const signIn = async () => {
            try {
                const res = await fetch('sso/session', {
                    credentials: 'same-origin',
                    headers: { Accept: 'text/plain' },
                });

                if (!res.ok) {
                    logger.warn('Proxy SSO session not available', { status: res.status });
                    return;
                }

                const username = (await res.text()).trim();
                if (!username) {
                    logger.warn('Proxy SSO session returned an empty username');
                    return;
                }

                const configuredType = window.SERVER_TYPE ? toServerType(window.SERVER_TYPE) : null;

                if (configuredType && configuredType !== ServerType.NAVIDROME) {
                    logger.error('Proxy SSO only supports Navidrome servers', {
                        serverType: configuredType,
                    });
                    return;
                }

                const type = configuredType ?? ServerType.NAVIDROME;
                const url = normalizeServerUrl(window.SERVER_URL || window.location.origin);
                const remoteUrl = normalizeServerUrl(window.REMOTE_URL || url);
                const state = useAuthStore.getState();
                const existingServer =
                    findExistingServerLockServer(state.serverList, url, type) ??
                    (Object.keys(state.serverList).length === 1
                        ? Object.values(state.serverList)[0]
                        : undefined);
                const serverId = existingServer?.id ?? nanoid();
                const credential = `u=${encodeURIComponent(username)}`;

                if (existingServer) {
                    updateServer(existingServer.id, {
                        credential,
                        name: window.SERVER_NAME || 'Main',
                        ndCredential: PROXY_SSO_CREDENTIAL,
                        remoteUrl,
                        savePassword: false,
                        type,
                        url,
                        userId: null,
                        username,
                    });
                    const updated = getServerById(existingServer.id);
                    if (updated) {
                        setCurrentServer(updated);
                    }
                } else {
                    const serverItem: ServerListItemWithCredential = {
                        credential,
                        id: serverId,
                        name: window.SERVER_NAME || 'Main',
                        ndCredential: PROXY_SSO_CREDENTIAL,
                        remoteUrl,
                        savePassword: false,
                        type,
                        url,
                        userId: null,
                        username,
                    };
                    addServer(serverItem);
                    setCurrentServer(serverItem);
                }

                if (isServerLock()) {
                    Object.values(useAuthStore.getState().serverList).forEach((server) => {
                        if (server.id !== serverId) {
                            deleteServer(server.id);
                        }
                    });
                }

                logger.info('Proxy SSO login completed', { serverId, serverType: type });
            } catch (error) {
                logger.warn('Proxy SSO session check failed', { error });
            } finally {
                if (!cancelled) {
                    setReady(true);
                }
            }
        };

        signIn();

        return () => {
            cancelled = true;
        };
    }, [addServer, deleteServer, enabled, setCurrentServer, updateServer]);

    return ready;
};
