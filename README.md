# Birthdays for Home Assistant

<p align="center">
  <img src="custom_components/birthdays/brand/logo.png" width="380" alt="Birthdays for Home Assistant" />
</p>

**Birthdays** is a custom integration for Home Assistant designed to manage birthdays, milestones, countdowns, and gift tracking. It includes background sensors, full-day calendar events, automations, and an interactive Lovelace dashboard card.

---

## Features

* **Birthday Management**: Add, view, edit, search, and delete birthdays directly from the dashboard card or via Home Assistant services.
* **Smart Countdowns & Age Calculation**: Automatically calculates current age, age turning on the next birthday, and exact remaining days with leap-year handling.
* **Special Milestone Detection**: Automatically highlights landmark birthdays (e.g. 18, 20, 25, 30, 40, 50, etc.) and Schnapszahlen (11, 22, 33, 44...), configurable via settings.
* **Gift Tracking**: Mark entries where a gift still needs to be procured, keep gift notes/ideas, and check them off directly with a single click.
* **Calendar Platform**: Exposes an all-day calendar entity (`calendar.birthdays`) displaying all birthdays and age details across months and years.
* **Options Flow (Gear Icon)**:
  * Configure how many days in advance upcoming birthdays are tracked.
  * Customize milestone ages and toggle Schnapszahlen recognition.
  * Import birthdays via CSV text or file.
  * Import birthdays via iCal (`.ics`) text or file.
  * Export birthdays to CSV or iCal.
* **Sensors**:
  * `sensor.birthdays_total`: Total count and full list of all birthdays.
  * `sensor.birthdays_upcoming`: Count and details of upcoming birthdays within your configured window.
  * `sensor.birthdays_todays_birthdays`: Real-time count and names of people celebrating today.
* **Automations & Events**:
  * `birthdays_birthday_today`: Triggered at midnight for today's birthdays (perfect for celebratory announcements or greeting cards).
  * `birthdays_birthday_upcoming`: Triggered when an upcoming birthday is detected.
  * `birthdays_birthday_added`, `birthdays_birthday_updated`, `birthdays_birthday_deleted`: Triggered upon changes.
* **Interactive Dashboard Card (`birthdays-card`)**:
  * Quick search bar with instant filtering by name, date, month, or age.
  * Tabbed filters: "Bevorstehend" (Upcoming), "Heute" (Today), "Geschenke" (Gifts), and "Alle" (All).
  * Direct "Eintrag hinzufügen" (Add Entry) button in the top right.
  * CSV and iCal export modal with one-click clipboard copying and file downloading.
  * Graphical Card Editor with real-time preview in the Home Assistant UI.
* **Languages**: Full English and German translations.

---

## Installation

### Option 1: HACS (Recommended)
1. In Home Assistant, open **HACS** > **Integrations**.
2. Click the three dots in the top right corner and choose **Custom repositories**.
3. Enter the repository URL: `https://github.com/patrickvonwiegen/Birthdays` and select **Integration** as category.
4. Click **Download**, then restart Home Assistant.
5. Go to **Settings** > **Devices & Services** > **Add Integration** and search for **Birthdays**.

### Option 2: Manual Installation
1. Open the directory of your Home Assistant configuration (where `configuration.yaml` resides).
2. Create a folder named `custom_components` if it doesn't already exist.
3. Copy the `custom_components/birthdays` folder from this repository into your `custom_components/` directory.
4. Restart Home Assistant.
5. In Home Assistant, go to **Settings** > **Devices & Services** > **Add Integration** and search for **Birthdays**.

---

## Lovelace Dashboard Card

The integration automatically registers the `birthdays-card` resource upon startup.

### YAML Configuration

```yaml
type: custom:birthdays-card
title: "Geburtstage"       # Custom title (Default: localized "Geburtstage" / "Birthdays")
upcoming_days: 30          # Number of days to look ahead for upcoming birthdays (Default: 30)
show_add: true             # Show "+ Eintrag hinzufügen" button in top right (Default: true)
show_search: true          # Show search icon and bar (Default: true)
show_gifts: true           # Show gifts tab (Default: true)
```

### Card Features & UI

* **Top Actions**:
  * `mdi:magnify`: Toggles the real-time search field.
  * `+ Eintrag hinzufügen`: Opens the form to add a new birthday.
