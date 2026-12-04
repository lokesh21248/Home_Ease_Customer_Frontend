/**
 * useExploreServices — fetches featured/explore services and preserves canonicalServiceId.
 * Zero hardcoded fallback records.
 */

import { useQuery } from '@tanstack/react-query';
import { catalogApi, ExploreServiceItem } from '../api/client';
import { queryKeys } from '../query/queryKeys';

export function useExploreServices(categoryId?: string) {
  return useQuery<ExploreServiceItem[]>({
    queryKey: queryKeys.exploreServices(categoryId),
    queryFn: async () => {
      const rows = await catalogApi.getExploreServices(categoryId);
      return Array.isArray(rows)
        ? rows.map((item) => ({
            ...item,
            canonicalServiceId: item.canonicalServiceId || item.categoryId || item.id,
          }))
        : [];
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: 2,
    refetchOnWindowFocus: true,
    placeholderData: [],
  });
}
