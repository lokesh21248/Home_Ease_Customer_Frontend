import type {
  BookingExtension,
  BookableService,
  DynamicServiceDetail,
  PricingType,
  ServiceDurationItem,
} from '../api/client';

export type DurationOptionInput = Partial<ServiceDurationItem> & {
  minutes: number;
};

export interface NormalizedDurationOption {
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
  synthetic?: boolean;
}

/**
 * Formats integer minutes into customer-friendly readable text:
 *  - 30  -> "30 minutes"
 *  - 60  -> "1 hour"
 *  - 90  -> "1 hour 30 minutes"
 *  - 120 -> "2 hours"
 */
export function formatReadableDuration(minutesInput?: number | null): string {
  const total = Math.max(0, Math.round(Number(minutesInput) || 0));
  if (total <= 0) return '0 minutes';
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours <= 0) {
    return mins === 1 ? '1 minute' : `${mins} minutes`;
  }
  const hourText = hours === 1 ? '1 hour' : `${hours} hours`;
  if (mins <= 0) return hourText;
  const minText = mins === 1 ? '1 minute' : `${mins} minutes`;
  return `${hourText} ${minText}`;
}

export function roundMoney(val: number): number {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

/**
 * Calculates preview price for an interval-derived duration purely from backend service pricing rules.
 * Never invents arbitrary fixed rates when backend pricing metadata is absent.
 */
export function computeIntervalPriceForMinutes(
  minutes: number,
  source?: Partial<BookableService & DynamicServiceDetail> | null
): number | null {
  if (!source || !Number.isFinite(minutes) || minutes <= 0) return null;
  const pricingType: PricingType = source.pricingType || 'FIXED';
  const basePrice = Number(source.basePrice ?? source.startingPrice ?? 0);
  const minMinutes = Math.max(15, Number(source.minDurationMinutes || source.estimatedMinutes || 60));
  const hourlyPrice = Number(source.hourlyPrice ?? 0);
  const intervalMinutes = Math.max(
    15,
    Number(source.durationIntervalMinutes || source.additionalIntervalMinutes || 30)
  );
  const intervalPrice = Number(source.additionalIntervalPrice ?? 0);

  if (pricingType === 'HOURLY') {
    const ratePerHour = hourlyPrice > 0 ? hourlyPrice : (basePrice > 0 ? (basePrice * 60) / minMinutes : 0);
    if (ratePerHour <= 0) return null;
    return roundMoney((ratePerHour * minutes) / 60);
  }

  if (pricingType === 'BASE_PLUS_ADDITIONAL') {
    const extraMinutes = Math.max(0, minutes - minMinutes);
    const ratePerHour = hourlyPrice > 0 ? hourlyPrice : 0;
    let extraCharge = 0;
    if (extraMinutes > 0) {
      if (intervalPrice > 0) {
        extraCharge = (extraMinutes / intervalMinutes) * intervalPrice;
      } else if (ratePerHour > 0) {
        extraCharge = (extraMinutes / 60) * ratePerHour;
      }
    }
    const total = basePrice + extraCharge;
    return total > 0 ? roundMoney(total) : null;
  }

  // FIXED / STARTING_FROM with optional extra interval step configured by admin
  if (basePrice <= 0) return null;
  if (minutes > minMinutes && intervalPrice > 0) {
    const extraSteps = (minutes - minMinutes) / intervalMinutes;
    return roundMoney(basePrice + extraSteps * intervalPrice);
  }
  return roundMoney(basePrice);
}

/**
 * Extracts active configured duration options directly from backend service details.
 * Falls back to computing options strictly from backend min/max/interval rules only when
 * explicit `durationOptions`/`durations` rows are empty.
 */
export function normalizeDurationOptions(
  detail?: Partial<DynamicServiceDetail> | null
): NormalizedDurationOption[] {
  if (!detail) return [];

  const rawList: ServiceDurationItem[] = Array.isArray(detail.durationOptions) && detail.durationOptions.length > 0
    ? detail.durationOptions
    : Array.isArray(detail.durations)
      ? detail.durations
      : [];

  const explicit = rawList
    .filter((d) => d && d.active !== false && Number(d.minutes) > 0 && Number(d.price) > 0)
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || Number(a.minutes) - Number(b.minutes))
    .map((d, idx) => {
      const mins = Math.round(Number(d.minutes));
      const readable = formatReadableDuration(mins);
      return {
        durationId: d.durationId,
        minutes: mins,
        label: readable,
        price: roundMoney(Number(d.price)),
        originalPrice: d.originalPrice != null ? roundMoney(Number(d.originalPrice)) : null,
        isPopular: Boolean(d.isPopular),
        isDefault: Boolean(d.isDefault),
        workerPayout: d.workerPayout != null ? roundMoney(Number(d.workerPayout)) : null,
        pricingMode: d.pricingMode,
        active: d.active !== false,
        displayOrder: d.displayOrder ?? idx + 1,
        synthetic: false,
      };
    });

  if (explicit.length > 0) {
    return explicit;
  }

  const minDur = Number(detail.minDurationMinutes || detail.estimatedMinutes || 0);
  const maxDur = Number(detail.maxDurationMinutes || 0);
  const step = Math.max(15, Number(detail.durationIntervalMinutes || detail.additionalIntervalMinutes || 30));

  if (
    !(minDur > 0 && maxDur > minDur) ||
    (detail.pricingType !== 'HOURLY' &&
      detail.pricingType !== 'BASE_PLUS_ADDITIONAL' &&
      !(Number(detail.additionalIntervalPrice || 0) > 0))
  ) {
    return [];
  }

  const defaultMins = Number(detail.defaultDurationMinutes || minDur);
  const generated: NormalizedDurationOption[] = [];
  for (let mins = minDur, idx = 1; mins <= maxDur && generated.length < 16; mins += step, idx += 1) {
    const computed = computeIntervalPriceForMinutes(mins, detail);
    if (computed == null || computed <= 0) continue;
    generated.push({
      durationId: `interval-${mins}`,
      minutes: mins,
      label: formatReadableDuration(mins),
      price: computed,
      originalPrice: detail.mrp && computed === Number(detail.startingPrice ?? detail.basePrice) ? Number(detail.mrp) : null,
      isPopular: mins === defaultMins,
      isDefault: mins === defaultMins,
      active: true,
      displayOrder: idx,
      synthetic: true,
    });
  }
  return generated;
}