* **Interactive Tags**:
  * Click on `🎁 Geschenk besorgen` directly on any birthday card to toggle the gift status between "needed" and "ready".
  * Click `mdi:pencil` to edit details.
  * Click `mdi:delete-outline` to remove an entry.

---

## Options Flow (Gear Icon)

Clicking the **Configure** (Zahnrad) icon on the integration card in Home Assistant brings up the Options Menu:

1. **General Settings**:
   * **Upcoming threshold (days)**: Number of days in advance to highlight upcoming birthdays.
   * **Special milestone ages**: Comma-separated list of milestone ages (e.g. `1, 10, 18, 20, 25, 30, 40, 50, 60, 65, 70, 75, 80, 85, 90, 95, 100`).
   * **Include Schnapszahlen**: Toggle whether ages like 11, 22, 33, 44... are highlighted with milestone badges.
2. **Import Birthdays (CSV)**:
   * Paste CSV content. Supports headers in English (`first_name,last_name,day,month,year,is_important,gift_needed,notes`) or German (`Vorname,Nachname,Tag,Monat,Jahr,Wichtig,Geschenk,Notizen`).
   * Choose between **Merge** (keep existing entries) and **Replace** (overwrite all).
3. **Import Birthdays (iCal / .ics)**:
   * Paste standard iCalendar text with `VEVENT` entries. Automatically extracts names, recurring dates, and notes.
4. **Export Birthdays**:
   * View and copy your current birthdays in CSV format directly from the options dialog.

---

## Entities & Sensors

| Entity ID | Description | Key Attributes |
| :--- | :--- | :--- |
| `sensor.birthdays_total` | Total number of birthdays tracked | `count`, `birthdays`, `json_string` |
| `sensor.birthdays_upcoming` | Number of upcoming birthdays within threshold | `count`, `configured_days`, `next_birthday_name`, `next_birthday_date`, `next_birthday_days`, `birthdays` |
| `sensor.birthdays_todays_birthdays` | Number of birthdays occurring today | `count`, `has_birthday_today`, `names`, `birthdays` |
| `calendar.birthdays` | Full-day calendar events for all birthdays | All-day events with calculated age, status, and gift notes |

---

## Services

### `birthdays.add_birthday`
Adds a new birthday entry.

```yaml
service: birthdays.add_birthday
data:
  first_name: "Max"
  last_name: "Mustermann"
  day: 15
  month: 7
  year: 1990
  is_important: true
  gift_needed: true
  notes: "Loves board games and sci-fi books"
```

### `birthdays.update_birthday`
Updates an existing birthday.

```yaml
service: birthdays.update_birthday
data:
  first_name: "Max"
  last_name: "Mustermann"
  gift_needed: false
```

### `birthdays.delete_birthday`
Deletes a birthday entry.

```yaml
service: birthdays.delete_birthday
data:
  first_name: "Max"
  last_name: "Mustermann"
```

### `birthdays.import_birthdays`
Imports birthdays from CSV or iCal content.

```yaml
service: birthdays.import_birthdays
data:
  format: "csv"
  merge_mode: "merge"
  data: |
    Vorname,Nachname,Tag,Monat,Jahr,Wichtig,Geschenk
    Erika,Musterfrau,12,4,1988,false,true
```

---

## Automations & Event Examples

### Congratulate on Today's Birthdays
```yaml
alias: "Birthday Announcement"
trigger:
  - platform: event
    event_type: birthdays_birthday_today
action:
  - service: notify.notify
    data:
      title: "🎂 Geburtstag heute!"
      message: "{{ trigger.event.data.name }} wird heute {{ trigger.event.data.age }} Jahre alt!"
```

### Upcoming Gift Reminder (7 Days in Advance)
```yaml
alias: "Birthday Gift Reminder"
trigger:
  - platform: event
    event_type: birthdays_birthday_upcoming
condition:
  - condition: template
    value_template: "{{ trigger.event.data.days_until == 7 and trigger.event.data.gift_needed }}"
action:
  - service: notify.notify
    data:
      title: "🎁 Geschenk besorgen!"
      message: "{{ trigger.event.data.name }} hat in 7 Tagen Geburtstag! Geschenk besorgen!"
```

---

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
