/**
 * Customer sign-in (phone number + SMS OTP) is switched off by default for development: customers book with a name,
 * mobile number and address, and each booking carries its own access credential. The sign-in screens and APIs are
 * kept; set EXPO_PUBLIC_CUSTOMER_AUTH_ENABLED=true and restart Metro to bring them back.
 */
export const CUSTOMER_AUTH_ENABLED = process.env.EXPO_PUBLIC_CUSTOMER_AUTH_ENABLED === 'true';
