"""Initialization of the Birthdays integration."""

from __future__ import annotations

from datetime import date
import logging
import os
import time
import uuid
import voluptuous as vol

from homeassistant.components import websocket_api
try:
    from homeassistant.components.http import StaticPathConfig
except ImportError:
    StaticPathConfig = None
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .birthday_helper import (
    calculate_birthday_details,
    export_birthdays_to_csv,
    export_birthdays_to_ical,
    parse_csv_birthdays,
    parse_ical_birthdays,
    rgb_to_hex,
)
from .const import (
    COLOR_SETTING_SPECS,
    CONF_COLOR_NORMAL,
    CONF_COLOR_NORMAL_DARK,
    CONF_COLOR_NORMAL_LIGHT,
    CONF_COLOR_TODAY,
    CONF_COLOR_TODAY_DARK,
    CONF_COLOR_TODAY_LIGHT,
    CONF_COLOR_UPCOMING,
    CONF_COLOR_UPCOMING_DARK,
    CONF_COLOR_UPCOMING_LIGHT,
    CONF_SPECIAL_MILESTONES,
    CONF_TRANSPARENCY_NORMAL_DARK,
    CONF_TRANSPARENCY_NORMAL_LIGHT,
    CONF_TRANSPARENCY_TODAY_DARK,
    CONF_TRANSPARENCY_TODAY_LIGHT,
    CONF_TRANSPARENCY_UPCOMING_DARK,
    CONF_TRANSPARENCY_UPCOMING_LIGHT,
    CONF_UPCOMING_DAYS,
    DEFAULT_SPECIAL_MILESTONES,
    DEFAULT_TRANSPARENCY,
    DEFAULT_UPCOMING_DAYS,
    TRANSPARENCY_SETTING_DEFAULTS,
    TRANSPARENCY_SETTING_KEYS,
    DOMAIN,
    EVENT_BIRTHDAY_ADDED,
    EVENT_BIRTHDAY_DELETED,
    EVENT_BIRTHDAY_TODAY,
    EVENT_BIRTHDAY_UPCOMING,
    EVENT_BIRTHDAY_UPDATED_ENTRY,
    EVENT_BIRTHDAYS_UPDATED,
    SERVICE_ADD_BIRTHDAY,
    SERVICE_DELETE_BIRTHDAY,
    SERVICE_IMPORT_BIRTHDAYS,
    SERVICE_UPDATE_BIRTHDAY,
    STORAGE_KEY,
    STORAGE_VERSION,
    WS_TYPE_ADD_BIRTHDAY,
    WS_TYPE_DELETE_BIRTHDAY,
    WS_TYPE_EDIT_BIRTHDAY,
    WS_TYPE_EXPORT_BIRTHDAYS,
    WS_TYPE_GET_DATA,
    WS_TYPE_IMPORT_BIRTHDAYS,
    WS_TYPE_UPDATE_SETTINGS,
)

_LOGGER = logging.getLogger(__name__)

PLATFORMS = ["sensor", "calendar"]


def _resolve_color_settings(source: dict) -> dict[str, str]:
    """Resolve and normalize all theme color settings with legacy fallback."""
    resolved: dict[str, str] = {}
    for key, (default_hex, fallback_key) in COLOR_SETTING_SPECS.items():
        raw_val = source.get(key)
        if raw_val is None and fallback_key:
            raw_val = source.get(fallback_key)
        resolved[key] = rgb_to_hex(raw_val, default_hex)
    return resolved


def _clamp_transparency(value: object, fallback: int = DEFAULT_TRANSPARENCY) -> int:
    """Normalize a background transparency percentage into [0, 100]."""
    if value is None:
        return fallback
    try:
        return max(0, min(100, int(round(float(value)))))
    except (ValueError, TypeError):
        return fallback


