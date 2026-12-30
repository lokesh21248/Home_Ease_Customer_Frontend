/**
 * Centralized API layer for HomeEase Customer App.
 * Base URL: https://52-65-234-74.sslip.io/api/v1
 *
 * Handles:
 *  - Auth token injection
 *  - X-User-Id header injection
 *  - Unified error handling
 *  - Response typing
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { CUSTOMER_AUTH_ENABLED } from '../config/features';
import { getGuestAccess, listGuestAccess, saveGuestAccess } from '../services/guestAccess';
import { bookingIdFromPath } from '../services/guestAccessRules';
import { cleanReviews, visibleListing } from './catalogVisibility';
import { fetchWithTimeout, gatewayUrls, RequestTimeout, sharePendingReads } from './requestTransport';

const gateway = gatewayUrls(
  process.env.EXPO_PUBLIC_API_URL,
  process.env.EXPO_PUBLIC_DISPATCH_API_URL,
  process.env.EXPO_PUBLIC_TRACKING_API_URL,
  process.env.EXPO_PUBLIC_TRACKING_WS_URL,
);
export const BASE_URL = gateway.base;

// ─── Storage Keys ────────────────────────────────────────────────────────────
export const STORAGE_KEYS = {
  TOKEN: '@homeease/token',
  USER_ID: '@homeease/userId',
  USER_DATA: '@homeease/userData',
  FCM_TOKEN: '@homeease/fcmToken',
} as const;

// ─── Types ───────────────────────────────────────────────────────────────────
export interface AuthResponse {
  token: string;
  userId: string;
  fullName: string;
  phoneNumber: string;
  email: string | null;
  role: string;
}

export type OtpChannel = 'sms' | 'whatsapp';

export interface OtpSendResponse {
  message: string;
  otpId: string;
  resendAfterSeconds?: number;
  status: string;
}

export interface UserProfile {
  userId: string;
  fullName: string;
  phoneNumber: string;
  email: string | null;
  role: string;
  createdAt: string;
}

export interface Address {
  id: string;
  userId: string;
  title: string;
  addressLine: string;
  city: string;
  state?: string;
  pincode?: string;
  lat: number;
  lng: number;
  isDefault: boolean;
}

export interface ServiceabilityCheckResponse {
  serviceable: boolean;
  pincode: string;
  city: string | null;
  state: string | null;
  areaName?: string | null;
  localities?: string[] | null;
  message: string;
}

export interface BookingAddressRequest {
  label?: string;
  addressLine: string;
  city: string;
  state?: string;
  pincode?: string;
  latitude: number;
  longitude: number;
}

export interface Banner {
  bannerId: string;
  title: string;
  imageUrl: string;
  targetType: string;
  targetId: string;
  isActive: boolean;
}

export type PricingType = 'FIXED' | 'STARTING_FROM' | 'HOURLY' | 'BASE_PLUS_ADDITIONAL';

export type DurationUnit = 'MINUTES' | 'HOURS';

export interface ExploreServiceItem {
  id: string;
  name: string;
  slug?: string;
  description?: string;
  shortDescription?: string;
  categoryId?: string;
  canonicalServiceId?: string;
  categoryName?: string;
  imageUrl: string;
  price: number;
  originalPrice?: number | null;
  estimatedMinutes?: number;
  pricingType?: PricingType;
  rating?: number;
  reviewCount?: number;
  displayOrder?: number;
  isActive?: boolean;
  isFeatured?: boolean;
}

export interface Coupon {
  couponId: string;
  code: string;
  discountType: 'FIXED_AMOUNT' | 'PERCENTAGE';
  discountVal: number;
  minOrderValue?: number;
  maxDiscountAmount?: number;
  validFrom?: string;
  validUntil?: string;
  usageLimit?: number;
  timesUsed?: number;
  isActive: boolean;
}

export interface BookableService {
  serviceId: string;
  serviceCode?: string;
  status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  name: string;
  slug?: string;
  subtitle?: string;
  description: string;
  shortDescription?: string;
  imageUrl: string;
  bannerImageUrl?: string;
  basePrice?: number;
  startingPrice?: number;
  mrp?: number | null;
  estimatedMinutes?: number;
  minDurationMinutes?: number;
  maxDurationMinutes?: number;
  durationUnit?: DurationUnit;
  durationIntervalMinutes?: number;
  defaultDurationMinutes?: number;
  hourlyPrice?: number;
  additionalIntervalMinutes?: number;
  additionalIntervalPrice?: number;
  allowAdditionalTime?: boolean;
  maxExtensionMinutes?: number;
  gstPercentage?: number;
  workerPayout?: number;
  platformCommission?: number;
  requireConfirmedQuote?: boolean;
  pricingType?: PricingType;
  pricingVersion?: number;
  rating?: number;
  totalReviews?: number;
  isActive: boolean;
  isFeatured?: boolean;
  displayOrder?: number;
  bookingTypes?: ('INSTANT' | 'SCHEDULED')[] | string[];
  instantBookingEnabled?: boolean;
  scheduledBookingEnabled?: boolean;
  advanceBookingDays?: number;
  minNoticeMinutes?: number;
  bufferDurationMinutes?: number;
  cancellationPolicy?: string;
  includedTasks?: string[];
  excludedTasks?: string[];
  equipmentRequirements?: string;
  genderPreference?: 'ANY' | 'MALE' | 'FEMALE';
  allPincodesEnabled?: boolean;
  serviceableForPincode?: boolean;
  defaultSubServiceId?: string;
  createdAt?: string;
  updatedAt?: string;
  subServices?: SubService[];
}

export type ServiceCategory = BookableService;

export interface Addon {
  addonId: string;
  subServiceId: string;
  name: string;
  price: number;
  isActive: boolean;
}

export interface SubService {
  subServiceId: string;
  serviceId: string;
  name: string;
  pricingType: 'FIXED' | 'HOURLY' | 'UNIT';
  basePrice: number;
  unitLabel: string;
  estimatedMins: number;
  imageUrl: string;
  isActive: boolean;
  addons: Addon[];
}

export interface TimeSlot {
  time: string;
  available: boolean;
  date: string;
}

export interface CouponValidationResponse {
  couponId: string;
  code: string;
  discountAmount: number;
  finalAmount: number;
  valid: boolean;
  message: string;
}

export interface AvailableDate {
  date: string;
  dayName: string;
  monthName: string;
  dayOfMonth: number;
  available: boolean;
  availableSlotsCount: number;
}

export interface AvailableSlot {
  time: string;
  startTime: string;
  endTime: string;
  available: boolean;
  period: 'MORNING' | 'AFTERNOON' | 'EVENING';
  availableWorkersCount: number;
  reason?: string;
}

export interface NearbyWorker {
  workerId: string;
  fullName: string;
  rating: number;
  distanceMeters: number;
  estimatedArrivalMinutes: number;
  avatarUrl?: string;
  isOnline: boolean;
}

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof (crypto as any).randomUUID === 'function') {
    return (crypto as any).randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export interface BookingRequest {
  serviceId: string;
  quantity?: number;
  durationId?: string;
  packageId?: string;
  subServices?: { subServiceId: string; quantity: number }[];
  addons?: { addonId: string; quantity: number }[];
  couponCode?: string;
  bookingType?: 'INSTANT' | 'SCHEDULED';
  scheduledAt: string;
  scheduledEndAt?: string;
  userLat: number;
  userLng: number;
  userLocation?: string;
  paymentMethod: 'COD' | 'UPI' | 'CARD' | 'NET_BANKING' | 'WALLET';
  pincode: string;
  addressId?: string;
  isForFriend?: boolean;
  recipientName?: string;
  recipientPhone?: string;
  recipientAddress?: string;
  idempotencyKey?: string;
  holdId?: string;
  lockToken?: string;
  timeSlot?: string;
  scheduledDate?: string;
  requestedDurationMinutes?: number;
  expectedPricingVersion?: number;
  quoteConfirmed?: boolean;
  confirmedQuoteAmount?: number;
  confirmedQuoteReference?: string;
}

export interface SlotWindow {
  windowKey: string;
  timeSlot: string;
  startTime: string;
  endTime: string;
  maxCapacity: number;
  availableCapacity: number;
  available: boolean;
}

export interface HoldResponse {
  holdId: string;
  lockToken: string;
  windowKey: string;
  serviceId: string;
  slotDate: string;
  startTime: string;
  endTime: string;
  expiresAt: string;
  remainingCapacity: number;
  durationMinutes?: number;
  message?: string;
}

export type ExtensionRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface BookingExtension {
  extensionId: string;
  bookingId: string;
  workerId?: string | null;
  workerName?: string | null;
  additionalMinutes: number;
  additionalAmount: number;
  taxAmount?: number;
  totalCustomerCharge?: number;
  additionalWorkerPayout?: number;
  status: ExtensionRequestStatus;
  reason?: string | null;
  rejectionReason?: string | null;
  previousEndAt?: string | null;
  proposedEndAt?: string | null;
  requestedAt?: string | null;
  respondedAt?: string | null;
}

export interface BookingValidationRequest {
  serviceId: string;
  bookingType?: 'INSTANT' | 'SCHEDULED';
  durationId?: string;
  requestedDurationMinutes?: number;
  packageId?: string;
  subServiceId?: string;
  quantity?: number;
  addons?: { addonId: string; quantity?: number }[];
  couponCode?: string;
  pincode?: string;
  userLat?: number;
  userLng?: number;
  scheduledDate?: string;
  timeSlot?: string;
  expectedPricingVersion?: number;
  quoteConfirmed?: boolean;
  confirmedQuoteAmount?: number;
}

export interface BookingValidationResponse {
  valid: boolean;
  reasonCode?: string | null;
  message?: string | null;
  pricingVersion?: number;
  priceChanged?: boolean;
  serviceable?: boolean;
  workerAvailable?: boolean;
  availableWorkersCount?: number;
  slotAvailable?: boolean;
  durationMinutes?: number;
  bufferDurationMinutes?: number;
  quote?: ServiceQuoteResponse | null;
}

export interface Booking {
  bookingId: string;
  userId: string;
  userName: string;
  userPhone: string;
  workerId: string | null;
  workerName: string | null;
  workerPhone: string | null;
  workerAvatarUrl?: string | null;
  workerRating?: number | null;
  serviceId: string;
  serviceName: string;
  bookingType?: 'INSTANT' | 'SCHEDULED';
  status:
  | 'PENDING'
  | 'REQUESTED'
  | 'ACCEPTED'
  | 'CONFIRMED'
  | 'ON_THE_WAY'
  | 'ARRIVED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'SEARCHING'
  | 'WORKER_NOT_FOUND';
  pinCode: string;
  scheduledAt: string;
  scheduledEndAt?: string | null;
  startedAt: string | null;
  completedAt: string | null;
  workerAssignedAt?: string | null;
  estimatedArrivalMinutes?: number | null;
  cancellationReason?: string | null;
  cancelledAt?: string | null;
  userLat: number;
  userLng: number;
  userLocation?: string;
  customerAddress?: string;
  servicePincode?: string;
  pincode?: string;
  addressId?: string;
  baseAmount: number;
  extraAmount: number;
  discountAmount: number;
  totalAmount: number;
  paymentStatus: string;
  paymentMethod: string;
  createdAt: string;
  serviceNameSnapshot?: string;
  pricingVersion?: number;
  pricingType?: PricingType;
  durationMinutes?: number;
  confirmedDurationMinutes?: number;
  extendedDurationMinutes?: number;
  workerBufferMinutes?: number;
  expectedCompletionAt?: string | null;
  allowAdditionalTime?: boolean;
  maxExtensionMinutes?: number;
  pendingExtension?: BookingExtension | null;
  extensions?: BookingExtension[];
  taxAmount?: number;
  workerPayout?: number;
  confirmedQuoteAmount?: number;
}

export const API_URL = BASE_URL;

// ─── HTTP Client & Errors ───────────────────────────────────────────────────
export class ApiError extends Error {
  public status: number;
  /** Stable machine-readable server error code (e.g. PRICING_VERSION_MISMATCH), when the server sent one. */
  public code?: string;
  public data?: any;
  public retryable?: boolean;
  public retryAfterSeconds?: number;

  constructor(messageOrStatus: string | number, statusOrMessage?: number | string) {
    if (typeof messageOrStatus === 'number') {
      super(typeof statusOrMessage === 'string' ? statusOrMessage : `Error ${messageOrStatus}`);
      this.status = messageOrStatus;
    } else {
      super(messageOrStatus);
      this.status = typeof statusOrMessage === 'number' ? statusOrMessage : 500;
    }
    this.name = 'ApiError';
  }
}

