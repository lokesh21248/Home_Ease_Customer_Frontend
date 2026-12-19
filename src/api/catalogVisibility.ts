// Mirror V32 while old API instances and Redis entries are still serving samples.
// Match both fields so an edited record or another service with the same name survives.
const samples = new Map<string, string>([
  ['11111111-1111-1111-1111-111111111111', 'Electrician'],
  ['22222222-2222-2222-2222-222222222222', 'Plumbing'],
  ['33333333-3333-3333-3333-333333333333', 'Cleaning'],
  ['a1b2c3d4-0001-4000-8000-000000000001', 'Full Home Deep Cleaning'],
  ['a1b2c3d4-0002-4000-8000-000000000002', 'Kitchen Intensive Degreasing & Sanitization'],
  ['a1b2c3d4-0003-4000-8000-000000000003', 'Switchboard Repair & Socket Replacement'],
  ['a1b2c3d4-0004-4000-8000-000000000004', 'Bathroom Deep Descale & Sanitization'],
  ['a1b2c3d4-0005-4000-8000-000000000005', 'AC Deep Jet-Pump Foam Wash'],
]);

interface Listing {
  serviceId?: string;
  id?: string;
  name?: string;
  serviceName?: string;
  rating?: number;
  totalReviews?: number;
  isActive?: boolean;
  status?: string;
}

export function visibleListing(row: Listing) {
  const original = samples.get(row.serviceId || row.id || '');
  return row.isActive !== false && row.status !== 'DRAFT' && row.status !== 'ARCHIVED' &&
    (!original || original !== (row.name || row.serviceName));
}

export function cleanReviews<T extends Listing>(row: T): T {
  const seeded =
    (row.serviceId === 'be8bb640-cc11-4243-ab4a-5cbdf34a0937' && row.totalReviews === 1420 && row.rating === 4.9) ||
    (row.serviceId === '6e2e370b-7d5e-46d2-944b-afe7c15db6d5' && row.totalReviews === 890 && row.rating === 4.8);
  return seeded || !(Number(row.totalReviews) > 0) ? { ...row, rating: 0, totalReviews: 0 } : row;
}
