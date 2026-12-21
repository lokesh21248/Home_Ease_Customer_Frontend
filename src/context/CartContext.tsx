/**
 * BookingCartContext — Services-Only booking cart & multi-step checkout state.
 *
 * Uses `services.service_id` as the canonical identity while maintaining
 * lightweight compatibility adapters so any legacy UI callers compile safely.
 */

import React, { createContext, useCallback, useContext, useMemo, useReducer } from 'react';
import {
  Addon,
  Address,
  BookableService,
  CouponValidationResponse,
  DynamicServiceDetail,
  HoldResponse,
  PricingType,
  ServiceCategory,
  SubService,
  TimeSlot,
} from '../api/client';
import {
  computeIntervalPriceForMinutes,
  formatReadableDuration,
  normalizeDurationOptions,
  pickDefaultDurationOption,
} from '../services/durationPricing';

export type PaymentMethod = 'COD' | 'UPI' | 'CARD' | 'NET_BANKING' | 'WALLET';

export interface CartServiceItem {
  serviceId: string;
  serviceName: string;
  imageUrl?: string;
  pricingType?: PricingType;
  pricingVersion?: number;
  unitPrice: number;
  mrp?: number | null;
  gstPercentage?: number;
  estimatedMinutes: number;
  requestedDurationMinutes?: number;
  requireConfirmedQuote?: boolean;
  quoteConfirmed?: boolean;
  confirmedQuoteAmount?: number;
  quantity: number;
  durationId?: string;
  durationLabel?: string;
  packageId?: string;
  packageName?: string;
  defaultSubServiceId?: string;
  /** Non-empty only when the customer explicitly picked an explicit legacy sub-service row. */
  legacySubServiceId?: string;
  subService: SubService;
  selectedAddons: { addon: Addon; quantity: number }[];
}

/** Legacy alias kept for store/component compatibility. */
export type CartSubService = CartServiceItem;

export interface SelectServiceOptions {
  quantity?: number;
  unitPrice?: number;
  estimatedMinutes?: number;
  requestedDurationMinutes?: number;
  pricingVersion?: number;
  requireConfirmedQuote?: boolean;
  quoteConfirmed?: boolean;
  confirmedQuoteAmount?: number;
  durationId?: string;
  durationLabel?: string;
  packageId?: string;
  packageName?: string;
  subService?: SubService;
  addons?: Addon[];
  bookingType?: 'INSTANT' | 'SCHEDULED';
}

interface CartState {
  /** Canonical selected BookableService */
  selectedService: BookableService | null;
  /** Compatibility alias mirroring selectedService */
  category: ServiceCategory | null;
  items: CartServiceItem[];
  selectedAddress: Address | null;
  selectedSlot: TimeSlot | null;
  selectedDate: string | null;
  bookingType: 'INSTANT' | 'SCHEDULED';
  estimatedArrivalMinutes: number | null;
  activeHold: HoldResponse | null;
  coupon: CouponValidationResponse | null;
  paymentMethod: PaymentMethod;
  subtotal: number;
  discount: number;
  total: number;
  catalogSyncSeq: number;
}

export interface CatalogServiceSyncPayload {
  serviceId?: string;
  pricingVersion?: number;
  service?: Record<string, any>;
  [key: string]: any;
}

const initialState: CartState = {
  selectedService: null,
  category: null,
  items: [],
  selectedAddress: null,
  selectedSlot: null,
  selectedDate: null,
  bookingType: 'INSTANT',
  estimatedArrivalMinutes: 18,
  activeHold: null,
  coupon: null,
  paymentMethod: 'COD',
  subtotal: 0,
  discount: 0,
  total: 0,
  catalogSyncSeq: 0,
};

