import type { Banner, BookableService, Coupon } from '../../api/client';

export const rupees = (amount: number) => '₹' + amount.toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function visibleCoupons(coupons: Coupon[], now = Date.now()) {
  return coupons.filter(coupon => {
    if (!coupon?.code?.trim() || coupon.isActive === false || !(Number(coupon.discountVal) > 0)) return false;
    if (coupon.discountType !== 'FIXED_AMOUNT' && coupon.discountType !== 'PERCENTAGE') return false;
    if (coupon.validFrom && !(Date.parse(coupon.validFrom) <= now)) return false;
    if (coupon.validUntil && !(Date.parse(coupon.validUntil) > now)) return false;
    return !coupon.usageLimit || coupon.usageLimit > (coupon.timesUsed ?? 0);
  });
}

export function bannerService(banner: Banner, services: BookableService[]) {
  if (banner.targetType?.toUpperCase() !== 'SERVICE') return undefined;
  return services.find(service => service.serviceId === banner.targetId);
}

export function previewServices(services: BookableService[], featured: BookableService[], limit: number) {
  const available = new Map(services.map(service => [service.serviceId, service]));
  const order = new Set([...featured, ...services].map(service => service.serviceId));
  return Array.from(order).flatMap(id => {
    const service = available.get(id);
    return service ? [service] : [];
  }).slice(0, limit);
}

// Only add a fixed, fully priced service directly. A quote or a choice of rates needs the detail screen.
export function quickAddMinutes(service: BookableService) {
  const minutes = Number(service.defaultDurationMinutes ?? service.estimatedMinutes);
  if (service.status === 'DRAFT' || service.status === 'ARCHIVED' ||
      (service.instantBookingEnabled === false && service.scheduledBookingEnabled === false) ||
      service.pricingType !== 'FIXED' || service.requireConfirmedQuote || !Number.isFinite(service.basePrice) ||
      !(Number(service.basePrice) > 0) || !Number.isInteger(minutes) || minutes <= 0 ||
      Number(service.minDurationMinutes) > minutes ||
      (Number(service.maxDurationMinutes) > 0 && Number(service.maxDurationMinutes) < minutes) ||
      Number(service.additionalIntervalPrice) > 0 || service.isActive === false ||
      service.serviceableForPincode === false) return null;
  return minutes;
}
