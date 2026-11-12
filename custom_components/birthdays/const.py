"""Constants for the Birthdays integration."""

# Domain of the integration
DOMAIN = "birthdays"

# Configuration & Options keys
CONF_UPCOMING_DAYS = "upcoming_days"
CONF_COLOR_TODAY = "color_today"
CONF_COLOR_UPCOMING = "color_upcoming"
CONF_SPECIAL_MILESTONES = "special_milestones"
CONF_INCLUDE_SCHNAPSZAHL = "include_schnapszahl"

# Default configuration values
DEFAULT_UPCOMING_DAYS = 30
DEFAULT_COLOR_TODAY = "#F44336"       # Red
DEFAULT_COLOR_UPCOMING = "#FFC107"    # Yellow/Amber
DEFAULT_SPECIAL_MILESTONES = "1, 10, 18, 20, 25, 30, 40, 50, 60, 65, 70, 75, 80, 85, 90, 95, 100"
DEFAULT_INCLUDE_SCHNAPSZAHL = True

# Storage constants
STORAGE_KEY = f"{DOMAIN}.storage"
STORAGE_VERSION = 1

# Event names
EVENT_BIRTHDAYS_UPDATED = "birthdays_updated"
EVENT_BIRTHDAY_TODAY = "birthdays_birthday_today"
EVENT_BIRTHDAY_UPCOMING = "birthdays_birthday_upcoming"
EVENT_BIRTHDAY_ADDED = "birthdays_birthday_added"
EVENT_BIRTHDAY_UPDATED_ENTRY = "birthdays_birthday_updated"
EVENT_BIRTHDAY_DELETED = "birthdays_birthday_deleted"

# WebSocket Command Types
WS_TYPE_GET_DATA = "birthdays/get_data"
WS_TYPE_ADD_BIRTHDAY = "birthdays/add_birthday"
WS_TYPE_EDIT_BIRTHDAY = "birthdays/edit_birthday"
WS_TYPE_DELETE_BIRTHDAY = "birthdays/delete_birthday"
WS_TYPE_IMPORT_BIRTHDAYS = "birthdays/import_birthdays"
WS_TYPE_EXPORT_BIRTHDAYS = "birthdays/export_birthdays"
WS_TYPE_UPDATE_SETTINGS = "birthdays/update_settings"

# Service Names
SERVICE_ADD_BIRTHDAY = "add_birthday"
SERVICE_UPDATE_BIRTHDAY = "update_birthday"
SERVICE_DELETE_BIRTHDAY = "delete_birthday"
SERVICE_IMPORT_BIRTHDAYS = "import_birthdays"

