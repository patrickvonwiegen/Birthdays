const _v = new URLSearchParams(import.meta.url.split('?')[1]).get('v') || Date.now();
const { localize } = await import(`./utils/i18n.js?v=${_v}`);
await import(`./modals/birthday-modal.js?v=${_v}`);
await import(`./birthdays-card-editor.js?v=${_v}`);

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
    this._userChangedFilters = false;
    this._searchTerm = '';
    this._searchVisible = false;
    this._unsubEvents = null;
    this._dataLoaded = false;

    this.addEventListener('birthday-saved', (e) => this._onBirthdaySaved(e));
    this.addEventListener('birthday-deleted', (e) => this._onDeleteBirthday(e.detail.birthdayId, e.detail.name));
    this.addEventListener('show-toast', (e) => this._showToast(e.detail.message));
  }

  static getConfigElement() {
    return document.createElement('birthdays-card-editor');
  }

  static getStubConfig(hass) {
    return {
      type: "custom:birthdays-card",
      title: localize(hass, 'title'),
      upcoming_days: 30,
      show_add: true,
      show_search: true,
      default_filters: ['today', 'upcoming'],
    };
  }

  _getInitialFilters() {
    if (Array.isArray(this._config?.default_filters) && this._config.default_filters.length > 0) {
      return this._config.default_filters;
    }
    return ['today', 'upcoming'];
  }

  _toggleFilter(filterKey) {
    this._userChangedFilters = true;
    if (filterKey === 'all') {
      this._activeFilters.clear();
      this._activeFilters.add('all');
    } else {
      this._activeFilters.delete('all');
      if (this._activeFilters.has(filterKey)) {
        this._activeFilters.delete(filterKey);
        if (this._activeFilters.size === 0) {
          this._activeFilters.add('all');
        }
      } else {
        this._activeFilters.add(filterKey);
      }
    }
    this._render();
  }

  setConfig(config) {
    this._config = {
      title: config.title,
      upcoming_days: config.upcoming_days !== undefined ? config.upcoming_days : 30,
      show_add: config.show_add !== false,
      show_search: config.show_search !== false,
      default_filters: config.default_filters || ['today', 'upcoming'],
      ...config,
    };
    if (!this._userChangedFilters) {
      this._activeFilters = new Set(this._getInitialFilters());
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

  _showToast(message) {
    const toast = this.shadowRoot.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
  }

  async _onBirthdaySaved(e) {
    const { birthdayId, payload } = e.detail;
    try {
      if (birthdayId) {
        await this._hass.callWS({
          type: 'birthdays/edit_birthday',
          id: birthdayId,
          ...payload,
        });
        this._showToast(this.localize('modal_edit_title') + ' ✓');
      } else {
        await this._hass.callWS({
          type: 'birthdays/add_birthday',
          ...payload,
        });
        this._showToast(this.localize('modal_add_title') + ' ✓');
      }
      await this._fetchData();
    } catch (err) {
      console.error('Failed to save birthday:', err);
      alert('Error saving birthday: ' + (err.message || err));
    }
  }

  async _onDeleteBirthday(id, name) {
    const confirmMsg = this.localize('modal_delete_confirm', { name: name });
    if (!confirm(confirmMsg)) return;

    try {
      await this._hass.callWS({
        type: 'birthdays/delete_birthday',
        id: id,
      });
      this._showToast(this.localize('btn_delete') + ' ✓');
      await this._fetchData();
    } catch (err) {
      console.error('Failed to delete birthday:', err);
      alert('Error deleting birthday: ' + (err.message || err));
    }
  }

  async _toggleGift(id, currentStatus) {
    try {
      await this._hass.callWS({
        type: 'birthdays/edit_birthday',
        id: id,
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
    const upcomingThreshold = this._config.upcoming_days || this._settings.upcoming_days || 30;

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

    // Active multi-select filters
    if (this._activeFilters.has('all')) {
      return list;
    }

    return list.filter((b) => {
      if (this._activeFilters.has('today') && b.is_today) return true;
      if (
        this._activeFilters.has('upcoming') &&
        !b.is_today &&
        b.days_until > 0 &&
        b.days_until <= upcomingThreshold
      ) {
        return true;
      }
      if (this._activeFilters.has('gift') && b.gift_needed) return true;
      if (this._activeFilters.has('vip') && b.is_important) return true;
      return false;
    });
  }

  _getStyles(colorToday = '#F44336', colorUpcoming = '#FFC107') {
    return `
      <style>
        :host {
          display: block;
          --birthdays-color-today: ${colorToday};
          --birthdays-color-upcoming: ${colorUpcoming};
        }
        ha-card {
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
          color: var(--birthdays-color-today, #F44336);
          --mdc-icon-size: 28px;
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
          background: var(--primary-color, #0284c7);
          color: #ffffff;
          padding: 7px 14px;
          border-radius: 20px;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-weight: 500;
          font-size: 0.88rem;
          cursor: pointer;
          border: none;
          transition: opacity 0.15s ease, transform 0.1s ease;
        }
        .add-btn:hover {
          opacity: 0.92;
          transform: translateY(-1px);
        }
        .add-btn:active {
          transform: translateY(0);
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
        .celebration-banner {
          background: linear-gradient(135deg, var(--birthdays-color-today, #F44336) 0%, #ec4899 100%);
          color: #ffffff;
          border-radius: 12px;
          padding: 12px 16px;
          margin-bottom: 14px;
          display: flex;
          align-items: center;
          gap: 12px;
          box-shadow: 0 4px 12px rgba(244, 67, 54, 0.25);
        }
        .celebration-icon {
          font-size: 2rem;
          line-height: 1;
        }
        .celebration-text {
          flex: 1;
        }
        .celebration-title {
          font-weight: 700;
          font-size: 1rem;
        }
        .celebration-subtitle {
          font-size: 0.85rem;
          opacity: 0.95;
        }
        .birthday-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .birthday-item {
          display: flex;
          align-items: center;
          padding: 12px;
          border-radius: 12px;
          background: var(--secondary-background-color, rgba(0,0,0,0.02));
          border: 1px solid var(--divider-color, rgba(0,0,0,0.06));
          gap: 12px;
          transition: transform 0.1s ease, box-shadow 0.15s ease;
        }
        .birthday-item:hover {
          transform: translateY(-1px);
          box-shadow: 0 3px 8px rgba(0,0,0,0.06);
        }
        .birthday-item.is-today {
          border-left: 4px solid var(--birthdays-color-today, #F44336);
          background: color-mix(in srgb, var(--birthdays-color-today, #F44336) 8%, var(--card-background-color, #ffffff));
        }
        .date-badge {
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
          gap: 8px;
          flex-wrap: wrap;
        }
        .person-name {
          font-weight: 600;
          font-size: 1rem;
          color: var(--primary-text-color, inherit);
        }
        .age-info {
          font-size: 0.85rem;
          color: var(--secondary-text-color, #757575);
        }
        .badges-row {
          display: flex;
          align-items: center;
          gap: 6px;
          margin-top: 4px;
          flex-wrap: wrap;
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
        .badge-special {
          background: #fef08a;
          color: #854d0e;
        }
        .badge-important {
          background: #f3e8ff;
          color: #6b21a8;
          font-weight: 700;
        }
        .badge-gift-needed {
          background: #ffedd5;
          color: #c2410c;
          cursor: pointer;
        }
        .badge-gift-ok {
          background: #dcfce7;
          color: #15803d;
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
          flex-direction: column;
          align-items: flex-end;
          gap: 6px;
          flex-shrink: 0;
        }
        .countdown-pill {
          padding: 4px 10px;
          border-radius: 12px;
          font-size: 0.8rem;
          font-weight: 600;
          white-space: nowrap;
        }
        .countdown-today {
          background: var(--birthdays-color-today, #F44336);
          color: #ffffff;
          animation: pulseToday 2s infinite ease-in-out;
        }
        .countdown-upcoming {
          background: var(--birthdays-color-upcoming, #FFC107);
          color: #212121;
          font-weight: 600;
        }
        .countdown-tomorrow {
          background: var(--birthdays-color-upcoming, #FFC107);
          color: #212121;
          font-weight: 600;
        }
        .countdown-normal {
          background: rgba(0, 0, 0, 0.06);
          color: var(--primary-text-color, inherit);
        }
        .action-btns {
          display: flex;
          gap: 4px;
        }
        .action-icon-btn {
          background: transparent;
          border: none;
          color: var(--secondary-text-color, #888);
          cursor: pointer;
          padding: 4px;
          border-radius: 4px;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: color 0.15s ease, background 0.15s ease;
        }
        .action-icon-btn:hover {
          color: var(--primary-text-color, #212121);
          background: rgba(0, 0, 0, 0.05);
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
        .toast {
          position: absolute;
          bottom: 16px;
          left: 50%;
          transform: translateX(-50%) translateY(50px);
          background: rgba(33, 33, 33, 0.92);
          color: #ffffff;
          padding: 8px 18px;
          border-radius: 20px;
          font-size: 0.88rem;
          opacity: 0;
          transition: all 0.25s ease;
          pointer-events: none;
          z-index: 100;
          backdrop-filter: blur(4px);
        }
        .toast.show {
          opacity: 1;
          transform: translateX(-50%) translateY(0);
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
    const upcomingLimit = this._config.upcoming_days || this._settings.upcoming_days || 30;
    const colorToday = this._settings?.color_today || '#F44336';
    const colorUpcoming = this._settings?.color_upcoming || '#FFC107';

    const filtered = this._filterBirthdays();

    // Counts for filter pills
    const countToday = this._birthdays.filter((b) => b.is_today).length;
    const countUpcoming = this._birthdays.filter(
      (b) => !b.is_today && b.days_until > 0 && b.days_until <= upcomingLimit
    ).length;
    const countGift = this._birthdays.filter((b) => b.gift_needed).length;
    const countVip = this._birthdays.filter((b) => b.is_important).length;
    const countAll = this._birthdays.length;

    // Celebration banner
    const todayBirthdays = this._birthdays.filter((b) => b.is_today);

    let html = this._getStyles(colorToday, colorUpcoming);

    html += `
      <ha-card>
        <!-- Header -->
        <div class="header">
          <div class="title-area">
            <ha-icon class="title-icon" icon="mdi:cake-variant"></ha-icon>
            <span>${displayTitle}</span>
          </div>

          <div class="header-actions">
            ${showSearch ? `
              <button class="icon-btn" id="btn-toggle-search" title="${this.localize('btn_search')}">
                <ha-icon icon="mdi:magnify"></ha-icon>
              </button>
            ` : ''}

            ${showAdd ? `
              <button class="add-btn" id="btn-add-trigger">
                <ha-icon icon="mdi:plus"></ha-icon>
                <span>${this.localize('btn_add_birthday')}</span>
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

        <!-- Multi-select Filter Pills in order: Heute, Bevorstehend, Geschenk benötigt, VIP, Alle -->
        <div class="tabs">
          <div class="tab tab-today ${this._activeFilters.has('today') ? 'active' : ''} ${countToday > 0 ? 'tab-today-glow' : ''}" data-filter="today">
            <span>🎉 ${this.localize('filter_today')}</span>
            <span class="tab-badge">${countToday}</span>
          </div>

          <div class="tab tab-upcoming ${this._activeFilters.has('upcoming') ? 'active' : ''}" data-filter="upcoming">
            <span>${this.localize('filter_upcoming')}</span>
            <span class="tab-badge">${countUpcoming}</span>
          </div>

          <div class="tab tab-gift ${this._activeFilters.has('gift') ? 'active' : ''}" data-filter="gift">
            <span>🎁 ${this.localize('filter_gift')}</span>
            <span class="tab-badge">${countGift}</span>
          </div>

          <div class="tab tab-vip ${this._activeFilters.has('vip') ? 'active' : ''}" data-filter="vip">
            <span>⭐ ${this.localize('filter_vip')}</span>
            <span class="tab-badge">${countVip}</span>
          </div>

          <div class="tab tab-all ${this._activeFilters.has('all') ? 'active' : ''}" data-filter="all">
            <span>${this.localize('filter_all')}</span>
            <span class="tab-badge">${countAll}</span>
          </div>
        </div>

        <!-- Celebration Banner if today has birthdays -->
        ${todayBirthdays.length > 0 && !this._activeFilters.has('today') ? `
          <div class="celebration-banner">
            <div class="celebration-icon">🎂</div>
            <div class="celebration-text">
              <div class="celebration-title">${this.localize('countdown_today')}</div>
              <div class="celebration-subtitle">
                ${todayBirthdays.map(b => b.name + (b.age_turning ? ` (${b.age_turning})` : '')).join(', ')}
              </div>
            </div>
          </div>
        ` : ''}

        <!-- Birthday List -->
        <div class="birthday-list">
          ${filtered.length === 0 ? `
            <div class="empty-state">
              <div class="empty-icon">🎈</div>
              <div>${this._getEmptyMessage()}</div>
            </div>
          ` : filtered.map(b => this._renderBirthdayItem(b)).join('')}
        </div>

        <!-- Modals -->
        <birthday-modal id="modal-birthday"></birthday-modal>

        <!-- Toast Feedback -->
        <div class="toast" id="toast"></div>
      </ha-card>
    `;

    this.shadowRoot.innerHTML = html;
    this._attachEventListeners();
  }

  _getEmptyMessage() {
    return this.localize('no_birthdays');
  }

  _renderBirthdayItem(b) {
    const monthStr = this._getMonthAbbreviation(b.month);
    const dayStr = b.day < 10 ? `0${b.day}` : `${b.day}`;
    const upcomingLimit = this._config.upcoming_days || this._settings.upcoming_days || 30;

    // Countdown Badge
    let countdownClass = 'countdown-normal';
    let countdownText = this.localize('countdown_days', { days: b.days_until });
    if (b.is_today) {
      countdownClass = 'countdown-today';
      countdownText = this.localize('countdown_today');
    } else if (b.days_until === 1) {
      countdownClass = 'countdown-tomorrow';
      countdownText = this.localize('countdown_tomorrow');
    } else if (b.days_until > 0 && b.days_until <= upcomingLimit) {
      countdownClass = 'countdown-upcoming';
    }

    // Age text
    let ageText = '';
    if (b.age_turning) {
      ageText = b.is_today
        ? this.localize('age_today', { age: b.age_turning })
        : this.localize('age_turning', { age: b.age_turning });
    }

    return `
      <div class="birthday-item ${b.is_today ? 'is-today' : ''}">
        <!-- Date Badge -->
        <div class="date-badge ${b.is_today ? 'is-today' : ''}">
          <span class="date-badge-month">${monthStr}</span>
          <span class="date-badge-day">${dayStr}</span>
        </div>

        <!-- Info Column -->
        <div class="birthday-content">
          <div class="person-name-row">
            <span class="person-name">${b.name}</span>
            ${ageText ? `<span class="age-info">(${ageText})</span>` : ''}
          </div>

          <!-- Badges -->
          <div class="badges-row">
            ${b.is_special ? `<span class="badge badge-special">${this.localize('badge_special')}</span>` : ''}
            ${b.is_important ? `<span class="badge badge-important">${this.localize('badge_vip')}</span>` : ''}
            ${b.gift_needed ? `
              <span class="badge badge-gift-needed" data-action="toggle-gift" data-id="${b.id}" data-status="true" title="Klicken zum Abhaken">
                ${this.localize('badge_gift')}
              </span>
            ` : ''}
          </div>

          <!-- Notes -->
          ${b.notes ? `<div class="notes-row" title="${b.notes}">📝 ${b.notes}</div>` : ''}
        </div>

        <!-- Right Side: Countdown & Actions -->
        <div class="birthday-right">
          <div class="countdown-pill ${countdownClass}">
            ${countdownText}
          </div>

          <div class="action-btns">
            <button class="action-icon-btn" data-action="edit" data-id="${b.id}" title="${this.localize('btn_edit')}">
              <ha-icon icon="mdi:pencil" style="--mdc-icon-size: 18px;"></ha-icon>
            </button>
            <button class="action-icon-btn" data-action="delete" data-id="${b.id}" data-name="${b.name}" title="${this.localize('btn_delete')}">
              <ha-icon icon="mdi:delete-outline" style="--mdc-icon-size: 18px;"></ha-icon>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  _attachEventListeners() {
    const root = this.shadowRoot;

    // Add button
    root.getElementById('btn-add-trigger')?.addEventListener('click', () => this._openAddModal());

    // Search toggle
    root.getElementById('btn-toggle-search')?.addEventListener('click', () => {
      this._searchVisible = !this._searchVisible;
      if (!this._searchVisible) this._searchTerm = '';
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
      this._render();
    });

    // Filter pill buttons (multi-select)
    root.querySelectorAll('.tab').forEach((tabEl) => {
      tabEl.addEventListener('click', () => {
        const filterKey = tabEl.getAttribute('data-filter');
        if (filterKey) {
          this._toggleFilter(filterKey);
        }
      });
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

customElements.define('birthdays-card', BirthdaysCard);

// Global MutationObserver to compact Home Assistant's config flow / integration settings dialog
(function initConfigFlowCompactStyler() {
  if (typeof window === 'undefined') return;

  function injectCompactStyles(dialog) {
    if (!dialog || !dialog.shadowRoot) return;
    const haDialog = dialog.shadowRoot.querySelector('ha-dialog');
    if (!haDialog) return;

    if (!haDialog.querySelector('#birthdays-dialog-compact-style')) {
      const style = document.createElement('style');
      style.id = 'birthdays-dialog-compact-style';
      style.textContent = `
        ha-form {
          --ha-form-spacing: 10px;
        }
        ha-form > * {
          margin-bottom: 12px !important;
        }
        ha-form > *:last-child {
          margin-bottom: 0 !important;
        }
        ha-form .ha-form-field {
          margin-bottom: 12px !important;
          padding-top: 0 !important;
          padding-bottom: 0 !important;
        }
        ha-selector-boolean {
          padding: 4px 0 !important;
          margin-bottom: 8px !important;
        }
      `;
      haDialog.appendChild(style);
    }
  }

  const observer = new MutationObserver(() => {
    const flowDialog = document.querySelector('dialog-data-entry-flow');
    if (flowDialog) {
      injectCompactStyles(flowDialog);
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
})();

