import type { DynamicServiceDetail } from '../api/client';

type ServicePresentation = Partial<
  Pick<
    DynamicServiceDetail,
    | 'bannerImageUrl'
    | 'bannerImage'
    | 'imageUrl'
    | 'galleryImages'
    | 'includedTasks'
    | 'excludedTasks'
    | 'features'
  >
>;

export type ScopeTask = { title: string; description?: string };

export const DEFAULT_SERVICE_IMAGE_ASPECT_RATIO = 3 / 2;

export function serviceImageAspectRatio(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return DEFAULT_SERVICE_IMAGE_ASPECT_RATIO;
  }
  // Preserve natural landscape, square, and portrait ratios while avoiding
  // extreme strip/poster heights that would break scrolling usability.
  // Because expo-image uses contentFit="contain", nothing is ever cropped.
  return Math.min(4, Math.max(0.5, width / height));
}

export function getServiceBannerHeight(screenWidth: number, aspectRatio: number): number {
  const safeWidth = Number.isFinite(screenWidth) && screenWidth > 0 ? screenWidth : 360;
  const safeRatio =
    Number.isFinite(aspectRatio) && aspectRatio > 0
      ? aspectRatio
      : DEFAULT_SERVICE_IMAGE_ASPECT_RATIO;
  return Math.round(safeWidth / safeRatio);
}

export function getServiceImageUris(service?: ServicePresentation, routeImage?: string): string[] {
  const gallery = service?.galleryImages ?? [];
  // Prioritize the clean original service photograph over promotional banner images.
  const candidates = [
    service?.imageUrl,
    ...gallery.filter((item) => item && !item.isBanner).map((item) => item.imageUrl),
    routeImage,
    service?.bannerImageUrl,
    service?.bannerImage,
    ...gallery.filter((item) => item?.isBanner).map((item) => item.imageUrl),
  ];
  const valid = candidates
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim())
    .filter((value) => /^https?:\/\//i.test(value) && !/example\.com/i.test(value));
  return Array.from(new Set(valid));
}

function uniqueTasks(tasks: ScopeTask[]): ScopeTask[] {
  const seen = new Set<string>();
  return tasks.filter((task) => {
    const key = task.title.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function getServiceScope(service?: ServicePresentation): {
  included: ScopeTask[];
  excluded: ScopeTask[];
} {
  const features = service?.features ?? [];
  const resolve = (tasks: string[] | undefined, included: boolean): ScopeTask[] => {
    // Explicit API arrays are the canonical service scope, including an empty
    // array. Only fall back to legacy features when the response omits the field.
    if (Array.isArray(tasks)) {
      return uniqueTasks(
        tasks
          .filter((task): task is string => typeof task === 'string')
          .map((task) => ({ title: task.trim() }))
      );
    }
    return uniqueTasks(
      features
        .filter((feature) => feature && (feature.isIncluded !== false) === included)
        .map((feature) => ({
          title: feature.title?.trim() ?? '',
          description: feature.description?.trim() || undefined,
        }))
    );
  };
  return {
    included: resolve(service?.includedTasks, true),
    excluded: resolve(service?.excludedTasks, false),
  };
}
