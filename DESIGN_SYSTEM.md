# Flocki interface conventions

Use the shared components in src/assets/base.css. Prefer the existing utility classes when adding screens so shared controls continue to work with keyboard focus, coarse pointers and narrower viewports.

## Pages

- Use app-page for the sidebar offset. Put one h1 and related actions in app-page-header. Let actions wrap. Use app-settings-label for the Settings heading above an admin title.
- Use app-page-section for gutters, app-panel for grouped content and app-panel-pad for its inset. Keep metadata compact when empty.
- Use text-ink for headings and text-muted for secondary information. Reserve brand blue for links, selection and primary actions. Include a label or symbol for each status.
- Use container widths for widgets sharing space with a sidebar. Dashboard columns begin at 768 and 1400 CSS pixels of available width.

## Controls

Use app-action-primary for the principal action, app-action-secondary for alternatives, app-link-btn for compact labelled actions and app-toolbar-btn for named icon controls. Give fields visible labels where possible. Use app-field and app-label. Use app-data-table inside app-table-wrap. On small screens provide an accessible record list when a table would hide important actions.

Use app-empty-state for empty collections. Distinguish loading, errors and filtered results. Label dialogs, move focus into them when opened and restore focus when closed. Check Escape, visible keyboard focus and tab order. Keep ministry-specific links inside their expandable ministry, including pinned shortcuts.

## Regression checks

Branches containing ui-review run the shared page checks and additional module fixtures in Web checks. For local inspection start Vite with npm run dev and open /tests/dashboard.html?review or /tests/settings.html?review&Access. Fixtures use sample records. Check 390, 768 and 1440 px and confirm the document fits, controls remain reachable and the active navigation matches the page. Automated checks do not cover screen readers or every permission combination.
