# Birthdays for Home Assistant

<p align="center">
  <img src="custom_components/birthdays/brand/logo.png" width="380" alt="Birthdays for Home Assistant" />
</p>

**Birthdays** is a custom integration for Home Assistant to manage birthdays, milestones, countdowns, and gift reminders. It provides persistent storage, sensors, an all-day calendar entity, automation events, services, CSV/iCal import & export, and two interactive Lovelace cards (**Birthdays Card** and **Birthday Timeline Card**) with full visual editors.

---

## Features

* **Two Lovelace Cards**:
  * **Birthdays Card (`custom:birthdays-card`)**: List view with live search, pagination, dynamic header icon, gift toggle, and add/edit modal.
  * **Birthday Timeline Card (`custom:birthdays-timeline-card`)**: Mushroom-style horizontal scrollable timeline with countdown pills, initials circles, and corner status badges.
* **Powerful `filter_by` Syntax**: Combine tokens using `,` (OR), `+` (AND), `!` (exclude), and `days[N]` day ranges (e.g. `days[14], !gift` or `days[30] + vip`).
* **Calendar & Sensors**: Exposes an all-day calendar entity (`calendar.birthdays`) and three sensor entities for totals, upcoming birthdays, and today's birthdays.
* **CSV & iCal Import/Export**: Import via Options Flow or service (supporting German and English CSV headers as well as `.ics` `VEVENT` entries) with `merge` or `replace` mode.
* **Full Localization**: English and German translations across cards, card editors, options flow, entities, and services.

---

## Installation

### Option 1: HACS (Recommended)
1. In Home Assistant, open **HACS** > **Integrations**.
2. Open the top-right menu (`⋮`) and select **Custom repositories**.
3. Add `https://github.com/patrickvonwiegen/Birthdays` with category **Integration**.
4. Click **Download** and restart Home Assistant.
5. Go to **Settings** > **Devices & Services** > **Add Integration** and search for **Birthdays**.

### Option 2: Manual Installation
1. Open your Home Assistant configuration directory (where `configuration.yaml` is located).
2. Create `custom_components/` if it does not exist.
3. Copy `custom_components/birthdays` into `custom_components/`.
4. Restart Home Assistant.
5. Go to **Settings** > **Devices & Services** > **Add Integration** and search for **Birthdays**.

---

## Lovelace Dashboard Cards

Both frontend modules (`birthdays-card.js` and `birthdays-timeline-card.js`) are automatically registered in Home Assistant Lovelace resources upon integration startup and can be configured via the visual Card Editor or YAML.

### 1. Birthdays Card (`custom:birthdays-card`)

<img width="389" height="272" alt="image" src="https://github.com/user-attachments/assets/eb8b164a-0ad2-40df-abe1-a4ed961fa229" />

Displays birthdays in a structured vertical list with search, gift status toggling, and an add/edit modal.

#### YAML Configuration

```yaml
type: custom:birthdays-card
title: "Geburtstage"
filter_by: "today, upcoming"
items_per_page: 10
show_add: true
show_search: true
show_edit: true
```

