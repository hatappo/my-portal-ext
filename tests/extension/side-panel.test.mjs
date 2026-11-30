import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { i18n } from '../../extension/i18n.js';

const output = path.resolve('extension/.output/chrome-mv3');
const portalUrl = 'https://script.google.com/a/macros/clap-s.com/s/test-deployment/exec#links';

async function openControls(page) {
  if (!await page.locator('#panel-controls').isVisible()) await page.locator('#panel-controls-toggle').click();
  await page.locator('#panel-controls').waitFor();
  // Flush the compositor before pointer input: headless Chromium can otherwise
  // keep a cross-origin iframe's old hit-test surface over a freshly opened popover.
  await page.screenshot();
}

async function choosePage(page, option) {
  await page.locator('#page-switcher').press('ArrowDown');
  const options = page.locator('#page-switcher-options');
  await options.locator('[role=option][data-highlighted]').waitFor();
  // Flush the nested popover's hit-test region above the cross-origin iframe.
  await page.screenshot();
  if ('label' in option) await options.getByRole('option', { name: option.label, exact: true }).click();
  else await options.getByRole('option').nth(option.index).click();
}

test('Portal embedding requires no page access or content scripts', () => {
  const manifest = JSON.parse(readFileSync(path.join(output, 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest.permissions.toSorted(), ['alarms', 'sidePanel', 'storage']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.declarative_net_request, undefined);
  assert.equal(manifest.optional_host_permissions, undefined);
  assert.deepEqual(manifest.optional_permissions ?? [], []);
  assert.match(manifest.content_security_policy.extension_pages, /frame-src https:/);
  assert.equal(manifest.version, JSON.parse(readFileSync('package.json', 'utf8')).version);
  assert.match(manifest.content_security_policy.extension_pages, /script-src 'self'/);
});

test('Packaged icons cover toolbar and management sizes with the My Portal Extension artwork', () => {
  const manifest = JSON.parse(readFileSync(path.join(output, 'manifest.json'), 'utf8'));
  assert.deepEqual(Object.keys(manifest.icons), ['16', '32', '48', '128']);
  assert.deepEqual(manifest.action.default_icon, manifest.icons);
  for (const [size, file] of Object.entries(manifest.icons)) {
    const png = readFileSync(path.join(output, file));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), Number(size));
    assert.equal(png.readUInt32BE(20), Number(size));
  }
});

async function extensionPage(t, locale = 'en-US', width = 360) {
  const profile = mkdtempSync(path.join(tmpdir(), 'portal-extension-browser-'));
  const context = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless: true, viewport: { width, height: 800 }, locale, args: ['--disable-extensions-except=' + output, '--load-extension=' + output] });
  t.after(async () => { await context.close(); rmSync(profile, { recursive: true, force: true }); });
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const id = new URL(worker.url()).host;
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.goto('chrome-extension://' + id + '/sidepanel.html');
  return { page, context, id };
}

async function assertSavedPage(page, language) {
  const saved = await page.evaluate(() => globalThis.chrome.storage.local.get(null));
  assert.deepEqual(Object.keys(saved).sort(), language ? ['languagePreference', 'panelConfig'] : ['panelConfig']);
  if (language) assert.equal(saved.languagePreference, language);
  const config = saved.panelConfig;
  assert.equal(config.pages.length, 1);
  assert.equal(config.pages[0].url, portalUrl);
  assert.equal(config.pages[0].parameterSetId, undefined);
  assert.equal(config.activePageId, config.pages[0].id);
  assert.equal(config.parameterSets, undefined);
}

