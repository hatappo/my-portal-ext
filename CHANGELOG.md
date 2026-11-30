# Changelog

All notable changes to My Portal Extension (formerly Alcove) are documented here. Versions follow Semantic Versioning. GitHub releases are development builds; Chrome Web Store publication has not started.

## [0.8.1] - 2026-11-30

- Run the browser suite against the same build that ships in the release ZIP, and skip duplicate CI runs on pull requests.

## [0.8.0] - 2026-11-30

- Show the minutes until the next calendar appointment on the toolbar, with a brief flash when the number changes.
- Keep the countdown visible when a portal reminder is silenced or the side panel is closed. Blackout hides the badge.

## [0.7.0] - 2026-11-30

- Replace the Alcove toolbar icon with an ivory serif M on walnut brown.
- Remove Chrome bookmark import and its optional permission.
- Show an open eye when the panel is visible and a closed eye during blackout.
- Toggle Calendar and Inbox & Tasks independently and open portal settings from the header menu.

## [0.6.0] - 2026-11-30

### Removed

- Page annotations, their controls, and dedicated page-access permissions. Notes now belong to the standalone Inscribo extension; existing bookmark and local data are preserved.

## [0.5.0] - 2026-11-28

### Added

- Local page comments anchored to selected text through Text Fragment URLs, with an editor, JSON export, and automatic restoration on revisits.
- Header controls for hiding comments, showing markers, or showing all comment bodies; display mode is shared across open panels.
- Warm speech-bubble markers and expandable comment popovers, with light/dark appearance and reduced-motion support.

### Changed

- Require HTTP(S) site access for page comments. Automatic content scripts run only on sites with saved comments; comment data stays in local extension storage.
- Use lightbulb icons for panel blackout and align compact header controls.

### Fixed

- Improve comment text contrast and typography in both light and dark appearance.
- Dismiss lingering menu tooltips when opening the comment editor.

## [0.4.0] - 2026-11-26

### Added

- Negotiated portal navigation in a compact extension header, with synchronized tabs, language labels and a calendar pin indicator.
- Navigation-only integration for localhost previews, retaining production-only bookmark import permissions.
- Fallback to the portal header when navigation negotiation is unsupported or incomplete.

### Changed

- Use Skeleton App Bar, segmented controls, popovers and tooltips, with standard button and divider styles, plus a Skeleton Combobox page picker in the shared header.
- Distinguish portal settings from extension settings; retain calendar pin controls inside the portal.
- Consolidate portal navigation and extension controls into one header; remove the footer wordmark. Keep blackout directly accessible and group other controls in a click-open menu.

## [0.3.0] - 2026-11-26

### Added

- HTTP local previews on localhost, its subdomains, and 127.0.0.1 without relaxing HTTPS requirements for other hosts.

- Selected-folder Chrome bookmark preview and append-only import into My Portal's Links spreadsheet, with optional folder tags and TSV export.
- Optional bookmark permission, requested only when choosing bookmarks; no tokens or credentials are transferred to the extension.

### Changed

- Rename the project to `my-portal-ext` and make it a dedicated My Portal companion, while keeping multiple HTTPS pages.
- Accept ordinary portal URLs. Connection parameters and per-frame nonces are added internally; URL templates are no longer a setting.
- Preserve the original icon and warm footer styling.

## [0.2.0] - 2026-11-17

### Changed

- Replace the inherited P icon with an outlined Allura A on a pale cream-and-gold background.
- Match the footer wordmark to the warm icon palette, with light, dark, and blackout colors.

### Fixed

- Stage extension archives outside hidden build directories for GitHub Actions artifact upload.

## [0.1.0] - 2026-11-17

### Added

- Standalone Chrome Side Panel extension extracted from gas-portal.
- Multiple HTTPS pages with optional names, drag/keyboard reordering, and a footer selector.
- Lazy iframe loading and retained state when switching pages, with per-page reload.
- Optional `{nonce}` URL templates with fresh random values on load or reload.
- One-click blackout and double-click reveal, synchronized between open panels.
- English and Japanese settings, following browser language by default.
- Independent WXT/Svelte/Skeleton build, tests, and GitHub development ZIP releases.

### Security

- HTTPS-only page validation, sandboxed iframes, and locally packaged extension scripts.
- No response-header rewriting, content scripts, or broad website host permissions.
- Content remains hidden until session visibility settings are restored successfully.

[0.1.0]: https://github.com/hatappo/alcove/releases/tag/v0.1.0

[0.2.0]: https://github.com/hatappo/alcove/compare/v0.1.0...v0.2.0