export const DEMO_USER_ID = '';
export const DEMO_JWT_TOKEN = '';

export async function fetchLiveBackendToken(): Promise<string> {
  throw new ApiError('This booking is not available on this phone.', 401);
}

function decodeBase64(input: string): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  const str = input.replace(/=+$/, '');
  let output = '';
  for (let bc = 0, bs = 0, idx = 0; idx < str.length; idx++) {
    const charIndex = chars.indexOf(str.charAt(idx));
    if (charIndex === -1) continue;
    bs = bc % 4 ? bs * 64 + charIndex : charIndex;
    if (bc++ % 4) {
      output += String.fromCharCode(255 & (bs >> ((-2 * bc) & 6)));
    }
  }
  return output;
}

export function isJwtTokenExpired(token: string | null | undefined): boolean {
  if (!token) return true;
  const parts = token.split('.');
  if (parts.length !== 3) return true;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const jsonStr = typeof atob === 'function' ? atob(base64) : decodeBase64(base64);
    const json = JSON.parse(jsonStr);
    if (json.exp && json.exp * 1000 < Date.now()) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Headers for an API call. Without customer sign-in, a call about one booking carries that booking's own credential.
 */
export async function getAuthHeaders(
  requiresAuth = true,
  bookingId?: string | null,
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (requiresAuth && !CUSTOMER_AUTH_ENABLED) {
    const access = bookingId ? await getGuestAccess(bookingId) : null;
    if (!access) {
      throw new ApiError(
        bookingId
          ? 'This booking is not available on this phone.'
          : 'This feature is not available without a customer account.',
        401,
      );
    }
    headers.Authorization = `Bearer ${access.token}`;
    return headers;
  }

  if (requiresAuth) {
    let [token, userId] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEYS.TOKEN),
      AsyncStorage.getItem(STORAGE_KEYS.USER_ID),
    ]);

    if (!token || token.split('.').length !== 3 || isJwtTokenExpired(token) || !userId) {
      throw new ApiError('Please sign in before accessing this booking.', 401);
    }

    headers.Authorization = `Bearer ${token}`;
    headers['X-User-Id'] = userId;
  }

  return headers;
}

/**
 * Creates a booking. Without customer sign-in the server answers with the booking and a credential for it, which is
 * stored before the booking is handed back so tracking works immediately.
 */
async function submitBooking(
  signedInPath: string,
  payload: Record<string, unknown>,
  idempotencyKey: string,
): Promise<Booking> {
  const options = { method: 'POST', body: JSON.stringify(payload), timeoutMs: 60000, idempotencyKey } as any;
  if (CUSTOMER_AUTH_ENABLED) {
    return request<Booking>(signedInPath, options);
  }
  const answer = await request<{ booking: Booking; accessToken: string; accessTokenExpiresAt: string }>(
    '/guest/bookings',
    options,
    false,
  );
  await saveGuestAccess({
    bookingId: answer.booking.bookingId,
    token: answer.accessToken,
    expiresAt: answer.accessTokenExpiresAt,
  });
  return answer.booking;
}

async function request<T>(
  endpoint: string,
  options: RequestInit & { silent?: boolean; timeoutMs?: number; idempotencyKey?: string } = {},
  requiresAuth = true,
): Promise<T> {
  const headers = await getAuthHeaders(requiresAuth, bookingIdFromPath(endpoint));
  const url = `${BASE_URL}${endpoint}`;
  const isSilent = Boolean((options as any)?.silent);
  const timeoutMs =
    (options as any)?.timeoutMs ||
    (endpoint.startsWith('/bookings') ? 60000 : 20000);

  if ((options as any)?.idempotencyKey) {
    headers['X-Idempotency-Key'] = (options as any).idempotencyKey;
  }

  try {
    const response = await fetchWithTimeout(
      url,
      {
        ...options,
        headers: {
          ...headers,
          ...(options.headers as Record<string, string>),
        },
      },
      timeoutMs,
    );

    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      let errorBody: any = null;
      try {
        errorBody = await response.json();
        if (errorBody?.fieldErrors && typeof errorBody.fieldErrors === 'object') {
          const details = Object.entries(errorBody.fieldErrors)
            .map(([field, msg]) => `${field}: ${msg}`)
            .join('; ');
          message = details ? `${errorBody.message || 'Validation failed'}: ${details}` : (errorBody.message || 'Validation failed');
        } else {
          message = errorBody?.message || errorBody?.error || message;
        }
      } catch {
        // ignore JSON parse errors
      }
      // Do not log 401/403 as console warnings — they are expected auth lifecycle states (e.g. guest or expired session)
      if (!isSilent && response.status !== 401 && response.status !== 403) {
        console.warn(`[API Error] ${endpoint} -> ${response.status}: ${message}`);
        if (response.status === 400) {
          console.warn(`[API Error Details] ${endpoint} -> ${message}`);
        }
      }
      const apiErr = new ApiError(response.status, message);
      if (errorBody && typeof errorBody === 'object') {
        apiErr.code = errorBody.code || errorBody.error;
        apiErr.data = errorBody;
      }
      throw apiErr;
    }

    // Handle 204 No Content
    if (response.status === 204) {
      return {} as T;
    }

    return response.json();
  } catch (err: any) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err instanceof RequestTimeout || err?.name === 'TimeoutError') {
      if (!isSilent) {
        console.warn(`[API Timeout] ${endpoint.split('?')[0]} after ${timeoutMs} ms`);
      }
      if (endpoint.startsWith('/bookings')) {
        throw new ApiError(
          408,
          'Booking request took longer than expected to dispatch. Please check "My Bookings" before placing another request.'
        );
      }
      throw new ApiError(408, `Request timed out for ${endpoint}`);
    }
    if (options.signal?.aborted || err?.name === 'AbortError') {
      throw err;
    }
    if (!isSilent) {
      console.warn(`[API Network Error] ${endpoint}:`, err?.message || err);
    }
    throw err;
  }
}

/**
 * Standard centralized API request method.
 * Supports token injection, query normalization, and unified error handling.
 */
