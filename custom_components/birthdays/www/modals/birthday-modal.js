const _v = new URLSearchParams(import.meta.url.split('?')[1]).get('v') || Date.now();
const { localize } = await import(`../utils/i18n.js?v=${_v}`);

/**
 * BirthdayModal - Home Assistant styled modal for adding and editing birthday entries.
 */
class BirthdayModal extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._isOpen = false;
    this._birthday = null;
    this._birthdayId = null;
    this._hass = null;
    this._touched = false;
  }

  localize(key, replace = null) {
    return localize(this._hass, key, replace);
  }

  open(birthday = null, hass = null) {
    this._hass = hass;
    this._birthday = birthday;
    this._birthdayId = birthday ? birthday.id : null;
    this._isOpen = true;
    this._touched = false;
    this.render();

    // Initialize month dropdown and perform initial validation
    setTimeout(() => {
      this._setupMonthComboBox();
      this._validateForm();

      const firstInput = this.shadowRoot.getElementById('first_name');
      if (firstInput) {
        firstInput.focus();
        if (firstInput.select) firstInput.select();
      }
    }, 60);
  }

  close() {
    this._isOpen = false;
    this._birthday = null;
    this._birthdayId = null;
    this._touched = false;
    this.render();
  }

  _getMonthItems() {
    const isDe = this._hass && this._hass.language && this._hass.language.startsWith('de');
    const deMonths = [
      'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
      'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
    ];
    const enMonths = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const names = isDe ? deMonths : enMonths;
    return names.map((name, index) => ({
      value: String(index + 1),
      label: `${index + 1} - ${name}`,
      name: name,
    }));
  }

  _setupMonthComboBox() {
    const monthEl = this.shadowRoot.getElementById('month');
    if (!monthEl) return;

    const curMonthStr = this._birthday?.month ? String(this._birthday.month) : '';
    if (monthEl.tagName && monthEl.tagName.toLowerCase() === 'ha-combo-box') {
      monthEl.items = this._getMonthItems();
      monthEl.value = curMonthStr;
    } else {
      monthEl.value = curMonthStr;
    }
  }

  _getMonthValue() {
    const monthEl = this.shadowRoot.getElementById('month');
    if (!monthEl) return '';
    return (monthEl.value || '').trim();
  }

  _validateForm() {
    const root = this.shadowRoot;
    if (!this._isOpen || !root) return false;

    const firstNameInput = root.getElementById('first_name');
    const dayInput = root.getElementById('day');
    const saveBtn = root.getElementById('btn-modal-save');

    const firstName = (firstNameInput?.value || '').trim();
    const dayStr = (dayInput?.value || '').trim();
    const day = parseInt(dayStr, 10);
    const monthStr = this._getMonthValue();
    const month = parseInt(monthStr, 10);

    // Validate Day
    let isDayValid = false;
    if (dayStr && !isNaN(day) && day >= 1 && day <= 31) {
      if (!isNaN(month) && month >= 1 && month <= 12) {
        const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
        isDayValid = (day <= daysInMonth);
      } else {
        isDayValid = true;
      }
    }

    if (dayInput) {
      if (dayStr && !isDayValid) {
        dayInput.invalid = true;
        dayInput.errorMessage = 'Ungültig';
      } else {
        dayInput.invalid = false;
        dayInput.errorMessage = '';
      }
    }

    // Validate Month
    const isMonthValid = (!isNaN(month) && month >= 1 && month <= 12);

    // Validate First Name
    const isFirstValid = firstName.length > 0;
    if (firstNameInput && this._touched) {
      firstNameInput.invalid = !isFirstValid;
    }

    const isValid = isFirstValid && isDayValid && isMonthValid;

    // Suppress or enable Save button
    if (saveBtn) {
      saveBtn.disabled = !isValid;
      if (!isValid) {
        saveBtn.style.opacity = '0.4';
        saveBtn.style.pointerEvents = 'none';
        saveBtn.setAttribute('disabled', '');
      } else {
        saveBtn.style.opacity = '1';
        saveBtn.style.pointerEvents = 'auto';
        saveBtn.removeAttribute('disabled');
      }
    }

    return isValid;
  }

  _onSave() {
    if (!this._validateForm()) return;

    const root = this.shadowRoot;
    const firstName = (root.getElementById('first_name')?.value || '').trim();
    const lastName = (root.getElementById('last_name')?.value || '').trim();
    const day = parseInt(root.getElementById('day')?.value, 10);
    const month = parseInt(this._getMonthValue(), 10);
    const yearRaw = root.getElementById('year')?.value;
    const year = yearRaw ? parseInt(yearRaw, 10) : null;
    const isImportant = root.getElementById('is_important')?.checked || false;
    const giftNeeded = root.getElementById('gift_needed')?.checked || false;
    const notes = (root.getElementById('notes')?.value || '').trim();

    const payload = {
      first_name: firstName,
      last_name: lastName,
      day: day,
      month: month,
      year: year,
      is_important: isImportant,
      gift_needed: giftNeeded,
      notes: notes,
    };

    this.dispatchEvent(new CustomEvent('birthday-saved', {
      detail: {
        birthdayId: this._birthdayId,
        payload: payload,
      },
      bubbles: true,
      composed: true,
    }));

    this.close();
  }

  _onDelete() {
    if (!this._birthdayId) return;
    const root = this.shadowRoot;
    const firstName = (root.getElementById('first_name')?.value || '').trim();
    const lastName = (root.getElementById('last_name')?.value || '').trim();
    const fullName = `${firstName} ${lastName}`.trim() || 'Unknown';

    const confirmMsg = this.localize('modal_delete_confirm', { name: fullName });
    if (!confirm(confirmMsg)) return;

    this.dispatchEvent(new CustomEvent('birthday-deleted', {
      detail: {
        birthdayId: this._birthdayId,
        name: fullName,
      },
      bubbles: true,
      composed: true,
    }));

    this.close();
  }

  render() {
    if (!this._isOpen) {
      this.shadowRoot.innerHTML = '';
      return;
    }

    const b = this._birthday;
    const isEdit = !!b;
    const title = isEdit ? this.localize('modal_edit_title') : this.localize('modal_add_title');

    const curFirst = b?.first_name || '';
    const curLast = b?.last_name || '';
    const curDay = b?.day !== undefined ? b.day : '';
    const curMonth = b?.month !== undefined ? String(b.month) : '';
    const curYear = b?.year || '';
    const curImportant = !!b?.is_important;
    const curGift = !!b?.gift_needed;
    const curNotes = b?.notes || '';

    const monthItems = this._getMonthItems();
    const hasComboBox = typeof customElements !== 'undefined' && customElements.get('ha-combo-box') !== undefined;

    this.shadowRoot.innerHTML = `
      <style>
        .modal {
          position: fixed;
          top: 0; left: 0; right: 0; bottom: 0;
          background: rgba(0, 0, 0, 0.55);
          backdrop-filter: blur(2px);
          -webkit-backdrop-filter: blur(2px);
          z-index: 5000;
          display: flex;
          justify-content: center;
          align-items: flex-start;
          padding-top: 8vh;
          box-sizing: border-box;
          animation: fadeIn 0.15s ease-out;
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .modal-content {
          background: var(--card-background-color, #ffffff);
          color: var(--primary-text-color, #212121);
          padding: 20px;
          border-radius: var(--ha-dialog-border-radius, 28px);
          width: calc(100% - 32px);
          max-width: 500px;
          max-height: 85vh;
          overflow-y: auto;
          box-shadow: 0px 8px 24px rgba(0, 0, 0, 0.35);
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        @media (max-width: 480px) {
          .modal-content {
            padding: 14px;
            width: calc(100% - 16px);
            gap: 10px;
          }
        }
        .modal-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding-bottom: 6px;
          border-bottom: 1px solid var(--divider-color, rgba(0,0,0,0.1));
        }
        .modal-header h2 {
          margin: 0;
          font-size: 1.25rem;
          font-weight: 600;
          color: var(--primary-text-color, inherit);
        }
        .close-btn {
          cursor: pointer;
          color: var(--secondary-text-color, #666);
          border: none;
          background: transparent;
          padding: 4px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .close-btn:hover {
          background: rgba(0, 0, 0, 0.05);
          color: var(--primary-text-color, #212121);
        }
        .form-row {
          display: flex;
          gap: 10px;
          width: 100%;
        }
        .form-row > * {
          flex: 1;
        }
        .date-row {
          display: grid;
          grid-template-columns: 0.9fr 1.8fr 1.2fr;
          gap: 10px;
          align-items: start;
          width: 100%;
        }
        ha-input {
          width: 100%;
          display: block;
          white-space: nowrap;
        }
        .select-container {
          position: relative;
          height: 56px;
          box-sizing: border-box;
          width: 100%;
        }
        .select-label {
          position: absolute;
          top: 6px;
          left: 12px;
          font-size: 0.72rem;
          font-weight: 500;
          color: var(--secondary-text-color, #757575);
          pointer-events: none;
          z-index: 1;
          white-space: nowrap;
        }
        .custom-select {
          width: 100%;
          height: 56px;
          padding: 18px 28px 4px 12px;
          border-radius: 4px;
          border: 1px solid var(--divider-color, rgba(0,0,0,0.25));
          background: var(--card-background-color, #fff);
          color: var(--primary-text-color, inherit);
          font-family: inherit;
          font-size: 0.95rem;
          box-sizing: border-box;
          outline: none;
          appearance: none;
          -webkit-appearance: none;
          -moz-appearance: none;
          cursor: pointer;
        }
        .custom-select:focus {
          border-color: var(--primary-color, #0284c7);
          box-shadow: 0 0 0 1px var(--primary-color, #0284c7);
        }
        .select-arrow {
          position: absolute;
          right: 8px;
          top: 50%;
          transform: translateY(-50%);
          pointer-events: none;
          color: var(--secondary-text-color, #757575);
          display: flex;
          align-items: center;
        }
        /* Switches: No gray background, stacked vertically */
        .switches-container {
          display: flex;
          flex-direction: column;
          gap: 10px;
          margin: 2px 0;
          background: transparent;
          padding: 0;
          border: none;
        }
        .switch-item {
          display: flex;
          align-items: center;
          gap: 10px;
          cursor: pointer;
          font-size: 0.95rem;
          color: var(--primary-text-color, inherit);
          user-select: none;
        }
        /* Notes: exactly two lines */
        .notes-container {
          display: flex;
          flex-direction: column;
          gap: 4px;
          width: 100%;
        }
        .field-label {
          font-size: 0.8rem;
          font-weight: 500;
          color: var(--secondary-text-color, #757575);
        }
        .ha-textarea {
          width: 100%;
          box-sizing: border-box;
          height: 56px;
          min-height: 56px;
          max-height: 90px;
          padding: 8px 12px;
          border-radius: 8px;
          border: 1px solid var(--divider-color, rgba(0,0,0,0.25));
          background: var(--input-fill-color, var(--card-background-color, #fff));
          color: var(--primary-text-color, inherit);
          font-family: inherit;
          font-size: 0.95rem;
          line-height: 1.4;
          resize: vertical;
          outline: none;
          transition: border-color 0.15s ease;
        }
        .ha-textarea:focus {
          border-color: var(--primary-color, #0284c7);
          box-shadow: 0 0 0 1px var(--primary-color, #0284c7);
        }
        /* Footer: Red delete button far left, cancel & save on right */
        .modal-footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-top: 10px;
          padding-top: 12px;
          border-top: 1px solid var(--divider-color, rgba(0,0,0,0.1));
        }
        .footer-left {
          display: flex;
          align-items: center;
        }
        .footer-right {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .btn-delete-red {
          --mdc-theme-primary: var(--error-color, #dc2626);
          color: var(--error-color, #dc2626);
          font-weight: 600;
        }
        .btn-delete-red:hover {
          background: rgba(220, 38, 38, 0.08);
        }
      </style>

      <div class="modal" id="overlay">
        <div class="modal-content" id="box">
          <!-- Header -->
          <div class="modal-header">
            <h2>${title}</h2>
            <button class="close-btn" id="btn-close" title="${this.localize('btn_cancel')}">
              <ha-icon icon="mdi:close"></ha-icon>
            </button>
          </div>

          <!-- Row 1: Vorname & Nachname -->
          <div class="form-row">
            <ha-input
              id="first_name"
              label="${this.localize('first_name')} *"
              value="${curFirst}"
              tabindex="1"
            ></ha-input>
            <ha-input
              id="last_name"
              label="${this.localize('last_name')}"
              value="${curLast}"
              tabindex="2"
            ></ha-input>
          </div>

          <!-- Row 2: Tag, Monat (Combobox/Select), Geburtsjahr (bündig ausgerichtet) -->
          <div class="date-row">
            <ha-input
              id="day"
              type="number"
              min="1"
              max="31"
              label="${this.localize('day')} *"
              value="${curDay}"
              tabindex="3"
            ></ha-input>

            <div class="select-container">
              <label class="select-label" for="month">${this.localize('month')} *</label>
              <select id="month" class="custom-select" tabindex="4">
                <option value="" disabled ${!curMonth ? 'selected' : ''}></option>
                ${monthItems.map(m => `
                  <option value="${m.value}" ${m.value === curMonth ? 'selected' : ''}>${m.label}</option>
                `).join('')}
              </select>
              <div class="select-arrow">
                <ha-icon icon="mdi:menu-down"></ha-icon>
              </div>
            </div>

            <ha-input
              id="year"
              type="number"
              min="1900"
              max="2100"
              label="${this.localize('year')}"
              value="${curYear}"
              tabindex="5"
            ></ha-input>
          </div>

          <!-- Row 3: Switches (Vertically stacked, no gray background) -->
          <div class="switches-container">
            <label class="switch-item">
              <ha-switch id="is_important" tabindex="6" ${curImportant ? 'checked' : ''}></ha-switch>
              <span>❤️ ${this.localize('is_important')}</span>
            </label>

            <label class="switch-item">
              <ha-switch id="gift_needed" tabindex="7" ${curGift ? 'checked' : ''}></ha-switch>
              <span>🎁 ${this.localize('gift_needed')}</span>
            </label>
          </div>

          <!-- Row 4: Geschenk-Ideen / Notizen (Zweizeilig) -->
          <div class="notes-container">
            <label class="field-label" for="notes">${this.localize('notes')}</label>
            <textarea
              id="notes"
              rows="2"
              class="ha-textarea"
              placeholder="z. B. Buchgutschein, Parfüm..."
              tabindex="8"
            >${curNotes}</textarea>
          </div>

          <!-- Row 5: Footer (Löschen rot ganz links, Abbrechen & Speichern rechts) -->
          <div class="modal-footer">
            <div class="footer-left">
              ${isEdit ? `
                <ha-button
                  appearance="plain"
                  id="btn-modal-delete"
                  class="btn-delete-red"
                  tabindex="9"
                >
                  <ha-icon icon="mdi:delete-outline" style="margin-right: 4px;"></ha-icon>
                  ${this.localize('btn_delete')}
                </ha-button>
              ` : '<div></div>'}
            </div>

            <div class="footer-right">
              <ha-button
                appearance="plain"
                id="btn-modal-cancel"
                tabindex="10"
              >${this.localize('btn_cancel')}</ha-button>

              <ha-button
                raised
                id="btn-modal-save"
                tabindex="11"
              >${this.localize('btn_save')}</ha-button>
            </div>
          </div>
        </div>
      </div>
    `;

    // Attach event listeners
    const overlay = this.shadowRoot.getElementById('overlay');
    overlay?.addEventListener('click', (e) => {
      if (e.target.id === 'overlay') this.close();
    });

    this.shadowRoot.getElementById('btn-close')?.addEventListener('click', () => this.close());
    this.shadowRoot.getElementById('btn-modal-cancel')?.addEventListener('click', () => this.close());
    this.shadowRoot.getElementById('btn-modal-save')?.addEventListener('click', () => this._onSave());

    if (isEdit) {
      this.shadowRoot.getElementById('btn-modal-delete')?.addEventListener('click', () => this._onDelete());
    }

    // Input listeners for direct validation
    const firstInput = this.shadowRoot.getElementById('first_name');
    firstInput?.addEventListener('input', () => {
      this._touched = true;
      this._validateForm();
    });

    const dayInput = this.shadowRoot.getElementById('day');
    dayInput?.addEventListener('input', () => this._validateForm());
    dayInput?.addEventListener('change', () => this._validateForm());

    const monthEl = this.shadowRoot.getElementById('month');
    monthEl?.addEventListener('value-changed', () => this._validateForm());
    monthEl?.addEventListener('change', () => this._validateForm());

    // Enter & Escape key handling
    this.shadowRoot.querySelectorAll('ha-input').forEach((input) => {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this._onSave();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this.close();
        }
      });
    });
  }
}

customElements.define('birthday-modal', BirthdayModal);
