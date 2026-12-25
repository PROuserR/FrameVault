import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SETUP_WIZARD_PROFILES,
  SETUP_WIZARD_STATE_STORAGE_KEY,
  buildConfigFromProfile,
  buildSetupWizardSummary,
  getSetupWizardProfile,
  readSetupWizardState,
  resolveBackendBaseUrlForWizard,
  sanitizeSetupWizardState,
  shouldShowOptionalWizardBanner,
  writeSetupWizardState,
} from '@/utils/settings/setupWizardLogic';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    dump: () => map,
  };
}

describe('setupWizardLogic', () => {
  it('defines five distinct optimization profiles with valid starting tabs', () => {
    assert.equal(SETUP_WIZARD_PROFILES.length, 5);
    const ids = new Set(SETUP_WIZARD_PROFILES.map((p) => p.id));
    assert.equal(ids.size, 5);
    for (const p of SETUP_WIZARD_PROFILES) {
      assert.ok(p.name.length > 0);
      assert.ok(p.highlights.length >= 2);
      assert.ok(p.config.activeExportPresetId.startsWith('preset-'));
    }
  });

  it('shows the optional banner only when pending and not silenced', () => {
    assert.equal(
      shouldShowOptionalWizardBanner({
        status: 'pending',
        profileId: 'balanced',
        startingTab: 'scraper',
        dontShowAgain: false,
        updatedAt: 0,
      }),
      true
    );
    assert.equal(
      shouldShowOptionalWizardBanner({
        status: 'completed',
        profileId: 'creator',
        startingTab: 'generate',
        dontShowAgain: true,
        updatedAt: 10,
      }),
      false
    );
    assert.equal(
      shouldShowOptionalWizardBanner({
        status: 'dismissed',
        profileId: 'balanced',
        startingTab: 'scraper',
        dontShowAgain: true,
        updatedAt: 20,
      }),
      false
    );
  });

  it('round-trips wizard state via storage and recovers from corrupted JSON', () => {
    const store = createMemoryStorage();
    assert.equal(readSetupWizardState(store).status, 'pending');

    writeSetupWizardState(
      {
        status: 'completed',
        profileId: 'speed-saver',
        startingTab: 'gallery',
        dontShowAgain: true,
        updatedAt: 12345,
      },
      store
    );
    const restored = readSetupWizardState(store);
    assert.equal(restored.status, 'completed');
    assert.equal(restored.profileId, 'speed-saver');
    assert.equal(restored.startingTab, 'gallery');
    assert.equal(restored.dontShowAgain, true);
    assert.equal(restored.updatedAt, 12345);

    store.setItem(SETUP_WIZARD_STATE_STORAGE_KEY, '{invalid-json');
    const fallback = readSetupWizardState(store);
    assert.equal(fallback.status, 'pending');
    assert.equal(fallback.profileId, 'balanced');
  });

  it('sanitizes invalid enum values cleanly', () => {
    const clean = sanitizeSetupWizardState({
      status: 'weird',
      profileId: 'unknown',
      startingTab: 'nonexistent',
      dontShowAgain: 1,
    });
    assert.equal(clean.status, 'pending');
    assert.equal(clean.profileId, 'balanced');
    assert.equal(clean.startingTab, 'scraper');
    assert.equal(clean.dontShowAgain, true);
  });

  it('builds accurate summary rows for a chosen profile', () => {
    const cfg = buildConfigFromProfile('speed-saver');
    const rows = buildSetupWizardSummary(cfg);
    const byLabel = new Map(rows.map((r) => [r.label, r.value]));
    assert.equal(byLabel.get('Profile'), 'Low-Bandwidth Saver');
    assert.equal(byLabel.get('Capture Previews'), 'Paused (Data Saver)');
    assert.equal(byLabel.get('Default Export'), 'Web Gallery WebP 1600px');
    assert.ok(byLabel.get('Appearance')?.includes('Safelight Darkroom'));
    assert.ok(byLabel.get('Layout')?.includes('Collapsed rail'));
  });

  it('returns real local backend defaults and safe profile fallback', () => {
    assert.equal(getSetupWizardProfile('ai-power').config.imageGenBackend, 'comfyui');
    assert.equal(resolveBackendBaseUrlForWizard('comfyui').baseUrl, 'http://127.0.0.1:8188');
    assert.equal(resolveBackendBaseUrlForWizard('a1111').baseUrl, 'http://127.0.0.1:7860');
    assert.equal(resolveBackendBaseUrlForWizard('gemini').baseUrl, '');
  });
});
