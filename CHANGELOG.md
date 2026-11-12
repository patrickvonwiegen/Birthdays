# Changelog

## [1.0.0-alpha]
### 🚀 New Features
- **Core Integration:** Initial release of the Birthdays custom integration for Home Assistant.
- **Birthday Management:** Add, edit, delete, and search birthdays directly from the frontend card, integration page, or via services.
- **Options Flow (Gear Icon):**
  - Add birthdays directly via the Options Flow menu.
  - Configurable upcoming birthdays notification window (in days).
  - Configurable special milestone birthdays (e.g. 18, 20, 25, 30, 40, 50, etc.).
  - Toggle for Schnapszahlen (11, 22, 33, 44, 55, 66, 77, 88, 99) as special milestones.
  - Built-in CSV text import with merge or replace modes.
  - Built-in iCal (.ics) text import with merge or replace modes.
  - Built-in CSV export viewer.
- **Lovelace Dashboard Card (`birthdays-card`):**
  - Native Home Assistant look and feel across cards and dialogs.
  - Quick action buttons: "+ Eintrag hinzufügen" and Search toggle.
  - Real-time search filter by name, date, month, or age.
  - Filter tabs: "Bevorstehend", "Heute", "Geschenke", and "Alle".
  - Age calculation and milestone badge indicator (⭐ Meilenstein).
  - Wichtig indicator (❤️ Wichtig).
  - Gift procurement tracker (🎁 Geschenk besorgen) with interactive toggle.
  - Festive celebration banner for today's birthdays.
  - Custom Card Editor GUI support with native Home Assistant inputs and switches (`ha-input`, `ha-switch`).
  - Redesigned Birthday Modal with Combobox for month, direct validation with Save button suppression, vertically stacked toggles without background, 2-line notes textarea, single-line birth year placeholder, and red delete button on the far left.
- **Calendar Platform (`calendar.birthdays`):**
  - Full-day recurring calendar events for all tracked birthdays.
  - Event details including age turning, importance status, gift reminders, and notes.

### 🐛 Bug Fixes
- **HA Compatibility:** Fixed a 500 error when opening the gear icon / Options Flow on Home Assistant 2024.x due to missing `StaticPathConfig`.
- **Add Entry in Integration Settings:** Supported adding birthdays via the "+ Eintrag hinzufügen" button in the Home Assistant integrations dashboard.
- **Sensors:**
  - `sensor.birthdays_total`: Total count and JSON list of all tracked birthdays.
  - `sensor.birthdays_upcoming`: Count and list of upcoming birthdays within the configured threshold.
  - `sensor.birthdays_todays_birthdays`: Count and names of birthdays occurring today.
- **Events & Automations:**
  - `birthdays_birthday_today`: Fired at midnight (or upon update) for people celebrating their birthday today.
  - `birthdays_birthday_upcoming`: Fired when a birthday enters the upcoming reminder window.
  - `birthdays_birthday_added`, `birthdays_birthday_updated`, `birthdays_birthday_deleted`: Fired upon data modifications.
- **Services:**
  - `birthdays.add_birthday`: Add a new birthday.
  - `birthdays.update_birthday`: Update an existing birthday.
  - `birthdays.delete_birthday`: Delete a birthday by ID or name.
  - `birthdays.import_birthdays`: Bulk import birthdays via CSV or iCal string.
- **Translations:** Full German (de) and English (en) localization.
- **Brand Assets:** Custom icon (birthday cake with candle) and brand logos in SVG and high-resolution PNG.

