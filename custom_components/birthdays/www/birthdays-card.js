const _v = new URLSearchParams(import.meta.url.split('?')[1]).get('v') || Date.now();
const [{ localize }, { matchesCardFilter }] = await Promise.all([
  import(`./utils/i18n.js?v=${_v}`),
  import(`./utils/filters.js?v=${_v}`),
  import(`./modals/birthday-modal.js?v=${_v}`),
  import(`./birthdays-card-editor.js?v=${_v}`),
]);

/**
 * Register card in the Home Assistant Card Picker.
 */
window.customCards = window.customCards || [];
window.customCards.push({
  type: "birthdays-card",
  name: "Birthdays Card",
  description: "Display and manage birthdays with upcoming countdowns and gift tracking.",
  preview: true,
});

class BirthdaysCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {};
    this._hass = null;
    this._birthdays = [];
    this._settings = { upcoming_days: 30 };
    this._activeFilters = new Set(['today', 'upcoming']);
    this._currentPage = 1;
    this._searchTerm = '';
    this._searchVisible = false;
    this._unsubEvents = null;
    this._dataLoaded = false;
  }

  static getConfigElement() {
    return document.createElement('birthdays-card-editor');
  }

  static getStubConfig(hass) {
    return {
      type: "custom:birthdays-card",
      title: localize(hass, 'title'),
      show_add: true,
      show_search: true,
      show_edit: true,
      items_per_page: 10,
      filter_by: "today, upcoming",
    };
  }

  setConfig(config) {
    if (!config) {
      throw new Error("Invalid configuration");
    }
    const prevFilterBy = this._config?.filter_by;
    const prevItemsPerPage = this._config?.items_per_page;
    const rawItemsPerPage = config.items_per_page;
    const parsedItemsPerPage =
      rawItemsPerPage !== undefined && rawItemsPerPage !== null && rawItemsPerPage !== ''
        ? Number(rawItemsPerPage)
        : 10;
    const itemsPerPage = Number.isFinite(parsedItemsPerPage) && parsedItemsPerPage >= 0
      ? Math.floor(parsedItemsPerPage)
      : 10;

    this._config = {
      title: config.title,
      show_add: config.show_add !== false,
      show_search: config.show_search !== false,
      show_edit: config.show_edit !== false,
      ...config,
      items_per_page: itemsPerPage,
    };
    if (this._config.filter_by !== prevFilterBy || this._config.items_per_page !== prevItemsPerPage) {
      this._currentPage = 1;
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
    if ((themeChanged || langChanged) && this._dataLoaded) {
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
        this._dataLoaded = true;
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
      const errMsg = `${this.localize('error_saving')}: ${err.message || err}`;
      this._showToast(errMsg);
      alert(errMsg);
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

  async _toggleGift(id, currentStatus) {
    try {
      await this._hass.callWS({
        type: 'birthdays/edit_birthday',
        birthday_id: String(id),
        gift_needed: !currentStatus,
      });
      await this._fetchData();
    } catch (err) {
      console.error('Failed to toggle gift status:', err);
    }
  }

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

  _getMonthAbbreviation(month) {
    const isDe = this._hass && this._hass.language && this._hass.language.startsWith('de');
    const deMonths = ['JAN', 'FEB', 'MÄR', 'APR', 'MAI', 'JUN', 'JUL', 'AUG', 'SEP', 'OKT', 'NOV', 'DEZ'];
    const enMonths = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const list = isDe ? deMonths : enMonths;
    return list[(month - 1) % 12] || '';
  }

  _filterBirthdays() {
    let list = [...this._birthdays];
    const upcomingThreshold = this._settings?.upcoming_days || 30;

    // Search filter
    if (this._searchTerm) {
      const q = this._searchTerm.toLowerCase().trim();
      list = list.filter((b) => {
        const name = (b.name || '').toLowerCase();
        const dateStr = `${b.day}.${b.month}`;
        const monthName = this._getMonthAbbreviation(b.month).toLowerCase();
        const notes = (b.notes || '').toLowerCase();
        const age = b.age_turning ? b.age_turning.toString() : '';
        return (
          name.includes(q) ||
          dateStr.includes(q) ||
          monthName.includes(q) ||
          notes.includes(q) ||
          age === q
        );
      });
    }

    // Text-configured card filter (supports comma-separated tokens & !negations)
    return list.filter((b) => matchesCardFilter(b, this._config, upcomingThreshold));
  }

  /**
   * Slices filtered birthdays for the active page based on `items_per_page`.
   * Clamps `_currentPage` to valid bounds when the filtered item count shrinks.
   * @param {Array<object>} items - Filtered birthday entries.
   * @returns {{ paginated: Array<object>, totalPages: number, totalCount: number, itemsPerPage: number }}
   */
  _paginateBirthdays(items) {
    const totalCount = items.length;
    const itemsPerPage = Number(this._config.items_per_page);
    let paginated = items;
    let totalPages = 1;

    if (Number.isFinite(itemsPerPage) && itemsPerPage > 0) {
      totalPages = Math.max(1, Math.ceil(totalCount / itemsPerPage));
      if (this._currentPage > totalPages) {
        this._currentPage = Math.max(1, totalPages);
      }
      if (this._currentPage < 1) {
        this._currentPage = 1;
      }
      const startIndex = (this._currentPage - 1) * itemsPerPage;
      paginated = items.slice(startIndex, startIndex + itemsPerPage);
    }

    return { paginated, totalPages, totalCount, itemsPerPage };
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
          height: 100%;
          --birthdays-color-today: ${colorToday};
          --birthdays-color-upcoming: ${colorUpcoming};
          --birthdays-color-normal: ${colorNormal};
          --birthdays-transparency-today: ${transparencyToday}%;
          --birthdays-transparency-upcoming: ${transparencyUpcoming}%;
          --birthdays-transparency-normal: ${transparencyNormal}%;
        }
        ha-card {
          height: 100%;
          display: flex;
          flex-direction: column;
          padding: 16px;
          border-radius: var(--ha-card-border-radius, 16px);
          box-shadow: var(--ha-card-box-shadow, none);
          background: var(--ha-card-background, var(--card-background-color, #ffffff));
          color: var(--primary-text-color, #212121);
          position: relative;
          overflow: hidden;
          box-sizing: border-box;
        }
        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 14px;
        }
        .title-area {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 1.25rem;
          font-weight: 600;
          color: var(--primary-text-color, inherit);
        }
        .title-icon {
          color: var(--secondary-text-color, #757575);
          --icon-primary-color: currentColor;
          --mdc-icon-size: 28px;
          transition: color 0.15s ease;
        }
        .title-icon.is-today {
          color: var(--birthdays-color-today, #F44336);
          --icon-primary-color: var(--birthdays-color-today, #F44336);
        }
        .title-icon.is-upcoming {
          color: var(--birthdays-color-upcoming, #FFC107);
          --icon-primary-color: var(--birthdays-color-upcoming, #FFC107);
        }
        .header-actions {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .icon-btn {
          background: transparent;
          border: none;
          color: var(--secondary-text-color, #666);
          cursor: pointer;
          border-radius: 50%;
          width: 36px;
          height: 36px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          transition: background 0.15s ease, color 0.15s ease;
        }
        .icon-btn:hover {
          background: rgba(0, 0, 0, 0.06);
          color: var(--primary-text-color, #212121);
        }
        .add-btn {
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
        .add-btn ha-icon {
          --mdc-icon-size: 18px;
        }
        .add-btn:hover {
          background: color-mix(in srgb, var(--primary-color, #03a9f4) 16%, transparent);
          color: var(--primary-color, #03a9f4);
          transform: scale(1.05);
        }
        .add-btn:active {
          transform: scale(0.96);
        }
        .search-bar {
          display: flex;
          align-items: center;
          background: var(--secondary-background-color, rgba(0,0,0,0.04));
          border-radius: 10px;
          padding: 6px 12px;
          margin-bottom: 14px;
          gap: 8px;
        }
        .search-bar input {
          flex: 1;
          border: none;
          background: transparent;
          color: var(--primary-text-color, inherit);
          font-size: 0.95rem;
          outline: none;
        }
        .tabs {
          display: flex;
          gap: 6px;
          overflow-x: auto;
          margin-bottom: 14px;
          padding-bottom: 2px;
          scrollbar-width: none;
        }
        .tabs::-webkit-scrollbar {
          display: none;
        }
        .tab {
          padding: 6px 12px;
          border-radius: 16px;
          font-size: 0.85rem;
          font-weight: 500;
          cursor: pointer;
          background: var(--secondary-background-color, rgba(0,0,0,0.05));
          color: var(--secondary-text-color, #666);
          border: 1px solid transparent;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
          transition: all 0.15s ease;
          user-select: none;
        }
        .tab:hover {
          background: rgba(0, 0, 0, 0.08);
        }
        .tab.active {
          background: var(--primary-color, #0284c7);
          color: #ffffff;
        }
        .tab.tab-today.active {
          background: var(--birthdays-color-today, #F44336);
          color: #ffffff;
        }
        .tab.tab-upcoming.active {
          background: var(--birthdays-color-upcoming, #FFC107);
          color: #212121;
          font-weight: 600;
        }
        .tab.tab-gift.active {
          background: var(--primary-color, #0284c7);
          color: #ffffff;
        }
        .tab.tab-vip.active {
          background: #8b5cf6;
          color: #ffffff;
        }
        .tab.tab-all.active {
          background: var(--primary-color, #0284c7);
          color: #ffffff;
        }
        .tab-badge {
          background: rgba(0, 0, 0, 0.12);
          border-radius: 10px;
          padding: 1px 6px;
          font-size: 0.75rem;
        }
        .tab.active .tab-badge {
          background: rgba(255, 255, 255, 0.25);
          color: #ffffff;
        }
        .tab.tab-upcoming.active .tab-badge {
          background: rgba(0, 0, 0, 0.15);
          color: #212121;
        }
        .tab-today-glow {
          border-color: var(--birthdays-color-today, #F44336) !important;
          animation: pulseToday 2s infinite ease-in-out;
        }
        @keyframes pulseToday {
          0%, 100% { box-shadow: 0 0 0 rgba(244, 67, 54, 0); }
          50% { box-shadow: 0 0 8px var(--birthdays-color-today, #F44336); }
        }
        .birthday-list {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .birthday-item {
          display: flex;
          align-items: center;
          min-height: 82px;
          padding: 12px;
          border-radius: 12px;
          background: color-mix(in srgb, var(--birthdays-color-normal, #757575) var(--birthdays-transparency-normal, 5%), var(--card-background-color, #ffffff));
          border: 1px solid var(--divider-color, rgba(0,0,0,0.06));
          gap: 12px;
          box-sizing: border-box;
          transition: box-shadow 0.15s ease, background 0.15s ease;
        }
        .birthday-item:hover,
        .birthday-item:focus-within {
          box-shadow: 0 3px 8px rgba(0,0,0,0.06);
        }
        .birthday-item.is-today {
          border-left: 4px solid var(--birthdays-color-today, #F44336);
          background: color-mix(in srgb, var(--birthdays-color-today, #F44336) var(--birthdays-transparency-today, 8%), var(--card-background-color, #ffffff));
        }
        .birthday-item.is-upcoming {
          border-left: 4px solid var(--birthdays-color-upcoming, #FFC107);
          background: color-mix(in srgb, var(--birthdays-color-upcoming, #FFC107) var(--birthdays-transparency-upcoming, 8%), var(--card-background-color, #ffffff));
        }
        .date-badge {
          position: relative;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          width: 48px;
          height: 48px;
          border-radius: 10px;
          background: var(--card-background-color, #ffffff);
          border: 1px solid var(--divider-color, rgba(0,0,0,0.12));
          flex-shrink: 0;
          box-shadow: 0 1px 3px rgba(0,0,0,0.04);
        }
        .date-badge.is-today .date-badge-month {
          color: var(--birthdays-color-today, #F44336);
        }
        .date-badge.is-upcoming .date-badge-month {
          color: var(--birthdays-color-upcoming, #FFC107);
        }
        .date-star-badge {
          position: absolute;
          top: -5px;
          right: -5px;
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
          z-index: 2;
        }
        .date-star-badge ha-icon {
          --mdc-icon-size: 11px;
        }
        .date-badge-month {
          font-size: 0.65rem;
          font-weight: 700;
          color: var(--primary-color, #0284c7);
          text-transform: uppercase;
          line-height: 1;
        }
        .date-badge-day {
          font-size: 1.2rem;
          font-weight: 800;
          line-height: 1.1;
          color: var(--primary-text-color, inherit);
        }
        .birthday-content {
          flex: 1;
          min-width: 0;
        }
        .person-name-row {
          display: flex;
          align-items: center;
        }
        .person-name {
          font-weight: 600;
          font-size: 1rem;
          color: var(--primary-text-color, inherit);
        }
        .sub-info-row {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 4px;
          flex-wrap: wrap;
        }
        .age-info {
          font-size: 0.85rem;
          color: var(--secondary-text-color, #757575);
        }
        .badge {
          font-size: 0.72rem;
          font-weight: 600;
          padding: 2px 8px;
          border-radius: 6px;
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        .badge-gift-needed {
          background: #ffedd5;
          color: #c2410c;
          cursor: pointer;
        }
        .notes-row {
          font-size: 0.8rem;
          color: var(--secondary-text-color, #757575);
          margin-top: 4px;
          font-style: italic;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .birthday-right {
          display: flex;
          align-items: center;
          flex-shrink: 0;
        }
        .actions {
          display: flex;
          gap: 4px;
          flex-shrink: 0;
        }
        .action-btn {
          background: transparent;
          border: none;
          padding: 8px;
          border-radius: 50%;
          cursor: pointer;
          color: var(--secondary-text-color);
          transition: background-color 0.2s, color 0.2s;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 40px;
          height: 40px;
        }
        .action-btn:hover {
          background-color: var(--secondary-background-color);
          color: var(--primary-text-color);
        }
        .btn-edit {
          color: var(--info-color, #2196F3);
        }
        .empty-state {
          text-align: center;
          padding: 32px 16px;
          color: var(--secondary-text-color, #757575);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
        }
        .empty-icon {
          font-size: 2.5rem;
          opacity: 0.6;
        }
        .pagination {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-top: 15px;
        }
        .pagination-info {
          font-size: 14px;
          color: var(--secondary-text-color);
          font-weight: 500;
        }
      </style>
    `;
  }

  _render() {
    if (!this._hass) return;

    const displayTitle = this._config.title !== undefined && this._config.title !== ''
      ? this._config.title
      : this.localize('title');

    const showAdd = this._config.show_add !== false;
    const showSearch = this._config.show_search !== false;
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

    const upcomingThreshold = this._settings?.upcoming_days || 30;
    const cardFiltered = this._birthdays.filter((b) => matchesCardFilter(b, this._config, upcomingThreshold));
    const hasToday = cardFiltered.some((b) => Boolean(b.is_today));
    const hasUpcoming = cardFiltered.some(
      (b) => !b.is_today && b.days_until > 0 && b.days_until <= upcomingThreshold
    );
    const headerIconState = hasToday ? 'is-today' : (hasUpcoming ? 'is-upcoming' : '');
    const filtered = this._filterBirthdays();
    const { paginated, totalPages, totalCount, itemsPerPage } = this._paginateBirthdays(filtered);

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
        <!-- Header -->
        <div class="header">
          <div class="title-area">
            <ha-icon class="title-icon ${headerIconState}" icon="mdi:cake-variant"></ha-icon>
            <span>${displayTitle}</span>
          </div>

          <div class="header-actions">
            ${showSearch ? `
              <button class="icon-btn" id="btn-toggle-search" title="${this.localize('btn_search')}">
                <ha-icon icon="mdi:magnify"></ha-icon>
              </button>
            ` : ''}

            ${showAdd ? `
              <button
                type="button"
                class="add-btn"
                id="btn-add-trigger"
                title="${this.localize('modal_add_title')}"
                aria-label="${this.localize('modal_add_title')}"
              >
                <ha-icon icon="mdi:plus"></ha-icon>
              </button>
            ` : ''}
          </div>
        </div>

        <!-- Search Bar -->
        ${this._searchVisible ? `
          <div class="search-bar">
            <ha-icon icon="mdi:magnify" style="color: var(--secondary-text-color, #757575);"></ha-icon>
            <input type="text" id="search-input" value="${this._searchTerm}" placeholder="${this.localize('search_placeholder')}">
            ${this._searchTerm ? `
              <button class="icon-btn" id="btn-clear-search" style="width: 24px; height: 24px;">
                <ha-icon icon="mdi:close" style="--mdc-icon-size: 18px;"></ha-icon>
              </button>
            ` : ''}
          </div>
        ` : ''}

        <!-- Birthday List -->
        <div class="birthday-list">
          ${paginated.length === 0 ? `
            <div class="empty-state">
              <div class="empty-icon">🎈</div>
              <div>${this._getEmptyMessage()}</div>
            </div>
          ` : paginated.map(b => this._renderBirthdayItem(b)).join('')}
        </div>

        <!-- Pagination -->
        ${(Number.isFinite(itemsPerPage) && itemsPerPage > 0 && totalCount > itemsPerPage) ? `
          <div class="pagination">
            <ha-button id="btn-prev-page" ${this._currentPage === 1 ? 'disabled' : ''}>${this.localize('prev')}</ha-button>
            <span class="pagination-info">${this.localize('page')} ${this._currentPage} / ${totalPages}</span>
            <ha-button id="btn-next-page" ${this._currentPage === totalPages ? 'disabled' : ''}>${this.localize('next')}</ha-button>
          </div>
        ` : ''}

        <!-- Modals -->
        <birthday-modal id="modal-birthday"></birthday-modal>
      </ha-card>
    `;

    this.shadowRoot.innerHTML = html;
    this._attachEventListeners(totalPages);
  }

  _getEmptyMessage() {
    return this.localize('no_birthdays');
  }

  _renderBirthdayItem(b) {
    const monthStr = this._getMonthAbbreviation(b.month);
    const dayStr = b.day < 10 ? `0${b.day}` : `${b.day}`;
    const upcomingLimit = this._settings?.upcoming_days || 30;
    const isUpcoming = !b.is_today && b.days_until > 0 && b.days_until <= upcomingLimit;
    const stateClass = b.is_today ? 'is-today' : (isUpcoming ? 'is-upcoming' : '');

    // Age text
    let ageText = '';
    if (b.age_turning) {
      ageText = b.is_today
        ? this.localize('age_today', { age: b.age_turning })
        : this.localize('age_turning', { age: b.age_turning });
    }

    return `
      <div class="birthday-item ${stateClass}">
        <!-- Date Badge with top-right Star Badge for special/VIP days -->
        <div class="date-badge ${stateClass}">
          <span class="date-badge-month">${monthStr}</span>
          <span class="date-badge-day">${dayStr}</span>
          ${(b.is_special || b.is_important) ? `
            <span class="date-star-badge"><ha-icon icon="mdi:star"></ha-icon></span>
          ` : ''}
        </div>

        <!-- Info Column: Name alone on top, Age + Gift below -->
        <div class="birthday-content">
          <div class="person-name-row">
            <span class="person-name">${b.name}</span>
          </div>

          ${(ageText || b.gift_needed) ? `
            <div class="sub-info-row">
              ${ageText ? `<span class="age-info">${ageText}</span>` : ''}
              ${b.gift_needed ? `
                <span class="badge badge-gift-needed" data-action="toggle-gift" data-id="${b.id}" data-status="true" title="${this.localize('click_to_complete_gift')}">
                  ${this.localize('badge_gift')}
                </span>
              ` : ''}
            </div>
          ` : ''}

          <!-- Notes -->
          ${b.notes ? `<div class="notes-row" title="${b.notes}">📝 ${b.notes}</div>` : ''}
        </div>

        <!-- Right Side: TaskOrganizer-style Edit Button only (Delete is in Edit Popup) -->
        ${this._config.show_edit !== false ? `
          <div class="birthday-right">
            <div class="actions">
              <button class="action-btn btn-edit" data-action="edit" data-id="${b.id}" title="${this.localize('btn_edit')}">
                <ha-icon icon="mdi:pencil"></ha-icon>
              </button>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  /**
   * Attaches DOM event listeners for card controls, search, pagination, and item actions.
   * @param {number} totalPages - Total number of pages for pagination bounds.
   */
  _attachEventListeners(totalPages = 1) {
    const root = this.shadowRoot;

    // Modal events attached directly on the modal element inside shadow DOM
    const modal = root.getElementById('modal-birthday');
    modal?.addEventListener('birthday-saved', (e) => this._onBirthdaySaved(e));
    modal?.addEventListener('birthday-deleted', (e) => this._onDeleteBirthday(e.detail.birthdayId, e.detail.name, e.detail.confirmed, e.detail.deleted));
    modal?.addEventListener('show-toast', (e) => this._showToast(e.detail.message));

    // Add button
    root.getElementById('btn-add-trigger')?.addEventListener('click', () => this._openAddModal());

    // Search toggle
    root.getElementById('btn-toggle-search')?.addEventListener('click', () => {
      this._searchVisible = !this._searchVisible;
      if (!this._searchVisible) {
        this._searchTerm = '';
        this._currentPage = 1;
      }
      this._render();
      if (this._searchVisible) {
        root.getElementById('search-input')?.focus();
      }
    });

    // Search input
    const searchInput = root.getElementById('search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this._searchTerm = e.target.value;
        this._currentPage = 1;
        this._render();
        const reInput = root.getElementById('search-input');
        if (reInput) {
          reInput.focus();
          reInput.selectionStart = reInput.selectionEnd = reInput.value.length;
        }
      });
    }

    // Clear search
    root.getElementById('btn-clear-search')?.addEventListener('click', () => {
      this._searchTerm = '';
      this._currentPage = 1;
      this._render();
    });

    // Pagination controls
    root.getElementById('btn-prev-page')?.addEventListener('click', () => {
      if (this._currentPage <= 1) return;
      this._currentPage = Math.max(1, this._currentPage - 1);
      this._render();
    });

    root.getElementById('btn-next-page')?.addEventListener('click', () => {
      if (this._currentPage >= totalPages) return;
      this._currentPage = Math.min(totalPages, this._currentPage + 1);
      this._render();
    });

    // Action buttons inside birthday items
    root.querySelectorAll('[data-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = el.getAttribute('data-action');
        const id = el.getAttribute('data-id');
        const birthday = this._birthdays.find((b) => b.id === id);

        if (action === 'edit' && birthday) {
          this._openEditModal(birthday);
        } else if (action === 'delete') {
          const name = el.getAttribute('data-name') || birthday?.name || 'Unknown';
          this._onDeleteBirthday(id, name);
        } else if (action === 'toggle-gift') {
          const currentStatus = el.getAttribute('data-status') === 'true';
          this._toggleGift(id, currentStatus);
        }
      });
    });
  }
}

if (!customElements.get('birthdays-card')) {
  customElements.define('birthdays-card', BirthdaysCard);
}

