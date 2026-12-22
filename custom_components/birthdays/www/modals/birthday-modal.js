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
    this._focusTimer = null;
    this._isSaving = false;
    this._errorMessage = '';
  }

  localize(key, replace = null) {
    return localize(this._hass, key, replace);
  }

  open(birthday = null, hass = null) {
    if (this._focusTimer) {
      clearTimeout(this._focusTimer);
      this._focusTimer = null;
    }
    this._hass = hass;
    this._birthday = birthday;
    this._birthdayId = birthday ? birthday.id : null;
    this._isOpen = true;
    this._touched = false;
    this._isSaving = false;
    this._errorMessage = '';
    this.render();
    this._setupMonthComboBox();
    this._validateForm();

    // Focus first field after DOM settles
    this._focusTimer = setTimeout(() => {
      this._focusTimer = null;
      if (!this._isOpen) return;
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
    if (this._focusTimer) {
      clearTimeout(this._focusTimer);
      this._focusTimer = null;
    }
    this._isOpen = false;
    this._birthday = null;
    this._birthdayId = null;
    this._touched = false;
    this._isSaving = false;
    this._errorMessage = '';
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
    monthEl.value = curMonthStr;
    const container = monthEl.closest('.select-container');
    if (container) {
      container.classList.toggle('has-value', !!curMonthStr);
    }
  }

  _getMonthValue() {
    const monthEl = this.shadowRoot.getElementById('month');
    if (!monthEl) return '';
    return String(monthEl.value ?? '').trim();
  }

  _getInputText(id) {
    const el = this.shadowRoot?.getElementById(id);
    if (!el) return '';
    let val = el.value;
    if (val === undefined || val === null) {
      const inner = el.shadowRoot?.querySelector('input, textarea');
      val = inner ? inner.value : el.getAttribute('value');
    }
    return String(val ?? '').trim();
  }

  _setErrorMessage(message = '') {
    this._errorMessage = message;
    const errorEl = this.shadowRoot?.getElementById('modal-error');
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.style.display = message ? 'block' : 'none';
    }
  }

  _validateForm() {
    const root = this.shadowRoot;
    if (!this._isOpen || !root) return false;

    const firstNameInput = root.getElementById('first_name');
    const dayInput = root.getElementById('day');
    const yearInput = root.getElementById('year');
    const saveBtn = root.getElementById('btn-modal-save');

    const firstName = this._getInputText('first_name');
    const dayStr = this._getInputText('day');
    const day = parseInt(dayStr, 10);
    const monthStr = this._getMonthValue();
    const month = parseInt(monthStr, 10);
    const yearStr = this._getInputText('year');
    const year = yearStr ? parseInt(yearStr, 10) : null;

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
        dayInput.errorMessage = this.localize('invalid_day');
      } else {
        dayInput.invalid = false;
        dayInput.errorMessage = '';
      }
    }

    // Validate Year (optional)
    let isYearValid = true;
    if (yearStr) {
      isYearValid = !isNaN(year) && year >= 1800 && year <= 2100;
    }
    if (yearInput) {
      if (yearStr && !isYearValid) {
        yearInput.invalid = true;
        yearInput.errorMessage = '1800 - 2100';
      } else {
        yearInput.invalid = false;
        yearInput.errorMessage = '';
      }
    }

    // Validate Month
    const isMonthValid = (!isNaN(month) && month >= 1 && month <= 12);

    // Validate First Name
    const isFirstValid = firstName.length > 0;
    if (firstNameInput && this._touched) {
      firstNameInput.invalid = !isFirstValid;
    }

    const isValid = isFirstValid && isDayValid && isMonthValid && isYearValid;

    // Suppress or enable Save button
    if (saveBtn) {
      const disabled = !isValid || this._isSaving;
      saveBtn.disabled = disabled;
      if (disabled) {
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

  async _onSave() {
    if (this._isSaving || !this._validateForm()) return;

    const root = this.shadowRoot;
    const firstName = this._getInputText('first_name');
    const lastName = this._getInputText('last_name');
    const day = parseInt(this._getInputText('day'), 10);
    const month = parseInt(this._getMonthValue(), 10);
    const yearStr = this._getInputText('year');
    const yearParsed = yearStr ? parseInt(yearStr, 10) : null;
    const year = (yearParsed !== null && !isNaN(yearParsed)) ? yearParsed : null;
    const isImportant = Boolean(root.getElementById('is_important')?.checked);
    const giftNeeded = Boolean(root.getElementById('gift_needed')?.checked);
    const notes = this._getInputText('notes');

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

    const birthdayId = this._birthdayId;
    if (this._hass) {
      this._isSaving = true;
      this._setErrorMessage('');
      this._validateForm();
      let timeoutId = null;
      try {
        const wsPayload = birthdayId
          ? {
              type: 'birthdays/edit_birthday',
              birthday_id: String(birthdayId),
              ...payload,
            }
          : {
              type: 'birthdays/add_birthday',
              ...payload,
            };

        const wsPromise = this._hass.callWS(wsPayload);
        const timeoutPromise = new Promise((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error('Timeout: Keine Antwort vom Home Assistant WebSocket (birthdays/edit_birthday).')),
            8000
          );
        });
        await Promise.race([wsPromise, timeoutPromise]);
      } catch (err) {
        console.error('Failed to save birthday:', err);
        const detail = err?.message || err?.code || (typeof err === 'object' ? JSON.stringify(err) : String(err));
        this._setErrorMessage(`${this.localize('error_saving')}: ${detail}`);
        return;
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
        this._isSaving = false;
        this._validateForm();
      }
    }

    this.dispatchEvent(new CustomEvent('birthday-saved', {
      detail: {
        birthdayId: birthdayId,
        payload: payload,
        saved: Boolean(this._hass),
      },
      bubbles: true,
      composed: true,
    }));

    this.close();
  }

  async _onDelete() {
    if (this._isSaving || !this._birthdayId) return;
    const firstName = this._getInputText('first_name');
    const lastName = this._getInputText('last_name');
    const fullName = `${firstName} ${lastName}`.trim() || 'Unknown';

    const confirmMsg = this.localize('modal_delete_confirm', { name: fullName });
    if (!confirm(confirmMsg)) return;

    const birthdayId = this._birthdayId;
    if (this._hass) {
      this._isSaving = true;
      this._setErrorMessage('');
      this._validateForm();
      let timeoutId = null;
      try {
        const wsPromise = this._hass.callWS({
          type: 'birthdays/delete_birthday',
          birthday_id: String(birthdayId),
        });
        const timeoutPromise = new Promise((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error('Timeout: Keine Antwort vom Home Assistant WebSocket.')),
            8000
          );
        });
        await Promise.race([wsPromise, timeoutPromise]);
      } catch (err) {
        console.error('Failed to delete birthday:', err);
        const detail = err?.message || err?.code || (typeof err === 'object' ? JSON.stringify(err) : String(err));
        this._setErrorMessage(`${this.localize('error_deleting')}: ${detail}`);
        return;
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
        this._isSaving = false;
        this._validateForm();
      }
    }

    this.dispatchEvent(new CustomEvent('birthday-deleted', {
      detail: {
        birthdayId: birthdayId,
        name: fullName,
        confirmed: true,
        deleted: Boolean(this._hass),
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
          overflow-x: hidden;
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
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
          gap: 10px;
          width: 100%;
          box-sizing: border-box;
        }
        .date-row {
          display: grid;
          grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.8fr) minmax(0, 1.2fr);
          gap: 10px;
          align-items: start;
          width: 100%;
          box-sizing: border-box;
        }
        .form-row > *,
        .date-row > * {
          min-width: 0;
          width: 100%;
          max-width: 100%;
          box-sizing: border-box;
        }
        ha-input {
          width: 100%;
          min-width: 0;
          max-width: 100%;
          display: block;
          box-sizing: border-box;
          overflow-x: clip;
          white-space: nowrap;
        }
        .select-container {
          position: relative;
          height: 56px;
          box-sizing: border-box;
          width: 100%;
          background: var(--mdc-text-field-fill-color, var(--input-fill-color, whitesmoke));
          border-radius: 4px 4px 0 0;
          border-bottom: 1px solid var(--mdc-text-field-idle-line-color, var(--secondary-text-color, rgba(0, 0, 0, 0.42)));
          transition: background 0.15s ease, border-bottom-color 0.15s ease;
        }
        .select-container:hover {
          border-bottom-color: var(--mdc-text-field-hover-line-color, var(--primary-text-color, rgba(0, 0, 0, 0.87)));
        }
        .select-container::after {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          bottom: -1px;
          height: 2px;
          background: var(--primary-color, #03a9f4);
          transform: scaleX(0);
          transition: transform 0.18s cubic-bezier(0.4, 0, 0.2, 1);
          pointer-events: none;
        }
        .select-container:focus-within::after {
          transform: scaleX(1);
        }
        .select-label {
          position: absolute;
          left: 16px;
          top: 50%;
          transform: translateY(-50%);
          font-size: 1rem;
          font-weight: 400;
          color: var(--mdc-text-field-label-ink-color, var(--secondary-text-color, rgba(0, 0, 0, 0.6)));
          pointer-events: none;
          z-index: 1;
          white-space: nowrap;
          transition: all 0.15s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .select-container.has-value .select-label,
        .select-container:focus-within .select-label {
          top: 8px;
          transform: translateY(0);
          font-size: 0.75rem;
        }
        .select-container:focus-within .select-label {
          color: var(--primary-color, #03a9f4);
        }
        .custom-select {
          width: 100%;
          height: 100%;
          padding: 20px 32px 6px 16px;
          border: none;
          border-radius: 4px 4px 0 0;
          background: transparent;
          color: var(--mdc-text-field-ink-color, var(--primary-text-color, inherit));
          font-family: inherit;
          font-size: 1rem;
          line-height: 1.5;
          box-sizing: border-box;
          outline: none;
          appearance: none;
          -webkit-appearance: none;
          -moz-appearance: none;
          cursor: pointer;
        }
        .custom-select option {
          background: var(--card-background-color, #ffffff);
          color: var(--primary-text-color, #212121);
        }
        .select-arrow {
          position: absolute;
          right: 10px;
          top: 50%;
          transform: translateY(-50%);
          pointer-events: none;
          color: var(--secondary-text-color, rgba(0, 0, 0, 0.54));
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
          --mdc-theme-on-primary: #ffffff;
          --wa-color-fill-loud: var(--error-color, #dc2626);
          --wa-color-on-loud: #ffffff;
          --ha-button-theme-base-color: var(--error-color, #dc2626);
          font-weight: 600;
        }
        .modal-error {
          display: none;
          padding: 8px 12px;
          border-radius: 8px;
          background: color-mix(in srgb, var(--error-color, #dc2626) 14%, transparent);
          border: 1px solid color-mix(in srgb, var(--error-color, #dc2626) 40%, transparent);
          color: var(--error-color, #dc2626);
          font-size: 0.85rem;
          line-height: 1.35;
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

            <div class="select-container ${curMonth ? 'has-value' : ''}">
              <label class="select-label" for="month">${this.localize('month')} *</label>
              <select id="month" class="custom-select" tabindex="4">
                <option value="" disabled hidden ${!curMonth ? 'selected' : ''}></option>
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
              placeholder="${this.localize('notes_placeholder')}"
              tabindex="8"
            >${curNotes}</textarea>
          </div>

          <!-- Error message -->
          <div class="modal-error" id="modal-error" style="display: ${this._errorMessage ? 'block' : 'none'};">${this._errorMessage || ''}</div>

          <!-- Row 5: Footer (Löschen rot ganz links, Abbrechen & Speichern rechts) -->
          <div class="modal-footer">
            <div class="footer-left">
              ${isEdit ? `
                <ha-button
                  appearance="accent"
                  variant="danger"
                  raised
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
    const onFirstChange = () => {
      this._touched = true;
      this._validateForm();
    };
    ['input', 'change', 'value-changed', 'keyup'].forEach((ev) => {
      firstInput?.addEventListener(ev, onFirstChange);
    });

    const dayInput = this.shadowRoot.getElementById('day');
    ['input', 'change', 'value-changed', 'keyup'].forEach((ev) => {
      dayInput?.addEventListener(ev, () => this._validateForm());
    });

    const yearInput = this.shadowRoot.getElementById('year');
    ['input', 'change', 'value-changed', 'keyup'].forEach((ev) => {
      yearInput?.addEventListener(ev, () => this._validateForm());
    });

    const monthEl = this.shadowRoot.getElementById('month');
    const syncMonthState = () => {
      if (monthEl) {
        monthEl.closest('.select-container')?.classList.toggle('has-value', !!monthEl.value);
      }
      this._validateForm();
    };
    monthEl?.addEventListener('input', syncMonthState);
    monthEl?.addEventListener('change', syncMonthState);
    monthEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });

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

if (!customElements.get('birthday-modal')) {
  customElements.define('birthday-modal', BirthdayModal);
}
