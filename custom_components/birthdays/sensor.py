"""Sensor platform for the Birthdays integration."""

from __future__ import annotations

import json
import logging
from homeassistant.components.sensor import SensorEntity, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util import dt as dt_util

from .birthday_helper import calculate_birthday_details
from .const import (
    CONF_UPCOMING_DAYS,
    DEFAULT_UPCOMING_DAYS,
    DOMAIN,
    EVENT_BIRTHDAYS_UPDATED,
)

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """
    Set up the sensor platform for Birthdays.

    :param hass: The Home Assistant instance.
    :param entry: The config entry.
    :param async_add_entities: Callback to register entities.
    """
    sensors = [
        BirthdaysAllSensor(hass),
        BirthdaysUpcomingSensor(hass),
        BirthdaysTodaySensor(hass),
    ]
    async_add_entities(sensors)


class BirthdaysBaseSensor(SensorEntity):
    """Base sensor for Birthdays integration."""

    _attr_has_entity_name = True
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, hass: HomeAssistant, unique_id: str, translation_key: str) -> None:
        """Initialize the base sensor."""
        self.hass = hass
        self._attr_unique_id = f"{DOMAIN}_{unique_id}"
        self._attr_translation_key = translation_key

    async def async_added_to_hass(self) -> None:
        """Register update listener when entity is added to Home Assistant."""
        self.async_on_remove(
            self.hass.bus.async_listen(EVENT_BIRTHDAYS_UPDATED, self._handle_update)
        )

    async def _handle_update(self, event=None) -> None:
        """Callback to handle data changes."""
        self.async_write_ha_state()

    def _get_enriched_birthdays(self) -> list[dict]:
        """Helper to get all birthdays with calculated current day details."""
        if DOMAIN not in self.hass.data:
            return []
        domain_data = self.hass.data[DOMAIN]
        birthdays = domain_data.get("birthdays", {})
        settings = domain_data.get("settings", {})
        today = dt_util.now().date()

        enriched = [
            calculate_birthday_details(b, today, settings)
            for b in birthdays.values()
        ]
        enriched.sort(key=lambda x: (x["days_until"], x["name"].lower()))
        return enriched


class BirthdaysAllSensor(BirthdaysBaseSensor):
    """Sensor reporting the total list and count of all tracked birthdays."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize the all birthdays sensor."""
        super().__init__(hass, "all_birthdays", "all_birthdays")
        self._attr_icon = "mdi:cake-variant-outline"

    @property
    def native_value(self) -> int:
        """Return the total number of birthdays tracked."""
        if DOMAIN not in self.hass.data:
            return 0
        return len(self.hass.data[DOMAIN].get("birthdays", {}))

    @property
    def extra_state_attributes(self) -> dict:
        """Return full list of birthdays as attributes."""
        all_birthdays = self._get_enriched_birthdays()
        return {
            "count": len(all_birthdays),
            "birthdays": all_birthdays,
            "json_string": json.dumps(all_birthdays),
        }


class BirthdaysUpcomingSensor(BirthdaysBaseSensor):
    """Sensor reporting the number of upcoming birthdays within configured days."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize the upcoming birthdays sensor."""
        super().__init__(hass, "upcoming_birthdays", "upcoming_birthdays")
        self._attr_icon = "mdi:calendar-clock"

    def _get_upcoming_list(self) -> list[dict]:
        """Filter birthdays that occur within upcoming days."""
        all_b = self._get_enriched_birthdays()
        settings = self.hass.data.get(DOMAIN, {}).get("settings", {})
        limit = settings.get(CONF_UPCOMING_DAYS, DEFAULT_UPCOMING_DAYS)
        return [b for b in all_b if 0 < b["days_until"] <= limit]

    @property
    def native_value(self) -> int:
        """Return the count of upcoming birthdays."""
        return len(self._get_upcoming_list())

    @property
    def extra_state_attributes(self) -> dict:
        """Return upcoming birthdays details as attributes."""
        upcoming = self._get_upcoming_list()
        settings = self.hass.data.get(DOMAIN, {}).get("settings", {})
        limit = settings.get(CONF_UPCOMING_DAYS, DEFAULT_UPCOMING_DAYS)

        next_entry = upcoming[0] if upcoming else None
        return {
            "count": len(upcoming),
            "configured_days": limit,
            "next_birthday_name": next_entry["name"] if next_entry else None,
            "next_birthday_date": next_entry["next_date"] if next_entry else None,
            "next_birthday_days": next_entry["days_until"] if next_entry else None,
            "birthdays": upcoming,
        }


class BirthdaysTodaySensor(BirthdaysBaseSensor):
    """Sensor reporting today's birthdays."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize today's birthdays sensor."""
        super().__init__(hass, "todays_birthdays", "todays_birthdays")
        self._attr_icon = "mdi:party-popper"

    def _get_today_list(self) -> list[dict]:
        """Filter birthdays occurring today."""
        all_b = self._get_enriched_birthdays()
        return [b for b in all_b if b["is_today"]]

    @property
    def native_value(self) -> int:
        """Return the count of birthdays today."""
        return len(self._get_today_list())

    @property
    def extra_state_attributes(self) -> dict:
        """Return details of today's birthdays."""
        today_list = self._get_today_list()
        names = [b["name"] for b in today_list]
        return {
            "count": len(today_list),
            "has_birthday_today": len(today_list) > 0,
            "names": ", ".join(names) if names else "",
            "birthdays": today_list,
        }

