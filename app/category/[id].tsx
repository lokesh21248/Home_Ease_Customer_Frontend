/**
 * Legacy category route removed in Services-Only architecture.
 * Redirects straight to canonical Service Details (`/service/[id]`).
 */

import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function LegacyCategoryRedirectScreen() {
  const { id, name, image } = useLocalSearchParams<{ id: string; name?: string; image?: string }>();

  if (!id) {
    return <Redirect href="/(tabs)/categories" />;
  }

  return (
    <Redirect
      href={{
        pathname: '/service/[id]',
        params: {
          id,
          ...(name ? { name } : {}),
          ...(image ? { image } : {}),
        },
      }}
    />
  );
}