export function pickDefaultDurationOption(
  options: NormalizedDurationOption[],
  detail?: Partial<DynamicServiceDetail> | null
): NormalizedDurationOption | null {
  if (!Array.isArray(options) || options.length === 0) return null;
  const explicitlyDefault = options.find((opt) => opt.isDefault);
  if (explicitlyDefault) return explicitlyDefault;

  const targetDefaultMinutes = Number(detail?.defaultDurationMinutes || 0);
  if (targetDefaultMinutes > 0) {
    const matchByDefaultMinutes = options.find((opt) => opt.minutes === targetDefaultMinutes);
    if (matchByDefaultMinutes) return matchByDefaultMinutes;
  }

  const popular = options.find((opt) => opt.isPopular);
  if (popular) return popular;

  return options[0] ?? null;
}

export function computeExpectedCompletionIso(
  scheduledAtIso?: string | null,
  confirmedMinutes?: number | null,
  explicitCompletionIso?: string | null
): string | null {
  if (explicitCompletionIso) return explicitCompletionIso;
  if (!scheduledAtIso) return null;
  const startMs = new Date(scheduledAtIso).getTime();
  const mins = Number(confirmedMinutes || 0);
  if (!Number.isFinite(startMs) || mins <= 0) return null;
  return new Date(startMs + mins * 60_000).toISOString();
}

export function formatTimeClock(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatExtensionWindow(ext?: BookingExtension | null): string {
  if (!ext) return '';
  const added = formatReadableDuration(ext.additionalMinutes);
  const newEnd = formatTimeClock(ext.proposedEndAt);
  return newEnd ? `+${added} (until ${newEnd})` : `+${added}`;
}
