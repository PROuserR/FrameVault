import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MOBILE_BOTTOM_NAV_HEIGHT_PX,
  MOBILE_HEADER_HEIGHT_PX,
  PRIMARY_MOBILE_BOTTOM_TABS,
  getActiveMobileBottomTab,
  getMobileStickyChromeRatio,
  isMobileMoreTabActive,
  isMobileStickyChromeWithinBudget,
} from './mobileNavLogic';

test('mobile bottom nav stays within 5 thumb-zone items and includes More drawer trigger', () => {
  assert.equal(PRIMARY_MOBILE_BOTTOM_TABS.length, 5);
  assert.equal(PRIMARY_MOBILE_BOTTOM_TABS.at(-1)?.id, 'more');
  const targets = PRIMARY_MOBILE_BOTTOM_TABS.flatMap((t) => (t.targetTab ? [t.targetTab] : []));
  assert.deepEqual(targets, ['scraper', 'gallery', 'editor', 'generate']);
});

test('isMobileMoreTabActive identifies secondary studios cleanly', () => {
  assert.equal(isMobileMoreTabActive('scraper'), false);
  assert.equal(isMobileMoreTabActive('gallery'), false);
  assert.equal(isMobileMoreTabActive('editor'), false);
  assert.equal(isMobileMoreTabActive('generate'), false);

  assert.equal(isMobileMoreTabActive('gif'), true);
  assert.equal(isMobileMoreTabActive('classifier'), true);
  assert.equal(isMobileMoreTabActive('pixelblast'), true);
  assert.equal(isMobileMoreTabActive('docs'), true);
  assert.equal(isMobileMoreTabActive('settings'), true);
});

test('getActiveMobileBottomTab prioritizes open drawer and maps secondary tabs to more', () => {
  assert.equal(getActiveMobileBottomTab('gallery', false), 'gallery');
  assert.equal(getActiveMobileBottomTab('gallery', true), 'more');
  assert.equal(getActiveMobileBottomTab('settings', false), 'more');
  assert.equal(getActiveMobileBottomTab('gif', false), 'more');
  assert.equal(getActiveMobileBottomTab('generate', false), 'generate');
});

test('combined mobile sticky header and bottom nav stays within 15% budget on standard phones', () => {
  assert.equal(MOBILE_HEADER_HEIGHT_PX + MOBILE_BOTTOM_NAV_HEIGHT_PX, 108);
  assert.equal(isMobileStickyChromeWithinBudget(844), true);
  assert.equal(isMobileStickyChromeWithinBudget(740), true);
  assert.ok(getMobileStickyChromeRatio(844) < 0.13);
});
