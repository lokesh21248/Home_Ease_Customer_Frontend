import type { DynamicServiceDetail } from '../api/client';

type ServicePresentation = Partial<Pick<DynamicServiceDetail,
  'bannerImageUrl' | 'bannerImage' | 'imageUrl' | 'galleryImages' |
  'includedTasks' | 'excludedTasks' | 'features'
>>;

export type ScopeTask = { title: string; description?: string };

export const DEFAULT_SERVICE_IMAGE_ASPECT_RATIO = 16 / 9;

export function serviceImageAspectRatio(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return DEFAULT_SERVICE_IMAGE_ASPECT_RATIO;
  }
  // Very tall or very wide media must not overwhelm the scrollable screen.
  // The image itself is always displayed with contain, so nothing is cropped.
  return Math.min(4, Math.max(0.8, width / height));
}

export function getServiceImageUris(service?: ServicePresentation, routeImage?: string): string[] {
  const gallery = service?.galleryImages ?? [];
  const candidates = [
    service?.bannerImageUrl,
    service?.bannerImage,
    ...gallery.filter((item) => item.isBanner).map((item) => item.imageUrl),
    service?.imageUrl,
    ...gallery.filter((item) => !item.isBanner).map((item) => item.imageUrl),
    routeImage,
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
    // array. Use legacy features only when an older response omits that field.
    if (Array.isArray(tasks)) {
      return uniqueTasks(tasks
        .filter((task): task is string => typeof task === 'string')
        .map((task) => ({ title: task.trim() })));
    }
    return uniqueTasks(features
      .filter((feature) => (feature.isIncluded !== false) === included)
      .map((feature) => ({
        title: feature.title?.trim() ?? '',
        description: feature.description?.trim() || undefined,
      })));
  };
  return {
    included: resolve(service?.includedTasks, true),
    excluded: resolve(service?.excludedTasks, false),
  };
}