#### Configuration Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `title` | `string` | Localized `"Birthdays"` / `"Geburtstage"` | Card header title. |
| `filter_by` | `string` | `"today, upcoming"` | Filter expression (see [Filter Syntax](#filter-syntax-filter_by)). |
| `items_per_page` | `number` | `10` | Number of birthdays displayed per page (`0` disables pagination). |
| `show_add` | `boolean` | `true` | Shows the `+` icon button in the top right header. |
| `show_search` | `boolean` | `true` | Shows the magnifying glass button to toggle live search (name, date, month, age, notes). |
| `show_edit` | `boolean` | `true` | Shows the pencil edit button on each entry (delete is inside the edit dialog). |

---

### 2. Birthday Timeline Card (`custom:birthdays-timeline-card`)

<img width="389" height="60" alt="image" src="https://github.com/user-attachments/assets/c89b52c0-33f2-4ea3-b214-a965110ce848" /> <br>

<img width="395" height="164" alt="image" src="https://github.com/user-attachments/assets/3ebabc19-46cb-4b92-87a6-d4b1eb3e70cf" />


Displays upcoming birthdays along a compact Mushroom-style horizontal timeline.

#### YAML Configuration

```yaml
type: custom:birthdays-timeline-card
title: "Geburtstags-Zeitstrahl"
filter_by: "days[90]"
max_items: 10
show_header: true
show_add: false
default_expanded: true
```

#### Configuration Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `title` | `string` | Localized `"Birthday Timeline"` / `"Geburtstags-Zeitstrahl"` | Card header title. |
| `filter_by` | `string` | `"days[90]"` (stub) / `"today, upcoming"` | Filter expression (see [Filter Syntax](#filter-syntax-filter_by)). |
| `max_items` | `number` | `10` | Maximum number of birthday nodes displayed (`1–50`). |
| `show_header` | `boolean` | `true` | Shows or hides the collapsible header (icon, title, subtext, and expand/collapse button). |
| `show_add` | `boolean` | `false` | Shows the circular `+` button in the header. |
| `default_expanded` | `boolean` | `true` | Controls whether the timeline is expanded (`true`) or collapsed (`false`) by default. |

---

### Filter Syntax (`filter_by`)

Both cards share the same text-based filter engine in the **Filter by** field:

| Token | Matches |
| :--- | :--- |
| `today` | Birthdays occurring today (`days_until == 0`). |
| `upcoming` | Birthdays within the integration's configured upcoming threshold (`1 .. upcoming_days`). |
| `days[N]` | Birthdays from today up to `N` days ahead (`0 <= days_until <= N`, e.g. `days[2]`, `days[90]`). |
| `gift` | Entries where `gift_needed` is enabled. |
| `vip` | Entries marked as VIP / important. |
| `special` | Entries whose next birthday matches a configured milestone age. |
| `all` | All entries. |
| `none` / empty | Disables positive filtering (shows all entries unless excluded with `!`). |

#### Combining & Negating Filters
* **Comma `,` (OR)**: Matches if *any* clause matches (e.g. `today, days[7]`).
* **Plus `+` (AND)**: Matches if *all* terms inside a clause match (e.g. `days[30] + vip`).
* **Exclamation `!` (NOT)**: Excludes matching entries (e.g. `days[14], !gift` or `!days[2]`). Standalone `!` clauses apply globally across all positive clauses.

#### Examples
* `today, upcoming` — Today's birthdays and everything within the global upcoming threshold.
* `days[2]` — Birthdays today, tomorrow, or the day after tomorrow.
* `days[14], !gift` — Birthdays in the next 14 days that do **not** require a gift.
* `today, days[30] + vip` — Today's birthdays plus VIP birthdays in the next 30 days.
* `all, !vip` — All non-VIP birthdays.

---

## Options Flow (Gear Icon)

<img width="447" height="291" alt="image" src="https://github.com/user-attachments/assets/efb17b7e-db10-4264-9560-5de691afb640" />

Go to **Settings** > **Devices & Services** > **Birthdays** > **Configure** to open the options menu:

1. **General Settings**:
   * **Upcoming birthdays threshold (days)** (`1–365`, default `30`): Controls `sensor.birthdays_upcoming`, automation events, `upcoming` filter token, and upcoming highlight styling.
   * **Light & Dark Theme Colors + Transparency (`0–100%`)**:
     * **Today (Light / Dark)** + Transparency (default `#F44336` / `#EF5350`, `8%`)
     * **Upcoming (Light / Dark)** + Transparency (default `#FFC107` / `#FFD54F`, `8%`)
     * **Non-upcoming (Light / Dark)** + Transparency (default `#757575` / `#9E9E9E`, `5%`)
   * **Special milestone ages**: Comma-separated list of ages (default `1, 10, 11, 18, 20, 22, 25, 30, 33, 40, 44, 50, 55, 60, 65, 66, 70, 75, 77, 80, 85, 88, 90, 95, 99, 100`).
2. **Add Birthday**: Add a new birthday directly through the Home Assistant UI (also available via `+ Add entry` on the integration card).
3. **Import Birthdays from CSV**: Paste CSV text using English (`first_name,last_name,day,month,year,is_important,gift_needed,notes`) or German (`Vorname,Nachname,Tag,Monat,Jahr,Wichtig,Geschenk,Notizen`) headers with **Merge** or **Replace** mode.
4. **Import Birthdays from iCal (`.ics`)**: Paste standard iCalendar text containing `VEVENT` blocks with **Merge** or **Replace** mode.
5. **Export Birthdays**: View and copy all tracked birthdays in CSV format.

---

## Entities (Sensors & Calendar)

The integration exposes three sensors (`has_entity_name: true`) and one calendar entity:

| Entity / Translation Key | Name (EN / DE) | State | Key Attributes |
| :--- | :--- | :--- | :--- |
| `sensor` (`all_birthdays`) | Total Birthdays / Gesamtliste | Total tracked count | `count`, `birthdays`, `json_string` |
| `sensor` (`upcoming_birthdays`) | Upcoming Birthdays / Bevorstehende Geburtstage | Count within `upcoming_days` | `count`, `configured_days`, `next_birthday_name`, `next_birthday_date`, `next_birthday_days`, `birthdays` |
| `sensor` (`todays_birthdays`) | Today's Birthdays / Heutige Geburtstage | Count occurring today | `count`, `has_birthday_today`, `names`, `birthdays` |
| `calendar.birthdays` | Birthdays / Geburtstagskalender | Next upcoming event | All-day recurring yearly events with age, VIP status, gift status, and notes |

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
Updates an existing birthday by `birthday_id` or by `first_name` (+ optional `last_name`). Supports `new_first_name`, `new_last_name`, `day`, `month`, `year`, `is_important`, `gift_needed`, and `notes`.

```yaml
service: birthdays.update_birthday
data:
  first_name: "Max"
  last_name: "Mustermann"
  gift_needed: false
```

### `birthdays.delete_birthday`
Deletes a birthday entry by `birthday_id` or by `first_name` (+ optional `last_name`).

```yaml
service: birthdays.delete_birthday
data:
  first_name: "Max"
  last_name: "Mustermann"
```

### `birthdays.import_birthdays`
Imports birthdays from raw CSV or iCal content (`format`: `csv` or `ical`, `merge_mode`: `merge` or `replace`).

```yaml
service: birthdays.import_birthdays
data:
  format: "csv"
  merge_mode: "merge"
  data: |
    Vorname,Nachname,Tag,Monat,Jahr,Wichtig,Geschenk,Notizen
    Erika,Musterfrau,12,4,1988,false,true,Buchgutschein
```

---

## Automations & Events

The integration fires the following Home Assistant bus events:

| Event Type | Trigger Timing | Payload Data |
| :--- | :--- | :--- |
| `birthdays_birthday_today` | Startup & daily at `00:00:05` for today's birthdays | `birthday`, `name`, `age`, `is_special`, `is_important`, `gift_needed`, `notes` |
| `birthdays_birthday_upcoming` | Startup & daily at `00:00:05` when `0 < days_until <= upcoming_days` | `birthday`, `name`, `days_until`, `next_date`, `age_turning`, `is_special`, `is_important`, `gift_needed` |
| `birthdays_birthday_added` | When an entry is added | `birthday` |
| `birthdays_birthday_updated` | When an entry is edited/updated | `birthday` |
| `birthdays_birthday_deleted` | When an entry is deleted | `birthday_id`, `birthday` |
| `birthdays_updated` | On any birthday or settings change | — |

### Example: Congratulate on Today's Birthdays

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

### Example: Upcoming Gift Reminder (7 Days in Advance)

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

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
