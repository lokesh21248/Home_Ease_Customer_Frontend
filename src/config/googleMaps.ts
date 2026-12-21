/**
 * Centralized Google Maps API Key & Web Maps JS SDK loader.
 *
 * Reads the configured key from `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` or
 * `Constants.expoConfig.extra.googleMapsApiKey` (populated in `app.config.ts`).
 * Never hardcodes secret credentials in source code.
 */

export function getGoogleMapsApiKey(): string {
  const envKey =
    (typeof process !== 'undefined' &&
      process.env?.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY?.trim()) ||
    '';
  if (envKey) return envKey;

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ConstantsMod = require('expo-constants');
    const constants = ConstantsMod?.default ?? ConstantsMod;
    const extraKey: string | undefined =
      constants?.expoConfig?.extra?.googleMapsApiKey ||
      constants?.manifest2?.extra?.expoClient?.extra?.googleMapsApiKey ||
      constants?.manifest?.extra?.googleMapsApiKey;
    if (typeof extraKey === 'string' && extraKey.trim()) {
      return extraKey.trim();
    }
  } catch {
    // Safe fallback for Node unit test environments without expo-constants
  }

  return '';
}

let sdkLoadPromise: Promise<any> | null = null;
let authFailed = false;
const authFailureListeners = new Set<() => void>();

export function hasGoogleMapsAuthFailed(): boolean {
  return authFailed;
}

export function onGoogleMapsAuthFailure(listener: () => void): () => void {
  authFailureListeners.add(listener);
  return () => {
    authFailureListeners.delete(listener);
  };
}

/**
 * Dynamically loads the Google Maps JavaScript SDK (+ Places library) on Web.
 * Detects `window.gm_authFailure` (e.g. restricted HTTP referer or disabled API)
 * so callers can degrade gracefully rather than showing a broken grey map box.
 */
export function loadGoogleMapsWebSdk(explicitKey?: string): Promise<any> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Maps Web SDK requires a browser DOM'));
  }

  if (authFailed) {
    return Promise.reject(new Error('Google Maps API key authentication failed'));
  }

  const win = window as any;
  if (win.google?.maps?.Map) {
    return Promise.resolve(win.google.maps);
  }

  const apiKey = (explicitKey || getGoogleMapsApiKey()).trim();
  if (!apiKey) {
    return Promise.reject(new Error('EXPO_PUBLIC_GOOGLE_MAPS_API_KEY is not configured'));
  }

  if (sdkLoadPromise) {
    return sdkLoadPromise;
  }

  sdkLoadPromise = new Promise((resolve, reject) => {
    const prevAuthFailure = win.gm_authFailure;
    win.gm_authFailure = () => {
      authFailed = true;
      sdkLoadPromise = null;
      if (typeof prevAuthFailure === 'function') {
        try {
          prevAuthFailure();
        } catch {}
      }
      authFailureListeners.forEach((fn) => {
        try {
          fn();
        } catch {}
      });
      reject(new Error('Google Maps gm_authFailure triggered'));
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-homeease-gmaps="true"]'
    );
    if (existing) {
      existing.addEventListener('load', () => {
        if (win.google?.maps?.Map && !authFailed) resolve(win.google.maps);
        else reject(new Error('Google Maps SDK loaded without google.maps.Map'));
      });
      existing.addEventListener('error', () => {
        sdkLoadPromise = null;
        reject(new Error('Failed to load Google Maps JS script'));
      });
      return;
    }

    const callbackName = '__homeeaseInitGoogleMaps';
    win[callbackName] = () => {
      delete win[callbackName];
      if (!authFailed && win.google?.maps?.Map) {
        resolve(win.google.maps);
      } else {
        reject(new Error('Google Maps initialization failed'));
      }
    };

    const script = document.createElement('script');
    script.setAttribute('data-homeease-gmaps', 'true');
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&libraries=places&v=weekly&callback=${callbackName}`;
    script.onerror = () => {
      sdkLoadPromise = null;
      delete win[callbackName];
      reject(new Error('Network error loading Google Maps JavaScript API'));
    };
    document.head.appendChild(script);
  });

  return sdkLoadPromise;
}
