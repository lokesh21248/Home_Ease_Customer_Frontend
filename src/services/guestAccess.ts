/** Booking-scoped credentials stored on this phone (app-private storage). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { findAccess, usableAccess, withAccess, type GuestBookingAccess } from './guestAccessRules';

const KEY = '@homeease/guest-bookings';
let writeQueue: Promise<unknown> = Promise.resolve();

async function read(): Promise<unknown> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/** Serialised so two quick bookings cannot overwrite each other's credential. */
export function saveGuestAccess(access: GuestBookingAccess): Promise<void> {
  const next = writeQueue
    .catch(() => {})
    .then(async () => {
      await AsyncStorage.setItem(KEY, JSON.stringify(withAccess(await read(), access, Date.now())));
    });
  writeQueue = next;
  return next;
}

export async function getGuestAccess(bookingId: string): Promise<GuestBookingAccess | null> {
  return findAccess(await read(), bookingId, Date.now());
}

export async function listGuestAccess(): Promise<GuestBookingAccess[]> {
  return usableAccess(await read(), Date.now());
}