test('Unpacked extension saves page configuration, adds connection parameters internally, reloads and restores its connection', { timeout: 60000 }, async t => {
  const { page, context, id } = await extensionPage(t);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // Keep authentication and network entirely mocked; this does not claim Google sign-in works.
  await context.route('https://**/*', route => {
    const request = new URL(route.request().url());
    const body = request.hostname === 'script.google.com'
      ? '<!doctype html><iframe src="https://abc-script.googleusercontent.com/panel?panelNonce=' + request.searchParams.get('panelNonce') + '"></iframe>'
      : '<!doctype html><body>Mock portal</body>';
    return route.fulfill({ contentType: 'text/html', body });
  });
  await page.goto('chrome-extension://' + id + '/sidepanel.html');
  await page.getByLabel('Page URL').fill('http://example.com');
  await page.getByRole('button', { name: 'Save and connect' }).click();
  assert.match(await page.getByRole('alert').textContent(), /HTTPS/);
  await page.getByLabel('Page URL').fill(portalUrl);
  await page.getByRole('button', { name: 'Save and connect' }).click();
  await page.locator('iframe').waitFor();
  const first = new URL(await page.locator('iframe').getAttribute('src'));
  assert.equal(first.searchParams.get('sidePanel'), '1');
  assert.match(first.searchParams.get('panelNonce'), /^[a-f0-9]{32}$/);
  await assertSavedPage(page);
  await page.waitForFunction(() => document.querySelector('iframe')?.contentWindow != null);
  const outer = page.frame({ url: first.href });
  await outer.waitForLoadState();
  await page.frameLocator('iframe').frameLocator('iframe').locator('body').waitFor();
  const frame = page.frames().find(frame => frame.url().startsWith('https://abc-script.googleusercontent.com/'));
  assert.deepEqual(await frame.evaluate(() => Array.from(location.ancestorOrigins)), ['https://script.google.com', 'chrome-extension://' + id]);
  assert.equal(await page.getByRole('status').count(), 0, 'No site-specific readiness handshake');
  await openControls(page);
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await page.waitForFunction(old => document.querySelector('iframe').src !== old, first.href);
  const opened = context.waitForEvent('page');
  await openControls(page);
  await page.getByRole('button', { name: 'Open tab' }).click();
  const tab = await opened;
  await tab.waitForURL(portalUrl);
  await tab.close();
  await page.reload();
  await page.locator('iframe').waitFor();
  assert.equal(await page.getByLabel('Page URL').count(), 0);
  assert.deepEqual(errors, []);
  await openControls(page);
  await page.getByRole('button', { name: 'Extension settings', exact: true }).click();
  assert.equal(await page.getByLabel('Page URL').inputValue(), portalUrl);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

});