def _resolve_transparency_settings(source: dict) -> dict[str, int]:
    """Resolve all theme transparency slider settings with default fallback."""
    return {
        key: _clamp_transparency(
            source.get(key),
            TRANSPARENCY_SETTING_DEFAULTS.get(key, DEFAULT_TRANSPARENCY),
        )
        for key in TRANSPARENCY_SETTING_KEYS
    }


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """
    Set up the Birthdays integration from a config entry.

    :param hass: The Home Assistant instance.
    :param entry: The configuration entry to setup.
    :return: True if setup was successful.
    """
    hass.data.setdefault(DOMAIN, {})

    # Initialize persistent storage
    store = Store(hass, STORAGE_VERSION, STORAGE_KEY)
    stored_data = await store.async_load() or []

    birthdays: dict[str, dict] = {}
    for item in stored_data:
        if isinstance(item, dict):
            raw_id = item.get("id")
            item_id = str(raw_id).strip() if raw_id not in (None, "") else str(uuid.uuid4())
            item["id"] = item_id
            birthdays[item_id] = item

    # Initialize settings from entry options
    settings = {
        CONF_UPCOMING_DAYS: entry.options.get(CONF_UPCOMING_DAYS, DEFAULT_UPCOMING_DAYS),
        **_resolve_color_settings(entry.options),
        **_resolve_transparency_settings(entry.options),
        CONF_SPECIAL_MILESTONES: entry.options.get(
            CONF_SPECIAL_MILESTONES, DEFAULT_SPECIAL_MILESTONES
        ),
    }

    hass.data[DOMAIN] = {
        "store": store,
        "birthdays": birthdays,
        "settings": settings,
        "entry": entry,
    }

    # Register static path for frontend card resources
    frontend_path = hass.config.path(f"custom_components/{DOMAIN}/www")
    if StaticPathConfig and hasattr(hass.http, "async_register_static_paths"):
        await hass.http.async_register_static_paths([
            StaticPathConfig("/birthdays_frontend", frontend_path, False)
        ])
    elif hasattr(hass.http, "register_static_path"):
        hass.http.register_static_path("/birthdays_frontend", frontend_path, False)

    cache_buster = f"{entry.version}_{int(time.time())}"

    # Register custom card in Lovelace resources
    async def register_lovelace_resources(event=None):
        """Register frontend card in Lovelace resources."""
        lovelace = hass.data.get("lovelace")
        if not lovelace:
            return

        resources = getattr(lovelace, "resources", None) or lovelace.get("resources")
        if not resources:
            return

        if not resources.loaded:
            await resources.async_load()

        base_path = "/birthdays_frontend"
        needed_cards = [
            f"{base_path}/birthdays-card.js",
            f"{base_path}/birthdays-timeline-card.js",
        ]

        current_resources = {
            (item.get("url") if isinstance(item, dict) else getattr(item, "url", None)): (
                item.get("id") if isinstance(item, dict) else getattr(item, "id", None)
            )
            for item in resources.async_items()
        }

        for card_base_url in needed_cards:
            versioned_url = f"{card_base_url}?v={cache_buster}"
            for url, res_id in list(current_resources.items()):
                if url and url.startswith(card_base_url):
                    await resources.async_delete_item(res_id)
            await resources.async_create_item({"res_type": "module", "url": versioned_url})

    if hass.is_running:
        hass.async_create_task(register_lovelace_resources())
    else:
        hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, register_lovelace_resources)

    # Register extra JS URL for global dialog styling
    try:
        from homeassistant.components.frontend import add_extra_js_url
        add_extra_js_url(hass, f"/birthdays_frontend/dialog-styler.js?v={cache_buster}")
    except Exception as err:
        _LOGGER.debug("Could not register extra js url: %s", err)

    # Register WebSocket commands
    _register_websocket_commands(hass)

    # Register Services
    _register_services(hass)

    # Setup daily midnight checker for events and calendar update
    async def _daily_midnight_check(now):
        """Run daily birthday evaluations at midnight."""
        _evaluate_daily_events(hass)
        hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)

    entry.async_on_unload(
        async_track_time_change(hass, _daily_midnight_check, hour=0, minute=0, second=5)
    )

    # Evaluate events once on startup
    @callback
    def _on_start(_event):
        _evaluate_daily_events(hass)

    if hass.is_running:
        _evaluate_daily_events(hass)
    else:
        hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, _on_start)

    # Register platforms (sensor, calendar)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    # Option update listener
    entry.async_on_unload(entry.add_update_listener(update_listener))

    return True


