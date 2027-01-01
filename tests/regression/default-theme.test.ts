import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import vm from 'node:vm';

const projectRoot = resolve(process.cwd());
const themeStoreSource = readFileSync(resolve(projectRoot, 'frontend/src/store/themeStore.tsx'), 'utf8');
const palettesSource = readFileSync(resolve(projectRoot, 'frontend/src/themes/palettes.ts'), 'utf8');
const indexHtmlSource = readFileSync(resolve(projectRoot, 'frontend/index.html'), 'utf8');
const indexCssSource = readFileSync(resolve(projectRoot, 'frontend/src/index.css'), 'utf8');
const settingsPageSource = readFileSync(resolve(projectRoot, 'frontend/src/pages/SettingsPage.tsx'), 'utf8');
const mapLibreSource = readFileSync(resolve(projectRoot, 'frontend/src/components/maps/MapLibreExploreView.tsx'), 'utf8');
const googleMapsSource = readFileSync(resolve(projectRoot, 'frontend/src/components/maps/GoogleMapsExploreView.tsx'), 'utf8');
const plannerMapSource = readFileSync(resolve(projectRoot, 'frontend/src/components/itinerary/ItineraryPlannerMap.tsx'), 'utf8');

function extractBootstrapScript(): string {
  const match = indexHtmlSource.match(/<meta name="theme-color" content="#140D0A" \/>\s*<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'frontend/index.html must contain the synchronous theme bootstrap script');
  return match[1];
}

function runBootstrap(options: {storedRaw: string | null; systemDark?: boolean}) {
  const classes = new Set<string>();
  const styles = new Map<string, string>();
  const dataset: Record<string, string> = {};
  let themeColor = '#140D0A';

  const documentElement = {
    classList: {
      toggle(name: string, force?: boolean) {
        if (force) classes.add(name);
        else classes.delete(name);
      },
    },
    dataset,
    style: {
      setProperty(k: string, v: string) {
        styles.set(k, v);
      },
    },
  };

  const sandbox = {
    window: {
      localStorage: {
        getItem(key: string) {
          assert.equal(key, 'aevyra_theme_prefs_v2');
          return options.storedRaw;
        },
      },
      matchMedia() {
        return {matches: Boolean(options.systemDark)};
      },
    },
    document: {
      documentElement,
      querySelector(selector: string) {
        if (selector === 'meta[name="theme-color"]') {
          return {
            setAttribute(attr: string, value: string) {
              if (attr === 'content') themeColor = value;
            },
          };
        }
        return null;
      },
    },
    Object,
    JSON,
  };

  vm.runInNewContext(extractBootstrapScript(), sandbox);
  return {
    isDark: classes.has('dark'),
    palette: dataset.palette,
    theme: dataset.theme,
    background: styles.get('--background'),
    bgCanvas: styles.get('--bg-canvas'),
    textPrimary: styles.get('--text-primary'),
    themeColor,
  };
}

