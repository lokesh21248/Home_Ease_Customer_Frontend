const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('date-time screen lazy-loads dates and slots only in SCHEDULED mode with cache and race guards', () => {
  const src = readRel('app/booking/date-time.tsx');
  assert.equal(src.includes("if (mode !== 'SCHEDULED')"), true, 'must skip available-dates fetch in INSTANT mode');
  assert.equal(src.includes("if (mode !== 'INSTANT')"), true, 'must skip nearby-workers fetch in SCHEDULED mode');
  assert.equal(src.includes("if (mode !== 'SCHEDULED' || !selectedDateStr) return;"), true, 'must fetch slots only after selecting a date');
  assert.equal(src.includes('DATES_CACHE_TTL_MS'), true, 'must cache calendar dates briefly');
  assert.equal(src.includes('SLOTS_CACHE_TTL_MS'), true, 'must cache per-date slots briefly');
  assert.equal(src.includes('datesReqIdRef') && src.includes('slotsReqIdRef'), true, 'must guard against stale out-of-order responses');
  assert.equal(src.includes('${activePincode}|'), true, 'must scope date and slot cache keys by activePincode');
  assert.equal(src.includes('slotsCacheRef.current.delete(slotCacheKey)'), true, 'must invalidate cached slots when a hold fails or returns 409');
});
