const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../src/api/catalogVisibility.ts'), 'utf8');
const rules = {};
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function('exports', js)(rules);
const { visibleListing, cleanReviews } = rules;

test('sample IDs require the matching name in list, detail and legacy responses', () => {
  const serviceId = 'a1b2c3d4-0001-4000-8000-000000000001';
  const name = 'Full Home Deep Cleaning';
  assert.equal(visibleListing({ serviceId, name }), false);
  assert.equal(visibleListing({ serviceId, serviceName: name }), false);
  assert.equal(visibleListing({ id: serviceId, name }), false);
  assert.equal(visibleListing({ serviceId, name: 'Renamed service' }), true);
  assert.equal(visibleListing({ serviceId: 'new-id', name }), true);
  assert.equal(visibleListing({ serviceId: 'new-id', name, status: 'ARCHIVED' }), false);
});

test('only seeded or unreviewed ratings are hidden', () => {
  const row = { serviceId: 'be8bb640-cc11-4243-ab4a-5cbdf34a0937', rating: 4.9, totalReviews: 1420 };
  assert.equal(cleanReviews(row).rating, 0);
  assert.equal(cleanReviews({ ...row, totalReviews: 1421 }).rating, 4.9);
  assert.equal(cleanReviews({ ...row, serviceId: 'different' }).rating, 4.9);
  assert.equal(cleanReviews({ rating: 4.8, totalReviews: 0 }).rating, 0);
});

test('home uses only featured rows from the current catalog, including an empty PIN response', () => {
  const home = fs.readFileSync(require.resolve('../src/components/home/HomeScreen.tsx'), 'utf8');
  assert.doesNotMatch(home, /useFeaturedServices\(/);
  assert.match(home, /services\.filter\(\(s\) => s\.isFeatured\)/);
});
