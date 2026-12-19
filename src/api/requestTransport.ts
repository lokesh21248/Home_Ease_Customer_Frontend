// Keep explicit service overrides, but use the same gateway by default.
export function gatewayUrls(api?: string, dispatch?: string, tracking?: string, socket?: string) {
  const clean = (value?: string) => value?.trim().replace(/\/+$/, '');
  const base = clean(api) || 'https://52-65-234-74.sslip.io/api/v1';
  const trackingBase = clean(tracking) || base;
  return {
    base,
    dispatch: clean(dispatch) || base,
    tracking: trackingBase,
    socket: socket?.trim() || trackingBase.replace(/^http/i, 'ws').replace(/\/api\/v1$/i, '') + '/ws',
  };
}

export class RequestTimeout extends Error {
  constructor(ms: number) {
    super(`Request timed out after ${ms} ms`);
    this.name = 'TimeoutError';
  }
}

// Only the timer that wins the abort race can turn a request into a timeout.
export async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 20000) {
  const source = options.signal;
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort();
  if (source?.aborted) cancel();
  else source?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => {
    if (controller.signal.aborted) return;
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (timedOut) throw new RequestTimeout(timeoutMs);
    throw error;
  } finally {
    clearTimeout(timer);
    source?.removeEventListener('abort', cancel);
  }
}

// Only share public GETs while pending. Never cache a PIN decision or share mutations.
export function sharePendingReads<T>(read: (key: string) => Promise<T>) {
  const pending = new Map<string, Promise<T>>();
  return (key: string): Promise<T> => {
    const current = pending.get(key);
    if (current) return current;
    const result = read(key).finally(() => pending.delete(key));
    pending.set(key, result);
    return result;
  };
}
