const _v = new URLSearchParams(import.meta.url.split('?')[1]).get('v') || Date.now();
const { localize, renderSwitch, renderCheckbox } = await import(`./utils/i18n.js?v=${_v}`);

/**
 * BirthdaysCardEditor - GUI configuration element for Lovelace card picker in standard Home Assistant design.
 */
class BirthdaysCardEditor extends HTMLElement {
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

    if (configValue.startsWith('df_')) {
      const filterKey = configValue.replace('df_', '');
      this._filterChanged(filterKey, target.checked);
      return;
    }

    let value = target.value;
    if (target.tagName.toLowerCase() === 'ha-switch' || target.tagName.toLowerCase() === 'ha-checkbox' || target.type === 'checkbox') {
      value = target.checked;
    } else if (configValue === 'upcoming_days') {
      value = parseInt(value, 10) || 30;
    }

    this._config = {
      ...this._config,
      [configValue]: value,
    };

    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: this._config },
      bubbles: true,
      composed: true,
    }));
  }

  _filterChanged(filterKey, checked) {
    let current = Array.isArray(this._config.default_filters)
      ? [...this._config.default_filters]
      : ['today', 'upcoming'];

    if (checked) {
      if (filterKey === 'all') {
        current = ['all'];
      } else {
        current = current.filter(k => k !== 'all');
        if (!current.includes(filterKey)) current.push(filterKey);
      }
    } else {
      current = current.filter(k => k !== filterKey);
      if (current.length === 0) current = ['all'];
    }

    this._config = {
      ...this._config,
      default_filters: current,
    };

    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: this._config },
      bubbles: true,
      composed: true,
    }));
    this._updateUI();
  }

  _render() {
    if (!this._config || !this._hass) return;
    if (this._rendered) {
      this._updateUI();
      return;
    }

    const title = this._config.title !== undefined ? this._config.title : '';
    const upcomingDays = this._config.upcoming_days !== undefined ? this._config.upcoming_days : 30;
    const showAdd = this._config.show_add !== false;
    const showSearch = this._config.show_search !== false;
    const defaultFilters = Array.isArray(this._config.default_filters)
      ? this._config.default_filters
      : ['today', 'upcoming'];

    this.innerHTML = `
      <div class="card-config" style="display: flex; flex-direction: column; gap: 16px; padding: 8px 0;">
        <ha-input
          label="${this.localize('card_editor_title')}"
          value="${title}"
          placeholder="${this.localize('title')}"
          configValue="title"
          style="width: 100%;"
        ></ha-input>

        <ha-input
          label="${this.localize('card_editor_days')}"
          type="number"
          min="1"
          max="365"
          value="${upcomingDays}"
          configValue="upcoming_days"
          style="width: 100%;"
        ></ha-input>

        <!-- Default startup filters -->
        <div style="display: flex; flex-direction: column; gap: 8px;">
          <div style="font-size: 0.88rem; font-weight: 500; color: var(--secondary-text-color);">
            ${this.localize('card_editor_default_filters')}
          </div>
          <div style="display: flex; flex-direction: column; gap: 8px; padding-left: 4px;">
            ${renderCheckbox({
              label: this.localize('filter_today'),
              checked: defaultFilters.includes('today'),
              configValue: 'df_today'
            })}
            ${renderCheckbox({
              label: this.localize('filter_upcoming'),
              checked: defaultFilters.includes('upcoming'),
              configValue: 'df_upcoming'
            })}
            ${renderCheckbox({
              label: this.localize('filter_gift'),
              checked: defaultFilters.includes('gift'),
              configValue: 'df_gift'
            })}
            ${renderCheckbox({
              label: this.localize('filter_vip'),
              checked: defaultFilters.includes('vip'),
              configValue: 'df_vip'
            })}
            ${renderCheckbox({
              label: this.localize('filter_all'),
              checked: defaultFilters.includes('all'),
              configValue: 'df_all'
            })}
          </div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 14px; margin-top: 8px;">
          ${renderSwitch({
            label: this.localize('card_editor_show_add'),
            checked: showAdd,
            configValue: 'show_add'
          })}
          ${renderSwitch({
            label: this.localize('card_editor_show_search'),
            checked: showSearch,
            configValue: 'show_search'
          })}
        </div>
      </div>
      <style>
        .card-config ha-input {
          display: block;
        }
        .card-config ha-switch, .card-config ha-checkbox, .card-config ha-formfield {
          display: flex;
          align-items: center;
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
    const defaultFilters = Array.isArray(this._config.default_filters)
      ? this._config.default_filters
      : ['today', 'upcoming'];

    this.querySelectorAll('[configValue]').forEach(el => {
      const key = el.getAttribute('configValue');
      if (key.startsWith('df_')) {
        const fKey = key.replace('df_', '');
        el.checked = defaultFilters.includes(fKey);
      } else {
        const value = this._config[key];
        if (el.tagName.toLowerCase() === 'ha-switch' || el.tagName.toLowerCase() === 'ha-checkbox') {
          el.checked = value !== false;
        } else if (value !== undefined) {
          el.value = value;
        }
      }
    });
  }
}

customElements.define('birthdays-card-editor', BirthdaysCardEditor);
