/**
 * Customer sign-in (phone number + SMS OTP) is switched off by default for development: customers book with a name,
 * mobile number and address, and each booking carries its own access credential. The sign-in screens and APIs are
 * kept; set EXPO_PUBLIC_CUSTOMER_AUTH_ENABLED=true and restart Metro to bring them back.
 */
export const CUSTOMER_AUTH_ENABLED = process.env.EXPO_PUBLIC_CUSTOMER_AUTH_ENABLED === 'true';

/**
 * Procedural 3D female rider + electric scooter overlay (Three.js + expo-gl).
 * Enabled by default so the customer tracking map uses the road-synchronized 3D scooter.
 * Set EXPO_PUBLIC_3D_SCOOTER_TRACKING_ENABLED=false for an immediate build-time rollback
 * to the existing lightweight native marker. The overlay also falls back automatically
 * if Expo GL initialization/context recovery fails.
 * Requires no backend or database changes.
 */
export const SCOOTER_3D_TRACKING_ENABLED =
  process.env.EXPO_PUBLIC_3D_SCOOTER_TRACKING_ENABLED !== 'false';

export type TrackingTransportMode = 'polling' | 'websocket' | 'hybrid';

export function resolveTrackingTransport(raw?: string): TrackingTransportMode {
  const normalized = (raw ?? '').trim().toLowerCase();
  if (normalized === 'polling' || normalized === 'websocket' || normalized === 'hybrid') {
    return normalized;
  }
  return 'hybrid';
}

export const TRACKING_TRANSPORT: TrackingTransportMode = resolveTrackingTransport(
  process.env.EXPO_PUBLIC_TRACKING_TRANSPORT
);
