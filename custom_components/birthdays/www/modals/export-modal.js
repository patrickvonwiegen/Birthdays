const _v = new URLSearchParams(import.meta.url.split('?')[1]).get('v') || Date.now();
const { localize } = await import(`../utils/i18n.js?v=${_v}`);

/**
 * ExportModal - Presentational Web Component for exporting birthdays to CSV and iCal.
 */
class ExportModal extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._isOpen = false;
    this._hass = null;
    this._csvData = "";
    this._icalData = "";
  }

  localize(key, replace = null) {
    return localize(this._hass, key, replace);
  }

  open(csvData = "", icalData = "", hass = null) {
    this._hass = hass;
    this._csvData = csvData;
    this._icalData = icalData;
    this._isOpen = true;
    this.render();
  }

  close() {
    this._isOpen = false;
    this.render();
  }

  _downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async _copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      this.dispatchEvent(new CustomEvent('show-toast', {
        detail: { message: this.localize('copied_to_clipboard') },
        bubbles: true,
        composed: true
      }));
    } catch (e) {
      console.error('Clipboard copy failed', e);
    }
  }

  render() {
    if (!this._isOpen) {
      this.shadowRoot.innerHTML = '';
      return;
    }

    this.shadowRoot.innerHTML = `
      <style>
        .modal-overlay {
          position: fixed;
          top: 0; left: 0; right: 0; bottom: 0;
          background: rgba(0, 0, 0, 0.65);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 9999;
          padding: 16px;
          backdrop-filter: blur(2px);
          animation: fadeIn 0.15s ease-out;
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .modal-box {
          background: var(--card-background-color, #ffffff);
          color: var(--primary-text-color, #212121);
          border-radius: 16px;
          box-shadow: 0 10px 25px rgba(0,0,0,0.3);
          width: 100%;
          max-width: 440px;
          display: flex;
          flex-direction: column;
        }
        .modal-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 18px 24px;
          border-bottom: 1px solid var(--divider-color, rgba(0,0,0,0.1));
          font-size: 1.25rem;
          font-weight: 600;
        }
        .modal-body {
          padding: 24px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .export-card {
          border: 1px solid var(--divider-color, #e0e0e0);
          border-radius: 12px;
          padding: 16px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: var(--secondary-background-color, rgba(0,0,0,0.02));
        }
        .export-info {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .export-title {
          font-weight: 600;
          font-size: 1rem;
        }
        .export-desc {
          font-size: 0.82rem;
          color: var(--secondary-text-color, #757575);
        }
        .export-actions {
          display: flex;
          gap: 8px;
        }
        button {
          padding: 8px 14px;
          border-radius: 8px;
          border: none;
          cursor: pointer;
          font-weight: 500;
          font-size: 0.88rem;
          transition: background 0.15s ease;
        }
        .btn-primary {
          background: var(--primary-color, #0284c7);
          color: #ffffff;
        }
        .btn-primary:hover {
          opacity: 0.9;
        }
        .btn-secondary {
          background: rgba(0,0,0,0.08);
          color: var(--primary-text-color, inherit);
        }
        .btn-secondary:hover {
          background: rgba(0,0,0,0.12);
        }
        .close-icon {
          cursor: pointer;
          font-size: 1.4rem;
          line-height: 1;
          color: var(--secondary-text-color, #666);
        }
        .modal-footer {
          display: flex;
          justify-content: flex-end;
          padding: 14px 24px;
          border-top: 1px solid var(--divider-color, rgba(0,0,0,0.1));
        }
      </style>

      <div class="modal-overlay" id="overlay">
        <div class="modal-box">
          <div class="modal-header">
            <span>${this.localize('export_title')}</span>
            <span class="close-icon" id="btn-close">&times;</span>
          </div>

          <div class="modal-body">
            <!-- CSV Export Card -->
            <div class="export-card">
              <div class="export-info">
                <span class="export-title">📄 CSV</span>
                <span class="export-desc">Excel, Google Sheets, Backup</span>
              </div>
              <div class="export-actions">
                <button class="btn-secondary" id="btn-copy-csv">${this.localize('copy_csv')}</button>
                <button class="btn-primary" id="btn-dl-csv">${this.localize('export_csv_btn')}</button>
              </div>
            </div>

            <!-- iCal Export Card -->
            <div class="export-card">
              <div class="export-info">
                <span class="export-title">📅 iCal (.ics)</span>
                <span class="export-desc">Apple, Google Calendar, Outlook</span>
              </div>
              <div class="export-actions">
                <button class="btn-secondary" id="btn-copy-ical">${this.localize('copy_ical')}</button>
                <button class="btn-primary" id="btn-dl-ical">${this.localize('export_ical_btn')}</button>
              </div>
            </div>
          </div>

          <div class="modal-footer">
            <button class="btn-secondary" id="btn-done">${this.localize('btn_cancel')}</button>
          </div>
        </div>
      </div>
    `;

    this.shadowRoot.getElementById('btn-close')?.addEventListener('click', () => this.close());
    this.shadowRoot.getElementById('btn-done')?.addEventListener('click', () => this.close());
    this.shadowRoot.getElementById('overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'overlay') this.close();
    });

    this.shadowRoot.getElementById('btn-dl-csv')?.addEventListener('click', () => {
      this._downloadFile('birthdays.csv', this._csvData, 'text/csv;charset=utf-8;');
    });

    this.shadowRoot.getElementById('btn-dl-ical')?.addEventListener('click', () => {
      this._downloadFile('birthdays.ics', this._icalData, 'text/calendar;charset=utf-8;');
    });

    this.shadowRoot.getElementById('btn-copy-csv')?.addEventListener('click', () => {
      this._copyToClipboard(this._csvData);
    });

    this.shadowRoot.getElementById('btn-copy-ical')?.addEventListener('click', () => {
      this._copyToClipboard(this._icalData);
    });
  }
}

customElements.define('export-modal', ExportModal);