export async function apiRequest<T>(
  path: string,
  token?: string,
  options: RequestInit = {}
): Promise<T> {
  let baseUrl = BASE_URL;
  if (!baseUrl) {
    throw new Error('EXPO_PUBLIC_API_URL is not configured');
  }

  baseUrl = baseUrl.replace(/\/+$/, '');
  let normalizedPath = path.startsWith('/') ? path : `/${path}`;

  if (baseUrl.endsWith('/api/v1') && normalizedPath.startsWith('/api/v1')) {
    normalizedPath = normalizedPath.substring(7);
  }

  const fullUrl = path.startsWith('http://') || path.startsWith('https://')
    ? path
    : `${baseUrl}${normalizedPath}`;

  if (token && (token.split('.').length !== 3 || isJwtTokenExpired(token))) {
    throw new ApiError('Your session is invalid or expired. Please sign in again.', 401);
  }
  const validToken = token || undefined;
  const authHeaders = validToken
    ? { Authorization: `Bearer ${validToken}` }
    : await getAuthHeaders(true, bookingIdFromPath(normalizedPath));

  const response = await fetch(fullUrl, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...authHeaders,
      ...options.headers,
    },
  });

  const text = await response.text();
  let data: unknown = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const message =
      typeof data === 'object' &&
        data !== null &&
        'message' in data &&
        typeof (data as any).message === 'string'
        ? (data as any).message
        : `Request failed (${response.status})`;

    throw new ApiError(message, response.status);
  }

  return data as T;
}

// ─── Auth APIs ────────────────────────────────────────────────────────────────
export const authApi = {
  createGuestSession: (): Promise<AuthResponse> =>
    request('/auth/guest-session', { method: 'POST' }, false),
  whatsappAvailable: (): Promise<{ available: boolean }> => request('/auth/whatsapp/status', {}, false),
  sendOtp: (phoneNumber: string, channel: OtpChannel = 'sms'): Promise<OtpSendResponse> =>
    request(channel === 'whatsapp' ? '/auth/whatsapp/send' : '/auth/otp/send', {
      method: 'POST',
      body: JSON.stringify(channel === 'whatsapp' ? { phoneNumber, consent: true } : { phoneNumber }),
    }, false),

  verifyOtp: async (phoneNumber: string, otpCode: string, channel: OtpChannel = 'sms', otpId?: string): Promise<AuthResponse> => {
    const raw: any = await request(channel === 'whatsapp' ? '/auth/whatsapp/verify' : '/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify(channel === 'whatsapp' ? { phoneNumber, otpCode, otpId } : { phoneNumber, otp: otpCode, otpCode }),
    }, false);

    const envelope = raw?.data ?? raw;
    const user = envelope?.user ?? envelope;
    return {
      token: envelope?.accessToken ?? envelope?.token ?? '',
      userId: user?.userId ?? envelope?.userId ?? '',
      fullName: user?.fullName ?? envelope?.fullName ?? '',
      phoneNumber: user?.phoneNumber ?? envelope?.phoneNumber ?? phoneNumber,
      email: user?.email ?? envelope?.email ?? null,
      role: user?.role ?? envelope?.role ?? 'CUSTOMER',
    };
  },

  firebaseLogin: async (idToken: string): Promise<AuthResponse> => {
    const raw: any = await request('/auth/firebase-login', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    }, false);

    const envelope = raw?.data ?? raw;
    const user = envelope?.user ?? envelope;
    return {
      token: envelope?.accessToken ?? envelope?.token ?? '',
      userId: user?.userId ?? envelope?.userId ?? '',
      fullName: user?.fullName ?? envelope?.fullName ?? '',
      phoneNumber: user?.phoneNumber ?? envelope?.phoneNumber ?? '',
      email: user?.email ?? envelope?.email ?? null,
      role: user?.role ?? envelope?.role ?? 'CUSTOMER',
    };
  },

  registerProfile: (data: {
    fullName: string;
    phoneNumber: string;
    email?: string;
    role?: string;
  }): Promise<AuthResponse> =>
    request('/users/register', {
      method: 'POST',
      body: JSON.stringify({ role: 'CUSTOMER', ...data }),
    }, false),
};

