import type { ConfigContext } from 'expo/config';

const googleMapsApiKey =
  process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ||
  process.env.GOOGLE_MAPS_API_KEY?.trim() ||
  '';

export default ({ config }: ConfigContext) => {
  // Railway staging must never silently fall back to the former EC2 gateway.
  if (process.env.EXPO_PUBLIC_HOMEEASE_DEPLOYMENT === 'railway-staging') {
    for (const [key, value] of Object.entries({
      EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
      EXPO_PUBLIC_TRACKING_API_URL: process.env.EXPO_PUBLIC_TRACKING_API_URL,
      EXPO_PUBLIC_TRACKING_WS_URL: process.env.EXPO_PUBLIC_TRACKING_WS_URL,
    })) {
      const protocol = key.endsWith('_WS_URL') ? 'wss:' : 'https:';
      let url: URL;
      try { url = new URL(value ?? ''); }
      catch { throw new Error(key + ' must be configured for Railway staging'); }
      if (url.protocol !== protocol || url.hostname.endsWith('.sslip.io') || url.hostname.endsWith('.invalid')
          || url.username || url.password || url.search || url.hash
          || (protocol === 'https:' && url.pathname.replace(/\/+$/, '') !== '/api/v1')
          || (protocol === 'wss:' && url.pathname !== '/ws')) {
        throw new Error(key + ' must use the Railway staging endpoint and correct API path');
      }
    }
    const core = new URL(process.env.EXPO_PUBLIC_API_URL!);
    const tracking = new URL(process.env.EXPO_PUBLIC_TRACKING_API_URL!);
    const socket = new URL(process.env.EXPO_PUBLIC_TRACKING_WS_URL!);
    if (socket.host !== core.host || tracking.host === core.host) {
      throw new Error('Railway staging requires separate Core/Tracking REST hosts and Core WSS');
    }
  }
  const plugins = (config.plugins ?? []).filter((plugin) =>
    typeof plugin === 'string' ? plugin !== 'react-native-maps' : plugin[0] !== 'react-native-maps'
  );

  const mapsPlugin: [string, { androidGoogleMapsApiKey: string; iosGoogleMapsApiKey: string }] = [
    'react-native-maps',
    {
      androidGoogleMapsApiKey: googleMapsApiKey,
      iosGoogleMapsApiKey: googleMapsApiKey,
    },
  ];

  return {
    ...config,
    android: {
      ...config.android,
      config: {
        ...config.android?.config,
        googleMaps: {
          apiKey: googleMapsApiKey,
        },
      },
    },
    ios: {
      ...config.ios,
      config: {
        ...config.ios?.config,
        googleMapsApiKey: googleMapsApiKey,
      },
    },
    plugins: [...plugins, 'expo-status-bar', mapsPlugin],
  };
};
