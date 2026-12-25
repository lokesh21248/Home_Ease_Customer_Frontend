const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  getServiceImageUris,
  serviceImageAspectRatio,
  DEFAULT_SERVICE_IMAGE_ASPECT_RATIO,
  getServiceScope,
} = require('../src/services/servicePresentation.ts');

test('service hero prefers configured banner, deduplicates URLs and offers real fallback images', () => {
  assert.deepEqual(getServiceImageUris({
    bannerImageUrl: ' https://cdn.homeease.test/banner.jpg ',
    bannerImage: 'https://cdn.homeease.test/banner.jpg',
    imageUrl: 'https://cdn.homeease.test/thumb.jpg',
    galleryImages: [
      { imageUrl: 'https://cdn.homeease.test/gallery.jpg' },
      { imageUrl: 'https://cdn.homeease.test/other-banner.jpg', isBanner: true },
      { imageUrl: 'https://example.com/placeholder.jpg' },
    ],
  }, 'javascript:alert(1)'), [
    'https://cdn.homeease.test/banner.jpg',
    'https://cdn.homeease.test/other-banner.jpg',
    'https://cdn.homeease.test/thumb.jpg',
    'https://cdn.homeease.test/gallery.jpg',
  ]);
  assert.deepEqual(getServiceImageUris(undefined, 'https://cdn.homeease.test/route.jpg'), [
    'https://cdn.homeease.test/route.jpg',
  ]);
  assert.deepEqual(getServiceImageUris(), []);
});

test('service image uses intrinsic ratio, with safe bounds for extreme media', () => {
  assert.equal(serviceImageAspectRatio(1200, 400), 3);
  assert.equal(serviceImageAspectRatio(400, 400), 1);
  assert.equal(serviceImageAspectRatio(300, 1200), 0.8);
  assert.equal(serviceImageAspectRatio(1200, 100), 4);
  assert.equal(serviceImageAspectRatio(0, 0), DEFAULT_SERVICE_IMAGE_ASPECT_RATIO);
  assert.equal(serviceImageAspectRatio(NaN, 100), DEFAULT_SERVICE_IMAGE_ASPECT_RATIO);
});

test('canonical admin scope takes precedence over stale legacy features', () => {
  assert.deepEqual(getServiceScope({
    includedTasks: [' Deep cleaning ', 'deep cleaning', '', 'Inspection'],
    excludedTasks: ['Replacement parts'],
    features: [{ title: 'Stale feature', isIncluded: true }],
  }), {
    included: [{ title: 'Deep cleaning' }, { title: 'Inspection' }],
    excluded: [{ title: 'Replacement parts' }],
  });
  assert.deepEqual(getServiceScope({
    includedTasks: [],
    excludedTasks: [],
    features: [{ title: 'Stale', isIncluded: true }],
  }), { included: [], excluded: [] });
});

test('legacy API features are grouped when canonical arrays are not present', () => {
  assert.deepEqual(getServiceScope({
    features: [
      { title: ' Inspection ', description: 'Check system', isIncluded: true },
      { title: ' Replacement parts ', description: 'Charged separately', isIncluded: false },
    ],
  }), {
    included: [{ title: 'Inspection', description: 'Check system' }],
    excluded: [{ title: 'Replacement parts', description: 'Charged separately' }],
  });
  assert.deepEqual(getServiceScope(), { included: [], excluded: [] });
});

test('screen displays both scope lists directly and contains rather than crops the hero image', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../app/service/[id].tsx'), 'utf8');
  assert.match(source, /contentFit="contain"/);
  assert.match(source, /onLoad=\{\(\{ source \}\) => setAspectRatio/);
  assert.match(source, /onError=\{/);
  assert.match(source, /tasks=\{serviceScope\.included\}/);
  assert.match(source, /tasks=\{serviceScope\.excluded\}/);
  assert.doesNotMatch(source, /activeTab/);
  assert.match(source, /handleBookNow/);
});