// ─── User APIs ────────────────────────────────────────────────────────────────
export const userApi = {
  getProfile: async (): Promise<UserProfile> => {
    try {
      return await request('/user/me', { silent: true } as any);
    } catch {
      return await request('/user/profile', { silent: true } as any);
    }
  },

  updateProfile: async (data: { fullName?: string; email?: string }): Promise<UserProfile> => {
    let raw: any;
    try {
      raw = await request('/auth/user/profile', {
        method: 'PUT',
        body: JSON.stringify(data),
      });
    } catch (err: any) {
      if (err?.status === 404) {
        raw = await request('/user/profile', {
          method: 'PUT',
          body: JSON.stringify(data),
        });
      } else {
        throw err;
      }
    }

    const envelope = raw?.data ?? raw;
    const user = envelope?.user ?? envelope;
    return {
      userId: user?.userId ?? user?.id ?? '',
      fullName: user?.fullName ?? user?.name ?? data.fullName ?? '',
      phoneNumber: user?.phoneNumber ?? user?.phone ?? '',
      email: user?.email ?? data.email ?? null,
      role: user?.role ?? 'CUSTOMER',
      createdAt: user?.createdAt ?? new Date().toISOString(),
    };
  },

  registerFcmToken: (fcmToken: string): Promise<{ message: string }> =>
    request('/user/fcm-token', {
      method: 'POST',
      body: JSON.stringify({ fcmToken }),
    }),

  getAddresses: async (): Promise<Address[]> => {
    try {
      return await request('/user/addresses', { silent: true } as any);
    } catch (err: any) {
      if (err?.status === 401 || err?.status === 403) {
        return [];
      }
      try {
        return await request('/users/me/addresses', { silent: true } as any);
      } catch {
        return [];
      }
    }
  },

  addAddress: async (data: Omit<Address, 'id' | 'userId'>): Promise<Address> => {
    const payload = {
      title: data.title,
      addressLine: data.addressLine,
      city: data.city,
      lat: data.lat,
      lng: data.lng,
      isDefault: Boolean(data.isDefault),
      ...(data.state ? { state: data.state } : {}),
      ...(data.pincode ? { pincode: data.pincode.replace(/\D/g, '') } : {}),
    };
    try {
      return await request('/user/addresses', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    } catch {
      return await request('/users/me/addresses', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }
  },

  deleteAddress: async (addressId: string): Promise<{ message: string }> => {
    try {
      return await request(`/user/addresses/${addressId}`, { method: 'DELETE' });
    } catch {
      return await request(`/users/me/addresses/${addressId}`, { method: 'DELETE' });
    }
  },

  updateAddress: async (
    addressId: string,
    data: {
      title: string;
      addressLine: string;
      city: string;
      lat: number;
      lng: number;
      isDefault?: boolean;
      state?: string;
      pincode?: string;
      userId?: string;
    }
  ): Promise<Address> => {
    const payload = {
      title: data.title,
      addressLine: data.addressLine,
      city: data.city,
      lat: data.lat,
      lng: data.lng,
      isDefault: Boolean(data.isDefault),
      ...(data.state ? { state: data.state } : {}),
      ...(data.pincode ? { pincode: data.pincode } : {}),
      ...(data.userId ? { userId: data.userId } : {}),
    };
    try {
      // Primary: PUT /api/v1/user/addresses/{addressId}
      return await request(`/user/addresses/${encodeURIComponent(addressId)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    } catch (err: any) {
      if (err?.status === 404) {
        // Fallback: PUT /api/v1/users/me/addresses/{addressId}
        return await request(`/users/me/addresses/${encodeURIComponent(addressId)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      }
      throw err;
    }
  },

  saveBookingAddress: async (data: BookingAddressRequest): Promise<Address> => {
    const payload = {
      label: data.label || 'Office',
      addressLine: data.addressLine,
      city: data.city,
      latitude: data.latitude,
      longitude: data.longitude,
      // Compatibility fields for backends expecting title/lat/lng
      title: data.label || 'Office',
      lat: data.latitude,
      lng: data.longitude,
      isDefault: false,
      ...(data.state ? { state: data.state } : {}),
      ...(data.pincode ? { pincode: data.pincode } : {}),
    };

    // 1. Try POST /api/users/me/addresses (root /api namespace)
    const rootApiBase = BASE_URL.replace(/\/v1\/?$/, '');
    const headers = await getAuthHeaders(true);

    try {
      const res = await fetchWithTimeout(`${rootApiBase}/users/me/addresses`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        return await res.json();
      }
    } catch { }

    // 2. Try POST /api/v1/users/me/addresses
    try {
      return await request('/users/me/addresses', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    } catch { }

    // 3. Fallback to POST /api/v1/user/addresses
    return await request('/user/addresses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

// ─── Catalog APIs ─────────────────────────────────────────────────────────────
const publicRead = sharePendingReads<unknown>(path => request(path, {}, false));
const checkPin = sharePendingReads<ServiceabilityCheckResponse>(async pin => {
  const data = await request<ServiceabilityCheckResponse>(
    `/serviceability/check?pincode=${encodeURIComponent(pin)}`, {}, false,
  );
  if (typeof data?.serviceable !== 'boolean' || (data.pincode && String(data.pincode) !== pin)) {
    throw new Error('Invalid service availability response');
  }
  return data;
});

export const catalogApi = {
  getBanners: (): Promise<Banner[]> => publicRead('/banners') as Promise<Banner[]>,

  getCoupons: (): Promise<Coupon[]> => publicRead('/coupons') as Promise<Coupon[]>,

  getExploreServices: async (categoryId?: string): Promise<ExploreServiceItem[]> => {
    const endpoint = categoryId
      ? `/explore-services?categoryId=${encodeURIComponent(categoryId)}`
      : '/explore-services';
    const res = await request(endpoint, {}, false);
    return Array.isArray(res) ? res.filter(visibleListing) : [];
  },

  getCategories: async (pincode?: string): Promise<BookableService[]> => {
    const cleanPin = (pincode || '').replace(/\D/g, '');
    const suffix = cleanPin.length === 6 ? `?pincode=${encodeURIComponent(cleanPin)}` : '';
    const res = await publicRead(`/services${suffix}`);
    return Array.isArray(res) ? res.filter(visibleListing).map(cleanReviews) : [];
  },

  getSubServices: (serviceId: string): Promise<SubService[]> =>
    request(`/services/${serviceId}/sub-services`, {}, false),
};

export interface ResolvedServiceResponse {
  serviceId: string;
  name: string;
  slug: string;
  defaultSubServiceId: string;
  basePrice: number;
  estimatedMinutes: number;
  pricingType: PricingType;
  bookingTypes: string[];
  isActive: boolean;
  imageUrl?: string;
}

export interface ServiceQuoteRequest {
  quantity?: number;
  durationId?: string;
  requestedDurationMinutes?: number;
  packageId?: string;
  subServiceId?: string;
  addons?: { addonId: string; quantity?: number }[];
  couponCode?: string;
  pincode?: string;
}

export interface ServiceQuoteResponse {
  serviceId: string;
  serviceName?: string;
  defaultSubServiceId: string;
  pricingVersion?: number;
  pricingType?: PricingType;
  quantity: number;
  unitPrice: number;
  mrp?: number | null;
  baseSubtotal: number;
  additionalDurationMinutes?: number;
  additionalDurationCharge?: number;
  addonTotal: number;
  discountAmount: number;
  platformFee: number;
  gstPercentage?: number;
  taxAmount: number;
  workerPayout?: number;
  platformCommission?: number;
  totalPayable: number;
  estimatedMinutes: number;
  requireConfirmedQuote?: boolean;
  quoteConfirmed?: boolean;
  confirmedQuoteAmount?: number | null;
  priceChanged?: boolean;
  quotedAt?: string;
  couponApplied?: boolean;
  couponCode?: string | null;
  couponMessage?: string | null;
}

// ─── Services-Only Catalog API ────────────────────────────────────────────────
function requireListed<T extends BookableService | DynamicServiceDetail>(row: T): T {
  if (!visibleListing(row)) throw new ApiError(404, 'Service unavailable');
  return cleanReviews(row);
}

export const servicesApi = {
  getServices: async (pincode?: string): Promise<BookableService[]> => {
    const cleanPin = (pincode || '').replace(/\D/g, '');
    const suffix = cleanPin.length === 6 ? `?pincode=${encodeURIComponent(cleanPin)}` : '';
    const res = await publicRead(`/services${suffix}`);
    if (!Array.isArray(res) || res.some(row => !row || typeof row.serviceId !== 'string' ||
        !row.serviceId.trim() || typeof row.name !== 'string' || !row.name.trim())) {
      throw new Error('Invalid service catalog response');
    }
    return res.filter(visibleListing).map(cleanReviews);
  },

  getFeaturedServices: async (): Promise<BookableService[]> => {
    const res = await publicRead('/services/featured');
    return Array.isArray(res) ? res.filter(visibleListing).map(cleanReviews) : [];
  },

  getServiceBySlug: (slug: string): Promise<BookableService> =>
    request<BookableService>(`/services/by-slug/${encodeURIComponent(slug)}`, {}, false).then(requireListed),

  getServiceDetail: (serviceId: string): Promise<DynamicServiceDetail> =>
    request<DynamicServiceDetail>(`/services/${encodeURIComponent(serviceId)}`, {}, false).then(requireListed),

  resolveService: (serviceId: string): Promise<ResolvedServiceResponse> =>
    request(`/services/${encodeURIComponent(serviceId)}/resolve`, {}, false),

  quoteService: (serviceId: string, payload?: ServiceQuoteRequest): Promise<ServiceQuoteResponse> =>
    request<ServiceQuoteResponse>(
      `/services/${encodeURIComponent(serviceId)}/quote`,
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      },
      false
    ),
};

// ─── Booking APIs ─────────────────────────────────────────────────────────────
export const bookingApi = {
  getTimeSlots: (date?: string): Promise<TimeSlot[]> => {
    const query = date ? `?date=${date}` : '';
    return request(`/bookings/time-slots${query}`, {}, false);
  },

  getAvailableDates: async (serviceId?: string, subServiceId?: string, days = 14): Promise<AvailableDate[]> => {
    const params = new URLSearchParams();
    if (serviceId) params.append('serviceId', serviceId);
    if (subServiceId) params.append('subServiceId', subServiceId);
    params.append('days', String(days));
    try {
      return await request(`/bookings/available-dates?${params.toString()}`, { silent: true } as any, false);
    } catch {
      // Fallback: Generate upcoming `days` calendar dates dynamically
      return Array.from({ length: days }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() + i);
        return {
          date: d.toISOString().split('T')[0],
          dayName: i === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' }),
          monthName: d.toLocaleDateString('en-US', { month: 'short' }),
          dayOfMonth: d.getDate(),
          available: true,
          availableSlotsCount: 9,
        };
      });
    }
  },

  getAvailableSlots: async (
    date: string,
    serviceId?: string,
    subServiceId?: string,
    pincode?: string,
    durationMinutes?: number
  ): Promise<AvailableSlot[]> => {
    const params = new URLSearchParams({ date });
    if (serviceId) params.append('serviceId', serviceId);
    if (subServiceId) params.append('subServiceId', subServiceId);
    if (pincode) params.append('pincode', pincode);
    if (durationMinutes && durationMinutes > 0) params.append('durationMinutes', String(durationMinutes));
    return await request(`/bookings/available-slots?${params.toString()}`, { silent: true } as any, false);
  },

  getNearbyWorkers: async (
    lat: number,
    lng: number,
    serviceId?: string,
    subServiceId?: string,
    radius?: number
  ): Promise<NearbyWorker[]> => {
    const params = new URLSearchParams({ lat: String(lat), lng: String(lng) });
    if (serviceId) params.append('serviceId', serviceId);
    if (subServiceId) params.append('subServiceId', subServiceId);
    if (radius) params.append('radius', String(radius));
    try {
      return await request(`/bookings/nearby-workers?${params.toString()}`, { silent: true } as any);
    } catch {
      return [];
    }
  },

  createInstantBooking: (data: BookingRequest): Promise<Booking> => {
    return bookingApi.createBooking({
      ...data,
      bookingType: 'INSTANT',
      scheduledAt: data.scheduledAt || new Date().toISOString(),
    });
  },

  createScheduledBooking: (
    data: BookingRequest & { scheduledDate: string; timeSlot: string }
  ): Promise<Booking> => {
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const cleanedPin = (data.pincode || '').replace(/\D/g, '');
    if (cleanedPin.length !== 6) {
      throw new ApiError(400, 'Location Not Serviceable: A valid 6-digit PIN code is required to place a booking.');
    }
    const paymentMethod = data.paymentMethod === 'WALLET' ? 'UPI' : (data.paymentMethod || 'COD');
    const userLat = Number(data.userLat);
    const userLng = Number(data.userLng);
    if (!Number.isFinite(userLat) || !Number.isFinite(userLng)) {
      throw new ApiError(400, 'Please select a valid service address with GPS coordinates before booking.');
    }

    const serviceId = (data.serviceId || '').trim();
    if (!UUID_REGEX.test(serviceId)) {
      throw new ApiError(400, 'Selected service category is invalid. Please reselect from the home screen.');
    }

    const subServices = Array.isArray(data.subServices)
      ? data.subServices
          .filter((s) => s && s.subServiceId && UUID_REGEX.test(s.subServiceId))
          .map((s) => ({
            subServiceId: s.subServiceId,
            quantity: Math.max(1, Number(s.quantity) || 1),
          }))
      : [];

    const idempotencyKey = data.idempotencyKey || generateUUID();
    const scheduledPayload: any = {
      serviceId,
      quantity: Math.max(1, Number(data.quantity) || subServices[0]?.quantity || 1),
      userLat,
      userLng,
      paymentMethod,
      pincode: cleanedPin,
      scheduledDate: data.scheduledDate,
      timeSlot: data.timeSlot,
    };
    if (subServices.length > 0) {
      scheduledPayload.subServices = subServices;
    }
    if (data.durationId && UUID_REGEX.test(data.durationId)) {
      scheduledPayload.durationId = data.durationId;
    }
    if (data.packageId && UUID_REGEX.test(data.packageId)) {
      scheduledPayload.packageId = data.packageId;
    }

    if (data.addressId && UUID_REGEX.test(data.addressId)) {
      scheduledPayload.addressId = data.addressId;
    }
    if (data.couponCode && data.couponCode.trim()) {
      scheduledPayload.couponCode = data.couponCode.trim().toUpperCase();
    }
    if (Array.isArray(data.addons) && data.addons.length > 0) {
      const validAddons = data.addons
        .filter((a) => a && a.addonId && UUID_REGEX.test(a.addonId))
        .map((a) => ({
          addonId: a.addonId,
          quantity: Math.max(1, Number(a.quantity) || 1),
        }));
      if (validAddons.length > 0) {
        scheduledPayload.addons = validAddons;
      }
    }
    if (data.holdId) scheduledPayload.holdId = data.holdId;
    if (data.lockToken) scheduledPayload.lockToken = data.lockToken;
    if (data.requestedDurationMinutes && Number(data.requestedDurationMinutes) > 0) {
      scheduledPayload.requestedDurationMinutes = Number(data.requestedDurationMinutes);
    }
    if (data.expectedPricingVersion && Number(data.expectedPricingVersion) > 0) {
      scheduledPayload.expectedPricingVersion = Number(data.expectedPricingVersion);
    }
    if (typeof data.quoteConfirmed === 'boolean') {
      scheduledPayload.quoteConfirmed = data.quoteConfirmed;
    }
    if (data.confirmedQuoteAmount !== undefined && data.confirmedQuoteAmount !== null) {
      scheduledPayload.confirmedQuoteAmount = Number(data.confirmedQuoteAmount);
    }
    if (data.confirmedQuoteReference) {
      scheduledPayload.confirmedQuoteReference = data.confirmedQuoteReference;
    }

    if (data.isForFriend) {
      scheduledPayload.isForFriend = true;
      if (data.recipientName && data.recipientName.trim()) {
        scheduledPayload.recipientName = data.recipientName.trim().slice(0, 100);
      }
      if (data.recipientPhone) {
        const cleanedPhone = data.recipientPhone.replace(/[\s-]/g, '');
        if (/^(?:\+91|0)?[6-9]\d{9}$/.test(cleanedPhone)) {
          scheduledPayload.recipientPhone = cleanedPhone;
        }
      }
      if (data.recipientAddress && data.recipientAddress.trim()) {
        scheduledPayload.recipientAddress = data.recipientAddress.trim();
      }
    } else {
      scheduledPayload.isForFriend = false;
      if (data.recipientName) scheduledPayload.recipientName = data.recipientName.trim().slice(0, 100);
      if (data.recipientPhone) scheduledPayload.recipientPhone = data.recipientPhone;
      if (data.recipientAddress) scheduledPayload.recipientAddress = data.recipientAddress;
    }

    return submitBooking('/bookings/scheduled', { ...scheduledPayload, bookingType: 'SCHEDULED' }, idempotencyKey);
  },

  getBookingStatus: async (bookingId: string): Promise<any> => {
    try {
      return await request(`/bookings/${bookingId}/status`, { silent: true } as any);
    } catch {
      return await request(`/bookings/${bookingId}`);
    }
  },

  getCapacitySlots: async (
    serviceId: string,
    pincode: string,
    date?: string,
    durationMinutes?: number
  ): Promise<SlotWindow[]> => {
    const cleanPin = (pincode || '').replace(/\D/g, '');
    const params = new URLSearchParams({ serviceId, pincode: cleanPin });
    if (date) params.append('date', date);
    if (durationMinutes && durationMinutes > 0) params.append('durationMinutes', String(durationMinutes));
    return await request(`/slots?${params.toString()}`, {}, false);
  },

  holdSlot: async (
    serviceId: string,
    date: string,
    slotTime: string,
    pincode: string,
    userId?: string,
    durationMinutes?: number
  ): Promise<HoldResponse> => {
    const cleanPin = (pincode || '').replace(/\D/g, '');
    return await request('/slot-holds', {
      method: 'POST',
      body: JSON.stringify({
        serviceId,
        date,
        slotTime,
        pincode: cleanPin,
        userId,
        durationMinutes: durationMinutes && durationMinutes > 0 ? durationMinutes : undefined,
      }),
    }, false);
  },

  releaseHold: async (holdId: string, lockToken: string): Promise<void> => {
    return await request(`/slot-holds/${holdId}?lockToken=${encodeURIComponent(lockToken)}`, {
      method: 'DELETE',
    }, false);
  },

  rateBooking: async (
    bookingId: string,
    rating: number,
    comment?: string,
    tags?: string[]
  ): Promise<any> => {
    return await request(`/bookings/${bookingId}/rating`, {
      method: 'POST',
      body: JSON.stringify({ rating, comment, tags }),
    });
  },

  validateCoupon: async (code: string, cartTotal: number): Promise<CouponValidationResponse> => {
    const raw: any = await request('/coupons/validate', {
      method: 'POST',
      body: JSON.stringify({
        code,
        couponCode: code,
        cartTotal,
        orderAmount: cartTotal,
        orderValue: cartTotal,
      }),
    });
    const discount = Number(raw.calculatedDiscount ?? raw.discountAmount ?? raw.discountVal ?? 0);
    const valid = Boolean(raw.isValid ?? raw.valid ?? true);
    return {
      couponId: raw.couponId || '',
      code: raw.code || code,
      discountAmount: discount,
      finalAmount: Number(raw.finalAmount ?? Math.max(0, cartTotal - discount)),
      valid,
      message: raw.message || 'Coupon applied successfully',
    };
  },

  checkServiceability: async (pincode: string): Promise<ServiceabilityCheckResponse> => {
    const cleaned = (pincode || '').replace(/\D/g, '');
    if (cleaned.length !== 6) {
      return {
        serviceable: false,
        pincode: cleaned,
        city: null,
        state: null,
        message: 'Location Not Serviceable: Please enter a valid 6-digit Indian PIN code.',
      };
    }
    return checkPin(cleaned);
  },

  createBooking: (data: BookingRequest): Promise<Booking> => {
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const cleanedPin = (data.pincode || '').replace(/\D/g, '');
    if (cleanedPin.length !== 6) {
      throw new ApiError(400, 'Location Not Serviceable: A valid 6-digit PIN code is required to place a booking.');
    }
    const paymentMethod = data.paymentMethod === 'WALLET' ? 'UPI' : (data.paymentMethod || 'COD');
    const scheduledAt = data.scheduledAt || new Date().toISOString();
    const userLat = Number(data.userLat);
    const userLng = Number(data.userLng);
    if (!Number.isFinite(userLat) || !Number.isFinite(userLng)) {
      throw new ApiError(400, 'Please select a valid service address with GPS coordinates before booking.');
    }

    const serviceId = (data.serviceId || '').trim();
    if (!UUID_REGEX.test(serviceId)) {
      throw new ApiError(400, 'Selected service category is invalid. Please reselect from the home screen.');
    }

    // Optional explicit subServices; backend deterministically resolves defaultSubServiceId for Services-Only bookings
    const subServices = Array.isArray(data.subServices)
      ? data.subServices
          .filter((s) => s && s.subServiceId && UUID_REGEX.test(s.subServiceId))
          .map((s) => ({
            subServiceId: s.subServiceId,
            quantity: Math.max(1, Number(s.quantity) || 1),
          }))
      : [];

    const idempotencyKey = data.idempotencyKey || generateUUID();

    const cleanedPayload: any = {
      serviceId,
      quantity: Math.max(1, Number(data.quantity) || subServices[0]?.quantity || 1),
      userLat,
      userLng,
      paymentMethod,
      scheduledAt,
      pincode: cleanedPin,
      bookingType: data.bookingType || 'INSTANT',
    };
    if (subServices.length > 0) {
      cleanedPayload.subServices = subServices;
    }
    if (data.durationId && UUID_REGEX.test(data.durationId)) {
      cleanedPayload.durationId = data.durationId;
    }
    if (data.packageId && UUID_REGEX.test(data.packageId)) {
      cleanedPayload.packageId = data.packageId;
    }

    if (data.addressId && UUID_REGEX.test(data.addressId)) {
      cleanedPayload.addressId = data.addressId;
    }

    if (data.couponCode && data.couponCode.trim()) {
      cleanedPayload.couponCode = data.couponCode.trim().toUpperCase();
    }

    if (Array.isArray(data.addons) && data.addons.length > 0) {
      const validAddons = data.addons
        .filter((a) => a && a.addonId && UUID_REGEX.test(a.addonId))
        .map((a) => ({
          addonId: a.addonId,
          quantity: Math.max(1, Number(a.quantity) || 1),
        }));
      if (validAddons.length > 0) {
        cleanedPayload.addons = validAddons;
      }
    }

    if (data.holdId) cleanedPayload.holdId = data.holdId;
    if (data.lockToken) cleanedPayload.lockToken = data.lockToken;
    if (data.timeSlot) cleanedPayload.timeSlot = data.timeSlot;
    if (data.scheduledDate) cleanedPayload.scheduledDate = data.scheduledDate;
    if (data.requestedDurationMinutes && Number(data.requestedDurationMinutes) > 0) {
      cleanedPayload.requestedDurationMinutes = Number(data.requestedDurationMinutes);
    }
    if (data.expectedPricingVersion && Number(data.expectedPricingVersion) > 0) {
      cleanedPayload.expectedPricingVersion = Number(data.expectedPricingVersion);
    }
    if (typeof data.quoteConfirmed === 'boolean') {
      cleanedPayload.quoteConfirmed = data.quoteConfirmed;
    }
    if (data.confirmedQuoteAmount !== undefined && data.confirmedQuoteAmount !== null) {
      cleanedPayload.confirmedQuoteAmount = Number(data.confirmedQuoteAmount);
    }
    if (data.confirmedQuoteReference) {
      cleanedPayload.confirmedQuoteReference = data.confirmedQuoteReference;
    }

    if (data.isForFriend) {
      cleanedPayload.isForFriend = true;
      if (data.recipientName && data.recipientName.trim()) {
        cleanedPayload.recipientName = data.recipientName.trim().slice(0, 100);
      }
      if (data.recipientPhone) {
        const cleanedPhone = data.recipientPhone.replace(/[\s-]/g, '');
        if (/^(?:\+91|0)?[6-9]\d{9}$/.test(cleanedPhone)) {
          cleanedPayload.recipientPhone = cleanedPhone;
        }
      }
      if (data.recipientAddress && data.recipientAddress.trim()) {
        cleanedPayload.recipientAddress = data.recipientAddress.trim();
      }
    } else {
      cleanedPayload.isForFriend = false;
      if (data.recipientName) cleanedPayload.recipientName = data.recipientName.trim().slice(0, 100);
      if (data.recipientPhone) cleanedPayload.recipientPhone = data.recipientPhone;
      if (data.recipientAddress) cleanedPayload.recipientAddress = data.recipientAddress;
    }

    return submitBooking('/bookings', cleanedPayload, idempotencyKey);
  },

  getMyBookings: async (): Promise<Booking[]> => {
    if (!CUSTOMER_AUTH_ENABLED) {
      // The bookings made on this phone, each read with its own credential.
      const results = await Promise.allSettled(
        (await listGuestAccess()).map((a) => bookingApi.getBookingById(a.bookingId)),
      );
      const bookings = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
      const failure = results.find((r) => r.status === 'rejected');
      // Do not present an outage as "you have no bookings".
      if (bookings.length === 0 && failure && failure.status === 'rejected') {
        const status = (failure.reason as ApiError)?.status;
        if (status !== 401 && status !== 403 && status !== 404) throw failure.reason;
      }
      return bookings;
    }
    try {
      return await request('/bookings/my-bookings', { silent: true } as any);
    } catch (err: any) {
      if (err?.status === 401 || err?.status === 403) {
        return [];
      }
      throw err;
    }
  },

  getBookingById: (bookingId: string): Promise<Booking> =>
    request(`/bookings/${bookingId}`),

  getServicePin: async (
    bookingId: string
  ): Promise<{ bookingId: string; pinCode: string; status: string; message: string }> => {
    return await request(`/bookings/${encodeURIComponent(bookingId)}/service-pin`);
  },

  cancelBooking: async (bookingId: string, reason = 'Customer requested'): Promise<{ message: string }> => {
    try {
      return await request(`/bookings/${encodeURIComponent(bookingId)}/cancel?reason=${encodeURIComponent(reason)}`, {
        method: 'POST',
      });
    } catch (err: any) {
      if (err?.status === 400 || err?.status === 405) {
        return await request(`/bookings/${encodeURIComponent(bookingId)}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        });
      }
      throw err;
    }
  },

  retryMatching: async (
    bookingId: string,
    userLat?: number,
    userLng?: number,
  ): Promise<DispatchTriggerResponse> => {
    try {
      return await request<DispatchTriggerResponse>(
        `/bookings/${bookingId}/retry-matching`,
        {
          method: 'POST',
          body: JSON.stringify(
            userLat != null && userLng != null
              ? { bookingId, userLat, userLng }
              : { bookingId },
          ),
        }
      );
    } catch {
      // Fallback to retry-dispatch endpoint on main backend
      return await request<DispatchTriggerResponse>(
        `/bookings/${bookingId}/retry-dispatch`,
        {
          method: 'POST',
        }
      );
    }
  },

  validateBeforeBooking: async (
    payload: BookingValidationRequest
  ): Promise<BookingValidationResponse> => {
    return await request<BookingValidationResponse>(
      '/bookings/validate',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      false
    );
  },

  getBookingExtensions: async (bookingId: string): Promise<BookingExtension[]> => {
    const res = await request<BookingExtension[]>(
      `/bookings/${encodeURIComponent(bookingId)}/extensions`,
      { silent: true } as any
    );
    return Array.isArray(res) ? res : [];
  },

  approveBookingExtension: async (
    bookingId: string,
    extensionId: string
  ): Promise<BookingExtension> => {
    return await request<BookingExtension>(
      `/bookings/${encodeURIComponent(bookingId)}/extensions/${encodeURIComponent(extensionId)}/approve`,
      { method: 'POST' }
    );
  },

  rejectBookingExtension: async (
    bookingId: string,
    extensionId: string,
    reason?: string
  ): Promise<BookingExtension> => {
    return await request<BookingExtension>(
      `/bookings/${encodeURIComponent(bookingId)}/extensions/${encodeURIComponent(extensionId)}/reject`,
      {
        method: 'POST',
        body: JSON.stringify(reason ? { reason } : {}),
      }
    );
  },
};

// ─── Dispatch Microservice ────────────────────────────────────────────────────
export const DISPATCH_BASE_URL = gateway.dispatch;

export interface DispatchTriggerResponse {
  bookingId: string;
  status: 'CANDIDATES_ALERTED' | 'WORKER_NOT_FOUND';
  message: string;
  assignedWorkerId?: string | null;
  pinCode?: string | null;
}

// ─── Live Tracking Service ────────────────────────────────────────────────────

/** Response of GET /api/v1/tracking/{bookingId} (core). */
export interface TrackingSnapshot {
  bookingId: string;
  bookingStatus: string | null;
  phase: string;
  live: boolean;
  liveWindowSeconds: number;
  lastUpdateAt: string | null;
  lastUpdateAgeSeconds: number | null;
  deviceGpsState: 'OK' | 'PERMISSION_DENIED' | 'GPS_DISABLED' | 'UNKNOWN';
  workerLocation: {
    lat: number;
    lng: number;
    heading: number | null;
    speedMps: number | null;
    accuracyM: number | null;
    recordedAtEpochMs: number;
    receivedAtEpochMs: number;
  } | null;
  destination: { lat: number; lng: number } | null;
  straightLineDistanceMeters: number | null;
  worker: {
    name: string | null;
    avatarUrl: string | null;
    /** null when the partner has no reviews yet (never a default rating) */
    rating: number | null;
    ratingCount: number;
    serviceCategory: string | null;
    phone?: string | null;
  } | null;
  pinAvailable?: boolean;
  pinLockedUntil?: string | null;
  serverTime: string;
}
export const TRACKING_BASE_URL = gateway.tracking;
export const TRACKING_WS_URL = gateway.socket;

export interface TrackingLocationResponse {
  bookingId?: string;
  found?: boolean;
  assignmentWorkerId?: string;
  assignmentVersion?: string;
  latitude?: number;
  longitude?: number;
  heading?: number;
  lat?: number;
  lng?: number;
  rawLat?: number;
  rawLng?: number;
  bearing?: number;
  speed?: number;
  accuracy?: number;
  sequenceNumber?: number;
  clientSequence?: number;
  serverTimestamp?: number | string;
  responseServerTimeMs?: number;
  ageSeconds?: number;
  fresh?: boolean;
  stale?: boolean;
  deviceGpsState?: string;
  recommendedPollIntervalMs?: number;
  recommendedAnimationMs?: number;
  status?: string;
  trackingActive?: boolean;
  updatedAt?: string;
  timestamp?: string | number;
  message?: string;
}

export interface TrackingDistanceResponse {
  bookingId?: string;
  found?: boolean;
  distanceMeters?: number;
  durationSeconds?: number;
  distanceKm?: number;
  etaMinutes?: number;
  distanceText?: string;
  etaText?: string;
  workerLocation?: {
    lat?: number;
    lng?: number;
  };
  message?: string;
}

export interface TrackingRouteResponse {
  found?: boolean;
  provider?: string;
  polyline?: string;
  leafletCoordinates?: [latitude: number, longitude: number][];
  coordinates?: [longitude: number, latitude: number][] | [latitude: number, longitude: number][];
  distanceMeters?: number;
  durationSeconds?: number;
  distanceKm?: number;
  durationMin?: number;
  distanceText?: string;
  durationText?: string;
  message?: string;
  bookingId?: string;
  workerId?: string;
  timestamp?: number;
}

export type BookingRouteReason = 'INITIAL' | 'PERIODIC' | 'OFF_ROUTE';

/**
 * Contract of GET /tracking/{bookingId}/route. The destination is the booking's PERSISTED service address and
 * the origin is the assigned worker's latest GPS fix - the client sends neither. `polyline` is a Google
 * encoded polyline (precision 1e5, latitude then longitude). Distance and duration are provider data.
 */
export interface BookingRouteResponse {
  bookingId: string;
  status: string;
  found: boolean;
  provider: string;
  polyline: string;
  polylineEncoding: string;
  distanceMeters: number;
  durationSeconds: number;
  staticDurationSeconds?: number;
  origin: { lat: number; lng: number; recordedAtEpochMs?: number };
  destination: { lat: number; lng: number };
  calculatedAt: string;
  calculatedAtEpochMs: number;
  cached: boolean;
  refreshAfterSeconds: number;
  stale?: boolean;
  etaAvailable?: boolean;
  etaStale?: boolean;
  staleNotice?: string | null;
}

export interface TrackingLocationUpdateRequest {
  bookingId: string;
  lat: number;
  lng: number;
  bearing: number;
  speed: number | null;
  accuracy: number;
  timestamp: number;
}

export const trackingApi = {
  /**
   * Fetches the latest live position for a given bookingId
   * GET http://3.107.161.126:8082/api/v1/tracking/latest/{bookingId}
   */
  getLatestLocation: async (
    bookingId: string,
    signal?: AbortSignal,
  ): Promise<TrackingLocationResponse> => {
    const headers = await getAuthHeaders(true, bookingId);
    const res = await fetchWithTimeout(
      `${TRACKING_BASE_URL}/tracking/latest/${encodeURIComponent(bookingId)}`,
      { headers, signal },
      process.env.EXPO_PUBLIC_TRACKING_RELIABILITY_ENABLED === 'true' ? 4500 : undefined,
    );
    if (!res.ok) {
      const apiErr = new ApiError(res.status, `Unable to load tracking location (HTTP ${res.status})`);
      const raHeader = res.headers?.get?.('retry-after');
      if (raHeader) {
        const raSec = Number(raHeader);
        if (Number.isFinite(raSec) && raSec > 0) {
          apiErr.retryAfterSeconds = raSec;
        }
      }
      throw apiErr;
    }
    const data = await res.json();
    const dateHdr = res.headers?.get?.('date');
    const responseServerTimeMs = dateHdr ? Date.parse(dateHdr) : NaN;
    if (Number.isFinite(responseServerTimeMs) && data && typeof data === 'object' && !Array.isArray(data)) {
      return { ...(data as TrackingLocationResponse), responseServerTimeMs };
    }
    return data;
  },

  /**
   * Fetches distance & estimated time of arrival based on customer coordinates
   * GET /api/v1/tracking/distance?bookingId={id}&customerLat={lat}&customerLng={lng}
   */
  getDistanceAndEta: async (
    bookingId: string,
    customerLat: number,
    customerLng: number,
    signal?: AbortSignal,
  ): Promise<TrackingDistanceResponse> => {
    const headers = await getAuthHeaders(true, bookingId);
    const params = new URLSearchParams({
      bookingId,
      customerLat: String(customerLat),
      customerLng: String(customerLng),
    });
    const res = await fetchWithTimeout(`${TRACKING_BASE_URL}/tracking/distance?${params}`, {
      headers,
      signal,
    });
    if (!res.ok) {
      throw new ApiError(res.status, `Unable to load tracking distance (HTTP ${res.status})`);
    }
    return res.json();
  },

  getRoute: async (
    startLat: number,
    startLng: number,
    destLat: number,
    destLng: number,
    signal?: AbortSignal,
  ): Promise<TrackingRouteResponse | null> => {
    const params = new URLSearchParams({
      startLat: String(startLat),
      startLng: String(startLng),
      destLat: String(destLat),
      destLng: String(destLng),
    });
    const headers = await getAuthHeaders();
    const res = await fetchWithTimeout(`${TRACKING_BASE_URL}/tracking/route?${params}`, {
      headers,
      signal,
    });
    if (!res.ok) {
      throw new ApiError(res.status, `Unable to calculate road route (HTTP ${res.status})`);
    }
    const data: TrackingRouteResponse = await res.json();
    return data.found === false ? null : data;
  },

  /**
   * Authoritative tracking view (core): GET /api/v1/tracking/{bookingId}
   * phase = BOOKING_CONFIRMED | PARTNER_ASSIGNED | PARTNER_EN_ROUTE | PARTNER_NEARBY | ARRIVED | SERVICE_STARTED |
   *         SERVICE_COMPLETED | CANCELLED | LOCATION_UNAVAILABLE | GPS_PERMISSION_DENIED | TRACKING_INTERRUPTED.
   * `live` is true only while the server has a fix newer than its live window. Returns null on any failure (the
   * caller keeps its own state; nothing is invented).
   */
  getTrackingSnapshot: async (bookingId: string, signal?: AbortSignal): Promise<TrackingSnapshot | null> => {
    try {
      const headers = await getAuthHeaders(true, bookingId);
      const res = await fetchWithTimeout(
        // Core-owned endpoint via the non-v1 alias: today's production nginx sends /api/v1/tracking/{id} to the
        // tracking service (404) but /api/... to the core; the updated nginx config routes both to the core.
        `${TRACKING_BASE_URL.replace(/\/api\/v1\/?$/, '/api')}/tracking/${encodeURIComponent(bookingId)}`,
        { headers, signal },
        8000,
      );
      if (!res.ok) return null;
      const data = (await res.json()) as TrackingSnapshot;
      return data && typeof data.phase === 'string' ? data : null;
    } catch {
      return null;
    }
  },

  /**
   * Road route from the assigned worker's latest GPS to the booking's persisted service address.
   * GET /api/v1/tracking/{bookingId}/route?reason=INITIAL|PERIODIC|OFF_ROUTE
   *
   * Sends NO coordinates: the server derives both ends from the booking and the worker's last fix, and only
   * answers the booking's customer / assigned worker. Failures throw an ApiError carrying the server's stable
   * `code`, `retryable` and `retryAfterSeconds` so callers can react precisely (never invent a fallback).
   */
  getBookingRoute: async (
    bookingId: string,
    reason: BookingRouteReason,
    signal?: AbortSignal,
  ): Promise<BookingRouteResponse> => {
    const headers = await getAuthHeaders(true, bookingId);
    const res = await fetchWithTimeout(
      `${TRACKING_BASE_URL}/tracking/${encodeURIComponent(bookingId)}/route?reason=${reason}${process.env.EXPO_PUBLIC_TRACKING_RELIABILITY_ENABLED === 'true' ? '&allowStale=true' : ''}`,
      { headers, signal },
      12000,
    );
    if (!res.ok) {
      let body: any = null;
      try {
        body = await res.json();
      } catch {
        // non-JSON error bodies (e.g. a proxy 502 page) carry no code
      }
      const err = new ApiError(
        res.status,
        typeof body?.message === 'string' ? body.message : `Unable to calculate route (HTTP ${res.status})`,
      );
      if (typeof body?.code === 'string') err.code = body.code;
      if (typeof body?.retryable === 'boolean') err.retryable = body.retryable;
      const headerRetry = Number(res.headers.get('Retry-After'));
      const retryAfter =
        typeof body?.retryAfterSeconds === 'number'
          ? body.retryAfterSeconds
          : Number.isFinite(headerRetry) && headerRetry > 0
            ? headerRetry
            : undefined;
      if (retryAfter !== undefined) err.retryAfterSeconds = retryAfter;
      throw err;
    }
    return (await res.json()) as BookingRouteResponse;
  },

  updateLocation: async (
    location: TrackingLocationUpdateRequest,
    signal?: AbortSignal,
  ): Promise<void> => {
    const headers = await getAuthHeaders();
    if (!headers.Authorization) {
      throw new ApiError(401, 'Sign in with an authorized service-person account to publish GPS.');
    }
    const res = await fetchWithTimeout(`${TRACKING_BASE_URL}/tracking/update-location`, {
      method: 'POST',
      headers,
      body: JSON.stringify(location),
      signal,
    });
    if (!res.ok) {
      throw new ApiError(res.status, `Unable to publish location (HTTP ${res.status})`);
    }
  },

  /**
   * Real-time STOMP coordinate stream publisher
   * Destination: /app/tracking/update
   * Payload: { bookingId, lat, lng }
   */
  publishStompCoordinate: (
    stompClient: any,
    bookingId: string,
    lat: number,
    lng: number,
  ): boolean => {
    if (!stompClient || !stompClient.connected) {
      return false;
    }
    try {
      stompClient.publish({
        destination: '/app/tracking/update',
        body: JSON.stringify({ bookingId, lat, lng }),
      });
      return true;
    } catch (e) {
      console.warn('[trackingApi] STOMP publish coordinate error:', e);
      return false;
    }
  },
};

// ─── Geo & Routing Service (LocationIQ & OpenRouteService via Backend) ──────
export interface GeoSearchPlace {
  placeId: string;
  displayName: string;
  lat: number;
  lon: number;
  type?: string;
  address?: {
    road?: string;
    suburb?: string;
    city?: string;
    state?: string;
    postcode?: string;
    country?: string;
  };
}

export interface GeoReversePlace {
  placeId: string;
  displayName: string;
  lat: number;
  lon: number;
  address?: {
    road?: string;
    houseNumber?: string;
    suburb?: string;
    city?: string;
    state?: string;
    postcode?: string;
    country?: string;
  };
}

export const geoApi = {
  /**
   * Address search / autocomplete via backend GeoController
   * GET /api/v1/geo/search?q={query}&limit={limit}
   */
  search: async (query: string, limit = 5): Promise<GeoSearchPlace[]> => {
    try {
      const res = await fetch(`${BASE_URL}/geo/search?q=${encodeURIComponent(query)}&limit=${limit}`);
      if (!res.ok) return [];
      return await res.json();
    } catch (e: any) {
      console.log('[Geo API] Search request notice:', e?.message || e);
      return [];
    }
  },

  /**
   * Resolve the map position of one autocomplete result.
   * GET /api/v1/geo/place-detail?placeId={placeId}
   * Autocomplete results deliberately carry no coordinates; this is called once per user selection.
   * Returns null (never a guessed position) when the backend cannot resolve the place.
   */
  placeDetail: async (placeId: string): Promise<{ lat: number; lon: number; displayName?: string } | null> => {
    try {
      const res = await fetch(`${BASE_URL}/geo/place-detail?placeId=${encodeURIComponent(placeId)}`);
      if (!res.ok) return null;
      const body = await res.json();
      const lat = Number(body?.lat);
      const lon = Number(body?.lon);
      if (body?.found === false || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
      return { lat, lon, displayName: typeof body?.displayName === 'string' ? body.displayName : undefined };
    } catch (e: any) {
      console.log('[Geo API] Place detail request notice:', e?.message || e);
      return null;
    }
  },

  /**
   * Reverse geocode coordinates via backend GeoController
   * GET /api/v1/geo/reverse?lat={lat}&lng={lng}
   */
  reverseGeocode: async (lat: number, lng: number): Promise<GeoReversePlace | null> => {
    try {
      const res = await fetch(`${BASE_URL}/geo/reverse?lat=${lat}&lng=${lng}`);
      if (!res.ok) return null;
      return await res.json();
    } catch (e: any) {
      console.log('[Geo API] Reverse geocode request notice:', e?.message || e);
      return null;
    }
  },

};

export interface AppUpdateCheckResponse {
  updateAvailable: boolean;
  forceUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  minimumVersion: string;
  releaseNotes: string;
  storeUrl: string;
  appType: string;
}

export const systemApi = {
  checkAppUpdate: async (
    currentVersion = '1.0.0',
    platform: 'android' | 'ios' | string = 'android'
  ): Promise<AppUpdateCheckResponse> => {
    const query = `appType=CUSTOMER&currentVersion=${encodeURIComponent(currentVersion)}&platform=${encodeURIComponent(platform.toLowerCase())}`;
    try {
      // Primary: GET /api/v1/app/check-update
      return await request(`/app/check-update?${query}`, {}, false);
    } catch (err: any) {
      if (err?.status === 404) {
        // Fallback: GET /api/app/check-update (root namespace)
        const rootBase = BASE_URL.replace(/\/v1\/?$/, '');
        const res = await fetchWithTimeout(`${rootBase}/app/check-update?${query}`, {
          headers: { 'Content-Type': 'application/json' },
        });
        if (res.ok) {
          return await res.json();
        }
      }
      throw err;
    }
  },
};

// ─── Dynamic Service Detail & Server Cart APIs ───────────────────────────────

export interface ServiceDurationItem {
  durationId: string;
  minutes: number;
  label: string;
  price: number;
  originalPrice?: number | null;
  isPopular?: boolean;
  isDefault?: boolean;
  workerPayout?: number | null;
  pricingMode?: string;
  active: boolean;
  displayOrder: number;
}

export interface ServicePackageItem {
  packageId: string;
  name: string;
  description?: string;
  price: number;
  originalPrice?: number | null;
  durationMins: number;
  inclusions: string[];
  active: boolean;
  displayOrder: number;
}

export interface ServiceFeatureItem {
  featureId: string;
  title: string;
  description?: string;
  iconUrl?: string;
  isIncluded: boolean;
  displayOrder: number;
}

export interface ServiceHowItWorksItem {
  stepId: string;
  stepNumber: number;
  title: string;
  description?: string;
  iconUrl?: string;
}

export interface ServiceInstructionItem {
  instructionId: string;
  title: string;
  description?: string;
  displayOrder: number;
}

export interface ServiceImageItem {
  imageId: string;
  imageUrl: string;
  caption?: string;
  isBanner?: boolean;
  displayOrder: number;
}

export interface ServiceAvailabilityInfo {
  isAvailableNow: boolean;
  nextAvailableSlot: string;
  instantEtaMinutes: number;
}

export interface DynamicServiceDetail {
  serviceId: string;
  serviceCode?: string;
  status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  serviceName: string;
  name?: string;
  slug?: string;
  subtitle?: string;
  shortDescription?: string;
  description: string;
  bannerImage: string;
  bannerImageUrl?: string;
  imageUrl?: string;
  rating: number;
  totalReviews: number;
  startingPrice: number;
  basePrice?: number;
  mrp?: number | null;
  estimatedMinutes?: number;
  minDurationMinutes?: number;
  maxDurationMinutes?: number;
  durationUnit?: DurationUnit;
  durationIntervalMinutes?: number;
  defaultDurationMinutes?: number;
  hourlyPrice?: number;
  additionalIntervalMinutes?: number;
  additionalIntervalPrice?: number;
  allowAdditionalTime?: boolean;
  maxExtensionMinutes?: number;
  workerBufferMinutes?: number;
  gstPercentage?: number;
  requireConfirmedQuote?: boolean;
  pricingType?: PricingType;
  pricingVersion?: number;
  isActive?: boolean;
  isFeatured?: boolean;
  displayOrder?: number;
  defaultSubServiceId?: string;
  bookingTypes: string[];
  instantBookingEnabled?: boolean;
  scheduledBookingEnabled?: boolean;
  advanceBookingDays?: number;
  minNoticeMinutes?: number;
  bufferDurationMinutes?: number;
  includedTasks?: string[];
  excludedTasks?: string[];
  equipmentRequirements?: string;
  genderPreference?: 'ANY' | 'MALE' | 'FEMALE';
  allPincodesEnabled?: boolean;
  serviceableForPincode?: boolean;
  cancellationPolicy: string;
  serviceAvailability: ServiceAvailabilityInfo;
  durations: ServiceDurationItem[];
  durationOptions?: ServiceDurationItem[];
  packages: ServicePackageItem[];
  features: ServiceFeatureItem[];
  howItWorks: ServiceHowItWorksItem[];
  instructions: ServiceInstructionItem[];
  galleryImages: ServiceImageItem[];
  addons?: Addon[];
  subServices: SubService[];
}

export interface ServerCartItem {
  cartItemId: string;
  serviceId: string;
  serviceName: string;
  durationId?: string;
  durationLabel?: string;
  durationMinutes?: number;
  packageId?: string;
  packageName?: string;
  subServiceId?: string;
  subServiceName?: string;
  quantity: number;
  unitPrice: number;
  originalPrice?: number | null;
  itemTotal: number;
  imageUrl?: string;
  notes?: string;
}

export interface ServerCartResponse {
  cartId: string;
  userId: string;
  items: ServerCartItem[];
  totalQuantity: number;
  subtotal: number;
  additionalCharges: number;
  taxAmount: number;
  discountAmount: number;
  finalPayableAmount: number;
  couponCode?: string | null;
}

export interface ServerCartSummaryResponse {
  itemCount: number;
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  finalPayableAmount: number;
}

export interface AddToServerCartRequest {
  serviceId: string;
  durationId?: string;
  packageId?: string;
  subServiceId?: string;
  quantity?: number;
  requestedDurationMinutes?: number;
  notes?: string;
}

export interface CheckoutFromCartPayload {
  bookingType: 'INSTANT' | 'SCHEDULED';
  userLat: number;
  userLng: number;
  address: string;
  pincode: string;
  paymentMethod: 'COD' | 'UPI' | 'CARD' | 'NET_BANKING' | 'WALLET';
  scheduledDate?: string;
  timeSlot?: string;
  couponCode?: string;
  isForFriend?: boolean;
  recipientName?: string;
  recipientPhone?: string;
  idempotencyKey?: string;
  expectedPricingVersion?: number;
  requestedDurationMinutes?: number;
  servicePricingVersions?: Record<string, number>;
  quoteConfirmed?: boolean;
  confirmedQuoteAmount?: number;
}

export const serviceDetailApi = {
  /**
   * GET /api/v1/services/{serviceId}
   * Fetches complete dynamic service detail (durations, packages, how it works, features)
   */
  getServiceDetail: async (serviceId: string): Promise<DynamicServiceDetail> => {
    return servicesApi.getServiceDetail(serviceId);
  },

  resolveService: (serviceId: string): Promise<ResolvedServiceResponse> =>
    servicesApi.resolveService(serviceId),

  quoteService: (serviceId: string, payload?: ServiceQuoteRequest): Promise<ServiceQuoteResponse> =>
    servicesApi.quoteService(serviceId, payload),
};

export const cartApi = {
  /**
   * GET /api/v1/cart
   */
  getCart: async (couponCode?: string): Promise<ServerCartResponse> => {
    const query = couponCode ? `?coupon=${encodeURIComponent(couponCode)}` : '';
    return await request<ServerCartResponse>(`/cart${query}`, {}, true);
  },

  /**
   * POST /api/v1/cart/items
   */
  addToCart: async (payload: AddToServerCartRequest): Promise<ServerCartResponse> => {
    return await request<ServerCartResponse>(
      '/cart/items',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true
    );
  },

  /**
   * PUT /api/v1/cart/items/{itemId}
   */
  updateCartItem: async (itemId: string, quantity: number, notes?: string): Promise<ServerCartResponse> => {
    return await request<ServerCartResponse>(
      `/cart/items/${itemId}`,
      {
        method: 'PUT',
        body: JSON.stringify({ quantity, notes }),
      },
      true
    );
  },

  /**
   * DELETE /api/v1/cart/items/{itemId}
   */
  removeCartItem: async (itemId: string): Promise<ServerCartResponse> => {
    return await request<ServerCartResponse>(
      `/cart/items/${itemId}`,
      { method: 'DELETE' },
      true
    );
  },

  /**
   * DELETE /api/v1/cart
   */
  clearCart: async (): Promise<{ message: string }> => {
    return await request<{ message: string }>(
      '/cart',
      { method: 'DELETE' },
      true
    );
  },

  /**
   * GET /api/v1/cart/summary
   */
  getSummary: async (couponCode?: string): Promise<ServerCartSummaryResponse> => {
    const query = couponCode ? `?coupon=${encodeURIComponent(couponCode)}` : '';
    return await request<ServerCartSummaryResponse>(`/cart/summary${query}`, {}, true);
  },

  /**
   * POST /api/v1/cart/checkout
   */
  checkout: async (payload: CheckoutFromCartPayload): Promise<Booking> => {
    return await request<Booking>(
      '/cart/checkout',
      {
        method: 'POST',
        body: JSON.stringify(payload),
        idempotencyKey: payload.idempotencyKey,
      },
      true
    );
  },
};
