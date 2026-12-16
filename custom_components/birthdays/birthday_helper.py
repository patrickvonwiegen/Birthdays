"""Helper utilities for birthday calculations, CSV/iCal parsing and export."""

import csv
import io
import re
import uuid
from datetime import date, datetime, timedelta

from .const import DEFAULT_SPECIAL_MILESTONES


def hex_to_rgb(value: object, fallback: list[int] | None = None) -> list[int]:
    """Convert a #RRGGBB hex string or RGB sequence to a 3-element [R, G, B] list."""
    safe_fallback = list(fallback) if fallback is not None else [244, 67, 54]
    if isinstance(value, (list, tuple)) and len(value) == 3:
        try:
            return [max(0, min(255, int(c))) for c in value]
        except (ValueError, TypeError):
            return safe_fallback
    if isinstance(value, str):
        cleaned = value.strip()
        if cleaned.startswith("#") and len(cleaned) == 7:
            try:
                return [
                    int(cleaned[1:3], 16),
                    int(cleaned[3:5], 16),
                    int(cleaned[5:7], 16),
                ]
            except ValueError:
                return safe_fallback
    return safe_fallback


def rgb_to_hex(value: object, fallback: str) -> str:
    """Convert an [R, G, B] list/tuple or #RRGGBB string to a normalized #RRGGBB hex string."""
    if isinstance(value, (list, tuple)) and len(value) == 3:
        try:
            r, g, b = (max(0, min(255, int(c))) for c in value)
            return f"#{r:02X}{g:02X}{b:02X}"
        except (ValueError, TypeError):
            return fallback
    if isinstance(value, str) and value.strip().startswith("#"):
        return value.strip()
    return fallback


def calculate_birthday_details(birthday: dict, today: date, settings: dict) -> dict:
    """
    Calculate enriched details for a single birthday entry.

    :param birthday: The raw birthday record containing first_name, day, month, year, etc.
    :param today: The reference date (usually dt_util.now().date()).
    :param settings: Integration configuration options.
    :return: An enriched birthday dictionary with days_until, age, and milestone status.
    """
    first_name = (birthday.get("first_name") or "").strip()
    last_name = (birthday.get("last_name") or "").strip()
    full_name = f"{first_name} {last_name}".strip() or "Unknown"

    day = int(birthday.get("day", 1))
    month = int(birthday.get("month", 1))
    year = birthday.get("year")
    if year is not None:
        try:
            year = int(year)
        except (ValueError, TypeError):
            year = None

    # Calculate next birthday date
    target_year = today.year
    try:
        next_date = date(target_year, month, day)
    except ValueError:
        # Handle leap day (Feb 29) on non-leap years by using Feb 28
        if month == 2 and day == 29:
            next_date = date(target_year, 2, 28)
        else:
            next_date = date(target_year, month, 1)

    if next_date < today:
        target_year += 1
        try:
            next_date = date(target_year, month, day)
        except ValueError:
            if month == 2 and day == 29:
                next_date = date(target_year, 2, 28)
            else:
                next_date = date(target_year, month, 1)

    days_until = (next_date - today).days
    is_today = (days_until == 0)

    # Calculate ages
    current_age = None
    age_turning = None
    if year and year > 0:
        age_turning = next_date.year - year
        has_passed_this_year = (today.month, today.day) >= (month, day)
        current_age = today.year - year if has_passed_this_year else today.year - year - 1
        if current_age < 0:
            current_age = 0

    # Parse special milestones from settings input
    milestones_str = settings.get("special_milestones", DEFAULT_SPECIAL_MILESTONES) or ""
    milestones = set()
    for item in str(milestones_str).split(","):
        item_str = item.strip()
        if item_str.isdigit():
            milestones.add(int(item_str))

    is_special = age_turning is not None and age_turning in milestones

    return {
        "id": birthday.get("id") or str(uuid.uuid4()),
        "first_name": first_name,
        "last_name": last_name,
        "name": full_name,
        "day": day,
        "month": month,
        "year": year,
        "is_important": bool(birthday.get("is_important", False)),
        "gift_needed": bool(birthday.get("gift_needed", False)),
        "notes": birthday.get("notes", "") or "",
        "next_date": next_date.isoformat(),
        "days_until": days_until,
        "is_today": is_today,
        "age_turning": age_turning,
        "current_age": current_age,
        "is_special": is_special,
    }


