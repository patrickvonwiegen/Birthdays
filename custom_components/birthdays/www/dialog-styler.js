// Global MutationObserver to give Home Assistant's Birthdays config/options flow dialogs uniform spacing
(function initConfigFlowCompactStyler() {
  if (typeof window === 'undefined') return;

  const FORM_STYLE_ID = 'birthdays-ha-form-compact';
  const SETTINGS_STYLE_ID = 'birthdays-ha-form-settings-style';
  const THEME_BAR_ID = 'birthdays-theme-bar';
  const SELECTOR_STYLE_ID = 'birthdays-selector-compact';
  const INPUT_STYLE_ID = 'birthdays-input-compact';

  const THEME_FIELD_MAP = {
    color_today_light: { theme: 'light', role: 'color' },
    transparency_today_light: { theme: 'light', role: 'transparency' },
    color_upcoming_light: { theme: 'light', role: 'color' },
    transparency_upcoming_light: { theme: 'light', role: 'transparency' },
    color_today_dark: { theme: 'dark', role: 'color' },
    transparency_today_dark: { theme: 'dark', role: 'transparency' },
    color_upcoming_dark: { theme: 'dark', role: 'color' },
    transparency_upcoming_dark: { theme: 'dark', role: 'transparency' },
  };

  const SELECTOR_TAGS = new Set([
    'HA-SELECTOR',
    'HA-SELECTOR-TEXT',
    'HA-SELECTOR-NUMBER',
    'HA-SELECTOR-SELECT',
    'HA-SELECTOR-BOOLEAN',
    'HA-SELECTOR-COLOR_RGB',
    'HA-SELECTOR-COLOR-RGB',
  ]);
  const INPUT_TAGS = new Set([
    'HA-INPUT',
    'HA-TEXTFIELD',
    'HA-SELECT',
    'HA-TEXTAREA',
  ]);

  const observedRoots = new WeakSet();

  function walkTree(rootNode, visitor) {
    const queue = [rootNode];
    const seen = new Set();

    while (queue.length > 0) {
      const node = queue.shift();
      if (!node || seen.has(node)) continue;
      seen.add(node);

      visitor(node);

      if (node.shadowRoot) {
        queue.push(node.shadowRoot);
      }
      if (node.childNodes) {
        for (const child of node.childNodes) {
          queue.push(child);
        }
      }
    }
  }

  function isBirthdaysFlow(dialog) {
    let foundHandler = false;
    let combinedText = '';

    walkTree(dialog, (node) => {
      if (foundHandler) return;
      if (
        node.flow?.handler === 'birthdays' ||
        node._flow?.handler === 'birthdays' ||
        node.step?.handler === 'birthdays' ||
        node._step?.handler === 'birthdays' ||
        node._params?.flowConfig?.handler === 'birthdays' ||
        node._params?.step?.handler === 'birthdays'
      ) {
        foundHandler = true;
        return;
      }

      if (node.nodeType === 3 && node.textContent) {
        combinedText += ' ' + node.textContent;
      }
      if (typeof node.label === 'string') {
        combinedText += ' ' + node.label;
      }
      if (typeof node.headerTitle === 'string') {
        combinedText += ' ' + node.headerTitle;
      }
    });

    if (foundHandler) return true;
    return /Geburtstag|Birthdays|Add Birthday|Vorlaufzeit|Meilensteine|milestone/i.test(combinedText);
  }

  function injectStyle(shadowRoot, id, cssText) {
    if (!shadowRoot || shadowRoot.getElementById(id)) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = cssText;
    shadowRoot.appendChild(style);
  }

  function observeAllShadowRoots(dialog) {
    walkTree(dialog, (node) => {
      if (node.shadowRoot && !observedRoots.has(node.shadowRoot)) {
        observedRoots.add(node.shadowRoot);
        const obs = new MutationObserver(() => scheduleStyling(dialog));
        obs.observe(node.shadowRoot, { childList: true, subtree: true });
      }
    });
  }

  function getFieldName(el) {
    if (!el || el.id === THEME_BAR_ID) return '';
    if (el.schema && typeof el.schema.name === 'string') return el.schema.name;
    const attrName = el.getAttribute && el.getAttribute('name');
    if (attrName) return attrName;
    const inner = el.querySelector && el.querySelector('ha-selector');
    if (inner && inner.schema && typeof inner.schema.name === 'string') {
      return inner.schema.name;
    }
    return '';
  }

  function enhanceSettingsForm(haForm) {
    const sr = haForm.shadowRoot;
    const rootEl = sr && sr.querySelector('.root');
    if (!rootEl) return;

    const children = Array.from(rootEl.children).filter((c) => c.id !== THEME_BAR_ID);
    let firstThemeChild = null;
    let hasSettingsFields = false;

    for (const child of children) {
      const name = getFieldName(child);
      const spec = THEME_FIELD_MAP[name];
      if (spec) {
        hasSettingsFields = true;
        if (!firstThemeChild) firstThemeChild = child;
        child.dataset.field = name;
        child.dataset.themeGroup = spec.theme;
        child.dataset.pairRole = spec.role;
      } else {
        child.dataset.pairRole = 'full';
        delete child.dataset.themeGroup;
        if (name) child.dataset.field = name;
      }
    }

    if (!hasSettingsFields) return;

    injectStyle(
      sr,
      SETTINGS_STYLE_ID,
      `
        .root[data-birthdays-settings="true"] {
          display: grid !important;
          grid-template-columns: minmax(170px, 1fr) minmax(195px, 1.35fr) !important;
          gap: 12px !important;
          align-items: center !important;
        }
        .root[data-birthdays-settings="true"] > [data-pair-role="full"],
        .root[data-birthdays-settings="true"] > #${THEME_BAR_ID} {
          grid-column: 1 / -1 !important;
        }
        .root[data-birthdays-settings="true"] > [data-pair-role="color"],
        .root[data-birthdays-settings="true"] > [data-pair-role="transparency"] {
          background: var(--secondary-background-color, rgba(128, 128, 128, 0.06));
          border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.16));
          border-radius: 10px;
          padding: 8px 10px !important;
          box-sizing: border-box;
        }
        .root[data-birthdays-settings="true"][data-active-theme="light"] > [data-theme-group="dark"],
        .root[data-birthdays-settings="true"][data-active-theme="dark"] > [data-theme-group="light"] {
          display: none !important;
        }
        #${THEME_BAR_ID} {
          display: flex !important;
          align-items: center;
          justify-content: space-between;
          padding: 10px 12px !important;
          border-radius: 10px;
          background: var(--secondary-background-color, rgba(128, 128, 128, 0.08));
          border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.2));
        }
        .bd-theme-title {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 14px;
          font-weight: 500;
          color: var(--primary-text-color, inherit);
        }
        .bd-theme-controls {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .bd-theme-icon {
          cursor: pointer;
          transition: color 0.15s ease;
          --mdc-icon-size: 20px;
        }
        @media (max-width: 520px) {
          .root[data-birthdays-settings="true"] {
            grid-template-columns: 1fr !important;
          }
        }
      `
    );

    rootEl.dataset.birthdaysSettings = 'true';
    if (!rootEl.dataset.activeTheme) {
      const darkMode = Boolean(
        haForm.hass?.themes?.darkMode ??
          document.querySelector('home-assistant')?.hass?.themes?.darkMode
      );
      rootEl.dataset.activeTheme = darkMode ? 'dark' : 'light';
    }

    const lang = (
      haForm.hass?.language ||
      document.querySelector('home-assistant')?.hass?.language ||
      navigator.language ||
      'en'
    ).toLowerCase();
    const isDe = lang.startsWith('de');

    let bar = sr.getElementById(THEME_BAR_ID);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = THEME_BAR_ID;
      bar.innerHTML = `
        <div class="bd-theme-title">
          <ha-icon icon="mdi:palette-outline"></ha-icon>
          <span>${isDe ? 'Farbanpassungen' : 'Color Adjustments'}</span>
        </div>
        <div class="bd-theme-controls">
          <ha-icon class="bd-theme-icon" id="birthdays-icon-sun" icon="mdi:weather-sunny" title="${isDe ? 'Hell' : 'Light'}"></ha-icon>
          <ha-switch id="birthdays-theme-switch"></ha-switch>
          <ha-icon class="bd-theme-icon" id="birthdays-icon-moon" icon="mdi:weather-night" title="${isDe ? 'Dunkel' : 'Dark'}"></ha-icon>
        </div>
      `;

      const syncBarUI = () => {
        const isDark = rootEl.dataset.activeTheme === 'dark';
        const sw = bar.querySelector('#birthdays-theme-switch');
        const sun = bar.querySelector('#birthdays-icon-sun');
        const moon = bar.querySelector('#birthdays-icon-moon');
        if (sw) sw.checked = isDark;
        if (sun) {
          sun.style.color = !isDark
            ? 'var(--primary-color, #03a9f4)'
            : 'var(--disabled-text-color, #9e9e9e)';
        }
        if (moon) {
          moon.style.color = isDark
            ? 'var(--primary-color, #03a9f4)'
            : 'var(--disabled-text-color, #9e9e9e)';
        }
      };

      const setTheme = (theme) => {
        rootEl.dataset.activeTheme = theme;
        syncBarUI();
      };

      bar.querySelector('#birthdays-theme-switch')?.addEventListener('change', (ev) => {
        setTheme(ev.target.checked ? 'dark' : 'light');
      });
      bar.querySelector('#birthdays-icon-sun')?.addEventListener('click', () => setTheme('light'));
      bar.querySelector('#birthdays-icon-moon')?.addEventListener('click', () => setTheme('dark'));

      if (firstThemeChild && firstThemeChild.parentNode === rootEl) {
        rootEl.insertBefore(bar, firstThemeChild);
      } else {
        rootEl.appendChild(bar);
      }
      syncBarUI();
    }
  }

  function applyUniformSpacing(dialog) {
    walkTree(dialog, (node) => {
      if (node.tagName === 'HA-FORM' && node.shadowRoot) {
        injectStyle(
          node.shadowRoot,
          FORM_STYLE_ID,
          `
            :host {
              --ha-form-spacing: 12px;
              display: block !important;
            }
            .root {
              display: flex !important;
              flex-direction: column !important;
              gap: 12px !important;
            }
            .root > * {
              margin: 0 !important;
              padding: 0 !important;
              display: block !important;
            }
          `
        );
        enhanceSettingsForm(node);
      } else if (node.tagName && SELECTOR_TAGS.has(node.tagName) && node.shadowRoot) {
        injectStyle(
          node.shadowRoot,
          SELECTOR_STYLE_ID,
          `
            :host {
              display: block !important;
              margin: 0 !important;
              padding: 0 !important;
            }
            ha-input, ha-textfield, ha-select, ha-combo-box, ha-textarea {
              display: block !important;
              margin: 0 !important;
              padding: 0 !important;
              width: 100% !important;
            }
            ha-formfield {
              display: flex !important;
              align-items: center !important;
              min-height: 28px !important;
              height: auto !important;
              padding: 2px 0 !important;
              margin: 0 !important;
            }
            .mdc-text-field-helper-line,
            .helper-text {
              margin-top: 2px !important;
              padding-top: 0 !important;
            }
            .mdc-text-field-helper-line:empty,
            .helper-text:empty {
              display: none !important;
            }
          `
        );
      } else if (node.tagName && INPUT_TAGS.has(node.tagName) && node.shadowRoot) {
        injectStyle(
          node.shadowRoot,
          INPUT_STYLE_ID,
          `
            :host {
              display: block !important;
              margin: 0 !important;
              padding: 0 !important;
            }
            [part="hint"]:empty,
            [part="help-text"]:empty,
            .mdc-text-field-helper-line:empty,
            .mdc-select-helper-text:empty {
              display: none !important;
            }
          `
        );
      }
    });
  }

  function scheduleStyling(dialog) {
    const run = () => {
      if (!dialog || !dialog.isConnected) return;
      observeAllShadowRoots(dialog);
      if (isBirthdaysFlow(dialog)) {
        applyUniformSpacing(dialog);
      }
    };
    run();
    setTimeout(run, 50);
    setTimeout(run, 200);
    setTimeout(run, 500);
  }

  function startObserver() {
    if (!document.body) return;
    const observer = new MutationObserver(() => {
      const flowDialog = document.querySelector('dialog-data-entry-flow');
      if (flowDialog) {
        scheduleStyling(flowDialog);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.body) {
    startObserver();
  } else {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
  }
})();
