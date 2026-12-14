"""Calendar platform for the Birthdays integration."""

from __future__ import annotations

from datetime import date, datetime, timedelta
import logging

from homeassistant.components.calendar import CalendarEntity, CalendarEvent
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util import dt as dt_util

from .const import DOMAIN, EVENT_BIRTHDAYS_UPDATED

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(
    hass: HomeAssistant,
    config_entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """
    Set up the Calendar platform for Birthdays.

    :param hass: The Home Assistant instance.
    :param config_entry: The configuration entry.
    :param async_add_entities: Callback to register entities.
    """
    async_add_entities([BirthdaysCalendar(hass)])


class BirthdaysCalendar(CalendarEntity):
    """Calendar entity displaying all birthdays as all-day events."""

    _attr_has_entity_name = True
    _attr_translation_key = "calendar"
    _attr_icon = "mdi:cake-variant"

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize the birthday calendar entity."""
        self.hass = hass
        self._attr_unique_id = f"{DOMAIN}_calendar"

    async def async_added_to_hass(self) -> None:
        """Listen for data updates when added to Home Assistant."""
        self.async_on_remove(
            self.hass.bus.async_listen(EVENT_BIRTHDAYS_UPDATED, self._handle_update)
        )

    async def _handle_update(self, event=None) -> None:
        """Callback when birthdays data updates."""
        self.async_write_ha_state()

    @property
    def event(self) -> CalendarEvent | None:
        """Return the next upcoming calendar event."""
        today = dt_util.now().date()
        future_window_end = today + timedelta(days=366)

        events = self._get_events_in_range(today, future_window_end)
        if not events:
            return None

        events.sort(key=lambda e: e.start)
        return events[0]

    async def async_get_events(
        self,
        hass: HomeAssistant,
        start_date: datetime,
        end_date: datetime,
    ) -> list[CalendarEvent]:
        """
        Return calendar events within a datetime range.

        :param hass: The Home Assistant instance.
        :param start_date: Range start datetime.
        :param end_date: Range end datetime.
        :return: List of all-day CalendarEvents.
        """
        start_d = start_date.date()
        end_d = end_date.date()

        events = self._get_events_in_range(start_d, end_d)
        events.sort(key=lambda e: e.start)
        return events

    def _get_events_in_range(self, start_date: date, end_date: date) -> list[CalendarEvent]:
        """
        Compute all recurring birthday occurrences between start_date and end_date.

        :param start_date: Start date.
        :param end_date: End date.
        :return: List of CalendarEvent instances.
        """
        if DOMAIN not in self.hass.data or "birthdays" not in self.hass.data[DOMAIN]:
            return []

        birthdays = self.hass.data[DOMAIN]["birthdays"].values()
        events: list[CalendarEvent] = []
        is_de = (getattr(self.hass.config, "language", "en") or "en").lower().startswith("de")

        start_year = start_date.year
        end_year = end_date.year

        for b in birthdays:
            day = int(b.get("day", 1))
            month = int(b.get("month", 1))
            birth_year = b.get("year")
            first_name = (b.get("first_name") or "").strip()
            last_name = (b.get("last_name") or "").strip()
            name = f"{first_name} {last_name}".strip() or ("Geburtstag" if is_de else "Birthday")

            for y in range(start_year, end_year + 1):
                try:
                    event_date = date(y, month, day)
                except ValueError:
                    # Leap day fallback
                    if month == 2 and day == 29:
                        event_date = date(y, 2, 28)
                    else:
                        continue

                if start_date <= event_date <= end_date:
                    age_str = ""
                    if birth_year and y >= birth_year:
                        age = y - birth_year
                        age_str = f" ({age}. Geburtstag)" if is_de else f" (Age {age})"

                    summary = f"🎂 {name}{age_str}"

                    desc_parts = []
                    if birth_year:
                        label = "Geburtsjahr" if is_de else "Birth year"
                        desc_parts.append(f"{label}: {birth_year}")
                    if b.get("is_important"):
                        desc_parts.append(
                            "Status: Wichtig ❤️" if is_de else "Status: Important ❤️"
                        )
                    if b.get("gift_needed"):
                        desc_parts.append(
                            "Geschenk: Geschenk besorgen 🎁" if is_de else "Gift: Gift needed 🎁"
                        )
                    if b.get("notes"):
                        label = "Notizen" if is_de else "Notes"
                        desc_parts.append(f"{label}: {b['notes']}")

                    event = CalendarEvent(
                        start=event_date,
                        end=event_date + timedelta(days=1),
                        summary=summary,
                        description="\n".join(desc_parts) if desc_parts else None,
                        uid=f"{b['id']}_{y}",
                    )
                    events.append(event)

        return events