def parse_date_string(date_str: str) -> tuple[int, int, int | None]:
    """
    Parse a date string into day, month, and optional year.

    :param date_str: String formatted e.g. as 'DD.MM.YYYY', 'YYYY-MM-DD', 'DD.MM.', etc.
    :return: A tuple of (day, month, year or None).
    """
    date_str = date_str.strip()

    # Match YYYY-MM-DD or YYYY/MM/DD
    m_iso = re.match(r"^(\d{4})[-/](\d{1,2})[-/](\d{1,2})", date_str)
    if m_iso:
        return int(m_iso.group(3)), int(m_iso.group(2)), int(m_iso.group(1))

    # Match DD.MM.YYYY
    m_de_full = re.match(r"^(\d{1,2})\.(\d{1,2})\.(\d{4})", date_str)
    if m_de_full:
        return int(m_de_full.group(1)), int(m_de_full.group(2)), int(m_de_full.group(3))

    # Match DD.MM. or DD.MM
    m_de_short = re.match(r"^(\d{1,2})\.(\d{1,2})\.?", date_str)
    if m_de_short:
        return int(m_de_short.group(1)), int(m_de_short.group(2)), None

    # Match MM/DD/YYYY
    m_us = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})", date_str)
    if m_us:
        return int(m_us.group(2)), int(m_us.group(1)), int(m_us.group(3))

    raise ValueError(f"Unrecognized date format: '{date_str}'")


def _parse_bool(val: any) -> bool:
    """Helper to parse a boolean string or value."""
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return bool(val)
    if isinstance(val, str):
        v = val.strip().lower()
        return v in ("true", "1", "yes", "ja", "y", "wahr", "wichtig", "on")
    return False


def parse_csv_birthdays(csv_text: str) -> list[dict]:
    """
    Parse CSV text content into a list of birthday dictionaries.

    :param csv_text: The raw CSV content.
    :return: A list of parsed birthday dictionaries.
    """
    if not csv_text or not csv_text.strip():
        return []

    lines = csv_text.strip().splitlines()
    first_line = lines[0] if lines else ""
    delimiter = ";" if ";" in first_line and first_line.count(";") >= first_line.count(",") else ","

    reader = csv.DictReader(lines, delimiter=delimiter)
    results = []

    for row in reader:
        # Normalize column keys
        clean_row = {k.strip().lower(): v.strip() for k, v in row.items() if k is not None}

        first_name = (
            clean_row.get("first_name")
            or clean_row.get("vorname")
            or clean_row.get("firstname")
            or clean_row.get("name")
            or ""
        )
        last_name = (
            clean_row.get("last_name")
            or clean_row.get("nachname")
            or clean_row.get("lastname")
            or clean_row.get("surname")
            or ""
        )

        day = None
        month = None
        year = None

        # Check for separated day/month/year columns or embedded date strings
        for d_key in ("day", "tag", "d", "date", "datum", "birthday", "geburtstag", "geburt"):
            val = clean_row.get(d_key, "")
            if not val:
                continue
            if val.isdigit():
                day = int(val)
                break
            # Try parsing as combined date string e.g. "24.12.1985"
            try:
                p_day, p_month, p_year = parse_date_string(val)
                day = p_day
                month = p_month
                if p_year and year is None:
                    year = p_year
                break
            except ValueError:
                pass

        if month is None:
            for m_key in ("month", "monat", "m"):
                if m_key in clean_row and clean_row[m_key].isdigit():
                    month = int(clean_row[m_key])
                    break

        if year is None:
            for y_key in ("year", "jahr", "y", "birth_year"):
                if y_key in clean_row and clean_row[y_key].isdigit():
                    year = int(clean_row[y_key])
                    break

        if not first_name and not last_name:
            continue
        if day is None or month is None or day < 1 or day > 31 or month < 1 or month > 12:
            continue

        is_important = _parse_bool(
            clean_row.get("is_important")
            or clean_row.get("wichtig")
            or clean_row.get("important")
            or False
        )
        gift_needed = _parse_bool(
            clean_row.get("gift_needed")
            or clean_row.get("geschenk")
            or clean_row.get("geschenk_notwendig")
            or clean_row.get("gift")
            or False
        )
        notes = (
            clean_row.get("notes")
            or clean_row.get("notizen")
            or clean_row.get("anmerkungen")
            or clean_row.get("description")
            or ""
        )

        results.append({
            "id": str(uuid.uuid4()),
            "first_name": first_name,
            "last_name": last_name,
            "day": day,
            "month": month,
            "year": year,
            "is_important": is_important,
            "gift_needed": gift_needed,
            "notes": notes,
        })

    return results