type CartAction =
  | { type: 'SET_CATEGORY'; payload: BookableService }
  | {
      type: 'SELECT_SERVICE_FOR_BOOKING';
      payload: { service: BookableService | DynamicServiceDetail; options?: SelectServiceOptions };
    }
  | { type: 'ADD_SUB_SERVICE'; payload: SubService }
  | {
      type: 'ADD_SERVICE_TO_CART';
      payload: { service: BookableService | DynamicServiceDetail; options?: SelectServiceOptions };
    }
  | { type: 'REMOVE_SERVICE_FROM_CART'; payload: string }
  | { type: 'REMOVE_SUB_SERVICE'; payload: string }
  | { type: 'UPDATE_QUANTITY'; payload: { id: string; quantity: number } }
  | { type: 'TOGGLE_ADDON'; payload: { id: string; addon: Addon } }
  | { type: 'SET_ADDRESS'; payload: Address }
  | { type: 'SET_SLOT'; payload: { slot: TimeSlot; date: string } }
  | { type: 'SET_BOOKING_TYPE'; payload: { bookingType: 'INSTANT' | 'SCHEDULED'; eta?: number } }
  | { type: 'SET_HOLD'; payload: HoldResponse | null }
  | { type: 'SET_COUPON'; payload: CouponValidationResponse | null }
  | { type: 'SET_PAYMENT_METHOD'; payload: PaymentMethod }
  | { type: 'SYNC_CATALOG_SERVICE_UPDATE'; payload: CatalogServiceSyncPayload }
  | {
      type: 'UPDATE_ITEM_DURATION';
      payload: {
        serviceId: string;
        durationId?: string;
        durationLabel?: string;
        requestedDurationMinutes: number;
        unitPrice: number;
      };
    }
  | { type: 'CLEAR_CART' };

function computeTotals(
  items: CartServiceItem[],
  coupon: CouponValidationResponse | null
): { subtotal: number; discount: number; total: number } {
  const subtotal = items.reduce((sum, item) => {
    const base = (Number(item.unitPrice) || 0) * item.quantity;
    const addonsTotal = item.selectedAddons.reduce(
      (a, { addon, quantity }) => a + (Number(addon.price) || 0) * quantity,
      0
    );
    return sum + base + addonsTotal;
  }, 0);

  const discount = coupon ? Math.max(0, Number(coupon.discountAmount) || 0) : 0;
  const total = Math.max(0, subtotal - discount);

  return { subtotal, discount, total };
}

function normalizeBookableService(svc: BookableService | DynamicServiceDetail): BookableService {
  const detail = svc as DynamicServiceDetail;
  const bookable = svc as BookableService;
  const resolvedName = bookable.name || detail.serviceName || 'Home Service';
  const resolvedPrice = Number(
    bookable.basePrice ?? detail.basePrice ?? bookable.startingPrice ?? detail.startingPrice ?? 0
  );
  const resolvedMins = Number(bookable.estimatedMinutes ?? detail.estimatedMinutes ?? 60);
  const resolvedImage = bookable.imageUrl || detail.imageUrl || detail.bannerImage || '';

  return {
    serviceId: svc.serviceId,
    name: resolvedName,
    slug: bookable.slug || detail.slug,
    subtitle: svc.subtitle,
    shortDescription: bookable.shortDescription || detail.shortDescription,
    description: svc.description || '',
    imageUrl: resolvedImage,
    bannerImageUrl: bookable.bannerImageUrl || detail.bannerImageUrl || detail.bannerImage,
    basePrice: Number.isFinite(resolvedPrice) ? resolvedPrice : 0,
    startingPrice: Number.isFinite(resolvedPrice) ? resolvedPrice : 0,
    mrp: bookable.mrp ?? detail.mrp ?? null,
    estimatedMinutes: Number.isFinite(resolvedMins) && resolvedMins > 0 ? resolvedMins : 60,
    minDurationMinutes: bookable.minDurationMinutes ?? detail.minDurationMinutes,
    maxDurationMinutes: bookable.maxDurationMinutes ?? detail.maxDurationMinutes,
    durationUnit: bookable.durationUnit ?? detail.durationUnit,
    durationIntervalMinutes: bookable.durationIntervalMinutes ?? detail.durationIntervalMinutes,
    defaultDurationMinutes: bookable.defaultDurationMinutes ?? detail.defaultDurationMinutes,
    hourlyPrice: bookable.hourlyPrice ?? detail.hourlyPrice,
    additionalIntervalMinutes: bookable.additionalIntervalMinutes ?? detail.additionalIntervalMinutes,
    additionalIntervalPrice: bookable.additionalIntervalPrice ?? detail.additionalIntervalPrice,
    allowAdditionalTime: bookable.allowAdditionalTime ?? detail.allowAdditionalTime,
    maxExtensionMinutes: bookable.maxExtensionMinutes ?? detail.maxExtensionMinutes,
    bufferDurationMinutes: bookable.bufferDurationMinutes ?? detail.bufferDurationMinutes,
    gstPercentage: bookable.gstPercentage ?? detail.gstPercentage,
    requireConfirmedQuote: bookable.requireConfirmedQuote ?? detail.requireConfirmedQuote,
    pricingType: bookable.pricingType || detail.pricingType || 'FIXED',
    pricingVersion: bookable.pricingVersion ?? detail.pricingVersion ?? 1,
    rating: svc.rating,
    totalReviews: svc.totalReviews,
    isActive: bookable.isActive ?? detail.isActive ?? true,
    isFeatured: bookable.isFeatured ?? detail.isFeatured,
    displayOrder: bookable.displayOrder ?? detail.displayOrder,
    bookingTypes: svc.bookingTypes,
    instantBookingEnabled: bookable.instantBookingEnabled ?? detail.instantBookingEnabled,
    scheduledBookingEnabled: bookable.scheduledBookingEnabled ?? detail.scheduledBookingEnabled,
    defaultSubServiceId: bookable.defaultSubServiceId || detail.defaultSubServiceId,
    durations: detail.durations,
    durationOptions: detail.durationOptions,
    subServices: svc.subServices,
  } as BookableService;
}

