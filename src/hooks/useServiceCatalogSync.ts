import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { Client, ReconnectionTimeMode } from '@stomp/stompjs';
import { BASE_URL, TRACKING_WS_URL, getAuthHeaders } from '../api/client';
import { useCart } from '../context/CartContext';
import { queryClient } from '../query/queryClient';
import { queryKeys } from '../query/queryKeys';

export function resolveCatalogWsUrl(): string {
  const configuredWs = (process.env.EXPO_PUBLIC_TRACKING_WS_URL || '').trim();
  if (configuredWs) {
    return configuredWs;
  }
  const explicitApiUrl = (process.env.EXPO_PUBLIC_API_URL || '').trim();
  if (explicitApiUrl) {
    const root = explicitApiUrl.replace(/\/api\/v1\/?$/i, '').replace(/\/$/, '');
    const wsProto = root.startsWith('https://')
      ? root.replace(/^https:/i, 'wss:')
      : root.replace(/^http:/i, 'ws:');
    return `${wsProto}/ws`;
  }
  if (TRACKING_WS_URL && TRACKING_WS_URL.trim()) {
    return TRACKING_WS_URL.trim();
  }
  const fallbackRoot = (BASE_URL || '').trim().replace(/\/api\/v1\/?$/i, '').replace(/\/$/, '');
  const fallbackProto = fallbackRoot.startsWith('https://')
    ? fallbackRoot.replace(/^https:/i, 'wss:')
    : fallbackRoot.replace(/^http:/i, 'ws:');
  return `${fallbackProto}/ws`;
}

/**
 * Subscribes to backend service catalog / pricing outbox broadcasts (/topic/services/updates)
 * over the configured STOMP WebSocket endpoint (/ws), refreshes React Query caches, and
 * propagates live price, GST, duration, and pricingVersion updates into CartContext and checkout.
 * Pauses in background and reconciles catalog queries on app resume.
 */
export function useServiceCatalogSync() {
  const { syncCatalogServiceUpdate } = useCart();
  const syncRef = useRef(syncCatalogServiceUpdate);
  syncRef.current = syncCatalogServiceUpdate;

  useEffect(() => {
    let client: Client | null = null;
    try {
      const brokerURL = resolveCatalogWsUrl();
      client = new Client({
        brokerURL,
        reconnectDelay: 5000,
        reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
        maxReconnectDelay: 30000,
        heartbeatIncoming: 15000,
        heartbeatOutgoing: 15000,
        forceBinaryWSFrames: true,
        appendMissingNULLonIncoming: true,
        beforeConnect: async () => {
          try {
            const headers = await getAuthHeaders();
            if (client && headers?.Authorization) {
              client.connectHeaders = headers;
            }
          } catch {
            // Public catalog topic remains accessible when unauthenticated
          }
        },
        onConnect: () => {
          const handleUpdate = (frame: { body?: string }) => {
            queryClient.invalidateQueries({ queryKey: ['services'] });
            queryClient.invalidateQueries({ queryKey: ['explore-services'] });
            queryClient.invalidateQueries({ queryKey: queryKeys.categories() });
            try {
              const payload = frame?.body ? JSON.parse(frame.body) : null;
              const targetId = payload?.serviceId || payload?.service?.serviceId;
              if (targetId) {
                queryClient.invalidateQueries({
                  queryKey: queryKeys.serviceDetail(String(targetId)),
                });
                syncRef.current(payload);
              }
            } catch {
              // Ignore malformed frames while still invalidating list queries above
            }
          };
          client?.subscribe('/topic/services/updates', handleUpdate);
          client?.subscribe('/topic/catalog/updates', handleUpdate);
        },
        onStompError: () => {},
        onWebSocketError: () => {},
      });
      if (!AppState?.currentState || AppState.currentState === 'active') {
        client.activate();
      }
    } catch {
      // Non-fatal in environments without native WebSocket (e.g. Node test runner)
    }

    const appStateSub = AppState?.addEventListener?.('change', (nextState) => {
      if (!client) return;
      if (nextState === 'active') {
        if (!client.active) {
          try {
            client.activate();
          } catch {}
        }
        queryClient.invalidateQueries({ queryKey: ['services'] });
        queryClient.invalidateQueries({ queryKey: ['explore-services'] });
      } else {
        try {
          void client.deactivate();
        } catch {}
      }
    });

    return () => {
      try {
        appStateSub?.remove?.();
      } catch {}
      try {
        void client?.deactivate();
      } catch {}
    };
  }, []);
}
