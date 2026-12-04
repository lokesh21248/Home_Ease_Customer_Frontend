import { Redirect, Stack } from 'expo-router';
import { CUSTOMER_AUTH_ENABLED } from '../../src/config/features';

// The OTP screen navigates to the saved booking after verification.
// An automatic authenticated -> tabs redirect here would race and erase
// the pending booking return path when AuthContext becomes authenticated.
export default function AuthLayout() {
  // Sign-in, signup and OTP screens are unreachable while customer sign-in is switched off.
  if (!CUSTOMER_AUTH_ENABLED) return <Redirect href="/(tabs)" />;
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Screen name="welcome" />
      <Stack.Screen name="phone" />
      <Stack.Screen name="otp" />
      <Stack.Screen name="register" />
    </Stack>
  );
}
