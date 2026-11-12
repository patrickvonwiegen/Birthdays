"""Config flow and Options flow for the Birthdays integration."""

from __future__ import annotations

import logging
from typing import Any
import uuid
import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.data_entry_flow import FlowResult
from homeassistant.helpers import selector

from .birthday_helper import (
    export_birthdays_to_csv,
    parse_csv_birthdays,
    parse_ical_birthdays,
)
from .const import (
    CONF_COLOR_TODAY,
    CONF_COLOR_UPCOMING,
    CONF_INCLUDE_SCHNAPSZAHL,
    CONF_SPECIAL_MILESTONES,
    CONF_UPCOMING_DAYS,
    DEFAULT_COLOR_TODAY,
    DEFAULT_COLOR_UPCOMING,
    DEFAULT_INCLUDE_SCHNAPSZAHL,
    DEFAULT_SPECIAL_MILESTONES,
    DEFAULT_UPCOMING_DAYS,
    DOMAIN,
    EVENT_BIRTHDAY_ADDED,
    EVENT_BIRTHDAYS_UPDATED,
)

_LOGGER = logging.getLogger(__name__)


MONTH_OPTIONS = [
    {"value": "1", "label": "1 - Januar"},
    {"value": "2", "label": "2 - Februar"},
    {"value": "3", "label": "3 - März"},
    {"value": "4", "label": "4 - April"},
    {"value": "5", "label": "5 - Mai"},
    {"value": "6", "label": "6 - Juni"},
    {"value": "7", "label": "7 - Juli"},
    {"value": "8", "label": "8 - August"},
    {"value": "9", "label": "9 - September"},
    {"value": "10", "label": "10 - Oktober"},
    {"value": "11", "label": "11 - November"},
    {"value": "12", "label": "12 - Dezember"},
]


def _birthday_form_schema(defaults: dict[str, Any] | None = None) -> vol.Schema:
    """Helper to build schema for adding or editing a birthday."""
    defaults = defaults or {}
    cur_month = str(defaults.get("month", 1))

    schema_dict: dict[Any, Any] = {
        vol.Required("first_name", default=defaults.get("first_name", "")): selector.TextSelector(
            selector.TextSelectorConfig(type=selector.TextSelectorType.TEXT)
        ),
        vol.Optional("last_name", default=defaults.get("last_name", "")): selector.TextSelector(
            selector.TextSelectorConfig(type=selector.TextSelectorType.TEXT)
        ),
        vol.Required("day", default=defaults.get("day", 1)): selector.NumberSelector(
            selector.NumberSelectorConfig(min=1, max=31, mode=selector.NumberSelectorMode.BOX)
        ),
        vol.Required("month", default=cur_month): selector.SelectSelector(
            selector.SelectSelectorConfig(
                options=MONTH_OPTIONS,
                mode=selector.SelectSelectorMode.DROPDOWN,
            )
        ),
    }

    year_val = defaults.get("year")
    if year_val:
        schema_dict[vol.Optional("year", default=int(year_val))] = selector.NumberSelector(
            selector.NumberSelectorConfig(min=1900, max=2100, mode=selector.NumberSelectorMode.BOX)
        )
    else:
        schema_dict[vol.Optional("year")] = selector.NumberSelector(
            selector.NumberSelectorConfig(min=1900, max=2100, mode=selector.NumberSelectorMode.BOX)
        )

    schema_dict[vol.Optional("is_important", default=defaults.get("is_important", False))] = (
        selector.BooleanSelector()
    )
    schema_dict[vol.Optional("gift_needed", default=defaults.get("gift_needed", False))] = (
        selector.BooleanSelector()
    )
    schema_dict[vol.Optional("notes", default=defaults.get("notes", ""))] = selector.TextSelector(
        selector.TextSelectorConfig(multiline=True)
    )

    return vol.Schema(schema_dict)


class BirthdaysConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a config flow for the Birthdays integration."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """
        Handle the setup step or adding entries from the integration page.
        """
        # If integration is already installed, handle "Eintrag hinzufügen" from HA UI
        if self._async_current_entries():
            return await self.async_step_add_entry(user_input)

        if user_input is not None:
            return self.async_create_entry(title="Birthdays", data=user_input)

        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema({}),
            errors={},
        )

    async def async_step_add_entry(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Allow adding a birthday when user clicks '+ Eintrag hinzufügen' in HA integration UI."""
        errors: dict[str, str] = {}

        if user_input is not None:
            first_name = user_input.get("first_name", "").strip()
            if not first_name:
                errors["first_name"] = "required"
            else:
                domain_data = self.hass.data.get(DOMAIN)
                if domain_data:
                    b_id = str(uuid.uuid4())
                    entry = {
                        "id": b_id,
                        "first_name": first_name,
                        "last_name": user_input.get("last_name", "").strip(),
                        "day": int(user_input["day"]),
                        "month": int(user_input["month"]),
                        "year": int(user_input["year"]) if user_input.get("year") else None,
                        "is_important": bool(user_input.get("is_important", False)),
                        "gift_needed": bool(user_input.get("gift_needed", False)),
                        "notes": user_input.get("notes", "").strip(),
                    }
                    domain_data["birthdays"][b_id] = entry
                    await domain_data["store"].async_save(list(domain_data["birthdays"].values()))
                    self.hass.bus.async_fire(EVENT_BIRTHDAY_ADDED, {"birthday": entry})
                    self.hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)

                full_name = f"{first_name} {user_input.get('last_name', '')}".strip()
                return self.async_abort(
                    reason="birthday_added",
                    description_placeholders={"name": full_name},
                )

        return self.async_show_form(
            step_id="add_entry",
            data_schema=_birthday_form_schema(),
            errors=errors,
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: config_entries.ConfigEntry) -> config_entries.OptionsFlow:
        """Create the options flow handler."""
        return BirthdaysOptionsFlowHandler(config_entry)


