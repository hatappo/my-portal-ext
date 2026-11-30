# My Portal Extension

A Chrome Side Panel companion for [My Portal](https://github.com/hatappo/my-portal-gas), built with WXT, Svelte, and Skeleton. Keep several portals or HTTPS pages open beside your browser tabs.

## Features

- Up to 20 pages, with optional names, a header menu, and drag/keyboard reordering.
- Lazy loading and retained page state while the panel document remains open.
- Ordinary deployed GAS URLs: connection parameters are handled internally.
- One-click blackout and double-click reveal for screen sharing.
- English and Japanese controls, following the browser language by default.

## Install and connect

The extension is **not yet published on the Chrome Web Store**. Build with Node.js 26.13.1 or newer in the 26.x series and npm 12.2.2 or newer:

```sh
npm ci
npm run build
```

Load `extension/.output/chrome-mv3` using **Load unpacked** in `chrome://extensions`. Open **My Portal Extension** from its toolbar button.

1. Copy **Extension ID** from extension settings.
2. Save it in the portal's **Settings → Extension → Additional allowed extension ID**.
3. Register the portal's ordinary deployed `/exec` URL as a page in the extension. Save and connect.

No query parameters or templates need to be entered. Existing GAS connection URLs are normalized when restored. **Open tab** opens the ordinary URL.

Downloadable development ZIPs are published on [GitHub Releases](https://github.com/hatappo/my-portal-ext/releases). Older releases retain their `alcove-…` archive names and behavior. Use `npm run dev` for development or `npm run zip` to package a build.

An unpacked extension's ID and settings storage can change when its directory moves. Before moving from an Alcove checkout, copy its saved page URLs and extension settings. Load the new directory, register its ID in each portal, and check it before removing the old installation. A future store installation will have a stable ID.

## Page behavior and privacy

- Pages load on first selection and stay mounted when switching or opening settings. Changing a URL or deleting a page discards only that document. Explicit reload affects only the selected page.
- Chrome can destroy the panel document when closing it. Reopening then reloads the selected page. Hidden pages remain inert, but their scripts and network activity may continue.
- Local previews accept HTTP URLs on `localhost`, its subdomains, and `127.0.0.1`, with any port (for example, `http://localhost:4173/#inbox-and-tasks`). Other HTTP hosts, LAN addresses, and embedded credentials are rejected. Local pages receive navigation connection parameters.
- Other HTTPS pages still work when they permit embedding. They do not receive portal parameters. CSP and `X-Frame-Options` are not bypassed; Chrome internal pages cannot be embedded.
- Required permissions are `sidePanel`, `storage`, and `alarms`. No page content scripts or host permissions are used.
- Settings use `chrome.storage.local`; blackout uses `chrome.storage.session`.
- Portal credentials remain in GAS. The navigation channel checks the frame, origin, and nonce. The iframe sandbox does not allow arbitrary top-level navigation.
- Blackout hides content and disables interaction. It does not log out, stop network traffic, or conceal Chrome's own panel header.
- No analytics or separate backend.

Page annotations have moved to **Inscribo**, an independent extension. This update removes the annotation UI and page access; existing bookmarks and extension-local note data are not deleted. Inscribo can adopt the existing `inscribo` bookmark folder. Legacy extension-local notes are isolated by extension ID: if you need a copy, export them as JSON from v0.5.0 before updating. Inscribo does not automatically import that local data. Reload previously annotated tabs after updating to remove overlays left in those documents.

## Development

```sh
npm run check
npx playwright install chromium
npm run test:browser
```

Both repositories build independently; the extension imports no sibling source files. Browser tests exercise navigation, blackout, and page switching using mock pages.

Tags must match `package.json`. Pushing a `v*` tag publishes a development ZIP, not a Chrome Web Store release. See [CHANGELOG.md](CHANGELOG.md).

## License

MIT. Formerly Alcove, extracted from gas-portal (now My Portal). The extension icon is an ivory serif M on walnut brown. See [NOTICE](NOTICE) for attribution.


### Portal navigation in the extension

Updated portals negotiate a compact icon navigation header with the extension. The extension adds `header=external` internally alongside its per-frame connection parameters. The portal hides its own header only after the extension has rendered replacement controls. Calendar and Inbox & Tasks can be shown independently. Panel visibility and language follow the portal state; navigation does not reload the iframe or discard drafts. The header includes blackout and a **More options** menu for page switching, portal settings and extension settings.

If the portal is older or negotiation fails, its normal header stays available. Local mock previews can negotiate the same navigation on loopback URLs. No additional Chrome permissions or GAS scopes are needed.

### Calendar countdown badge

For the selected portal, the toolbar badge counts down during its upcoming-event notice window and clears at the start. Silencing the reminder on a portal card leaves the toolbar countdown running. Only the next start time and notice duration cross the portal connection. Closing the panel keeps the last synced reminder for the current browser session. Changes made to the calendar while the panel is closed take effect after the next sync. Blackout hides the badge too.