def parse_ical_birthdays(ical_text: str) -> list[dict]:
    """
    Parse an iCalendar (.ics) string into birthday dictionaries.

    :param ical_text: The raw .ics text content.
    :return: A list of parsed birthday dictionaries.
    """
    if not ical_text or not ical_text.strip():
        return []

    results = []
    events = re.split(r"BEGIN:VEVENT", ical_text, flags=re.IGNORECASE)

    for event_block in events[1:]:
        summary_m = re.search(r"SUMMARY[;:]([^\r\n]+)", event_block, flags=re.IGNORECASE)
        dtstart_m = re.search(r"DTSTART[^:]*:([0-9T]+)", event_block, flags=re.IGNORECASE)
        desc_m = re.search(r"DESCRIPTION[;:]([^\r\n]+)", event_block, flags=re.IGNORECASE)

        if not summary_m or not dtstart_m:
            continue

        raw_summary = summary_m.group(1).strip()
        raw_dtstart = dtstart_m.group(1).strip()
        notes = desc_m.group(1).strip() if desc_m else ""

        # Clean up summary to isolate person name
        # e.g., "Geburtstag von Max Mustermann" -> "Max Mustermann"
        clean_name = raw_summary
        clean_name = re.sub(
            r"^(Geburtstag\s+von\s+|Geburtstag\s+|Birthday\s+of\s+)",
            "",
            clean_name,
            flags=re.IGNORECASE,
        )
        clean_name = re.sub(
            r"('s\s+Geburtstag|'s\s+Birthday|\s+Geburtstag|\s+Birthday)$",
            "",
            clean_name,
            flags=re.IGNORECASE,
        )
        clean_name = clean_name.strip()

        parts = clean_name.split()
        if len(parts) >= 2:
            first_name = parts[0]
            last_name = " ".join(parts[1:])
        elif len(parts) == 1:
            first_name = parts[0]
            last_name = ""
        else:
            continue

        # Parse DTSTART: format YYYYMMDD or YYYYMMDDTHHMMSS
        year = None
        day = None
        month = None

        if len(raw_dtstart) >= 8 and raw_dtstart[:8].isdigit():
            raw_year = int(raw_dtstart[:4])
            month = int(raw_dtstart[4:6])
            day = int(raw_dtstart[6:8])

            # If year is in the distant past (e.g. <= current year - 1), it's probably the birth year!
            # If it's a generic year for recurring event without birth year, we check RRULE or leave as None
            # Standard practice: if year < 2025, treat as birth year
            current_year = date.today().year
            if 1900 <= raw_year <= current_year:
                year = raw_year

        if not day or not month or day < 1 or day > 31 or month < 1 or month > 12:
            continue

        results.append({
            "id": str(uuid.uuid4()),
            "first_name": first_name,
            "last_name": last_name,
            "day": day,
            "month": month,
            "year": year,
            "is_important": False,
            "gift_needed": False,
            "notes": notes,
        })

    return results


def export_birthdays_to_csv(birthdays: list[dict]) -> str:
    """
    Export birthday entries to CSV format.

    :param birthdays: List of birthday records.
    :return: CSV string.
    """
    output = io.StringIO()
    writer = csv.writer(output, delimiter=",")
    writer.writerow([
        "first_name",
        "last_name",
        "day",
        "month",
        "year",
        "is_important",
        "gift_needed",
        "notes",
    ])
    for b in birthdays:
        writer.writerow([
            b.get("first_name", ""),
            b.get("last_name", ""),
            b.get("day", ""),
            b.get("month", ""),
            b.get("year", "") if b.get("year") is not None else "",
            "true" if b.get("is_important") else "false",
            "true" if b.get("gift_needed") else "false",
            b.get("notes", ""),
        ])
    return output.getvalue()


def export_birthdays_to_ical(birthdays: list[dict]) -> str:
    """
    Export birthday entries to iCalendar (.ics) format with yearly recurrence.

    :param birthdays: List of birthday records.
    :return: iCal formatted string.
    """
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Home Assistant//Birthdays Integration//EN",
        "CALSCALE:GREGORIAN",
    ]

    for b in birthdays:
        first = b.get("first_name", "")
        last = b.get("last_name", "")
        full_name = f"{first} {last}".strip() or "Birthday"
        day = int(b.get("day", 1))
        month = int(b.get("month", 1))
        year = b.get("year") or 2000

        # Start date
        dt_start_str = f"{year:04d}{month:02d}{day:02d}"
        uid = f"{b.get('id', uuid.uuid4())}@homeassistant.birthdays"

        lines.extend([
            "BEGIN:VEVENT",
            f"UID:{uid}",
            f"SUMMARY:Geburtstag {full_name}",
            f"DTSTART;VALUE=DATE:{dt_start_str}",
            "RRULE:FREQ=YEARLY",
            f"DESCRIPTION:Geburtstag von {full_name}. Notizen: {b.get('notes', '')}",
            "END:VEVENT",
        ])

    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"