function resolveSupportedBookingType(
  service: BookableService,
  preferred: 'INSTANT' | 'SCHEDULED'
): 'INSTANT' | 'SCHEDULED' {
  const types = Array.isArray(service.bookingTypes)
    ? service.bookingTypes.map((t) => String(t).toUpperCase())
    : [];
  const supportsInstant =
    types.length > 0 ? types.includes('INSTANT') : service.instantBookingEnabled !== false;
  const supportsScheduled =
    types.length > 0 ? types.includes('SCHEDULED') : service.scheduledBookingEnabled !== false;

  if (preferred === 'INSTANT' && !supportsInstant && supportsScheduled) {
    return 'SCHEDULED';
  }
  if (preferred === 'SCHEDULED' && !supportsScheduled && supportsInstant) {
    return 'INSTANT';
  }
  return preferred;
}

function buildCartItem(
  service: BookableService,
  options?: SelectServiceOptions
): CartServiceItem {
  const explicitSub = options?.subService;
  const normalizedOptions = normalizeDurationOptions(service as unknown as DynamicServiceDetail);
  const defaultDurationOpt =
    !options?.durationId && !options?.requestedDurationMinutes && !explicitSub
      ? pickDefaultDurationOption(normalizedOptions, service as unknown as DynamicServiceDetail)
      : null;

  const resolvedDurationMinutes = Number(
    options?.requestedDurationMinutes ??
      options?.estimatedMinutes ??
      explicitSub?.estimatedMins ??
      defaultDurationOpt?.minutes ??
      service.defaultDurationMinutes ??
      service.minDurationMinutes ??
      service.estimatedMinutes ??
      60
  );
  const estimatedMinutes =
    Number.isFinite(resolvedDurationMinutes) && resolvedDurationMinutes > 0
      ? Math.round(resolvedDurationMinutes)
      : 60;

  const intervalComputedPrice =
    options?.unitPrice == null && !explicitSub && !defaultDurationOpt
      ? computeIntervalPriceForMinutes(estimatedMinutes, service)
      : null;

  const unitPrice = Number(
    options?.unitPrice ??
      explicitSub?.basePrice ??
      defaultDurationOpt?.price ??
      intervalComputedPrice ??
      service.basePrice ??
      service.startingPrice ??
      0
  );
  const resolvedDefaultSubId =
    explicitSub?.subServiceId || service.defaultSubServiceId || service.serviceId;

  const resolvedDurationId =
    options?.durationId ??
    (defaultDurationOpt && !defaultDurationOpt.synthetic ? defaultDurationOpt.durationId : undefined);
  const resolvedDurationLabel =
    options?.durationLabel ??
    (defaultDurationOpt ? defaultDurationOpt.label : formatReadableDuration(estimatedMinutes));

  const compatSubService: SubService = explicitSub ?? {
    subServiceId: resolvedDefaultSubId,
    serviceId: service.serviceId,
    name: service.name,
    pricingType: service.pricingType === 'HOURLY' ? 'HOURLY' : 'FIXED',
    basePrice: unitPrice,
    unitLabel: 'service',
    estimatedMins: estimatedMinutes,
    imageUrl: service.imageUrl,
    isActive: true,
    addons: [],
  };

  return {
    serviceId: service.serviceId,
    serviceName: service.name,
    imageUrl: service.imageUrl,
    pricingType: service.pricingType,
    pricingVersion: options?.pricingVersion ?? service.pricingVersion ?? 1,
    unitPrice: Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0,
    mrp: service.mrp ?? null,
    gstPercentage: service.gstPercentage,
    estimatedMinutes: Number.isFinite(estimatedMinutes) && estimatedMinutes > 0 ? estimatedMinutes : 60,
    requestedDurationMinutes: options?.requestedDurationMinutes ?? estimatedMinutes,
    requireConfirmedQuote: options?.requireConfirmedQuote ?? service.requireConfirmedQuote ?? service.pricingType === 'STARTING_FROM',
    quoteConfirmed: options?.quoteConfirmed,
    confirmedQuoteAmount: options?.confirmedQuoteAmount,
    quantity: Math.max(1, Number(options?.quantity) || 1),
    durationId: resolvedDurationId,
    durationLabel: resolvedDurationLabel,
    packageId: options?.packageId,
    packageName: options?.packageName,
    defaultSubServiceId: service.defaultSubServiceId,
    legacySubServiceId: explicitSub?.subServiceId,
    subService: compatSubService,
    selectedAddons: Array.isArray(options?.addons)
      ? options.addons.map((addon) => ({ addon, quantity: 1 }))
      : [],
  };
}

