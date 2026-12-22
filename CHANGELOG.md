# Changelog

## [1.1.1]
### 🐛 Bug Fixes
- **Timeline Card Upcoming Subtext:** Restricted the upcoming birthdays count in the `birthdays-timeline-card` header subtext to entries within the configured `upcoming_days` threshold.
- **Birthday Modal Mobile Layout:** Fixed the create/edit modal (`birthday-modal`) on narrow mobile screens so the first and last name inputs split cleanly 50:50 without overflowing the visible modal area.

## [1.1.0]
### 🚀 New Features
- **Birthdays Card Pagination:** Added pagination and a configurable `items_per_page` option (default `10`, `0` to disable) to `birthdays-card` and its visual editor.
- **Collapsible Birthday Timeline Card:** Added a subtext summarizing today's and upcoming birthdays, an expand/collapse trigger, and a `default_expanded` toggle option in `birthdays-timeline-card` and its visual editor.
- **Timeline Card Fading End Line:** Added a fading horizontal axis line after the last node in `birthdays-timeline-card` to visually indicate that birthdays continue beyond the displayed range.

### 🐛 Bug Fixes
- **Timeline Card Mushroom Alignment:** Reduced `birthdays-timeline-card` outer padding and header gap to `10px` so the header icon aligns flush with standard Mushroom cards.
