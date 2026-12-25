const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('booking summary creates a guest session without OTP', () => {
  const summary = read('app/booking/summary.tsx');
  assert.match(summary, /await ensureGuestSession\(\)/);
  assert.doesNotMatch(summary, /pathname: '\/\(auth\)\/phone'/);
  assert.match(summary, /bookingApi\.createInstantBooking/);
  assert.match(summary, /bookingApi\.createScheduledBooking/);
  assert.doesNotMatch(summary, /await bypassLogin\(/);
});

test('phone entry requests a real OTP and retains booking return intent', () => {
  const phone = read('app/(auth)/phone.tsx');
  assert.match(phone, /await sendOtp\(fullPhone, channel\)/);
  assert.match(phone, /pathname: '\/\(auth\)\/otp'/);
  assert.match(phone, /returnTo: 'booking-summary'/);
  assert.doesNotMatch(phone, /await bypassLogin\(/);
});

test('OTP screen validates code with backend and resumes booking without signup', () => {
  const otp = read('app/(auth)/otp.tsx');
  assert.match(otp, /await verifyOtp\(phone, enteredCode, channel, otpId\)/);
  assert.match(otp, /router\.replace\(returnTo === 'booking-summary' \? '\/booking\/summary'/);
  assert.doesNotMatch(otp, /await bypassLogin\(/);
});

test('new verified customers receive authenticated state before returning', () => {
  const auth = read('src/context/AuthContext.tsx');
  const start = auth.indexOf('const verifyOtp = useCallback(');
  const end = auth.indexOf('const completeRegistration = useCallback(', start);
  assert.ok(start >= 0 && end > start);
  const verify = auth.slice(start, end);
  assert.match(verify, /isAuthenticated: true/);
  assert.match(verify, /AsyncStorage\.setItem\(STORAGE_KEYS\.TOKEN, data\.token\)/);
});

test('auth layout does not erase return-to-booking navigation on successful OTP', () => {
  const layout = read('app/(auth)/_layout.tsx');
  // With sign-in enabled nothing here may redirect on authentication state. The one redirect is the feature
  // switch that makes the sign-in screens unreachable while customer sign-in is off.
  assert.doesNotMatch(layout, /isAuthenticated\s*\)|useAuth\(/);
  assert.equal((layout.match(/<Redirect /g) || []).length, 1);
  assert.match(layout, /if \(!CUSTOMER_AUTH_ENABLED\) return <Redirect /);
});

test('slot discovery, hold, release are public before customer phone verification', () => {
  const client = read('src/api/client.ts');
  const start = client.indexOf('  getCapacitySlots: async (');
  const end = client.indexOf('  rateBooking: async (', start);
  assert.ok(start >= 0 && end > start);
  const slotCalls = client.slice(start, end);
  assert.match(slotCalls, /request\(`\/slots\?\$\{params\.toString\(\)\}`, \{\}, false\)/);
  assert.match(slotCalls, /request\('\/slot-holds',[\s\S]*?\}, false\)/);
  assert.match(slotCalls, /request\(`\/slot-holds\/\$\{holdId\}\?lockToken=[\s\S]*?\}, false\)/);
});

test('OTP verification is single-flight across auto-submit and Verify button', () => {
  const otp = read('app/(auth)/otp.tsx');
  assert.match(otp, /const verifyInFlightRef = useRef\(false\)/);
  assert.match(otp, /if \(verifyInFlightRef\.current \|\| resendInFlight\.current\) return;/);
  assert.match(otp, /verifyInFlightRef\.current = true/);
  assert.match(otp, /finally \{[\s\S]*?verifyInFlightRef\.current = false/);
  assert.match(otp, /resendInFlight\.current \|\| verifyInFlightRef\.current/);
});

test('incorrect OTP is cleared and requires explicit retry rather than auto-submit', () => {
  const otp = read('app/(auth)/otp.tsx');
  assert.doesNotMatch(otp, /if \(full\.length === OTP_LENGTH\) handleVerify\(full\)/);
  assert.match(otp, /onPress=\{\(\) => handleVerify\(\)\}/);
  assert.match(otp, /setOtp\(Array\(OTP_LENGTH\)\.fill\(''\)\)/);
  assert.match(otp, /e\?\.status === 400/);
});


test('WhatsApp login is advertised only by backend readiness and offers explicit SMS', () => {
  const phone = read('app/(auth)/phone.tsx');
  const client = read('src/api/client.ts');
  assert.match(phone, /authApi\.whatsappAvailable\(\)/);
  assert.match(phone, /result\.available === true/);
  assert.match(phone, /handleSendOtp\('sms'\)/);
  assert.match(phone, /otpId: sent\?\.otpId/);
  assert.match(client, /'\/auth\/whatsapp\/status'/);
  assert.match(client, /'\/auth\/whatsapp\/send'/);
  assert.match(client, /consent: true/);
  assert.match(client, /'\/auth\/whatsapp\/verify'/);
});

test('WhatsApp challenge ID is required and replaced when requesting a new OTP', () => {
  const otp = read('app/(auth)/otp.tsx');
  assert.match(otp, /channel === 'whatsapp' && !otpId/);
  assert.match(otp, /await sendOtp\(phone, channel\)/);
  assert.match(otp, /setOtpId\(sent\?\.otpId \|\| ''\)/);
  assert.match(otp, /channel === 'whatsapp' \? 60 : RESEND_SECONDS/);
  assert.match(otp, /resendInFlight\.current = true/);
});