function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'SET_CATEGORY': {
      const normalized = normalizeBookableService(action.payload);
      if (state.selectedService?.serviceId === normalized.serviceId) {
        return { ...state, selectedService: normalized, category: normalized };
      }
      return {
        ...initialState,
        selectedAddress: state.selectedAddress,
        selectedService: normalized,
        category: normalized,
      };
    }

    case 'SELECT_SERVICE_FOR_BOOKING': {
      const normalized = normalizeBookableService(action.payload.service);
      const nextItem = buildCartItem(normalized, action.payload.options);
      const prevItem = state.items[0];
      const sameService = state.selectedService?.serviceId === normalized.serviceId;
      const sameDuration =
        sameService &&
        (prevItem?.durationId || '') === (nextItem.durationId || '') &&
        Number(prevItem?.requestedDurationMinutes || prevItem?.estimatedMinutes || 0) ===
          Number(nextItem.requestedDurationMinutes || nextItem.estimatedMinutes || 0);
      const newItems = [nextItem];
      const bookingType =
        action.payload.options?.bookingType ??
        (sameService ? state.bookingType : 'INSTANT');

      return {
        ...state,
        selectedService: normalized,
        category: normalized,
        items: newItems,
        bookingType,
        selectedSlot: sameDuration ? state.selectedSlot : null,
        selectedDate: sameDuration ? state.selectedDate : null,
        activeHold: sameDuration ? state.activeHold : null,
        ...computeTotals(newItems, state.coupon),
      };
    }

    case 'ADD_SERVICE_TO_CART': {
      const normalized = normalizeBookableService(action.payload.service);
      const nextItem = buildCartItem(normalized, action.payload.options);
      const existingIdx = state.items.findIndex((i) => i.serviceId === nextItem.serviceId);

      let newItems: CartServiceItem[];
      if (existingIdx >= 0) {
        // Prevent duplicate cart items: update existing service entry in place instead of duplicating
        newItems = state.items.map((item, idx) =>
          idx === existingIdx
            ? {
                ...nextItem,
                quantity:
                  action.payload.options?.quantity != null
                    ? Math.max(1, Number(action.payload.options.quantity))
                    : item.quantity,
                selectedAddons:
                  nextItem.selectedAddons.length > 0 ? nextItem.selectedAddons : item.selectedAddons,
              }
            : item
        );
      } else {
        newItems = [...state.items, nextItem];
      }

      const primaryService = state.selectedService ?? normalized;
      const desiredBookingType = action.payload.options?.bookingType ?? state.bookingType;
      const validatedBookingType = resolveSupportedBookingType(normalized, desiredBookingType);

      return {
        ...state,
        selectedService: primaryService,
        category: primaryService,
        items: newItems,
        bookingType: validatedBookingType,
        ...computeTotals(newItems, state.coupon),
      };
    }

    case 'REMOVE_SERVICE_FROM_CART': {
      const newItems = state.items.filter(
        (i) => i.serviceId !== action.payload && i.subService.subServiceId !== action.payload
      );
      const firstRemaining = newItems[0];
      const nextPrimary: BookableService | null = firstRemaining
        ? state.selectedService?.serviceId === firstRemaining.serviceId
          ? state.selectedService
          : {
              serviceId: firstRemaining.serviceId,
              name: firstRemaining.serviceName,
              description: '',
              imageUrl: firstRemaining.imageUrl || '',
              basePrice: firstRemaining.unitPrice,
              startingPrice: firstRemaining.unitPrice,
              estimatedMinutes: firstRemaining.estimatedMinutes,
              pricingType: firstRemaining.pricingType || 'FIXED',
              defaultSubServiceId: firstRemaining.defaultSubServiceId,
              isActive: true,
            }
        : null;
      return {
        ...state,
        selectedService: nextPrimary,
        category: nextPrimary,
        items: newItems,
        ...computeTotals(newItems, state.coupon),
      };
    }

    case 'ADD_SUB_SERVICE': {
      const sub = action.payload;
      const serviceMeta =
        state.selectedService ??
        normalizeBookableService({
          serviceId: sub.serviceId,
          name: sub.name,
          description: '',
          imageUrl: sub.imageUrl || '',
          basePrice: sub.basePrice,
          estimatedMinutes: sub.estimatedMins,
          isActive: true,
        });
      const existing = state.items.some(
        (i) =>
          i.subService.subServiceId === sub.subServiceId ||
          i.serviceId === sub.subServiceId
      );
      if (existing) return state;

      const nextItem = buildCartItem(serviceMeta, {
        subService: sub,
        unitPrice: sub.basePrice,
        estimatedMinutes: sub.estimatedMins,
      });
      const newItems = [...state.items, nextItem];
      return {
        ...state,
        selectedService: serviceMeta,
        category: serviceMeta,
        items: newItems,
        ...computeTotals(newItems, state.coupon),
      };
    }

    case 'REMOVE_SUB_SERVICE': {
      const newItems = state.items.filter(
        (i) => i.serviceId !== action.payload && i.subService.subServiceId !== action.payload
      );
      return { ...state, items: newItems, ...computeTotals(newItems, state.coupon) };
    }

    case 'UPDATE_QUANTITY': {
      const newItems = state.items.map((i) =>
        i.serviceId === action.payload.id || i.subService.subServiceId === action.payload.id
          ? { ...i, quantity: Math.max(1, action.payload.quantity) }
          : i
      );
      return { ...state, items: newItems, ...computeTotals(newItems, state.coupon) };
    }

    case 'TOGGLE_ADDON': {
      const newItems = state.items.map((item) => {
        if (
          item.serviceId !== action.payload.id &&
          item.subService.subServiceId !== action.payload.id
        ) {
          return item;
        }
        const addonIdx = item.selectedAddons.findIndex(
          (a) => a.addon.addonId === action.payload.addon.addonId
        );
        const updatedAddons =
          addonIdx >= 0
            ? item.selectedAddons.filter((_, i) => i !== addonIdx)
            : [...item.selectedAddons, { addon: action.payload.addon, quantity: 1 }];
        return { ...item, selectedAddons: updatedAddons };
      });
      return { ...state, items: newItems, ...computeTotals(newItems, state.coupon) };
    }

    case 'SET_ADDRESS':
      return { ...state, selectedAddress: action.payload };

    case 'SET_SLOT':
      return { ...state, selectedSlot: action.payload.slot, selectedDate: action.payload.date };

    case 'SET_BOOKING_TYPE':
      return {
        ...state,
        bookingType: action.payload.bookingType,
        estimatedArrivalMinutes:
          action.payload.eta !== undefined ? action.payload.eta : state.estimatedArrivalMinutes,
      };

    case 'SET_HOLD':
      return { ...state, activeHold: action.payload };

    case 'SET_COUPON': {
      const coupon = action.payload;
      return { ...state, coupon, ...computeTotals(state.items, coupon) };
    }

    case 'SET_PAYMENT_METHOD':
      return { ...state, paymentMethod: action.payload };

    case 'SYNC_CATALOG_SERVICE_UPDATE': {
      const raw = action.payload || {};
      const svc = (raw.service && typeof raw.service === 'object' ? raw.service : raw) as Record<string, any>;
      const targetId = String(svc.serviceId || raw.serviceId || '').trim();
      if (!targetId) return state;

      const matchesSelected = state.selectedService?.serviceId === targetId;
      const matchesItems = state.items.some((i) => i.serviceId === targetId);
      if (!matchesSelected && !matchesItems) {
        return state;
      }

      const nextVersion =
        svc.pricingVersion != null
          ? Number(svc.pricingVersion)
          : raw.pricingVersion != null
          ? Number(raw.pricingVersion)
          : undefined;
      const nextBasePrice =
        svc.basePrice != null && Number.isFinite(Number(svc.basePrice))
          ? Number(svc.basePrice)
          : undefined;
      const nextMinDur =
        (svc.minDurationMinutes != null && Number(svc.minDurationMinutes) > 0
          ? Number(svc.minDurationMinutes)
          : svc.estimatedMinutes != null && Number(svc.estimatedMinutes) > 0
          ? Number(svc.estimatedMinutes)
          : undefined);
      const nextPricingType = (svc.pricingType as PricingType | undefined) || undefined;
      const nextRequireQuote =
        svc.requireConfirmedQuote != null
          ? Boolean(svc.requireConfirmedQuote)
          : nextPricingType
          ? nextPricingType === 'STARTING_FROM'
          : undefined;

      let nextSelected = state.selectedService;
      if (matchesSelected && state.selectedService) {
        nextSelected = {
          ...state.selectedService,
          ...(svc.name ? { name: String(svc.name) } : {}),
          ...(nextBasePrice !== undefined
            ? { basePrice: nextBasePrice, startingPrice: nextBasePrice }
            : {}),
          ...(svc.mrp !== undefined ? { mrp: svc.mrp != null ? Number(svc.mrp) : undefined } : {}),
          ...(svc.gstPercentage !== undefined && svc.gstPercentage != null
            ? { gstPercentage: Number(svc.gstPercentage) }
            : {}),
          ...(nextMinDur !== undefined
            ? { estimatedMinutes: nextMinDur, minDurationMinutes: nextMinDur }
            : {}),
          ...(svc.maxDurationMinutes != null
            ? { maxDurationMinutes: Number(svc.maxDurationMinutes) }
            : {}),
          ...(svc.durationUnit ? { durationUnit: svc.durationUnit } : {}),
          ...(svc.durationIntervalMinutes != null && Number(svc.durationIntervalMinutes) > 0
            ? { durationIntervalMinutes: Number(svc.durationIntervalMinutes) }
            : {}),
          ...(svc.defaultDurationMinutes != null && Number(svc.defaultDurationMinutes) > 0
            ? { defaultDurationMinutes: Number(svc.defaultDurationMinutes) }
            : {}),
          ...(svc.hourlyPrice != null && Number.isFinite(Number(svc.hourlyPrice))
            ? { hourlyPrice: Number(svc.hourlyPrice) }
            : {}),
          ...(svc.bufferDurationMinutes != null && Number(svc.bufferDurationMinutes) >= 0
            ? { bufferDurationMinutes: Number(svc.bufferDurationMinutes) }
            : {}),
          ...(svc.allowAdditionalTime !== undefined
            ? { allowAdditionalTime: Boolean(svc.allowAdditionalTime) }
            : {}),
          ...(svc.maxExtensionMinutes != null && Number(svc.maxExtensionMinutes) >= 0
            ? { maxExtensionMinutes: Number(svc.maxExtensionMinutes) }
            : {}),
          ...(svc.additionalIntervalMinutes != null
            ? { additionalIntervalMinutes: Number(svc.additionalIntervalMinutes) }
            : {}),
          ...(svc.additionalIntervalPrice != null
            ? { additionalIntervalPrice: Number(svc.additionalIntervalPrice) }
            : {}),
          ...(nextPricingType ? { pricingType: nextPricingType } : {}),
          ...(nextRequireQuote !== undefined ? { requireConfirmedQuote: nextRequireQuote } : {}),
          ...(nextVersion !== undefined ? { pricingVersion: nextVersion } : {}),
          ...(svc.isActive !== undefined ? { isActive: Boolean(svc.isActive) } : {}),
        };
      }

      const newItems = state.items.map((item) => {
        if (item.serviceId !== targetId) return item;
        const usesBasePriceDirectly = !item.packageId && !item.durationId && !item.legacySubServiceId;
        const updatedUnitPrice =
          usesBasePriceDirectly && nextBasePrice !== undefined ? nextBasePrice : item.unitPrice;
        const updatedEstMins =
          usesBasePriceDirectly && nextMinDur !== undefined ? nextMinDur : item.estimatedMinutes;
        const priceOrVersionChanged =
          updatedUnitPrice !== item.unitPrice ||
          (nextVersion !== undefined && nextVersion !== item.pricingVersion);
        return {
          ...item,
          ...(svc.name ? { serviceName: String(svc.name) } : {}),
          unitPrice: updatedUnitPrice,
          estimatedMinutes: updatedEstMins,
          ...(svc.mrp !== undefined ? { mrp: svc.mrp != null ? Number(svc.mrp) : null } : {}),
          ...(svc.gstPercentage !== undefined && svc.gstPercentage != null
            ? { gstPercentage: Number(svc.gstPercentage) }
            : {}),
          ...(nextPricingType ? { pricingType: nextPricingType } : {}),
          ...(nextRequireQuote !== undefined ? { requireConfirmedQuote: nextRequireQuote } : {}),
          ...(nextVersion !== undefined ? { pricingVersion: nextVersion } : {}),
          ...(priceOrVersionChanged ? { quoteConfirmed: false } : {}),
        };
      });

      return {
        ...state,
        selectedService: nextSelected,
        category: nextSelected,
        items: newItems,
        catalogSyncSeq: (state.catalogSyncSeq || 0) + 1,
        ...computeTotals(newItems, state.coupon),
      };
    }

    case 'UPDATE_ITEM_DURATION': {
      const { serviceId, durationId, durationLabel, requestedDurationMinutes, unitPrice } =
        action.payload;
      const newItems = state.items.map((item) => {
        if (item.serviceId !== serviceId && item.subService.subServiceId !== serviceId) {
          return item;
        }
        return {
          ...item,
          durationId,
          durationLabel,
          requestedDurationMinutes,
          estimatedMinutes: requestedDurationMinutes,
          unitPrice,
          quoteConfirmed: false,
        };
      });
      return {
        ...state,
        items: newItems,
        selectedSlot: null,
        activeHold: null,
        ...computeTotals(newItems, state.coupon),
      };
    }

    case 'CLEAR_CART':
      return { ...initialState };

    default:
      return state;
  }
}