test('themeStore defaults to sandstone while preserving saved user preferences', () => {
  assert.match(themeStoreSource, /DEFAULT_PREFS:\s*ThemePreferences\s*=\s*\{[\s\S]*?palette:\s*'sandstone'/);
  assert.match(
    themeStoreSource,
    /parsed\.palette\s*&&\s*parsed\.palette in THEME_PALETTES\s*\?\s*parsed\.palette\s*:\s*'sandstone'/,
  );
  assert.match(themeStoreSource, /THEME_PALETTES\[prefs\.palette\]\s*\?\?\s*THEME_PALETTES\.sandstone/);
  assert.match(
    themeStoreSource,
    /parsed\.mode === 'light' \|\| parsed\.mode === 'dark' \|\| parsed\.mode === 'system' \? parsed\.mode : 'dark'/,
  );
});

test('Sandstone Dusk is labeled as Default and preserves its existing palette colors', () => {
  assert.match(
    palettesSource,
    /sandstone:\s*\{[\s\S]*?name:\s*'Sandstone Dusk'[\s\S]*?subtitle:\s*'Aravalli ochre, terracotta glow & warm ivory \(Default\)'/,
  );
  assert.match(
    palettesSource,
    /imperial:\s*\{[\s\S]*?subtitle:\s*'Deep ocean blue, elegant teal & subtle cyan frosted glass'/,
  );
  const imperialBlockMatch = palettesSource.match(/imperial:\s*\{[\s\S]*?\n\s{2}\},/);
  assert.ok(imperialBlockMatch, 'imperial palette block must exist');
  assert.doesNotMatch(imperialBlockMatch[0], /\(Default\)/);
  // Existing Sandstone Dusk key swatches & tokens must remain unmodified
  assert.match(palettesSource, /swatches:\s*\['#241712', '#6B3D2E', '#C87D55', '#E3B27C', '#FAF5EE'\]/);
  assert.match(palettesSource, /'--background':\s*'#140D0A'/);
  assert.match(palettesSource, /'--background':\s*'#F6EFE6'/);
  assert.match(settingsPageSource, /Sandstone Dusk is the default Aevyra identity/);
});

test('index.html pre-paint bootstrap defaults to Sandstone Dusk and honors saved preferences', () => {
  // First-time visitor: empty storage
  const firstVisit = runBootstrap({storedRaw: null, systemDark: false});
  assert.equal(firstVisit.palette, 'sandstone');
  assert.equal(firstVisit.theme, 'dark');
  assert.equal(firstVisit.isDark, true);
  assert.equal(firstVisit.background, '#140D0A');
  assert.equal(firstVisit.bgCanvas, '#140D0A');
  assert.equal(firstVisit.textPrimary, '#FAF5EE');
  assert.equal(firstVisit.themeColor, '#140D0A');

  // Returning user with explicit Imperial Horizon + Light mode (preserved!)
  const savedImperial = runBootstrap({
    storedRaw: JSON.stringify({mode: 'light', palette: 'imperial'}),
    systemDark: true,
  });
  assert.equal(savedImperial.palette, 'imperial');
  assert.equal(savedImperial.theme, 'light');
  assert.equal(savedImperial.isDark, false);
  assert.equal(savedImperial.background, '#E7F1F6');
  assert.equal(savedImperial.themeColor, '#E7F1F6');

  // Returning user with System mode + Monsoon palette
  const savedSystemLight = runBootstrap({
    storedRaw: JSON.stringify({mode: 'system', palette: 'monsoon'}),
    systemDark: false,
  });
  assert.equal(savedSystemLight.palette, 'monsoon');
  assert.equal(savedSystemLight.theme, 'light');
  assert.equal(savedSystemLight.isDark, false);

  const savedSystemDark = runBootstrap({
    storedRaw: JSON.stringify({mode: 'system', palette: 'monsoon'}),
    systemDark: true,
  });
  assert.equal(savedSystemDark.palette, 'monsoon');
  assert.equal(savedSystemDark.theme, 'dark');
  assert.equal(savedSystemDark.isDark, true);

  // Corrupt or unknown palette falls back safely to Sandstone Dusk
  const corruptPalette = runBootstrap({
    storedRaw: JSON.stringify({mode: 'light', palette: 'unknown-palette'}),
  });
  assert.equal(corruptPalette.palette, 'sandstone');
  assert.equal(corruptPalette.theme, 'light');
  assert.equal(corruptPalette.background, '#F6EFE6');

  const corruptJson = runBootstrap({storedRaw: '{not-valid-json'});
  assert.equal(corruptJson.palette, 'sandstone');
  assert.equal(corruptJson.theme, 'dark');
});

test('CSS root fallback and map fallbacks default to Sandstone Dusk', () => {
  assert.match(indexCssSource, /--background:\s*#140d0a;/i);
  assert.match(indexCssSource, /--primary:\s*#e3b27c;/i);
  assert.match(indexCssSource, /--text-primary:\s*#faf5ee;/i);
  assert.match(mapLibreSource, /THEME_PALETTES\[prefs\.palette\]\s*\?\?\s*THEME_PALETTES\.sandstone/);
  assert.match(googleMapsSource, /THEME_PALETTES\[prefs\.palette\]\s*\?\?\s*THEME_PALETTES\.sandstone/);
  assert.match(plannerMapSource, /THEME_PALETTES\[prefs\.palette\]\s*\?\?\s*THEME_PALETTES\.sandstone/);
});
