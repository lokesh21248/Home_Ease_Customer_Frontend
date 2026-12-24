/** Sandbox-only checkout boundary. Not wired into the booking screen. */
export async function openHyperswitchSandboxCheckout(
  checkoutUrl: string,
  sandboxEnabled: boolean,
  openUrl: (url: string) => Promise<unknown>
): Promise<'PENDING_VERIFICATION'> {
  if (!sandboxEnabled) throw new Error('Sandbox checkout is disabled');
  const url = new URL(checkoutUrl);
  if (url.origin !== 'https://sandbox.hyperswitch.io' || url.username || url.password
      || url.hash || !url.pathname.startsWith('/payment_link/')) {
    throw new Error('Unexpected sandbox checkout URL');
  }
  // An app/browser return cannot confirm payment or dispatch a worker.
  await openUrl(url.href);
  return 'PENDING_VERIFICATION';
}
