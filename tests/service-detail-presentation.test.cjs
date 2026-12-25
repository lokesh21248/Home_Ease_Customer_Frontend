const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  });
  module._compile(output.outputText, filename);
};

const {
  getServiceImageUris,
  serviceImageAspectRatio,
  getServiceBannerHeight,
  DEFAULT_SERVICE_IMAGE_ASPECT_RATIO,
  getServiceScope,
} = require('../src/services/servicePresentation.ts');

test('service hero prioritizes original service photograph over promotional banner, deduplicates URLs, rejects fake URLs', () => {
  assert.deepEqual(
    getServiceImageUris(
      {
        bannerImageUrl: ' https://cdn.homeease.test/banner.jpg ',
        bannerImage: 'https://cdn.homeease.test/banner.jpg',
        imageUrl: 'https://cdn.homeease.test/photo.jpg',
        galleryImages: [
          { imageUrl: 'https://cdn.homeease.test/gallery.jpg' },
          { imageUrl: 'https://cdn.homeease.test/other-banner.jpg', isBanner: true },
          { imageUrl: 'https://example.com/placeholder.jpg' },
        ],
      },
      'javascript:alert(1)'
    ),
    [
      'https://cdn.homeease.test/photo.jpg',
      'https://cdn.homeease.test/gallery.jpg',
      'https://cdn.homeease.test/banner.jpg',
      'https://cdn.homeease.test/other-banner.jpg',
    ]
  );
  assert.deepEqual(
    getServiceImageUris({ bannerImageUrl: 'https://cdn.homeease.test/banner.jpg', imageUrl: '   ' }),
    ['https://cdn.homeease.test/banner.jpg']
  );
  assert.deepEqual(getServiceImageUris(undefined, 'https://cdn.homeease.test/route.jpg'), [
    'https://cdn.homeease.test/route.jpg',
  ]);
  assert.deepEqual(getServiceImageUris(), []);
});

test('service image preserves landscape, square, and portrait ratios and computes exact banner height', () => {
  // Landscape 1536x1024 (3:2)
  assert.equal(serviceImageAspectRatio(1536, 1024), 1.5);
  assert.equal(getServiceBannerHeight(412, 1.5), 275);
  // Square 1080x1080 (1:1)
  assert.equal(serviceImageAspectRatio(1080, 1080), 1);
  assert.equal(getServiceBannerHeight(360, 1), 360);
  // Portrait 750x1000 (3:4)
  assert.equal(serviceImageAspectRatio(750, 1000), 0.75);
  assert.equal(getServiceBannerHeight(360, 0.75), 480);
  // Extreme media bounds
  assert.equal(serviceImageAspectRatio(300, 1200), 0.5);
  assert.equal(serviceImageAspectRatio(1200, 100), 4);
  assert.equal(serviceImageAspectRatio(0, 0), DEFAULT_SERVICE_IMAGE_ASPECT_RATIO);
  assert.equal(serviceImageAspectRatio(NaN, 100), DEFAULT_SERVICE_IMAGE_ASPECT_RATIO);
});

test('canonical admin includedTasks and excludedTasks take precedence over legacy features', () => {
  assert.deepEqual(
    getServiceScope({
      includedTasks: [' Deep cleaning ', 'deep cleaning', '', 'Inspection'],
      excludedTasks: ['Replacement parts'],
      features: [{ title: 'Stale feature', isIncluded: true }],
    }),
    {
      included: [{ title: 'Deep cleaning' }, { title: 'Inspection' }],
      excluded: [{ title: 'Replacement parts' }],
    }
  );
  // Explicit empty arrays MUST NOT be overridden by legacy features
  assert.deepEqual(
    getServiceScope({
      includedTasks: [],
      excludedTasks: [],
      features: [{ title: 'Stale included', isIncluded: true }, { title: 'Stale excluded', isIncluded: false }],
    }),
    { included: [], excluded: [] }
  );
});

test('long task lists preserve every configured item without truncation', () => {
  const longIncluded = Array.from({ length: 18 }, (_, i) => `Included task ${i + 1} with extended multi-line description`);
  const longExcluded = Array.from({ length: 12 }, (_, i) => `Excluded task ${i + 1} billed separately`);
  const scope = getServiceScope({ includedTasks: longIncluded, excludedTasks: longExcluded });
  assert.equal(scope.included.length, 18);
  assert.equal(scope.excluded.length, 12);
  assert.equal(scope.included[17].title, longIncluded[17]);
  assert.equal(scope.excluded[11].title, longExcluded[11]);
});

test('legacy features are only grouped when canonical arrays are omitted from response', () => {
  assert.deepEqual(
    getServiceScope({
      features: [
        { title: ' Inspection ', description: 'Check system', isIncluded: true },
        { title: ' Replacement parts ', description: 'Charged separately', isIncluded: false },
      ],
    }),
    {
      included: [{ title: 'Inspection', description: 'Check system' }],
      excluded: [{ title: 'Replacement parts', description: 'Charged separately' }],
    }
  );
  assert.deepEqual(getServiceScope(), { included: [], excluded: [] });
});

test('service details screen renders full contained banner, separate scope sections, and required layout order', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../app/service/[id].tsx'), 'utf8');
  assert.match(source, /contentFit="contain"/);
  assert.match(source, /getServiceBannerHeight\(screenWidth, activeAspectRatio\)/);
  assert.match(source, /serviceImageAspectRatio\(source\?\.width, source\?\.height\)/);
  assert.match(source, /testID="whats-included-section"/);
  assert.match(source, /testID="whats-not-included-section"/);
  assert.match(source, /testID="notes-policy-section"/);
  assert.match(source, /tasks=\{serviceScope\.included\}/);
  assert.match(source, /tasks=\{serviceScope\.excluded\}/);
  assert.doesNotMatch(source, /activeTab/);
  assert.match(source, /handleBookNow/);
  assert.match(source, /handleToggleAddToCart/);
  assert.match(source, /t\('bookNow'\)/);

  // Verify screen order: hero -> title -> price -> description -> duration -> included -> excluded -> notes
  const heroIdx = source.indexOf('<ServiceHeroImage');
  const titleIdx = source.indexOf('styles.serviceTitle}>{serviceTitle}');
  const priceIdx = source.indexOf('styles.statsRow');
  const descIdx = source.indexOf('styles.description}>{description}');
  const durationIdx = source.indexOf("t('selectServiceDuration')");
  const includedIdx = source.indexOf('testID="whats-included-section"');
  const excludedIdx = source.indexOf('testID="whats-not-included-section"');
  const notesIdx = source.indexOf('testID="notes-policy-section"');
  assert.ok(
    heroIdx > 0 &&
      titleIdx > heroIdx &&
      priceIdx > titleIdx &&
      descIdx > priceIdx &&
      durationIdx > descIdx &&
      includedIdx > durationIdx &&
      excludedIdx > includedIdx &&
      notesIdx > excludedIdx
  );
});