class BirthdaysOptionsFlowHandler(config_entries.OptionsFlow):
    """Handle options flow for the Birthdays integration."""

    def __init__(self, config_entry: config_entries.ConfigEntry) -> None:
        """Initialize options flow."""
        self._config_entry = config_entry

    @property
    def config_entry(self) -> config_entries.ConfigEntry:
        """Return config entry."""
        return self._config_entry

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Present options menu to the user."""
        return self.async_show_menu(
            step_id="init",
            menu_options=["settings", "add_birthday", "import_csv", "import_ical", "export"],
        )

    async def async_step_settings(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Manage general display and milestone options."""
        options = dict(self.config_entry.options)

        if user_input is not None:
            options.update(user_input)
            if DOMAIN in self.hass.data and "settings" in self.hass.data[DOMAIN]:
                self.hass.data[DOMAIN]["settings"].update(options)
            self.hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)
            return self.async_create_entry(title="", data=options)

        schema = vol.Schema({
            vol.Optional(
                CONF_UPCOMING_DAYS,
                default=options.get(CONF_UPCOMING_DAYS, DEFAULT_UPCOMING_DAYS),
            ): vol.All(vol.Coerce(int), vol.Range(min=1, max=365)),
            vol.Optional(
                CONF_COLOR_TODAY,
                default=options.get(CONF_COLOR_TODAY, DEFAULT_COLOR_TODAY),
            ): str,
            vol.Optional(
                CONF_COLOR_UPCOMING,
                default=options.get(CONF_COLOR_UPCOMING, DEFAULT_COLOR_UPCOMING),
            ): str,
            vol.Optional(
                CONF_SPECIAL_MILESTONES,
                default=options.get(CONF_SPECIAL_MILESTONES, DEFAULT_SPECIAL_MILESTONES),
            ): str,
            vol.Optional(
                CONF_INCLUDE_SCHNAPSZAHL,
                default=options.get(CONF_INCLUDE_SCHNAPSZAHL, DEFAULT_INCLUDE_SCHNAPSZAHL),
            ): bool,
        })

        return self.async_show_form(step_id="settings", data_schema=schema)

    async def async_step_add_birthday(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Add a birthday from the options flow menu."""
        errors: dict[str, str] = {}

        if user_input is not None:
            first_name = user_input.get("first_name", "").strip()
            if not first_name:
                errors["first_name"] = "required"
            else:
                domain_data = self.hass.data.get(DOMAIN)
                if domain_data:
                    b_id = str(uuid.uuid4())
                    entry = {
                        "id": b_id,
                        "first_name": first_name,
                        "last_name": user_input.get("last_name", "").strip(),
                        "day": int(user_input["day"]),
                        "month": int(user_input["month"]),
                        "year": int(user_input["year"]) if user_input.get("year") else None,
                        "is_important": bool(user_input.get("is_important", False)),
                        "gift_needed": bool(user_input.get("gift_needed", False)),
                        "notes": user_input.get("notes", "").strip(),
                    }
                    domain_data["birthdays"][b_id] = entry
                    await domain_data["store"].async_save(list(domain_data["birthdays"].values()))
                    self.hass.bus.async_fire(EVENT_BIRTHDAY_ADDED, {"birthday": entry})
                    self.hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)

                return self.async_create_entry(title="", data=self.config_entry.options)

        return self.async_show_form(
            step_id="add_birthday",
            data_schema=_birthday_form_schema(),
            errors=errors,
        )

    async def async_step_import_csv(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Handle importing birthdays via CSV text."""
        errors: dict[str, str] = {}

        if user_input is not None:
            csv_text = user_input.get("csv_data", "").strip()
            merge_mode = user_input.get("merge_mode", "merge")

            if not csv_text:
                errors["base"] = "empty_data"
            else:
                try:
                    entries = parse_csv_birthdays(csv_text)
                    if not entries:
                        errors["base"] = "no_valid_entries"
                    else:
                        await self._save_imported_birthdays(entries, merge_mode)
                        return self.async_create_entry(
                            title="",
                            data=self.config_entry.options,
                        )
                except Exception as err:
                    _LOGGER.error("Error importing CSV: %s", err)
                    errors["base"] = "import_failed"

        schema = vol.Schema({
            vol.Required("csv_data"): selector.TextSelector(
                selector.TextSelectorConfig(multiline=True)
            ),
            vol.Required("merge_mode", default="merge"): selector.SelectSelector(
                selector.SelectSelectorConfig(
                    options=[
                        {"value": "merge", "label": "Merge (keep existing)"},
                        {"value": "replace", "label": "Replace (overwrite all)"},
                    ],
                    mode=selector.SelectSelectorMode.DROPDOWN,
                )
            ),
        })

        return self.async_show_form(step_id="import_csv", data_schema=schema, errors=errors)

    async def async_step_import_ical(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Handle importing birthdays via iCal (.ics) text."""
        errors: dict[str, str] = {}

        if user_input is not None:
            ical_text = user_input.get("ical_data", "").strip()
            merge_mode = user_input.get("merge_mode", "merge")

            if not ical_text:
                errors["base"] = "empty_data"
            else:
                try:
                    entries = parse_ical_birthdays(ical_text)
                    if not entries:
                        errors["base"] = "no_valid_entries"
                    else:
                        await self._save_imported_birthdays(entries, merge_mode)
                        return self.async_create_entry(
                            title="",
                            data=self.config_entry.options,
                        )
                except Exception as err:
                    _LOGGER.error("Error importing iCal: %s", err)
                    errors["base"] = "import_failed"

        schema = vol.Schema({
            vol.Required("ical_data"): selector.TextSelector(
                selector.TextSelectorConfig(multiline=True)
            ),
            vol.Required("merge_mode", default="merge"): selector.SelectSelector(
                selector.SelectSelectorConfig(
                    options=[
                        {"value": "merge", "label": "Merge (keep existing)"},
                        {"value": "replace", "label": "Replace (overwrite all)"},
                    ],
                    mode=selector.SelectSelectorMode.DROPDOWN,
                )
            ),
        })

        return self.async_show_form(step_id="import_ical", data_schema=schema, errors=errors)

    async def async_step_export(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Display export summary."""
        if user_input is not None:
            return self.async_create_entry(title="", data=self.config_entry.options)

        birthdays = []
        if DOMAIN in self.hass.data and "birthdays" in self.hass.data[DOMAIN]:
            birthdays = list(self.hass.data[DOMAIN]["birthdays"].values())

        csv_content = export_birthdays_to_csv(birthdays)

        schema = vol.Schema({
            vol.Optional("exported_csv", default=csv_content): selector.TextSelector(
                selector.TextSelectorConfig(multiline=True)
            ),
        })

        return self.async_show_form(
            step_id="export",
            data_schema=schema,
            description_placeholders={"total": str(len(birthdays))},
        )

    async def _save_imported_birthdays(self, new_entries: list[dict], merge_mode: str) -> None:
        """Helper to save imported entries into the persistent store."""
        domain_data = self.hass.data.get(DOMAIN)
        if not domain_data:
            return

        store = domain_data["store"]
        birthdays_dict = domain_data["birthdays"]

        if merge_mode == "replace":
            birthdays_dict.clear()

        for entry in new_entries:
            birthdays_dict[entry["id"]] = entry

        await store.async_save(list(birthdays_dict.values()))
        self.hass.bus.async_fire(EVENT_BIRTHDAYS_UPDATED)