interface CartContextValue {
  cart: CartState;
  selectServiceForBooking: (
    service: BookableService | DynamicServiceDetail,
    options?: SelectServiceOptions
  ) => void;
  addServiceToCart: (
    service: BookableService | DynamicServiceDetail,
    options?: SelectServiceOptions
  ) => void;
  removeServiceFromCart: (serviceId: string) => void;
  updateItemDuration: (payload: {
    serviceId: string;
    durationId?: string;
    durationLabel?: string;
    requestedDurationMinutes: number;
    unitPrice: number;
  }) => void;
  setCategory: (c: BookableService) => void;
  addSubService: (s: SubService) => void;
  removeSubService: (id: string) => void;
  updateQuantity: (id: string, quantity: number) => void;
  toggleAddon: (id: string, addon: Addon) => void;
  setAddress: (a: Address) => void;
  setSlot: (slot: TimeSlot, date: string) => void;
  setActiveHold: (hold: HoldResponse | null) => void;
  setBookingType: (type: 'INSTANT' | 'SCHEDULED', eta?: number) => void;
  setCoupon: (c: CouponValidationResponse | null) => void;
  setPaymentMethod: (m: PaymentMethod) => void;
  syncCatalogServiceUpdate: (payload: CatalogServiceSyncPayload) => void;
  clearCart: () => void;
  isServiceSelected: (serviceId: string) => boolean;
  isSubServiceSelected: (id: string) => boolean;
  isAddonSelected: (id: string, addonId: string) => boolean;
  itemCount: number;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [cart, dispatch] = useReducer(cartReducer, initialState);

