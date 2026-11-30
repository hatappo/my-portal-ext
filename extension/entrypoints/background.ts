import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { badgeAt, badgeKey, readReminder } from '../calendar-badge';
import { restoreConfig } from '../config';

export default defineBackground(() => {
  const alarmName = 'calendar-countdown';
  let flashTimer: ReturnType<typeof setTimeout> | undefined;

  async function paintBadge(text: string) {
    if (!text) {
      clearTimeout(flashTimer);
      flashTimer = undefined;
      await browser.action.setBadgeText({ text });
      return;
    }

    const previous = await browser.action.getBadgeText({});
    const flash = previous !== '' && previous !== text;
    if (flash || flashTimer === undefined) {
      await browser.action.setBadgeBackgroundColor({ color: flash ? '#FFB49F' : '#DC2626' });
      await browser.action.setBadgeTextColor({ color: flash ? '#581A12' : '#FFFFFF' });
    }
    await browser.action.setBadgeText({ text });
    if (flash) {
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => {
        flashTimer = undefined;
        scheduleRefresh();
      }, 320);
    }
  }

  async function refreshBadge() {
    const saved = await browser.storage.local.get(['panelConfig', 'portalUrl']);
    const config = restoreConfig(saved);
    const page = config.pages.find(item => item.id === config.activePageId);
    const key = badgeKey(config.activePageId);
    const session = await browser.storage.session.get(['privacyMode', key]);
    const entry = session[key];
    const reminder = page && entry && typeof entry === 'object' &&
      'url' in entry && entry.url === page.url && 'reminder' in entry ? readReminder(entry.reminder) : null;
    const { text, next } = badgeAt(session.privacyMode ? null : reminder ?? null, Date.now());
    await paintBadge(text);
    const alarm = await browser.alarms.get(alarmName);
    if (next === null) {
      if (alarm) await browser.alarms.clear(alarmName);
    } else if (alarm?.scheduledTime !== next) {
      await browser.alarms.create(alarmName, { when: next });
    }
  }
  // Serialize storage changes and alarm callbacks; always recompute from the wall clock.
  let pending = Promise.resolve();
  function scheduleRefresh() {
    pending = pending.then(refreshBadge).catch(async () => {
      await browser.action.setBadgeText({ text: '' });
      console.warn('CALENDAR_BADGE_UNAVAILABLE');
    });
  }
  browser.alarms.onAlarm.addListener(alarm => { if (alarm.name === alarmName) scheduleRefresh(); });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.panelConfig || changes.portalUrl)) {
      if (changes.panelConfig) {
        const before = restoreConfig({ panelConfig: changes.panelConfig.oldValue });
        const after = restoreConfig({ panelConfig: changes.panelConfig.newValue });
        const removed = before.pages.filter(page => !after.pages.some(next => next.id === page.id && next.url === page.url));
        if (removed.length) void browser.storage.session.remove(removed.map(page => badgeKey(page.id)));
      }
      scheduleRefresh();
    } else if (area === 'session' && Object.keys(changes).some(key => key === 'privacyMode' || key.startsWith('calendarBadge:'))) {
      scheduleRefresh();
    }
  });
  scheduleRefresh();
  browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
    console.warn('SIDE_PANEL_UNAVAILABLE');
  });
});
