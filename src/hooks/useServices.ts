/**
 * useServices / useFeaturedServices — Services-Only canonical catalog hooks.
 *
 * Fetches active bookable services directly from `/api/v1/services` and
 * `/api/v1/services/featured` without fake fallback stock images or hardcoded IDs.
 */

import { useQuery } from '@tanstack/react-query';
import { BookableService, servicesApi } from '../api/client';
import { queryKeys } from '../query/queryKeys';

function isValidRemoteUrl(raw?: string | null): boolean {
  const trimmed = (raw || '').trim();
  return Boolean(
    trimmed &&
      (trimmed.startsWith('http://') || trimmed.startsWith('https://')) &&
      !trimmed.includes('example.com') &&
      !trimmed.endsWith('/null') &&
      !trimmed.endsWith('/undefined')
  );
}

/**
 * Normalizes canonical BookableService records returned by the backend.
 * Excludes inactive records and deduplicates by serviceId.
 */
export function sanitizeServices(
  services: BookableService[],
  activePin?: string
): BookableService[] {
  if (!Array.isArray(services)) return [];

  const hasActivePin = Boolean(activePin && /^\d{6}$/.test(activePin));
  const seenIds = new Set<string>();
  const cleanList: BookableService[] = [];

  for (const svc of services) {
    if (!svc || typeof svc !== 'object') continue;

    const serviceId = String(svc.serviceId || '').trim();
    const name = String(svc.name || '').trim();
    if (!serviceId || !name) continue;
    if (svc.isActive === false) continue;
    if (svc.status === 'DRAFT' || svc.status === 'ARCHIVED') continue;
    if (hasActivePin && svc.serviceableForPincode === false) continue;

    if (seenIds.has(serviceId)) continue;
    seenIds.add(serviceId);

    const imageUrl = isValidRemoteUrl(svc.imageUrl) ? String(svc.imageUrl).trim() : '';
    const bannerImageUrl = isValidRemoteUrl(svc.bannerImageUrl)
      ? String(svc.bannerImageUrl).trim()
      : '';

    const rawPrice = Number(svc.basePrice ?? svc.startingPrice ?? 0);
    const basePrice = Number.isFinite(rawPrice) && rawPrice >= 0 ? rawPrice : 0;

    const rawMinutes = Number(svc.minDurationMinutes ?? svc.estimatedMinutes ?? 60);
    const estimatedMinutes = Number.isFinite(rawMinutes) && rawMinutes > 0 ? Math.round(rawMinutes) : 60;

    const bookingTypes =
      Array.isArray(svc.bookingTypes) && svc.bookingTypes.length > 0
        ? svc.bookingTypes.map((bt) => String(bt).toUpperCase())
        : [
            ...(svc.instantBookingEnabled !== false ? ['INSTANT'] : []),
            ...(svc.scheduledBookingEnabled !== false ? ['SCHEDULED'] : []),
          ];

    cleanList.push({
      ...svc,
      serviceId,
      name,
      slug: svc.slug ? String(svc.slug).trim() : undefined,
      imageUrl,
      bannerImageUrl: bannerImageUrl || undefined,
      basePrice,
      startingPrice: Number.isFinite(Number(svc.startingPrice))
        ? Number(svc.startingPrice)
        : basePrice,
      estimatedMinutes,
      pricingType: svc.pricingType || 'FIXED',
      isActive: true,
      isFeatured: Boolean(svc.isFeatured),
      displayOrder: Number.isFinite(Number(svc.displayOrder)) ? Number(svc.displayOrder) : 0,
      bookingTypes: bookingTypes.length > 0 ? bookingTypes : ['INSTANT', 'SCHEDULED'],
      subServices: Array.isArray(svc.subServices) ? svc.subServices : [],
    });
  }

  return cleanList.sort((a, b) => {
    const orderDiff = Number(a.displayOrder ?? 0) - Number(b.displayOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return a.name.localeCompare(b.name);
  });
}

export function useServices(pincode?: string) {
  const cleanPin = (pincode || '').replace(/\D/g, '');
  const activePin = cleanPin.length === 6 ? cleanPin : undefined;
  return useQuery<BookableService[]>({
    queryKey: queryKeys.services(activePin),
    queryFn: async () => {
      const data = await servicesApi.getServices(activePin);
      return sanitizeServices(data, activePin);
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: true,
  });
}

export function useFeaturedServices() {
  return useQuery<BookableService[]>({
    queryKey: queryKeys.featuredServices(),
    queryFn: async () => {
      const data = await servicesApi.getFeaturedServices();
      return sanitizeServices(data);
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: true,
  });
}
