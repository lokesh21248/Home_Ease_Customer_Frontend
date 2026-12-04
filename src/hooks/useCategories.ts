/**
 * useCategories — compatibility alias backed by canonical `/api/v1/services`.
 *
 * No hardcoded fallback image URLs or fake stock images are injected; cards render a clean
 * Primary Blue icon surface when an uploaded service image is absent.
 */

import { useQuery } from '@tanstack/react-query';
import { BookableService, servicesApi } from '../api/client';
import { queryKeys } from '../query/queryKeys';
import { sanitizeServices } from './useServices';

export const CATEGORY_FALLBACK_IMAGES: Record<string, string> = {};

/**
 * Legacy helper kept only for type compatibility — returns empty string so UI renders
 * crisp local icon placeholders instead of hardcoded stock photography.
 */
export function getCategoryFallbackImage(_name?: string): string {
  return '';
}

export function sanitizeCategories(categories: BookableService[]): BookableService[] {
  return sanitizeServices(categories);
}

export function useCategories() {
  return useQuery<BookableService[]>({
    queryKey: queryKeys.categories(),
    queryFn: async () => {
      const data = await servicesApi.getServices();
      return sanitizeServices(data);
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 2,
    refetchOnWindowFocus: true,
  });
}
