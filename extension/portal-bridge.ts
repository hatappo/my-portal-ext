import { isLocalPreviewUrl } from './config.ts';
/** A per-frame channel; credentials never cross this boundary. */
export function isPortalOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.origin === origin && url.protocol === 'https:' && !url.port &&
      (url.hostname === 'script.google.com' || url.hostname === 'script.googleusercontent.com' || url.hostname.endsWith('-script.googleusercontent.com'));
  } catch { return false; }
}
export type PortalChannel = { source: Window; origin: string; nonce: string; capabilities: string[] };
export function readyChannel(event: MessageEvent, nonce: string, previewOrigin?: string): PortalChannel | null {
  const data = event.data;
  const local = previewOrigin !== undefined;
  if (local && (!isLocalPreviewUrl(previewOrigin) || event.origin !== previewOrigin)) return null;
  if ((!local && !isPortalOrigin(event.origin)) || !event.source || event.source === window || !/^[a-f0-9]{32}$/.test(nonce) ||
    data?.type !== 'gas-portal:side-panel-ready' || data.nonce !== nonce || !Array.isArray(data.capabilities)) return null;
  const capabilities = ['navigation-v3', 'calendar-badge-v1'].filter(value => data.capabilities.includes(value));
  if (!capabilities.includes('navigation-v3')) return null;
  return { source: event.source as Window, origin: event.origin, nonce, capabilities };
}
export const panelIds = ['calendar', 'inbox-and-tasks'] as const;
export type PanelId = typeof panelIds[number];
export type NavigationState = { page: 'home' | 'settings'; panels: PanelId[]; language: 'en' | 'ja'; attached: boolean };
export type NavigationCommand = { action: 'home' | 'settings' } | { action: 'toggle'; panel: PanelId };
export function readNavigationState(value: unknown): NavigationState | null {
  if (!value || typeof value !== 'object') return null;
  const state = value as NavigationState;
  if (!['home', 'settings'].includes(state.page) || typeof state.attached !== 'boolean' ||
    !['en', 'ja'].includes(state.language) || !Array.isArray(state.panels) || state.panels.length > panelIds.length ||
    !state.panels.every(id => panelIds.includes(id)) || new Set(state.panels).size !== state.panels.length) return null;
  return { page: state.page, panels: [...state.panels], attached: state.attached, language: state.language };
}
export function matchesChannel(event: MessageEvent, channel: PortalChannel): boolean {
  return event.source === channel.source && event.origin === channel.origin && event.data?.nonce === channel.nonce;
}
export function sendNavigation(channel: PortalChannel, command: {action: 'connect' | 'disconnect'} | NavigationCommand) {
  if (!channel.capabilities.includes('navigation-v3')) return;
  channel.source.postMessage({ type: 'my-portal:navigation-command', nonce: channel.nonce, ...command,
    ...(command.action === 'connect' && channel.capabilities.includes('calendar-badge-v1') ? { calendarBadge: true } : {}) }, channel.origin);
}
export function randomNonce(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('');
}
