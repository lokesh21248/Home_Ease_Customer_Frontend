import { useEffect } from 'react';
import { Client } from '@stomp/stompjs';
import { BASE_URL } from '../api/client';
import { queryClient } from '../query/queryClient';
import { queryKeys } from '../query/queryKeys';

function resolveWsUrl(): string {
  const apiUrl = (process.env.EXPO_PUBLIC_API_URL || BASE_URL || '').trim();
  const root = apiUrl.replace(/\/api\/v1\/?$/i, '').replace(/\/$/, '');
  const wsProto = root.startsWith('https://') ? root.replace(/^https:/i, 'wss:') : root.replace(/^http:/i, 'ws:');
  return `${wsProto}/ws-tracking/websocket`;
}

/**
 * Subscribes to backend service catalog / pricing outbox broadcasts (/topic/services/updates)
 * and invalidates React Query caches immediately so customers always see synced pricing.
 */
export function useServiceCatalogSync() {
  useEffect(() => {
    let client: Client | null = null;
    try {
      const brokerURL = resolveWsUrl();
      client = new Client({
        brokerURL,
        reconnectDelay: 5000,
        heartbeatIncoming: 15000,
        heartbeatOutgoing: 15000,
        forceBinaryWSFrames: true,
        appendMissingNULLonIncoming: true,
        onConnect: () => {
          const handleUpdate = (frame: { body?: string }) => {
            queryClient.invalidateQueries({ queryKey: ['services'] });
            queryClient.invalidateQueries({ queryKey: queryKeys.categories() });
            try {
              const payload = frame?.body ? JSON.parse(frame.body) : null;
              if (payload?.serviceId) {
                queryClient.invalidateQueries({
                  queryKey: queryKeys.serviceDetail(String(payload.serviceId)),
                });
              }
            } catch {}
          };
          client?.subscribe('/topic/services/updates', handleUpdate);
          client?.subscribe('/topic/catalog/updates', handleUpdate);
        },
        onStompError: () => {},
        onWebSocketError: () => {},
      });
      client.activate();
    } catch {
      // Non-fatal in environments without native WebSocket (e.g. Node test runner)
    }

    return () => {
      try {
        client?.deactivate();
      } catch {}
    };
  }, []);
}
