/**
 * Renders form components compatible with Home Assistant 2024.11+ / 2026.11+ and legacy versions.
 */

export function renderCheckbox({
  label = '',
  id = '',
  className = '',
  value = '',
  checked = false,
  disabled = false,
  style = '',
  configValue = '',
  data = {}
} = {}) {
  const dataAttrs = Object.entries(data)
    .map(([k, v]) => `data-${k}="${v}"`)
    .join(' ');
  const attrs = [
    id ? `id="${id}"` : '',
    className ? `class="${className}"` : '',
    value ? `value="${value}"` : '',
    checked ? 'checked' : '',
    disabled ? 'disabled' : '',
    style ? `style="${style}"` : '',
    configValue ? `configValue="${configValue}"` : '',
    dataAttrs
  ].filter(Boolean).join(' ');

  if (typeof customElements !== 'undefined' && customElements.get('ha-formfield')) {
    return `<ha-formfield label="${label}"><ha-checkbox ${attrs}></ha-checkbox></ha-formfield>`;
  }
  return `<ha-checkbox ${attrs}>${label}</ha-checkbox>`;
}

export function renderSwitch({
  label = '',
  id = '',
  className = '',
  checked = false,
  disabled = false,
  style = '',
  configValue = ''
} = {}) {
  const attrs = [
    id ? `id="${id}"` : '',
    className ? `class="${className}"` : '',
    checked ? 'checked' : '',
    disabled ? 'disabled' : '',
    style ? `style="${style}"` : '',
    configValue ? `configValue="${configValue}"` : ''
  ].filter(Boolean).join(' ');

  return `<label class="birthdays-switch-row" style="display:flex;align-items:center;justify-content:flex-start;gap:12px;width:100%;margin:0;padding:2px 0;text-align:left;cursor:pointer;user-select:none;"><ha-switch ${attrs} style="flex-shrink:0;margin:0;"></ha-switch><span>${label}</span></label>`;
}

