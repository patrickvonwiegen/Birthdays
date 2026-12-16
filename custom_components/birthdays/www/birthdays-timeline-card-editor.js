const _v = new URLSearchParams(import.meta.url.split('?')[1]).get('v') || Date.now();
const [{ localize, renderSwitch }, { getFilterString }] = await Promise.all([
  import(`./utils/i18n.js?v=${_v}`),
  import(`./utils/filters.js?v=${_v}`),
]);

/**
 * BirthdaysTimelineCardEditor - GUI configuration editor for the Mushroom-style Birthday Timeline Card.
 */
class BirthdaysTimelineCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = { ...config };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  localize(key, replace = null) {
    return localize(this._hass, key, replace);
  }

  _valueChanged(ev) {
    if (!this._config || !this._hass) return;
    const target = ev.target;
    const configValue = target.getAttribute('configValue');
    if (!configValue) return;

    let value = target.value;
    if (target.tagName.toLowerCase() === 'ha-switch' || target.tagName.toLowerCase() === 'ha-checkbox' || target.type === 'checkbox') {
      value = target.checked;
    } else if (configValue === 'max_items') {
      value = parseInt(value, 10) || 10;
    } else if (configValue === 'filter_by') {
      value = value !== undefined && value !== null ? String(value) : '';
    }

    const updated = { ...this._config };
    delete updated.upcoming_days;
    if (value === undefined) {
      delete updated[configValue];
    } else {
      updated[configValue] = value;
    }
    if (configValue === 'filter_by') {
      delete updated.filters;
      delete updated.default_filters;
    }

    if (
      this._config[configValue] === value &&
      !('upcoming_days' in this._config) &&
      !('filters' in this._config) &&
      !('default_filters' in this._config)
    ) {
      return;
    }

    this._config = updated;

    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: this._config },
      bubbles: true,
      composed: true,
    }));
  }

  _render() {
    if (!this._config || !this._hass) return;
    if (this._rendered) {
      this._updateUI();
      return;
    }

    const title = this._config.title !== undefined ? this._config.title : '';
    const maxItems = this._config.max_items !== undefined ? this._config.max_items : 10;
    const showHeader = this._config.show_header !== false;
    const showAdd = this._config.show_add === true;
    const defaultExpanded = this._config.default_expanded !== false;
    const filterStr = getFilterString(this._config);

    this.innerHTML = `
      <div class="card-config">
        <ha-input
          label="${this.localize('card_editor_title')}"
          value="${title}"
          placeholder="${this.localize('timeline_title')}"
          configValue="title"
          style="width: 100%;"
        ></ha-input>

        <ha-input
          label="${this.localize('card_editor_max_items')}"
          type="number"
          min="1"
          max="50"
          value="${maxItems}"
          configValue="max_items"
          style="width: 100%;"
        ></ha-input>

        <!-- Text Filter Input (TaskOrganizer style, left-aligned) -->
        <div class="filter-field">
          <ha-input
            label="${this.localize('card_editor_filter_by')}"
            placeholder="${this.localize('card_editor_filter_placeholder')}"
            value="${filterStr}"
            configValue="filter_by"
            style="width: 100%;"
          ></ha-input>
          <div class="filter-helper">${this.localize('card_editor_filter_helper')}</div>
        </div>

        <!-- Left-aligned Toggles -->
        <div class="toggle-list">
          ${renderSwitch({
            label: this.localize('card_editor_show_header'),
            checked: showHeader,
            configValue: 'show_header'
          })}
          ${renderSwitch({
            label: this.localize('card_editor_show_add_button'),
            checked: showAdd,
            configValue: 'show_add'
          })}
          ${renderSwitch({
            label: this.localize('card_editor_default_expanded'),
            checked: defaultExpanded,
            configValue: 'default_expanded'
          })}
        </div>
      </div>
      <style>
        .card-config {
          display: flex;
          flex-direction: column;
          align-items: stretch;
          text-align: left;
          gap: 14px;
          padding: 8px 0;
          width: 100%;
          box-sizing: border-box;
        }
        .card-config ha-input {
          display: block;
          width: 100%;
          min-width: 0;
          box-sizing: border-box;
        }
        .card-config .filter-field {
          display: block;
          width: 100%;
          text-align: left;
          box-sizing: border-box;
        }
        .filter-helper {
          font-size: 0.78rem;
          line-height: 1.35;
          color: var(--secondary-text-color, #757575);
          margin-top: 4px;
          text-align: left;
        }
        .toggle-list {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 12px;
          width: 100%;
          margin-top: 4px;
        }
        .birthdays-switch-row {
          display: flex;
          align-items: center;
          justify-content: flex-start;
          width: 100%;
          text-align: left;
        }
      </style>
    `;

    this._rendered = true;
    this.querySelectorAll('ha-input').forEach(el => {
      el.addEventListener('input', ev => this._valueChanged(ev));
      el.addEventListener('change', ev => this._valueChanged(ev));
    });
    this.querySelectorAll('ha-switch, ha-checkbox, input[type="checkbox"]').forEach(el => {
      el.addEventListener('change', ev => this._valueChanged(ev));
    });
    this._updateUI();
  }

  _updateUI() {
    if (!this._rendered) return;
    const filterStr = getFilterString(this._config);

    this.querySelectorAll('[configValue]').forEach(el => {
      const key = el.getAttribute('configValue');
      if (key === 'filter_by') {
        if (typeof document === 'undefined' || document.activeElement !== el) {
          if (el.value !== filterStr) el.value = filterStr;
        }
        return;
      }

      const value = this._config[key];
      if (el.tagName.toLowerCase() === 'ha-switch' || el.tagName.toLowerCase() === 'ha-checkbox') {
        el.checked = key === 'show_add' ? value === true : value !== false;
      } else if (value !== undefined) {
        if (typeof document === 'undefined' || document.activeElement !== el) {
          el.value = value;
        }
      }
    });
  }
}

if (!customElements.get('birthdays-timeline-card-editor')) {
  customElements.define('birthdays-timeline-card-editor', BirthdaysTimelineCardEditor);
}
