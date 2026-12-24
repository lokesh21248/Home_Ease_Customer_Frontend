type PinResponse = { bookingId: string; status: string; pinCode: string | null };
type PinResult = { pin: string | null; failed: boolean };

/** One active arrival. Switching bookings, workers or stages invalidates outstanding reads. */
export function createArrivalPinReader(
  bookingId: string,
  getPin: (bookingId: string) => Promise<PinResponse>,
  onResult: (result: PinResult) => void,
) {
  let closed = false;
  let busy = false;
  let received = false;
  return {
    async read() {
      if (closed || busy || received) return;
      busy = true;
      try {
        const result = await getPin(bookingId);
        if (closed) return;
        const pin = result?.pinCode;
        if (result?.bookingId !== bookingId || result?.status !== 'ARRIVED' ||
            typeof pin !== 'string' || !/^\d{4}$/.test(pin)) {
          onResult({ pin: null, failed: true });
          return;
        }
        received = true;
        onResult({ pin, failed: false });
      } catch {
        if (!closed) onResult({ pin: null, failed: true });
      } finally {
        busy = false;
      }
    },
    close() { closed = true; },
  };
}