  const selectServiceForBooking = useCallback(
    (service: BookableService | DynamicServiceDetail, options?: SelectServiceOptions) =>
      dispatch({ type: 'SELECT_SERVICE_FOR_BOOKING', payload: { service, options } }),
    []
  );
  const addServiceToCart = useCallback(
    (service: BookableService | DynamicServiceDetail, options?: SelectServiceOptions) =>
      dispatch({ type: 'ADD_SERVICE_TO_CART', payload: { service, options } }),
    []
  );
  const removeServiceFromCart = useCallback(
    (serviceId: string) => dispatch({ type: 'REMOVE_SERVICE_FROM_CART', payload: serviceId }),
    []
  );
  const updateItemDuration = useCallback(
    (payload: {
      serviceId: string;
      durationId?: string;
      durationLabel?: string;
      requestedDurationMinutes: number;
      unitPrice: number;
    }) => dispatch({ type: 'UPDATE_ITEM_DURATION', payload }),
    []
  );
  const setCategory = useCallback(
    (c: BookableService) => dispatch({ type: 'SET_CATEGORY', payload: c }),
    []
  );
  const addSubService = useCallback(
    (s: SubService) => dispatch({ type: 'ADD_SUB_SERVICE', payload: s }),
    []
  );
  const removeSubService = useCallback(
    (id: string) => dispatch({ type: 'REMOVE_SUB_SERVICE', payload: id }),
    []
  );
  const updateQuantity = useCallback(
    (id: string, quantity: number) =>
      dispatch({ type: 'UPDATE_QUANTITY', payload: { id, quantity } }),
    []
  );
  const toggleAddon = useCallback(
    (id: string, addon: Addon) => dispatch({ type: 'TOGGLE_ADDON', payload: { id, addon } }),
    []
  );
  const setAddress = useCallback((a: Address) => dispatch({ type: 'SET_ADDRESS', payload: a }), []);
  const setSlot = useCallback(
    (slot: TimeSlot, date: string) => dispatch({ type: 'SET_SLOT', payload: { slot, date } }),
    []
  );
  const setActiveHold = useCallback(
    (hold: HoldResponse | null) => dispatch({ type: 'SET_HOLD', payload: hold }),
    []
  );
  const setBookingType = useCallback(
    (bookingType: 'INSTANT' | 'SCHEDULED', eta?: number) =>
      dispatch({ type: 'SET_BOOKING_TYPE', payload: { bookingType, eta } }),
    []
  );
  const setCoupon = useCallback(
    (c: CouponValidationResponse | null) => dispatch({ type: 'SET_COUPON', payload: c }),
    []
  );
  const setPaymentMethod = useCallback(
    (m: PaymentMethod) => dispatch({ type: 'SET_PAYMENT_METHOD', payload: m }),
    []
  );
  const syncCatalogServiceUpdate = useCallback(
    (payload: CatalogServiceSyncPayload) =>
      dispatch({ type: 'SYNC_CATALOG_SERVICE_UPDATE', payload }),
    []
  );
  const clearCart = useCallback(() => dispatch({ type: 'CLEAR_CART' }), []);

