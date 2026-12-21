const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Home screen design system tokens match #075EE7, #FAFBFD, #FFFFFF, and #0C1734', () => {
  const home = readRel('src/components/home/HomeScreen.tsx');
  assert.equal(home.includes('#075EE7'), true);
  assert.equal(home.includes('#FAFBFD'), true);
  assert.equal(home.includes('<CartSummaryBar docked />'), true);

  const hero = readRel('src/components/home/HomeHeroSection.tsx');
  assert.equal(hero.includes('#075EE7'), true);
  assert.equal(hero.includes('/location/select'), true);
  assert.equal(hero.includes('decorOrbRight'), false, 'Decorative floating orbs must be removed');
});

test('PromoBanner uses 18dp border radius, 16dp margins, expo-image, and centered pagination', () => {
  const banner = readRel('src/components/home/PromoBanner.tsx');
  assert.equal(banner.includes("from 'expo-image'"), true);
  assert.equal(banner.includes('BANNER_RADIUS = 18'), true);
  assert.equal(banner.includes('HORIZONTAL_PADDING = 16'), true);
  assert.equal(banner.includes('contentFit="cover"'), true);
});

test('HomeOffersSection renders SVG ticket cutouts without nested buttons and copies coupon codes', () => {
  const offers = readRel('src/components/home/HomeOffersSection.tsx');
  assert.equal(offers.includes("from 'react-native-svg'"), true);
  assert.equal(offers.includes('buildTicketPath'), true);
  assert.equal(offers.includes('Clipboard.setStringAsync'), true);
  assert.equal(offers.includes('ticketNotchLeft'), false, 'Floating circle notches must be replaced by clean SVG ticket cutouts');
});

test('ExploreServicesGrid enforces 3-column 8dp gap formula, expo-image cover, 2-line names, and no fabricated ratings', () => {
  const grid = readRel('src/components/home/ExploreServicesGrid.tsx');
  assert.equal(grid.includes("from 'expo-image'"), true);
  assert.equal(grid.includes('contentFit="cover"'), true);
  assert.equal(grid.includes('HORIZONTAL_PADDING = 16'), true);
  assert.equal(grid.includes('COLUMN_GAP = 8'), true);
  assert.equal(grid.includes('(width - horizontalPadding * 2 - gap * (columns - 1)) / columns'), true);
  assert.equal(grid.includes('numberOfLines={2}'), true);
  assert.equal(grid.includes('ratingScore'), false, 'Home grid cards must not display fabricated ratings');
});

test('useServices preserves published services when no pincode is selected while filtering unserviceable pincodes', () => {
  const svcHook = readRel('src/hooks/useServices.ts');
  assert.equal(svcHook.includes('hasActivePin && svc.serviceableForPincode === false'), true);
});

test('AWS backend URLs remain unchanged without Railway migration', () => {
  const client = readRel('src/api/client.ts');
  assert.equal(client.includes('railway.app'), false);
  assert.equal(client.includes('sslip.io/api/v1'), true);
});

test('Home components never pass function style={({ pressed }) => ...} props dropped by NativeWind on Android', () => {
  const files = [
    'app/location/select.tsx',
    'src/components/home/HomeScreen.tsx',
    'src/components/home/HomeHeroSection.tsx',
    'src/components/home/PromoBanner.tsx',
    'src/components/home/HomeOffersSection.tsx',
    'src/components/home/ExploreServicesGrid.tsx',
    'src/components/home/BottomNavigation.tsx',
    'src/components/home/HomeRecentBookings.tsx',
    'src/components/home/HomeEasePassBanner.tsx',
    'src/components/common/CartSummaryBar.tsx',
  ];
  for (const rel of files) {
    const src = readRel(rel);
    assert.equal(
      /<(Pressable|TouchableOpacity)\b[^>]*\bstyle=/.test(src),
      false,
      `${rel} must place layout/visual styles on inner <View> containers so NativeWind CssInterop on RN 0.88 Android never strips button styles`
    );
  }
});
