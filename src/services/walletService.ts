/**
 * Wallet Service — Manages HomeEase digital wallet balance, transactions,
 * top-up additions, deductions, and persistent local storage.
 */

export const WALLET_STORAGE_KEY = '@homeease/wallet_data';

export interface WalletTransaction {
  id: string;
  type: 'CREDIT' | 'DEBIT';
  amount: number;
  title: string;
  subtitle?: string;
  date: string;
  status: 'COMPLETED' | 'PENDING' | 'FAILED';
  referenceId?: string;
}

export interface WalletData {
  balance: number;
  currency: string;
  transactions: WalletTransaction[];
}

/**
 * Release lock: the former device-only balance was never backed by a payment provider.
 * Preserve old local storage untouched for investigation; never treat it as real money.
 */
export async function getWalletData(): Promise<WalletData> {
  return { balance: 0, currency: '₹', transactions: [] };
}

export async function addWalletMoney(amount: number, description = 'Wallet Top-Up'): Promise<WalletData> {
  void amount;
  void description;
  throw new Error('Wallet top-ups are unavailable until payment verification is complete.');
}

export async function deductWalletMoney(amount: number, description = 'Booking Payment'): Promise<WalletData> {
  void amount;
  void description;
  throw new Error('Wallet payments are unavailable until payment verification is complete.');
}