  const isServiceSelected = useCallback(
    (serviceId: string) => cart.items.some((i) => i.serviceId === serviceId),
    [cart.items]
  );

  const isSubServiceSelected = useCallback(
    (id: string) =>
      cart.items.some((i) => i.serviceId === id || i.subService.subServiceId === id),
    [cart.items]
  );

  const isAddonSelected = useCallback(
    (id: string, addonId: string) => {
      const item = cart.items.find(
        (i) => i.serviceId === id || i.subService.subServiceId === id
      );
      return !!item?.selectedAddons.some((a) => a.addon.addonId === addonId);
    },
    [cart.items]
  );

  const itemCount = cart.items.reduce((sum, i) => sum + i.quantity, 0) || (cart.selectedService ? 1 : 0);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      selectServiceForBooking,
      addServiceToCart,
      removeServiceFromCart,
      updateItemDuration,
      setCategory,
      addSubService,
      removeSubService,
      updateQuantity,
      toggleAddon,
      setAddress,
      setSlot,
      setActiveHold,
      setBookingType,
      setCoupon,
      setPaymentMethod,
      syncCatalogServiceUpdate,
      clearCart,
      isServiceSelected,
      isSubServiceSelected,
      isAddonSelected,
      itemCount,
    }),
    [
      cart,
      selectServiceForBooking,
      addServiceToCart,
      removeServiceFromCart,
      updateItemDuration,
      setCategory,
      addSubService,
      removeSubService,
      updateQuantity,
      toggleAddon,
      setAddress,
      setSlot,
      setActiveHold,
      setBookingType,
      setCoupon,
      setPaymentMethod,
      syncCatalogServiceUpdate,
      clearCart,
      isServiceSelected,
      isSubServiceSelected,
      isAddonSelected,
      itemCount,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
