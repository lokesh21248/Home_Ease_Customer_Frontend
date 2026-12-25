/**
 * Customer sign-in (phone number + SMS OTP) is switched off by default for development: customers book with a name,
 * mobile number and address, and each booking carries its own access credential. The sign-in screens and APIs are
 * kept; set EXPO_PUBLIC_CUSTOMER_AUTH_ENABLED=true and restart Metro to bring them back.
 */
export const CUSTOMER_AUTH_ENABLED = process.env.EXPO_PUBLIC_CUSTOMER_AUTH_ENABLED === 'true';

/**
 * Procedural 3D female rider + electric scooter overlay (Three.js + expo-gl).
 * Disabled by default for safe rollback; set EXPO_PUBLIC_3D_SCOOTER_TRACKING_ENABLED=true
 * to render the live synchronized 3D scooter overlay on Google Maps tracking screens.
 * Requires no backend or database changes.
 */
export const SCOOTER_3D_TRACKING_ENABLED =
  process.env.EXPO_PUBLIC_3D_SCOOTER_TRACKING_ENABLED === 'true';
