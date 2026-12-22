const _v = new URLSearchParams(import.meta.url.split('?')[1]).get('v') || Date.now();
const [{ localize }, { matchesCardFilter }] = await Promise.all([
  import(`./utils/i18n.js?v=${_v}`),
  import(`./utils/filters.js?v=${_v}`),
  import(`./modals/birthday-modal.js?v=${_v}`),
  import(`./birthdays-timeline-card-editor.js?v=${_v}`),
]);

/**
 * Register Mushroom-style horizontal timeline card in the Home Assistant Card Picker.
 */
window.customCards = window.customCards || [];
window.customCards.push({
  type: "birthdays-timeline-card",
  name: "Birthday Timeline Card",
  description: "Mushroom-style horizontal timeline displaying upcoming birthdays.",
  preview: true,
});

class BirthdaysTimelineCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {};
    this._hass = null;
    this._birthdays = [];
    this._settings = { upcoming_days: 30 };
    this._activeFilters = new Set(['today', 'upcoming']);
    this._unsubEvents = null;
    this._expanded = undefined;

    this.addEventListener('birthday-saved', (e) => this._onBirthdaySaved(e));
    this.addEventListener('birthday-deleted', (e) => this._onDeleteBirthday(e.detail.birthdayId, e.detail.name, e.detail.confirmed, e.detail.deleted));
  }

  static getConfigElement() {
    return document.createElement('birthdays-timeline-card-editor');
  }

  static getStubConfig(hass) {
    return {
      type: "custom:birthdays-timeline-card",
      title: localize(hass, 'timeline_title'),
      show_header: true,
      show_add: false,
      default_expanded: true,
      max_items: 10,
      filter_by: "days[90]",
    };
  }

  setConfig(config) {
    if (!config) {
      throw new Error("Invalid configuration");
    }
    const prevDefaultExpanded = this._config?.default_expanded;
    const nextDefaultExpanded = config.default_expanded !== false;

    this._config = {
      title: config.title,
      show_header: config.show_header !== false,
      show_add: config.show_add === true,
      max_items: config.max_items !== undefined ? config.max_items : 10,
      ...config,
      default_expanded: nextDefaultExpanded,
    };

    if (this._expanded === undefined || prevDefaultExpanded !== nextDefaultExpanded) {
      this._expanded = nextDefaultExpanded;
    }

    if (this._hass) {
      this._render();
    }
  }

  set hass(hass) {
    const oldHass = this._hass;
    this._hass = hass;

    if (!oldHass && hass) {
      this._subscribeEvents();
      this._fetchData();
      return;
    }

    const themeChanged = Boolean(oldHass?.themes?.darkMode) !== Boolean(hass?.themes?.darkMode);
    const langChanged = oldHass?.language !== hass?.language;
    if (themeChanged || langChanged) {
      this._render();
    }
  }

  connectedCallback() {
    if (this._hass && !this._unsubEvents) {
      this._subscribeEvents();
      this._fetchData();
    }
  }

  disconnectedCallback() {
    if (this._unsubEvents) {
      this._unsubEvents();
      this._unsubEvents = null;
    }
  }

  async _subscribeEvents() {
    if (!this._hass || !this._hass.connection) return;
    try {
      this._unsubEvents = await this._hass.connection.subscribeEvents(
        () => this._fetchData(),
        'birthdays_updated'
      );
    } catch (err) {
      console.error('Error subscribing to birthdays_updated event:', err);
    }
  }

  async _fetchData() {
    if (!this._hass) return;
    try {
      const res = await this._hass.callWS({ type: 'birthdays/get_data' });
      if (res) {
        this._birthdays = res.birthdays || [];
        this._settings = res.settings || { upcoming_days: 30 };
        this._render();
      }
    } catch (err) {
      console.error('Error fetching birthdays data:', err);
    }
  }

  localize(key, replace = null) {
    return localize(this._hass, key, replace);
  }

  /**
   * Show a native Home Assistant toast notification at the bottom of the viewport.
   * @param {string} message - Message to display.
   */
  _showToast(message) {
    if (!message) return;
    this.dispatchEvent(new CustomEvent('hass-notification', {
      detail: { message },
      bubbles: true,
      composed: true,
    }));
  }

  async _onBirthdaySaved(e) {
    const { birthdayId, payload, saved } = e.detail;
    try {
      const isEdit = Boolean(birthdayId);
      if (!saved) {
        if (isEdit) {
          await this._hass.callWS({
            type: 'birthdays/edit_birthday',
            birthday_id: String(birthdayId),
            ...payload,
          });
        } else {
          await this._hass.callWS({
            type: 'birthdays/add_birthday',
            ...payload,
          });
        }
      }
      await this._fetchData();
      this._showToast(this.localize(isEdit ? 'modal_edit_title' : 'modal_add_title') + ' ✓');
    } catch (err) {
      console.error('Failed to save birthday:', err);
      alert(`${this.localize('error_saving')}: ${err.message || err}`);
    }
  }

  async _onDeleteBirthday(id, name, confirmed = false, deleted = false) {
    const confirmMsg = this.localize('modal_delete_confirm', { name: name });
    if (!confirmed && !confirm(confirmMsg)) return;

    try {
      if (!deleted) {
        await this._hass.callWS({
          type: 'birthdays/delete_birthday',
          birthday_id: String(id),
        });
      }
      await this._fetchData();
      this._showToast(this.localize('btn_delete') + ' ✓');
    } catch (err) {
      console.error('Failed to delete birthday:', err);
      alert(`${this.localize('error_deleting')}: ${err.message || err}`);
    }
  }

  /**
   * Opens the birthday modal in creation mode.
   */
  _openAddModal() {
    const modal = this.shadowRoot.getElementById('modal-birthday');
    if (modal) {
      modal.open(null, this._hass);
    }
  }

  _openEditModal(birthday) {
    const modal = this.shadowRoot.getElementById('modal-birthday');
    if (modal) {
      modal.open(birthday, this._hass);
    }
  }

  _getTargetDate(b) {
    if (b.next_date && typeof b.next_date === 'string' && b.next_date.includes('-')) {
      const [yyyy, mm, dd] = b.next_date.split('-').map(Number);
      if (yyyy && mm && dd) {
        return new Date(yyyy, mm - 1, dd);
      }
    }
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const targetDate = new Date(now.getFullYear(), (b.month || 1) - 1, b.day || 1);
    if (targetDate < todayStart) {
      targetDate.setFullYear(targetDate.getFullYear() + 1);
    }
    return targetDate;
  }

  _formatDate(b) {
    const d = this._getTargetDate(b);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}.${mm}.${d.getFullYear()}`;
  }

  _getShortWeekday(dateObj) {
    const isDe = this._hass && this._hass.language && this._hass.language.startsWith('de');
    const deDays = ['So', 'Mon', 'Die', 'Mit', 'Do', 'Fr', 'Sam'];
    const enDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const list = isDe ? deDays : enDays;
    return list[dateObj.getDay()] || '';
  }

  /**
   * Escape HTML special characters for safe template interpolation.
   * @param {string} value - Raw text to escape.
   * @returns {string} Escaped HTML string.
   */
  _escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Build the localized summary subtext for today's and upcoming birthdays.
   * @param {Array<object>} items - Filtered birthday entries shown in the timeline.
   * @param {number} upcomingLimit - Configured day threshold for upcoming birthdays.
   * @returns {string} Localized summary text.
   */
  _buildSubtext(items, upcomingLimit = 30) {
    const todayItems = items.filter((b) => Boolean(b.is_today));
    const upcomingItems = items.filter(
      (b) => !b.is_today && b.days_until > 0 && b.days_until <= upcomingLimit
    );
    const todayCount = todayItems.length;
    const upcomingCount = upcomingItems.length;

    if (todayCount === 0 && upcomingCount === 0) {
      return this.localize('timeline_subtext_none');
    }
    if (todayCount === 0) {
      return upcomingCount === 1
        ? this.localize('timeline_subtext_upcoming_one', { name: upcomingItems[0].name })
        : this.localize('timeline_subtext_upcoming_many', { count: upcomingCount });
    }
    if (todayCount === 1) {
      const name = todayItems[0].name;
      if (upcomingCount === 0) {
        return this.localize('timeline_subtext_today_one', { name });
      }
      return upcomingCount === 1
        ? this.localize('timeline_subtext_today_one_upcoming_one', { name })
        : this.localize('timeline_subtext_today_one_upcoming_many', { name, count: upcomingCount });
    }
    if (upcomingCount === 0) {
      return this.localize('timeline_subtext_today_many', { count: todayCount });
    }
    return upcomingCount === 1
      ? this.localize('timeline_subtext_today_many_upcoming_one', { todayCount })
      : this.localize('timeline_subtext_today_many_upcoming_many', { todayCount, upcomingCount });
  }

  /**
   * Toggle the collapsed/expanded state of the timeline section smoothly.
   */
  _toggleExpanded() {
    this._expanded = !this._expanded;
    const isExpanded = Boolean(this._expanded);
    const collapseEl = this.shadowRoot.getElementById('timeline-collapse');
    const expandBtn = this.shadowRoot.getElementById('btn-expand-trigger');
    const label = this.localize(isExpanded ? 'timeline_collapse' : 'timeline_expand');

    if (collapseEl) {
      collapseEl.classList.toggle('is-expanded', isExpanded);
    }
    if (expandBtn) {
      expandBtn.classList.toggle('is-expanded', isExpanded);
      expandBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
      expandBtn.setAttribute('title', label);
      expandBtn.setAttribute('aria-label', label);
    }
  }

  _filterBirthdays() {
    const upcomingThreshold = this._settings?.upcoming_days ?? 30;
    const maxItems = this._config.max_items || 10;

    const list = this._birthdays.filter((b) => matchesCardFilter(b, this._config, upcomingThreshold));
    return list.slice(0, maxItems);
  }

  _getStyles(
    colorToday = '#F44336',
    colorUpcoming = '#FFC107',
    colorNormal = '#757575',
    transparencyToday = 8,
    transparencyUpcoming = 8,
    transparencyNormal = 5
  ) {
    return `
      <style>
        :host {
          display: block;
          --mush-spacing: 12px;
          --mush-icon-size: 42px;
          --mush-today-color: ${colorToday};
          --mush-upcoming-color: ${colorUpcoming};
          --mush-normal-color: ${colorNormal};
          --mush-today-transparency: ${transparencyToday}%;
          --mush-upcoming-transparency: ${transparencyUpcoming}%;
          --mush-normal-transparency: ${transparencyNormal}%;
        }
        ha-card {
          padding: 10px;
          border-radius: var(--ha-card-border-radius, 12px);
          box-shadow: var(--ha-card-box-shadow, none);
          background: var(--ha-card-background, var(--card-background-color, #ffffff));
          color: var(--primary-text-color, #212121);
          box-sizing: border-box;
          overflow: hidden;
        }
        /* Mushroom-style Header */
        .mush-header {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 0;
        }
        .mush-header.is-collapsible {
          cursor: pointer;
          user-select: none;
        }
        .mush-header.is-compact {
          justify-content: flex-end;
          margin-bottom: 6px;
        }
        .mush-header-icon {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--secondary-background-color, rgba(128, 128, 128, 0.12));
          color: var(--secondary-text-color, #757575);
          flex-shrink: 0;
          transition: background 0.15s ease, color 0.15s ease;
        }
        .mush-header-icon.is-today {
          background: color-mix(in srgb, var(--mush-today-color, #F44336) 16%, transparent);
          color: var(--mush-today-color, #F44336);
        }
        .mush-header-icon.is-upcoming {
          background: color-mix(in srgb, var(--mush-upcoming-color, #FFC107) 18%, transparent);
          color: var(--mush-upcoming-color, #FFC107);
        }
        .mush-header-icon ha-icon {
          --mdc-icon-size: 20px;
          --icon-primary-color: currentColor;
        }
        .mush-header-info {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          justify-content: center;
        }
        .mush-header-title {
          font-size: 0.95rem;
          font-weight: 600;
          color: var(--primary-text-color, inherit);
          line-height: 1.3;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .mush-header-subtitle {
          font-size: 0.78rem;
          font-weight: 400;
          color: var(--secondary-text-color, #757575);
          line-height: 1.35;
          margin-top: 1px;
          overflow-wrap: break-word;
        }
        .mush-header-actions {
          margin-left: auto;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }
        .mush-header-btn {
          flex-shrink: 0;
          width: 32px;
          height: 32px;
          border-radius: 50%;
          border: none;
          padding: 0;
          background: var(--secondary-background-color, rgba(128, 128, 128, 0.12));
          color: var(--secondary-text-color, #757575);
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          transition: background 0.15s ease, color 0.15s ease, transform 0.1s ease;
        }
        .mush-header-btn ha-icon {
          --mdc-icon-size: 18px;
        }
        .mush-expand-btn ha-icon {
          --mdc-icon-size: 20px;
          transition: transform 0.22s ease;
        }
        .mush-expand-btn.is-expanded ha-icon {
          transform: rotate(180deg);
        }
        .mush-header.is-collapsible:hover .mush-expand-btn,
        .mush-header-btn:hover {
          background: color-mix(in srgb, var(--primary-color, #03a9f4) 16%, transparent);
          color: var(--primary-color, #03a9f4);
        }
        .mush-header-btn:hover {
          transform: scale(1.05);
        }
        .mush-header-btn:active {
          transform: scale(0.96);
        }
        /* Collapsible Timeline Container */
        .timeline-collapse {
          display: grid;
          grid-template-rows: 0fr;
          opacity: 0;
          margin-top: 0;
          transition: grid-template-rows 0.22s ease, opacity 0.18s ease, margin-top 0.22s ease;
        }
        .timeline-collapse.is-expanded {
          grid-template-rows: 1fr;
          opacity: 1;
          margin-top: 10px;
        }
        .timeline-collapse.no-header.is-expanded {
          margin-top: 0;
        }
        .timeline-collapse-inner {
          overflow: hidden;
          min-height: 0;
        }
        /* Horizontal Timeline Track */
        .timeline-scroll {
          display: flex;
          align-items: stretch;
          overflow-x: auto;
          padding: 4px 2px 6px;
          scroll-snap-type: x proximity;
          scrollbar-width: thin;
        }
        .timeline-scroll::-webkit-scrollbar {
          height: 5px;
        }
        .timeline-scroll::-webkit-scrollbar-thumb {
          background: rgba(128, 128, 128, 0.28);
          border-radius: 4px;
        }
        .timeline-node {
          flex: 0 0 auto;
          min-width: 144px;
          max-width: 176px;
          padding: 4px 8px;
          display: flex;
          flex-direction: column;
          align-items: center;
          box-sizing: border-box;
          cursor: pointer;
          scroll-snap-align: start;
          border-radius: 12px;
          transition: background 0.15s ease;
        }
        .timeline-node:hover {
          background: rgba(128, 128, 128, 0.06);
        }
        /* Top Countdown Pill */
        .node-pill {
          font-size: 0.72rem;
          font-weight: 600;
          padding: 2px 9px;
          border-radius: 999px;
          border: 1px solid transparent;
          box-sizing: border-box;
          flex-shrink: 0;
          white-space: nowrap;
          line-height: 1.4;
          margin-bottom: 4px;
        }
        .node-pill.is-today {
          background: var(--mush-today-color, #F44336);
          color: #ffffff;
          box-shadow: 0 2px 8px color-mix(in srgb, var(--mush-today-color, #F44336) 40%, transparent);
        }
        .node-pill.is-upcoming {
          background: color-mix(in srgb, var(--mush-upcoming-color, #FFC107) var(--mush-upcoming-transparency, 8%), transparent);
          border-color: color-mix(in srgb, var(--mush-upcoming-color, #FFC107) 45%, transparent);
          color: var(--primary-text-color, #212121);
        }
        .node-pill.is-normal {
          background: color-mix(in srgb, var(--mush-normal-color, #757575) var(--mush-normal-transparency, 5%), transparent);
          border-color: color-mix(in srgb, var(--mush-normal-color, #757575) 22%, transparent);
          color: var(--secondary-text-color, #757575);
        }
        /* Axis + Mushroom Circle Row */
        .node-axis-row {
          position: relative;
          width: 100%;
          height: 50px;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          margin: 2px 0 6px;
        }
        .node-axis-row::before,
        .node-axis-row::after {
          content: '';
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          height: 2px;
          background: var(--divider-color, rgba(128, 128, 128, 0.25));
          z-index: 1;
        }
        .node-axis-row::before {
          left: -8px;
          right: 50%;
        }
        .node-axis-row::after {
          left: 50%;
          right: -8px;
        }
        .timeline-node:first-child .node-axis-row::before {
          display: none;
        }
        .timeline-node:last-child .node-axis-row::after {
          background: linear-gradient(
            to right,
            var(--divider-color, rgba(128, 128, 128, 0.25)) calc(var(--mush-icon-size) / 2),
            transparent 100%
          );
        }
        /* Mushroom Avatar / Icon Circle */
        .mush-circle {
          width: var(--mush-icon-size);
          height: var(--mush-icon-size);
          border-radius: 50%;
          position: relative;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.9rem;
          font-weight: 700;
          letter-spacing: 0.02em;
          box-sizing: border-box;
          transition: transform 0.15s ease, box-shadow 0.15s ease;
          background: var(--card-background-color, #ffffff);
        }
        .timeline-node:hover .mush-circle {
          transform: scale(1.07);
        }
        .mush-circle.is-today {
          background: color-mix(in srgb, var(--mush-today-color, #F44336) var(--mush-today-transparency, 8%), var(--card-background-color, #ffffff));
          color: var(--mush-today-color, #F44336);
          border: 2px solid var(--mush-today-color, #F44336);
          animation: pulseNodeToday 2.2s infinite ease-in-out;
        }
        .mush-circle.is-upcoming {
          background: color-mix(in srgb, var(--mush-upcoming-color, #FFC107) var(--mush-upcoming-transparency, 8%), var(--card-background-color, #ffffff));
          color: var(--primary-text-color, #212121);
          border: 2px solid var(--mush-upcoming-color, #FFC107);
        }
        .mush-circle.is-normal {
          background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, var(--card-background-color, #ffffff));
          color: var(--primary-color, #03a9f4);
          border: 2px solid color-mix(in srgb, var(--primary-color, #03a9f4) 45%, transparent);
        }
        @keyframes pulseNodeToday {
          0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--mush-today-color, #F44336) 0%, transparent); }
          50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--mush-today-color, #F44336) 28%, transparent); }
        }
        /* Corner Mini-Badges on Mushroom Circle */
        .circle-badge {
          position: absolute;
          bottom: -3px;
          right: -3px;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: var(--card-background-color, #ffffff);
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.65rem;
          line-height: 1;
        }
        .circle-badge-top {
          position: absolute;
          top: -4px;
          right: -4px;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #f59e0b;
          color: #ffffff;
          border: 2px solid var(--card-background-color, #ffffff);
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
          box-sizing: border-box;
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 3;
        }
        .circle-badge-top ha-icon {
          --mdc-icon-size: 11px;
        }
        /* Bottom Text Block (Mushroom primary/secondary) */
        .node-name {
          font-size: 0.85rem;
          font-weight: 600;
          color: var(--primary-text-color, inherit);
          text-align: center;
          width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          line-height: 1.25;
        }
        .node-secondary {
          font-size: 0.74rem;
          color: var(--secondary-text-color, #757575);
          text-align: center;
          white-space: nowrap;
          margin-top: 2px;
          min-height: 1.2em;
        }
        .empty-state {
          text-align: center;
          padding: 14px 8px;
          color: var(--secondary-text-color, #757575);
          font-size: 0.88rem;
        }
      </style>
    `;
  }

  _render() {
    if (!this._hass) return;

    const showHeader = this._config.show_header !== false;
    const showAdd = this._config.show_add === true;
    const defaultExpanded = this._config.default_expanded !== false;
    if (this._expanded === undefined) {
      this._expanded = defaultExpanded;
    }
    const isExpanded = !showHeader || Boolean(this._expanded);
    const displayTitle = this._config.title !== undefined && this._config.title !== ''
      ? this._config.title
      : this.localize('timeline_title');

    const isDarkMode = Boolean(this._hass?.themes?.darkMode);
    const themeSuffix = isDarkMode ? 'dark' : 'light';
    const colorToday = this._settings?.[`color_today_${themeSuffix}`]
      || this._settings?.color_today
      || (isDarkMode ? '#EF5350' : '#F44336');
    const colorUpcoming = this._settings?.[`color_upcoming_${themeSuffix}`]
      || this._settings?.color_upcoming
      || (isDarkMode ? '#FFD54F' : '#FFC107');
    const colorNormal = this._settings?.[`color_normal_${themeSuffix}`]
      || this._settings?.color_normal
      || (isDarkMode ? '#9E9E9E' : '#757575');
    const transparencyToday = this._settings?.[`transparency_today_${themeSuffix}`] ?? 8;
    const transparencyUpcoming = this._settings?.[`transparency_upcoming_${themeSuffix}`] ?? 8;
    const transparencyNormal = this._settings?.[`transparency_normal_${themeSuffix}`] ?? 5;
    const highlightLimit = this._settings?.upcoming_days ?? 30;

    const items = this._filterBirthdays();
    const hasToday = items.some((b) => Boolean(b.is_today));
    const hasUpcoming = items.some(
      (b) => !b.is_today && b.days_until > 0 && b.days_until <= highlightLimit
    );
    const headerIconState = hasToday ? 'is-today' : (hasUpcoming ? 'is-upcoming' : '');
    const subtext = this._buildSubtext(items, highlightLimit);
    const expandLabel = this.localize(isExpanded ? 'timeline_collapse' : 'timeline_expand');

    let html = this._getStyles(
      colorToday,
      colorUpcoming,
      colorNormal,
      transparencyToday,
      transparencyUpcoming,
      transparencyNormal
    );

    html += `
      <ha-card>
        ${(showHeader || showAdd) ? `
          <div class="mush-header ${showHeader ? 'is-collapsible' : 'is-compact'}" id="mush-header">
            ${showHeader ? `
              <div class="mush-header-icon ${headerIconState}">
                <ha-icon icon="mdi:cake-variant"></ha-icon>
              </div>
              <div class="mush-header-info">
                <div class="mush-header-title">${this._escapeHtml(displayTitle)}</div>
                <div class="mush-header-subtitle">${this._escapeHtml(subtext)}</div>
              </div>
            ` : ''}
            <div class="mush-header-actions">
              ${showAdd ? `
                <button
                  type="button"
                  class="mush-header-btn"
                  id="btn-add-trigger"
                  title="${this._escapeHtml(this.localize('modal_add_title'))}"
                  aria-label="${this._escapeHtml(this.localize('modal_add_title'))}"
                >
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              ` : ''}
              ${showHeader ? `
                <button
                  type="button"
                  class="mush-header-btn mush-expand-btn ${isExpanded ? 'is-expanded' : ''}"
                  id="btn-expand-trigger"
                  aria-expanded="${isExpanded ? 'true' : 'false'}"
                  title="${this._escapeHtml(expandLabel)}"
                  aria-label="${this._escapeHtml(expandLabel)}"
                >
                  <ha-icon icon="mdi:chevron-down"></ha-icon>
                </button>
              ` : ''}
            </div>
          </div>
        ` : ''}

        <div class="timeline-collapse ${isExpanded ? 'is-expanded' : ''} ${showHeader ? '' : 'no-header'}" id="timeline-collapse">
          <div class="timeline-collapse-inner">
            ${items.length === 0 ? `
              <div class="empty-state">${this.localize('timeline_empty')}</div>
            ` : `
              <div class="timeline-scroll">
                ${items.map((b) => this._renderNode(b, highlightLimit)).join('')}
              </div>
            `}
          </div>
        </div>

        <birthday-modal id="modal-birthday"></birthday-modal>
      </ha-card>
    `;

    this.shadowRoot.innerHTML = html;

    this.shadowRoot.getElementById('btn-add-trigger')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._openAddModal();
    });

    if (showHeader) {
      this.shadowRoot.getElementById('btn-expand-trigger')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this._toggleExpanded();
      });
      this.shadowRoot.getElementById('mush-header')?.addEventListener('click', () => {
        this._toggleExpanded();
      });
    }

    this.shadowRoot.querySelectorAll('.timeline-node').forEach((nodeEl) => {
      nodeEl.addEventListener('click', () => {
        const id = nodeEl.getAttribute('data-id');
        const birthday = this._birthdays.find((b) => b.id === id);
        if (birthday) {
          this._openEditModal(birthday);
        }
      });
    });
  }

  _renderNode(b, upcomingLimit) {
    const targetDate = this._getTargetDate(b);
    const formattedDate = this._formatDate(b);
    let stateClass = 'is-normal';
    let dayPrefix = this._getShortWeekday(targetDate);

    if (b.is_today) {
      stateClass = 'is-today';
      dayPrefix = this.localize('timeline_today');
    } else if (b.days_until === 1) {
      stateClass = 'is-upcoming';
      dayPrefix = this.localize('timeline_tomorrow');
    } else if (b.days_until === 2) {
      stateClass = b.days_until <= upcomingLimit ? 'is-upcoming' : 'is-normal';
      dayPrefix = this.localize('timeline_day_after_tomorrow');
    } else if (b.days_until > 0 && b.days_until <= upcomingLimit) {
      stateClass = 'is-upcoming';
    }

    const pillText = `${dayPrefix} ${formattedDate}`;

    const ageLabel = b.age_turning
      ? this.localize('timeline_years', { age: b.age_turning })
      : '';

    const safeName = this._escapeHtml(b.name);

    return `
      <div class="timeline-node" data-id="${b.id}" title="${safeName} (${pillText}${ageLabel ? ` · ${ageLabel}` : ''})">
        <div class="node-pill ${stateClass}">${pillText}</div>

        <div class="node-axis-row">
          <div class="mush-circle ${stateClass}">
            <ha-icon icon="mdi:cake-variant" style="--mdc-icon-size: 20px;"></ha-icon>
            ${(b.is_important || b.is_special) ? `<span class="circle-badge-top"><ha-icon icon="mdi:star"></ha-icon></span>` : ''}
            ${b.gift_needed ? `<span class="circle-badge">🎁</span>` : ''}
          </div>
        </div>

        <div class="node-name">${safeName}</div>
        <div class="node-secondary">${ageLabel || '&nbsp;'}</div>
      </div>
    `;
  }
}

if (!customElements.get('birthdays-timeline-card')) {
  customElements.define('birthdays-timeline-card', BirthdaysTimelineCard);
}
