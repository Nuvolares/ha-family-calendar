"""Constants for Family Calendar."""

from __future__ import annotations

DOMAIN = "family_calendar"
NAME = "Family Calendar"
VERSION = "0.25.0"

STORAGE_KEY = DOMAIN
STORAGE_VERSION = 1

# Fired (through the dispatcher) whenever anything in the family data changes.
SIGNAL_UPDATED = f"{DOMAIN}_updated"

# The card is served by the integration itself, so no dashboard resource is needed.
FRONTEND_URL = f"/{DOMAIN}/family-calendar-card.js"
FRONTEND_FILE = "family-calendar-card.js"

PLATFORMS = ["calendar", "sensor"]

# Colors offered to new family members (the card shows the same palette).
MEMBER_COLORS = [
    "#4f8ef7",
    "#f2709c",
    "#34c38f",
    "#f7a23b",
    "#9b6cf2",
    "#f25f5c",
    "#2ec4d6",
    "#c2a83e",
]
