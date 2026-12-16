# AI Assistant Guidelines for Birthdays

This document provides context and guidelines for the Birthdays Home Assistant integration to guide any AI assistant in making code changes.

## Project Overview

Birthdays is a custom integration for Home Assistant that manages birthdays, countdowns, milestones, and gift reminders. It includes a backend component (Python) and a frontend Lovelace card (JavaScript).

### Key Files & Directories

*   `custom_components/birthdays/`: The main directory for the backend integration.
    *   `__init__.py`: Core setup, daily midnight scheduler, services, websocket APIs, and storage coordinator.
    *   `sensor.py`: Platform setup for sensors (Total Birthdays, Upcoming Birthdays, Today's Birthdays).
    *   `calendar.py`: Platform setup for all-day calendar events for every birthday.
    *   `config_flow.py`: Initial config flow and OptionsFlow (gear icon) with general settings, CSV and iCal imports.
    *   `const.py`: Constants like domain, event names, service names, and websocket types.
    *   `services.yaml`: Service definitions for adding, updating, deleting, and importing birthdays.
    *   `translations/`: Contains JSON files for internationalization of config flow, options, services, and entities (`en.json`, `de.json`).
    *   `www/`: Lovelace cards and modals written in vanilla JavaScript Web Components.
*   `README.md`: The main documentation for the project.
*   `CHANGELOG.md`: Tracks all changes made to the project following semantic versioning.

## Frontend Architecture

The frontend (`www/` directory) is built using vanilla JavaScript Web Components (Custom Elements) rendering into Shadow DOM:
1. **Cards**: (`birthdays-card.js`) act as controllers. They manage data fetching, state, search filtering, and Home Assistant communication.
2. **Modals**: (`modals/birthday-modal.js`, `modals/export-modal.js`) are decoupled presentational UI views. They handle form inputs and dispatch custom events to the parent card.
3. **Localization**: Handled via `www/utils/i18n.js` and translations in `www/translations/`.

## Rules for Code Changes

1.  **English Comments**:
    * All new or modified functions and classes in Python and JavaScript code must have clear and concise comments in English explaining their purpose, parameters, and return values.
2.  **Focused Changes**: Only modify the parts of the code that are directly related to the requested task.
3.  **Update Documentation**:
    *   **`README.md`**: Update feature descriptions, sensors, services, and card usage.
    *   **`CHANGELOG.md`**: Follow semantic versioning with categories (`🚀 New Features`, `🐛 Bug Fixes`, `⚠️ Breaking Changes`).
4.  **No Special Characters**: Keep textual content clean without control characters.
5.  **Versioning Logic**: Follow `Major.Minor.Bugfix` semantic versioning.
6.  **Code Quality**: Keep code modular, clean, readable, and properly decoupled.