async def update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Called when options are changed via the UI gear icon."""
    if DOMAIN in hass.data and "settings" in hass.data[DOMAIN]:
        opts = dict(entry.options)
        for key, (default_hex, _) in COLOR_SETTING_SPECS.items():
            if key in opts:
                opts[key] = rgb_to_hex(opts[key], default_hex)
        opts.update(_resolve_color_settings(opts))
        opts.update(_resolve_transparency_settings(opts))
        hass.data[DOMAIN]["settings"].update(opts)
    hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)


def _evaluate_daily_events(hass: HomeAssistant) -> None:
    """
    Evaluate birthdays for today and upcoming events, firing appropriate events.

    :param hass: The Home Assistant instance.
    """
    if DOMAIN not in hass.data:
        return

    domain_data = hass.data[DOMAIN]
    birthdays = domain_data.get("birthdays", {})
    settings = domain_data.get("settings", {})
    today = dt_util.now().date()
    upcoming_limit = settings.get(CONF_UPCOMING_DAYS, DEFAULT_UPCOMING_DAYS)

    today_birthdays = []

    for b in birthdays.values():
        details = calculate_birthday_details(b, today, settings)

        if details["is_today"]:
            today_birthdays.append(details)
            hass.bus.async_fire(EVENT_BIRTHDAY_TODAY, {
                "birthday": details,
                "name": details["name"],
                "age": details["age_turning"],
                "is_special": details["is_special"],
                "is_important": details["is_important"],
                "gift_needed": details["gift_needed"],
                "notes": details["notes"],
            })
        elif 0 < details["days_until"] <= upcoming_limit:
            # Fire upcoming event
            hass.bus.async_fire(EVENT_BIRTHDAY_UPCOMING, {
                "birthday": details,
                "name": details["name"],
                "days_until": details["days_until"],
                "next_date": details["next_date"],
                "age_turning": details["age_turning"],
                "is_special": details["is_special"],
                "is_important": details["is_important"],
                "gift_needed": details["gift_needed"],
            })


# =========================================================================
# WebSocket Handlers
# =========================================================================

def _register_websocket_commands(hass: HomeAssistant) -> None:
    """Register all websocket API endpoints."""

    @websocket_api.websocket_command({vol.Required("type"): WS_TYPE_GET_DATA})
    @websocket_api.async_response
    async def ws_get_data(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ):
        """Handle request to get all birthday data and settings."""
        domain_data = hass.data[DOMAIN]
        raw_birthdays = domain_data["birthdays"]
        settings = domain_data["settings"]
        today = dt_util.now().date()

        enriched = [
            calculate_birthday_details(b, today, settings)
            for b in raw_birthdays.values()
        ]
        # Sort enriched birthdays by days_until
        enriched.sort(key=lambda x: (x["days_until"], x["name"].lower()))

        connection.send_result(msg["id"], {
            "birthdays": enriched,
            "raw_birthdays": list(raw_birthdays.values()),
            "settings": settings,
        })

    @websocket_api.websocket_command({
        vol.Required("type"): WS_TYPE_ADD_BIRTHDAY,
        vol.Required("first_name"): cv.string,
        vol.Optional("last_name", default=""): vol.Any(None, cv.string),
        vol.Required("day"): vol.All(vol.Coerce(int), vol.Range(min=1, max=31)),
        vol.Required("month"): vol.All(vol.Coerce(int), vol.Range(min=1, max=12)),
        vol.Optional("year"): vol.Any(None, "", vol.All(vol.Coerce(int), vol.Range(min=1800, max=2100))),
        vol.Optional("is_important", default=False): cv.boolean,
        vol.Optional("gift_needed", default=False): cv.boolean,
        vol.Optional("notes", default=""): vol.Any(None, cv.string),
    })
    @websocket_api.async_response
    async def ws_add_birthday(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ):
        """Handle adding a new birthday via websocket."""
        domain_data = hass.data[DOMAIN]
        birthday_id = str(uuid.uuid4())
        year_val = msg.get("year")
        entry = {
            "id": birthday_id,
            "first_name": (msg["first_name"] or "").strip(),
            "last_name": (msg.get("last_name") or "").strip(),
            "day": msg["day"],
            "month": msg["month"],
            "year": int(year_val) if year_val not in (None, "") else None,
            "is_important": msg.get("is_important", False),
            "gift_needed": msg.get("gift_needed", False),
            "notes": (msg.get("notes") or "").strip(),
        }

        domain_data["birthdays"][birthday_id] = entry
        await domain_data["store"].async_save(list(domain_data["birthdays"].values()))

        hass.bus.async_fire(EVENT_BIRTHDAY_ADDED, {"birthday": entry})
        hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)
        connection.send_result(msg["id"], {"success": True, "birthday": entry})

    @websocket_api.websocket_command({
        vol.Required("type"): WS_TYPE_EDIT_BIRTHDAY,
        vol.Required("birthday_id"): cv.string,
        vol.Optional("first_name"): cv.string,
        vol.Optional("last_name"): vol.Any(None, cv.string),
        vol.Optional("day"): vol.All(vol.Coerce(int), vol.Range(min=1, max=31)),
        vol.Optional("month"): vol.All(vol.Coerce(int), vol.Range(min=1, max=12)),
        vol.Optional("year"): vol.Any(None, "", vol.All(vol.Coerce(int), vol.Range(min=1800, max=2100))),
        vol.Optional("is_important"): cv.boolean,
        vol.Optional("gift_needed"): cv.boolean,
        vol.Optional("notes"): vol.Any(None, cv.string),
    })
    @websocket_api.async_response
    async def ws_edit_birthday(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ):
        """Handle editing an existing birthday."""
        domain_data = hass.data[DOMAIN]
        birthday_id = msg["birthday_id"]
        if birthday_id not in domain_data["birthdays"]:
            connection.send_error(msg["id"], "not_found", "Birthday entry not found")
            return

        entry = domain_data["birthdays"][birthday_id]
        if "first_name" in msg:
            entry["first_name"] = (msg["first_name"] or "").strip()
        if "last_name" in msg:
            entry["last_name"] = (msg["last_name"] or "").strip()
        if "day" in msg:
            entry["day"] = msg["day"]
        if "month" in msg:
            entry["month"] = msg["month"]
        if "year" in msg:
            year_val = msg["year"]
            entry["year"] = int(year_val) if year_val not in (None, "") else None
        if "is_important" in msg:
            entry["is_important"] = msg["is_important"]
        if "gift_needed" in msg:
            entry["gift_needed"] = msg["gift_needed"]
        if "notes" in msg:
            entry["notes"] = (msg["notes"] or "").strip()

        await domain_data["store"].async_save(list(domain_data["birthdays"].values()))
        hass.bus.async_fire(EVENT_BIRTHDAY_UPDATED_ENTRY, {"birthday": entry})
        hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)
        connection.send_result(msg["id"], {"success": True, "birthday": entry})

    @websocket_api.websocket_command({
        vol.Required("type"): WS_TYPE_DELETE_BIRTHDAY,
        vol.Required("birthday_id"): cv.string,
    })
    @websocket_api.async_response
    async def ws_delete_birthday(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ):
        """Handle deleting a birthday entry."""
        domain_data = hass.data[DOMAIN]
        birthday_id = msg["birthday_id"]
        if birthday_id in domain_data["birthdays"]:
            removed = domain_data["birthdays"].pop(birthday_id)
            await domain_data["store"].async_save(list(domain_data["birthdays"].values()))
            hass.bus.async_fire(EVENT_BIRTHDAY_DELETED, {"birthday_id": birthday_id, "birthday": removed})
            hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)
            connection.send_result(msg["id"], {"success": True})
        else:
            connection.send_error(msg["id"], "not_found", "Birthday entry not found")

    @websocket_api.websocket_command({
        vol.Required("type"): WS_TYPE_IMPORT_BIRTHDAYS,
        vol.Required("data"): cv.string,
        vol.Optional("format", default="csv"): vol.In(["csv", "ical"]),
        vol.Optional("merge_mode", default="merge"): vol.In(["merge", "replace"]),
    })
    @websocket_api.async_response
    async def ws_import_birthdays(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ):
        """Handle importing birthdays via websocket."""
        domain_data = hass.data[DOMAIN]
        fmt = msg.get("format", "csv")
        content = msg["data"]
        merge_mode = msg.get("merge_mode", "merge")

        parsed = parse_csv_birthdays(content) if fmt == "csv" else parse_ical_birthdays(content)

        if merge_mode == "replace":
            domain_data["birthdays"].clear()

        for b in parsed:
            domain_data["birthdays"][b["id"]] = b

        await domain_data["store"].async_save(list(domain_data["birthdays"].values()))
        hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)
        connection.send_result(msg["id"], {"success": True, "imported_count": len(parsed)})

    @websocket_api.websocket_command({
        vol.Required("type"): WS_TYPE_EXPORT_BIRTHDAYS,
        vol.Optional("format", default="csv"): vol.In(["csv", "ical"]),
    })
    @websocket_api.async_response
    async def ws_export_birthdays(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ):
        """Handle exporting birthdays to CSV or iCal."""
        domain_data = hass.data[DOMAIN]
        birthdays_list = list(domain_data["birthdays"].values())
        fmt = msg.get("format", "csv")

        content = (
            export_birthdays_to_csv(birthdays_list)
            if fmt == "csv"
            else export_birthdays_to_ical(birthdays_list)
        )
        connection.send_result(msg["id"], {"success": True, "format": fmt, "data": content})

    @websocket_api.websocket_command({
        vol.Required("type"): WS_TYPE_UPDATE_SETTINGS,
        vol.Optional(CONF_UPCOMING_DAYS): vol.All(vol.Coerce(int), vol.Range(min=1, max=365)),
        vol.Optional(CONF_COLOR_TODAY): vol.Any(cv.string, list),
        vol.Optional(CONF_COLOR_TODAY_LIGHT): vol.Any(cv.string, list),
        vol.Optional(CONF_COLOR_TODAY_DARK): vol.Any(cv.string, list),
        vol.Optional(CONF_COLOR_UPCOMING): vol.Any(cv.string, list),
        vol.Optional(CONF_COLOR_UPCOMING_LIGHT): vol.Any(cv.string, list),
        vol.Optional(CONF_COLOR_UPCOMING_DARK): vol.Any(cv.string, list),
        vol.Optional(CONF_COLOR_NORMAL): vol.Any(cv.string, list),
        vol.Optional(CONF_COLOR_NORMAL_LIGHT): vol.Any(cv.string, list),
        vol.Optional(CONF_COLOR_NORMAL_DARK): vol.Any(cv.string, list),
        vol.Optional(CONF_TRANSPARENCY_TODAY_LIGHT): vol.All(vol.Coerce(int), vol.Range(min=0, max=100)),
        vol.Optional(CONF_TRANSPARENCY_TODAY_DARK): vol.All(vol.Coerce(int), vol.Range(min=0, max=100)),
        vol.Optional(CONF_TRANSPARENCY_UPCOMING_LIGHT): vol.All(vol.Coerce(int), vol.Range(min=0, max=100)),
        vol.Optional(CONF_TRANSPARENCY_UPCOMING_DARK): vol.All(vol.Coerce(int), vol.Range(min=0, max=100)),
        vol.Optional(CONF_TRANSPARENCY_NORMAL_LIGHT): vol.All(vol.Coerce(int), vol.Range(min=0, max=100)),
        vol.Optional(CONF_TRANSPARENCY_NORMAL_DARK): vol.All(vol.Coerce(int), vol.Range(min=0, max=100)),
        vol.Optional(CONF_SPECIAL_MILESTONES): cv.string,
    })
    @websocket_api.async_response
    async def ws_update_settings(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ):
        """Handle updating settings from frontend."""
        domain_data = hass.data[DOMAIN]
        entry = domain_data["entry"]
        new_options = dict(entry.options)

        for key in (CONF_UPCOMING_DAYS, CONF_SPECIAL_MILESTONES):
            if key in msg:
                new_options[key] = msg[key]
                domain_data["settings"][key] = msg[key]

        for key, (default_hex, _) in COLOR_SETTING_SPECS.items():
            if key in msg:
                val = rgb_to_hex(msg[key], default_hex)
                new_options[key] = val
                domain_data["settings"][key] = val

        for key in TRANSPARENCY_SETTING_KEYS:
            if key in msg:
                val = _clamp_transparency(
                    msg[key],
                    TRANSPARENCY_SETTING_DEFAULTS.get(key, DEFAULT_TRANSPARENCY),
                )
                new_options[key] = val
                domain_data["settings"][key] = val

        hass.config_entries.async_update_entry(entry, options=new_options)
        hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)
        connection.send_result(msg["id"], {"success": True, "settings": domain_data["settings"]})

    websocket_api.async_register_command(hass, ws_get_data)
    websocket_api.async_register_command(hass, ws_add_birthday)
    websocket_api.async_register_command(hass, ws_edit_birthday)
    websocket_api.async_register_command(hass, ws_delete_birthday)
    websocket_api.async_register_command(hass, ws_import_birthdays)
    websocket_api.async_register_command(hass, ws_export_birthdays)
    websocket_api.async_register_command(hass, ws_update_settings)


# =========================================================================
# Services Registration
# =========================================================================

def _register_services(hass: HomeAssistant) -> None:
    """Register Home Assistant service handlers."""

    async def handle_add_birthday(call: ServiceCall):
        """Service to add a new birthday."""
        domain_data = hass.data[DOMAIN]
        birthday_id = str(uuid.uuid4())
        entry = {
            "id": birthday_id,
            "first_name": call.data["first_name"].strip(),
            "last_name": call.data.get("last_name", "").strip(),
            "day": call.data["day"],
            "month": call.data["month"],
            "year": call.data.get("year"),
            "is_important": call.data.get("is_important", False),
            "gift_needed": call.data.get("gift_needed", False),
            "notes": call.data.get("notes", "").strip(),
        }
        domain_data["birthdays"][birthday_id] = entry
        await domain_data["store"].async_save(list(domain_data["birthdays"].values()))
        hass.bus.async_fire(EVENT_BIRTHDAY_ADDED, {"birthday": entry})
        hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)

    async def handle_update_birthday(call: ServiceCall):
        """Service to update an existing birthday."""
        domain_data = hass.data[DOMAIN]
        target_id = call.data.get("birthday_id")
        first_name = call.data.get("first_name")
        last_name = call.data.get("last_name")

        # Find entry by id or match name
        entry = None
        if target_id and target_id in domain_data["birthdays"]:
            entry = domain_data["birthdays"][target_id]
        elif first_name:
            for b in domain_data["birthdays"].values():
                if b["first_name"].lower() == first_name.strip().lower():
                    if last_name is None or b["last_name"].lower() == last_name.strip().lower():
                        entry = b
                        break

        if not entry:
            _LOGGER.warning("Birthday not found for update: %s", call.data)
            return

        if "day" in call.data:
            entry["day"] = call.data["day"]
        if "month" in call.data:
            entry["month"] = call.data["month"]
        if "year" in call.data:
            entry["year"] = call.data["year"]
        if "is_important" in call.data:
            entry["is_important"] = call.data["is_important"]
        if "gift_needed" in call.data:
            entry["gift_needed"] = call.data["gift_needed"]
        if "notes" in call.data:
            entry["notes"] = call.data["notes"]
        if "new_first_name" in call.data:
            entry["first_name"] = call.data["new_first_name"].strip()
        if "new_last_name" in call.data:
            entry["last_name"] = call.data["new_last_name"].strip()

        await domain_data["store"].async_save(list(domain_data["birthdays"].values()))
        hass.bus.async_fire(EVENT_BIRTHDAY_UPDATED_ENTRY, {"birthday": entry})
        hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)

    async def handle_delete_birthday(call: ServiceCall):
        """Service to delete a birthday entry."""
        domain_data = hass.data[DOMAIN]
        target_id = call.data.get("birthday_id")
        first_name = call.data.get("first_name")
        last_name = call.data.get("last_name")

        entry_id_to_delete = None
        if target_id and target_id in domain_data["birthdays"]:
            entry_id_to_delete = target_id
        elif first_name:
            for b_id, b in domain_data["birthdays"].items():
                if b["first_name"].lower() == first_name.strip().lower():
                    if last_name is None or b["last_name"].lower() == last_name.strip().lower():
                        entry_id_to_delete = b_id
                        break

        if entry_id_to_delete:
            removed = domain_data["birthdays"].pop(entry_id_to_delete)
            await domain_data["store"].async_save(list(domain_data["birthdays"].values()))
            hass.bus.async_fire(EVENT_BIRTHDAY_DELETED, {"birthday_id": entry_id_to_delete, "birthday": removed})
            hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)
        else:
            _LOGGER.warning("Birthday not found for deletion: %s", call.data)

    async def handle_import_birthdays(call: ServiceCall):
        """Service to import birthdays from CSV or iCal content."""
        domain_data = hass.data[DOMAIN]
        content = call.data["data"]
        fmt = call.data.get("format", "csv").lower()
        merge_mode = call.data.get("merge_mode", "merge").lower()

        parsed = parse_csv_birthdays(content) if fmt == "csv" else parse_ical_birthdays(content)

        if merge_mode == "replace":
            domain_data["birthdays"].clear()

        for b in parsed:
            domain_data["birthdays"][b["id"]] = b

        await domain_data["store"].async_save(list(domain_data["birthdays"].values()))
        hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)

    hass.services.async_register(DOMAIN, SERVICE_ADD_BIRTHDAY, handle_add_birthday)
    hass.services.async_register(DOMAIN, SERVICE_UPDATE_BIRTHDAY, handle_update_birthday)
    hass.services.async_register(DOMAIN, SERVICE_DELETE_BIRTHDAY, handle_delete_birthday)
    hass.services.async_register(DOMAIN, SERVICE_IMPORT_BIRTHDAYS, handle_import_birthdays)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """
    Unload a config entry.

    :param hass: The Home Assistant instance.
    :param entry: The configuration entry to unload.
    :return: True if unload was successful.
    """
    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unload_ok:
        hass.data.pop(DOMAIN, None)
    return unload_ok

