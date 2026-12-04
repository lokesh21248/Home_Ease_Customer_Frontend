/**
 * Pure rules for booking-scoped access: which booking a request is about, and which stored credentials are usable.
 * No React Native imports, so it is unit-tested in tests/guest-access.test.cjs.
 */

export interface GuestBookingAccess {
  bookingId: string;
  /** Server credential that works for this booking only. */
  token: string;
  /** ISO time after which the server refuses it. */
  expiresAt: string;
}

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const BOOKING_PATHS = [
  new RegExp(`/bookings/(${UUID})(?=$|[/?])`),
  new RegExp(`/tracking/(?:latest/|session/)?(${UUID})(?=$|[/?])`),
  new RegExp(`[?&]bookingId=(${UUID})(?=$|&)`),
];

/** The booking an API path is about, or null when it is not about one booking. */
export function bookingIdFromPath(path: string): string | null {
  for (const pattern of BOOKING_PATHS) {
    const match = pattern.exec(path);
    if (match) return match[1].toLowerCase();
  }
  return null;
}

const MAX_STORED = 50;

/** Credentials that have not expired, newest first as stored. Malformed entries are dropped. */
export function usableAccess(list: unknown, nowMs: number): GuestBookingAccess[] {
  if (!Array.isArray(list)) return [];
  return list.filter(
    (a): a is GuestBookingAccess =>
      !!a &&
      typeof a.bookingId === 'string' &&
      typeof a.token === 'string' &&
      a.token.split('.').length === 3 &&
      Date.parse(a.expiresAt) > nowMs,
  );
}

/** Adds or replaces one booking's credential, keeping the list small. */
export function withAccess(list: unknown, access: GuestBookingAccess, nowMs: number): GuestBookingAccess[] {
  const id = access.bookingId.toLowerCase();
  const others = usableAccess(list, nowMs).filter((a) => a.bookingId.toLowerCase() !== id);
  return [{ ...access, bookingId: id }, ...others].slice(0, MAX_STORED);
}

export function findAccess(list: unknown, bookingId: string, nowMs: number): GuestBookingAccess | null {
  const id = bookingId.toLowerCase();
  return usableAccess(list, nowMs).find((a) => a.bookingId.toLowerCase() === id) ?? null;
}