test('Header hides on one activation and restores on two, preserving the mounted portal', { timeout: 30000 }, async t => {
  const { page, context } = await extensionPage(t, 'en-US', 320);
  await context.route('https://**/*', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><input value="Private content">' }));
  await page.getByLabel('Page URL').fill(portalUrl);
  await page.getByRole('button', { name: 'Save and connect' }).click();
  const iframe = page.locator('iframe');
  await iframe.waitFor();
  await iframe.evaluate(frame => { frame.dataset.identity = 'retained'; });
  const src = await iframe.getAttribute('src');
  assert.equal(await page.locator('.extension-header').count(), 1);
  assert.equal(await page.locator('.extension-name, footer').count(), 0);
  const header = await page.locator('.extension-header').boundingBox();
  assert.equal(header.y, 0);
  assert.ok(header.height <= 45);
  const toggle = page.locator('#privacy-toggle');
  assert.equal(await page.locator('.header-actions button').first().getAttribute('id'), 'privacy-toggle');
  await page.mouse.move(0, 0);
  const openEye = toggle.locator('.privacy-eye-open');
  const opacity = () => openEye.evaluate(el => Number(getComputedStyle(el).opacity));
  assert.equal(await opacity(), 1);
  await toggle.hover();
  async function sampleBlink(fraction) {
    await toggle.evaluate((button, fraction) => {
      const animation = button.getAnimations().find(item => item.animationName === 'privacy-blink');
      animation.pause();
      animation.currentTime = animation.effect.getTiming().duration * fraction;
    }, fraction);
    return opacity();
  }
  assert.equal(await sampleBlink(.25), 0);
  assert.equal(await sampleBlink(.55), 1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await toggle.evaluate(button => button.getAnimations().some(item => item.animationName === 'privacy-blink')), false);
  assert.equal(await opacity(), 1);
  await toggle.click();
  await page.waitForFunction(() => document.querySelector('#privacy-toggle').getAttribute('aria-pressed') === 'true' && !document.querySelector('#privacy-toggle').disabled);
  assert.equal(await opacity(), 0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.equal(await sampleBlink(.25), 1);
  assert.equal(await sampleBlink(.55), 0);
  assert.equal(await page.locator('.panel-body').evaluate(el => el.inert), true);
  assert.equal(await iframe.isVisible(), false);
  assert.equal(await page.locator('#panel-controls').getByRole('button', { name: 'Open tab', exact: true, includeHidden: true }).isDisabled(), true);
  assert.equal(await page.locator('.settings-control').isDisabled(), true);
  assert.equal(await page.locator('.panel-content').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(0, 0, 0)');
  assert.deepEqual(await page.evaluate(() => globalThis.chrome.storage.session.get(null)), { privacyMode: true });
  await assertSavedPage(page);

  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  await page.waitForTimeout(450);
  await toggle.dblclick();
  await iframe.waitFor({ state: 'visible' });
  assert.equal(await iframe.getAttribute('src'), src);
  assert.equal(await iframe.getAttribute('data-identity'), 'retained');
  await openControls(page);
  await page.getByRole('button', { name: 'Extension settings', exact: true }).click();
  await page.locator('.page-url').waitFor();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#privacy-toggle').getAttribute('aria-pressed') === 'true' && !document.querySelector('#privacy-toggle').disabled);
  assert.equal(await page.locator('.page-url').isVisible(), false, 'Settings and its URL are concealed too');
  await page.keyboard.press('Enter');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('Enter');
  await page.locator('.page-url').waitFor({ state: 'visible' });
  await toggle.dblclick();
  await page.waitForFunction(() => document.querySelector('#privacy-toggle').getAttribute('aria-pressed') === 'true' && !document.querySelector('#privacy-toggle').disabled);
  assert.equal(await page.locator('.page-url').isVisible(), false, 'A double-click while visible must only hide');
});

test('Reopening restores blackout without briefly showing content and synchronizes other panels', { timeout: 30000 }, async t => {
  const { page, context, id } = await extensionPage(t);
  await page.getByRole('button', { name: 'Save and connect' }).waitFor();
  await page.locator('#privacy-toggle').dblclick();
  await page.waitForFunction(async () => (await globalThis.chrome.storage.session.get('privacyMode')).privacyMode === true);
  await page.close();
  const reopened = await context.newPage();
  await reopened.addInitScript(() => {
    globalThis.visibleBeforeRestore = false;
    const sample = () => {
      const body = document.querySelector('.panel-body');
      if (body && getComputedStyle(body).visibility !== 'hidden') globalThis.visibleBeforeRestore = true;
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await reopened.goto('chrome-extension://' + id + '/sidepanel.html');
  await reopened.waitForFunction(() => !document.querySelector('#privacy-toggle')?.disabled);
  assert.equal(await reopened.locator('#privacy-toggle').getAttribute('aria-pressed'), 'true');
  assert.equal(await reopened.evaluate(() => globalThis.visibleBeforeRestore), false);
  const other = await context.newPage();
  await other.goto('chrome-extension://' + id + '/sidepanel.html');
  await other.waitForFunction(() => !document.querySelector('#privacy-toggle')?.disabled);
  assert.equal(await other.locator('.panel-body').evaluate(el => el.inert), true);
  await reopened.locator('#privacy-toggle').dblclick();
  await other.waitForFunction(() => document.querySelector('#privacy-toggle').getAttribute('aria-pressed') === 'false');
  await other.getByRole('button', { name: 'Save and connect' }).waitFor();
});

test('Session read and write failures keep content black until explicit successful recovery', { timeout: 30000 }, async t => {
  const { page } = await extensionPage(t, 'ja-JP');
  await page.addInitScript(() => {
    globalThis.chrome.storage.session.get = async () => { throw new Error('Session unavailable'); };
  });
  await page.reload();
  await page.getByRole('alert').filter({ hasText: '暗転状態を読み込めません' }).waitFor();
  const toggle = page.locator('#privacy-toggle');
  assert.equal(await page.locator('.page-url').isVisible(), false);
  await toggle.dblclick();
  await page.getByRole('button', { name: '保存して接続' }).waitFor();
  await page.evaluate(() => { globalThis.chrome.storage.session.set = async () => { throw new Error('Write unavailable'); }; });
  await toggle.dblclick();
  await page.getByRole('alert').filter({ hasText: '暗転状態を保存できません' }).waitFor();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.page-url').isVisible(), false);
  await toggle.dblclick();
  assert.equal(await page.locator('.page-url').isVisible(), false, 'Failed reveal must not expose content');
});

test('Legacy URL is restored and failed configuration saves keep the draft and current page intact', { timeout: 30000 }, async t => {
  const { page, context } = await extensionPage(t);
  await context.route('https://**/*', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>Portal</p>' }));
  await page.evaluate(url => globalThis.chrome.storage.local.set({ portalUrl: url }), portalUrl);
  await page.reload();
  await page.locator('iframe').waitFor();
  const src = await page.locator('iframe').getAttribute('src');
  await openControls(page);
  await page.getByRole('button', { name: 'Extension settings', exact: true }).click();
  await page.getByLabel('Page name', { exact: true }).fill('My portal');
  // Let Chromium finish hiding the cross-origin frame before clicking through its old surface.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => { globalThis.chrome.storage.local.set = async () => { throw new Error('Unavailable'); }; });
  await page.getByRole('button', { name: 'Save and connect' }).click();
  await page.getByRole('alert').waitFor();
  assert.equal(await page.getByLabel('Page name', { exact: true }).inputValue(), 'My portal');
  assert.equal(await page.locator('iframe').getAttribute('src'), src);
  assert.equal(await page.locator('#page-switcher').inputValue(), 'My Portal');
  assert.deepEqual(await page.evaluate(() => globalThis.chrome.storage.local.get(null)), { portalUrl });
});

test('Page cards support drag and keyboard reordering, persist order, and wrap long URLs', { timeout: 60000 }, async t => {
  const { page, context } = await extensionPage(t, 'en-US', 600);
  await context.route('https://**/*', route => route.fulfill({ body: '<p>Mock page</p>', contentType: 'text/html' }));
  await page.getByRole('heading', { name: 'My Portal Extension settings', exact: true }).waitFor();
  assert.ok(await page.locator('#extension-id').evaluate(el => el.clientWidth < el.parentElement.clientWidth));
  assert.ok(await page.locator('#extension-language').evaluate(el => el.clientWidth < el.parentElement.clientWidth));
  const longUrl = 'https://example.com/' + 'long-path-'.repeat(35) + '?mode=compact';
  await page.getByLabel('Page name', { exact: true }).fill('First');
  await page.getByLabel('Page URL', { exact: true }).fill(longUrl);
  await page.getByRole('button', { name: 'Add page', exact: true }).click();
  await page.getByLabel('Page name', { exact: true }).nth(1).fill('Second');
  await page.getByLabel('Page URL', { exact: true }).nth(1).fill('https://example.org/');
  // Bring both cards into view for a real HTML drag-and-drop gesture.
  await page.setViewportSize({ width: 600, height: 1200 });
  const handle = page.getByRole('button', { name: 'Reorder page Second', exact: true });
  await handle.dragTo(page.locator('.settings-card').first());
  assert.deepEqual(await page.getByLabel('Page name', { exact: true }).evaluateAll(inputs => inputs.map(input => input.value)), ['Second', 'First']);
  await handle.focus();
  await page.keyboard.press('ArrowDown');
  assert.deepEqual(await page.getByLabel('Page name', { exact: true }).evaluateAll(inputs => inputs.map(input => input.value)), ['First', 'Second']);
  await page.keyboard.press('ArrowUp');
  assert.deepEqual(await page.getByLabel('Page name', { exact: true }).evaluateAll(inputs => inputs.map(input => input.value)), ['Second', 'First']);
  await page.setViewportSize({ width: 320, height: 800 });
  const url = page.getByLabel('Page URL', { exact: true }).nth(1);
  assert.equal(await url.evaluate(el => el.tagName), 'TEXTAREA');
  assert.ok(await url.evaluate(el => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1));

  await page.getByRole('button', { name: 'Save and connect' }).click();
  await page.locator('iframe').waitFor();
  assert.deepEqual(await page.locator('#page-switcher-options [data-part=item-text]').allTextContents(), ['Second', 'First']);
  await page.reload();
  await page.locator('iframe').waitFor();
  assert.deepEqual(await page.locator('#page-switcher-options [data-part=item-text]').allTextContents(), ['Second', 'First']);
  await openControls(page);
  await page.getByRole('button', { name: 'Extension settings', exact: true }).click();
  await page.getByLabel('Page URL', { exact: true }).first().fill('chrome://extensions/');
  await page.getByRole('button', { name: 'Save and connect' }).click();
  await page.getByRole('alert').filter({ hasText: 'Chrome internal pages' }).waitFor();
});

test('Visited pages keep their document state; reload, URL edits and deletion affect only the selected page', { timeout: 60000 }, async t => {
  const { page, context } = await extensionPage(t);
  const requests = [];
  await context.route('https://**/*', route => {
    requests.push(route.request().url());
    return route.fulfill({ body: '<!doctype html><input aria-label="Draft"><p>Page</p>', contentType: 'text/html' });
  });
  await page.getByLabel('Page name', { exact: true }).fill('One');
  await page.getByLabel('Page URL', { exact: true }).fill('https://one.example/');
  await page.getByRole('button', { name: 'Add page', exact: true }).click();
  await page.getByLabel('Page name', { exact: true }).nth(1).fill('Two');
  await page.getByLabel('Page URL', { exact: true }).nth(1).fill('https://two.example/');
  await page.getByRole('button', { name: 'Save and connect' }).click();
  const active = page.locator('iframe:not([hidden])');
  const draft = page.frameLocator('iframe:not([hidden])').getByLabel('Draft');
  await draft.fill('First draft');
  const firstUrl = await active.getAttribute('src');
  await active.evaluate(el => { el.dataset.identity = 'one'; });
  await openControls(page);
  await choosePage(page, { label: 'Two' });
  await page.waitForFunction(() => document.querySelector('iframe:not([hidden])')?.title === 'Two');
  await draft.fill('Second draft');
  assert.equal(requests.length, 2, 'Only visited pages load');
  const secondUrl = await active.getAttribute('src');
  await openControls(page);
  await choosePage(page, { label: 'One' });
  await page.waitForFunction(() => document.querySelector('iframe:not([hidden])')?.title === 'One');
  assert.equal(await draft.inputValue(), 'First draft');
  assert.equal(await active.getAttribute('src'), firstUrl);
  assert.equal(await active.getAttribute('data-identity'), 'one');
  assert.equal(await page.locator('iframe[hidden]').evaluate(el => el.inert), true);
  assert.equal(requests.length, 2, 'Switching back does not request the document again');
  await openControls(page);
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('iframe:not([hidden])')?.dataset.identity);
  await draft.waitFor();
  assert.equal(await draft.inputValue(), '');
  assert.equal(requests.length, 3);
  await openControls(page);
  await choosePage(page, { label: 'Two' });
  await page.waitForFunction(() => document.querySelector('iframe:not([hidden])')?.title === 'Two');
  assert.equal(await draft.inputValue(), 'Second draft');
  assert.equal(await active.getAttribute('src'), secondUrl);
  await openControls(page);
  await page.getByRole('button', { name: 'Extension settings', exact: true }).click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.getByLabel('Page name', { exact: true }).nth(1).fill('Renamed');
  await page.getByRole('button', { name: 'Save and connect' }).click();
  await active.waitFor();
  assert.equal(await draft.inputValue(), 'Second draft');
  assert.equal(requests.length, 3, 'Saving labels preserves all documents');
  await openControls(page);
  await page.getByRole('button', { name: 'Extension settings', exact: true }).click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.getByLabel('Page URL', { exact: true }).first().fill('https://changed.example/');
  await page.getByRole('button', { name: 'Save and connect' }).click();
  await active.waitFor();
  assert.equal(await page.locator('iframe').count(), 1, 'An edited inactive page is unloaded, not eagerly fetched');
  assert.equal(await draft.inputValue(), 'Second draft');
  await openControls(page);
  await choosePage(page, { label: 'One' });
  await page.waitForFunction(() => document.querySelector('iframe:not([hidden])')?.src === 'https://changed.example/');
  await draft.waitFor();
  assert.equal(await active.getAttribute('src'), 'https://changed.example/');
  await openControls(page);
  await page.getByRole('button', { name: 'Extension settings', exact: true }).click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.getByRole('button', { name: 'Remove page Renamed' }).click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.getByRole('button', { name: 'Save and connect' }).click();
  await active.waitFor();
  assert.equal(await page.locator('iframe').count(), 1);
  assert.equal(await active.getAttribute('src'), 'https://changed.example/');
});

test('Local HTTP pages load through the packaged CSP and retain state across switches', { timeout: 60000 }, async t => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end('<!doctype html><input aria-label="Local draft"><p>Local preview</p>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const { page } = await extensionPage(t);
  const port = server.address().port;
  const urls = [`http://localhost:${port}/#links`, `http://127.0.0.1:${port}/#links`, `http://preview.localhost:${port}/#links`];
  for (let i = 0; i < urls.length; i++) {
    if (i) await page.getByRole('button', { name: 'Add page', exact: true }).click();
    await page.getByLabel('Page name', { exact: true }).nth(i).fill('Local ' + i);
    await page.getByLabel('Page URL', { exact: true }).nth(i).fill(urls[i]);
  }
  await page.getByRole('button', { name: 'Save and connect' }).click();
  const draft = page.frameLocator('iframe:not([hidden])').getByLabel('Local draft');
  await draft.fill('Keep my draft');
  for (let i = 1; i < urls.length; i++) {
    await openControls(page);
    await choosePage(page, { label: 'Local ' + i });
    await page.locator('#panel-controls').waitFor({ state: 'hidden' });
    await draft.waitFor();
    const request = new URL(await page.locator('iframe:not([hidden])').getAttribute('src'));
    assert.equal(request.searchParams.get('header'), 'external');
    request.search = '';
    assert.equal(request.href, urls[i]);
  }
  await openControls(page);
  await choosePage(page, { label: 'Local 0' });
  await page.locator('#panel-controls').waitFor({ state: 'hidden' });
  assert.equal(await draft.inputValue(), 'Keep my draft');
  assert.equal(await page.locator('#import-bookmarks').count(), 0);
  await page.reload();
  await draft.waitFor();
  const restored = new URL(await page.locator('iframe:not([hidden])').getAttribute('src'));
  restored.search = '';
  assert.equal(restored.href, urls[0]);
});

test(`Connected portal navigation replaces the inner header without reloading and follows internal changes (ja-JP)`, { timeout: 60000 }, async t => {
  const { page, context, id } = await extensionPage(t, 'ja-JP', 320);
  const tr = key => i18n.t(key, 'ja');
  await context.route('https://**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'script.google.com') return route.fulfill({ contentType: 'text/html', body: '<iframe src="https://abc-script.googleusercontent.com/panel?panelNonce=' + url.searchParams.get('panelNonce') + '"></iframe>' });
    if (url.hostname !== 'abc-script.googleusercontent.com') return route.fulfill({ contentType: 'text/html', body: '<p>Generic page</p>' });
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><header id="inner-header">Portal navigation</header><input aria-label="Draft"><button id="internal-settings">Settings link</button><button id="internal-pin">Pin calendar</button><script>
      const origin = 'chrome-extension://${id}', nonce = new URL(location.href).searchParams.get('panelNonce');
      const state = {page:'home',panels:['calendar','inbox-and-tasks'],attached:false,language:'en'};
      window.navState = state;
      const send = () => top.postMessage({type:'my-portal:navigation-state',nonce,state},origin);
      document.getElementById('internal-pin').onclick=()=>{window.panelsBeforePin=state.panels;state.panels=['calendar'];send();};
      document.getElementById('internal-settings').onclick=()=>{state.page='settings';send();};
      window.setJapanese = () => {state.language='ja';send();};
      addEventListener('message', event => {
        if(event.origin!==origin || event.source!==top || event.data?.nonce!==nonce || event.data.type!=='my-portal:navigation-command') return;
        const data=event.data;
        if(data.action==='connect') {state.attached=true;document.getElementById('inner-header').hidden=true;}
        else if(data.action==='disconnect') {state.attached=false;document.getElementById('inner-header').hidden=false;}
        else if(data.action==='settings'||data.action==='home') state.page=data.action;
        else if(data.action==='toggle') state.panels=state.panels.includes(data.panel)?state.panels.filter(id=>id!==data.panel):[...state.panels,data.panel];
        send();
      });
      top.postMessage({type:'gas-portal:side-panel-ready',nonce,capabilities:['navigation-v3'],navigation:state},origin);
    </script>` });
  });
  await page.getByLabel(tr('Page URL')).fill(portalUrl);
  await page.getByRole('button', { name: tr('Add page'), exact: true }).click();
  await page.getByLabel(tr('Page URL')).nth(1).fill('https://example.com/');
  await page.getByRole('button', { name: tr('Save and connect') }).click();
  const frame = page.frameLocator('iframe:not([hidden])').frameLocator('iframe');
  await frame.locator('#inner-header').waitFor({ state: 'hidden' });
  const nav = page.locator('.portal-navigation');
  const src = await page.locator('iframe:not([hidden])').getAttribute('src');
  assert.equal(new URL(src).searchParams.get('header'), 'external');
  await frame.getByLabel('Draft').fill('Keep this draft');
  const calendar = nav.getByRole('button', { name: 'Calendar', exact: true });
  const tasks = nav.getByRole('button', { name: 'Inbox & Tasks', exact: true });
  assert.equal(await calendar.getAttribute('aria-pressed'), 'true');
  const seam = await nav.evaluate(group => {
    const [left, right] = group.querySelectorAll('button');
    return [right.getBoundingClientRect().left - left.getBoundingClientRect().right,
      getComputedStyle(left).borderTopRightRadius, getComputedStyle(right).borderTopLeftRadius];
  });
  assert.deepEqual(seam, [0, '0px', '0px']);
  await calendar.press('Space');
  await page.waitForFunction(() => document.querySelector('#portal-tab-calendar')?.getAttribute('aria-pressed') === 'false');
  assert.equal(await tasks.getAttribute('aria-pressed'), 'true');
  assert.equal(await tasks.getAttribute('aria-disabled'), 'true');
  await tasks.press('Space');
  await frame.locator('#internal-pin').press('Enter');
  assert.deepEqual(await frame.locator('body').evaluate(() => window.panelsBeforePin), ['inbox-and-tasks']);
  await page.waitForFunction(() => document.querySelector('#portal-tab-inbox-and-tasks')?.getAttribute('aria-pressed') === 'false');
  await openControls(page);
  await page.getByRole('button', { name: tr('Portal settings'), exact:true }).click();
  await page.getByRole('button', { name: '← Back', exact:true }).click();
  await nav.waitFor();
  assert.equal(await calendar.getAttribute('aria-pressed'), 'true');
  await frame.locator('#internal-settings').click();
  await page.getByRole('button', { name: '← Back', exact:true }).waitFor();
  const inner = page.frames().find(f=>f.url().startsWith('https://abc-script.googleusercontent.com'));
  await inner.evaluate(()=>window.setJapanese());
  await page.getByRole('button', { name: '← 戻る',exact:true }).click();
  await nav.getByRole('button', {name:'カレンダー',exact:true}).waitFor();
  assert.equal(await frame.getByLabel('Draft').inputValue(), 'Keep this draft');
  assert.equal(await page.locator('iframe:not([hidden])').getAttribute('src'), src);
  await page.evaluate(() => dispatchEvent(new MessageEvent('message', {origin:'https://evil.test',source:window,data:{type:'my-portal:navigation-state',nonce:'0'.repeat(32),state:{page:'settings'}}})));
  assert.equal(await nav.isVisible(), true);
  await openControls(page);
  await choosePage(page, {label:'example.com'});
  await nav.waitFor({state:'hidden'});
  await openControls(page);
  await choosePage(page, {index:0});
  await nav.waitFor();
  assert.equal(await frame.getByLabel('Draft').inputValue(), 'Keep this draft');
  await page.locator('#privacy-toggle').click();
  assert.equal(await nav.isVisible(), false);
  await page.waitForTimeout(450);
  await page.locator('#privacy-toggle').dblclick();
  await nav.waitFor();
  await openControls(page);
  await page.locator('#panel-controls').getByRole('button', {name:tr('Extension settings'),exact:true}).click();
  assert.equal(await nav.isVisible(), false);
  await page.getByRole('button', {name:tr('Close settings'),exact:true}).click();
  await nav.waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

});

test('An incomplete navigation handshake restores the portal header instead of stranding its controls', { timeout: 30000 }, async t => {
  const { page, context, id } = await extensionPage(t);
  await context.route('https://**/*', route => {
    const nonce = new URL(route.request().url()).searchParams.get('panelNonce');
    return route.fulfill({contentType:'text/html',body:`<header>Original navigation</header><script>
      const nonce='${nonce}',origin='chrome-extension://${id}';
      window.detached=false;
      addEventListener('message',event=>{if(event.data.action==='disconnect') window.detached=true;});
      top.postMessage({type:'gas-portal:side-panel-ready',nonce,capabilities:['navigation-v3'],navigation:{page:'home',panels:['calendar','inbox-and-tasks'],attached:false,language:'en'}},origin);
    </script>`});
  });
  await page.getByLabel('Page URL').fill(portalUrl);
  await page.getByRole('button',{name:'Save and connect'}).click();
  await page.locator('.portal-header').waitFor();
  await page.locator('.portal-header').waitFor({state:'hidden',timeout:10000});
  assert.equal(await page.frameLocator('iframe').locator('header').isVisible(),true);
  const frame=page.frames().find(f=>f.url().startsWith('https://script.google.com/'));
  await frame.waitForFunction(()=>window.detached);
  assert.equal(await page.locator('#import-bookmarks').count(), 0);
});

test('Page dropdown preserves selection on save failure and supports keyboard dismissal', { timeout: 30000 }, async t => {
  const { page, context } = await extensionPage(t);
  await context.route('https://**/*', route => route.fulfill({ contentType: 'text/html', body: '<input aria-label="Draft">' }));
  await page.getByLabel('Page name', { exact: true }).fill('First');
  await page.getByLabel('Page URL').fill('https://one.example/');
  await page.getByRole('button', { name: 'Add page', exact: true }).click();
  await page.getByLabel('Page name', { exact: true }).nth(1).fill('Second');
  await page.getByLabel('Page URL').nth(1).fill('https://two.example/');
  await page.getByRole('button', { name: 'Save and connect' }).click();
  await page.locator('iframe').waitFor();
  await openControls(page);
  const chooser = page.locator('#page-switcher');
  await chooser.focus();
  await chooser.press('ArrowDown');
  await page.getByRole('listbox').waitFor();
  assert.equal(await page.getByRole('option', { name: 'First', exact: true }).getAttribute('aria-selected'), 'true');

  await chooser.press('Escape');
  await page.getByRole('listbox').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#panel-controls').isVisible(), true);
  await page.evaluate(() => {
    window.restoreStorage = chrome.storage.local.set;
    chrome.storage.local.set = async () => { throw new Error('Storage unavailable'); };
  });
  await choosePage(page, { label: 'Second' });
  await page.getByRole('alert').filter({ hasText: 'Could not save' }).waitFor();
  assert.equal(await chooser.inputValue(), 'First');
  assert.equal(await page.locator('iframe').count(), 1);
  await page.evaluate(() => { chrome.storage.local.set = window.restoreStorage; });
  await chooser.focus();
  await chooser.press('ArrowDown');
  await page.getByRole('listbox').waitFor();
  // Opening restores the selected highlight on the next animation frame.
  await page.locator('#page-switcher-options [role=option][data-highlighted]').filter({ hasText: 'First' }).waitFor();
  await chooser.press('End');
  await page.locator('#page-switcher-options [role=option][data-highlighted]').filter({ hasText: 'Second' }).waitFor();
  await chooser.press('Enter');
  await page.waitForFunction(() => document.querySelector('iframe:not([hidden])')?.src === 'https://two.example/');
  await openControls(page);
  await chooser.click();
  await page.getByRole('listbox').waitFor();
  await page.evaluate(() => chrome.storage.session.set({ privacyMode: true }));
  await page.getByRole('listbox').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('iframe:visible').count(), 0);
});

test('The toolbar badge follows the negotiated reminder and expires after the panel closes', async t => {
  const { page, context, id } = await extensionPage(t);
  await context.route('https://script.google.com/**', route => route.fulfill({contentType: 'text/html', body: `
    <script>
      const origin = 'chrome-extension://${id}';
      const nonce = new URL(location.href).searchParams.get('panelNonce');
      const state = {page:'home',panels:['calendar'],language:'en',attached:false};
      window.remind = reminder => top.postMessage({type:'my-portal:calendar-badge', nonce, reminder}, origin);
      addEventListener('message', event => {
        if (event.origin !== origin || event.source !== top || event.data.nonce !== nonce || !event.data.calendarBadge) return;
        state.attached = true;
        top.postMessage({type:'my-portal:navigation-state', nonce, state}, origin);
        window.remind({start: Date.now()+150000, minutes:3});
      });
      top.postMessage({type:'gas-portal:side-panel-ready',nonce,capabilities:['navigation-v3','calendar-badge-v1'],navigation:state},origin);
    </script>`}));
  await page.getByLabel('Page URL').fill(portalUrl);
  await page.getByRole('button', {name:'Save and connect'}).click();
  const worker = context.serviceWorkers()[0];
  async function waitBadge(text, background) {
    const deadline = Date.now() + 12000;
    let actual;
    do {
      actual = await worker.evaluate(async () => ({
        text: await chrome.action.getBadgeText({}),
        background: (await chrome.action.getBadgeBackgroundColor({})).join(','),
      }));
      if (actual.text === text && (!background || actual.background === background)) return;
      await delay(20);
    } while (Date.now() < deadline);
    assert.fail(`Expected badge ${text} (${background ?? 'any color'}), got ${JSON.stringify(actual)}`);
  }
  await waitBadge('3', '220,38,38,255');
  assert.deepEqual(await worker.evaluate(() => chrome.action.getBadgeTextColor({})), [255, 255, 255, 255]);
  await page.locator('#privacy-toggle').click();
  await waitBadge('');
  await page.locator('#privacy-toggle').dblclick();
  await waitBadge('3');
  const frame = page.frames().find(frame => frame.url().startsWith('https://script.google.com'));
  await frame.evaluate(() => window.remind(null));
  await waitBadge('');
  // Cross a real minute boundary and keep the new digit visible throughout the flash.
  await frame.evaluate(() => window.remind({start:Date.now()+62000,minutes:3}));
  await waitBadge('2');
  await waitBadge('1', '255,180,159,255');
  await waitBadge('1', '220,38,38,255');
  await frame.evaluate(() => window.remind(null));
  await waitBadge('');
  await frame.evaluate(() => window.remind({start:Date.now()+4000,minutes:3}));
  await waitBadge('1');
  await page.close();
  assert.equal(await worker.evaluate(() => chrome.action.getBadgeText({})), '1');
  await waitBadge('');
});
