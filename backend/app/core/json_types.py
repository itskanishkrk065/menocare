"""Safe SQLAlchemy JSON TypeDecorator preventing double-encoding across SQLite and PostgreSQL."""

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
import json
from typing import Any, Optional, Type
from sqlalchemy.types import TypeDecorator, JSON


def normalize_json_value(value: Any) -> Any:
    """Recursively normalizes Python values into JSON-serializable primitives.

    Handles dicts, lists/tuples, dates, datetimes, Enums, Decimals, and primitives
    without double-encoding strings.
    """
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Enum):
        return normalize_json_value(value.value)
    if isinstance(value, Decimal):
        return float(value) if value.is_finite() else str(value)
    if isinstance(value, dict):
        return {str(k): normalize_json_value(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [normalize_json_value(item) for item in value]
    return str(value)


def decode_json_if_serialized(value: Any, expected_type: Optional[Type[Any]] = None) -> Any:
    """Safely decodes a JSON string into a dict/list only when it represents serialized JSON.

    - Preserves None as None.
    - Preserves dicts/lists as-is.
    - Never double-decodes or corrupts plain strings unless they parse to expected_type (or dict/list).
    """
    if value is None:
        return None
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return value
        # Only attempt JSON decoding when string looks like a serialized JSON container or quoted JSON string
        if stripped[0] in ("{", "[", '"'):
            try:
                decoded = json.loads(stripped)
                # Handle one extra level of accidental double-encoding (e.g. '"{\"a\": 1}"')
                if isinstance(decoded, str) and decoded.strip()[:1] in ("{", "["):
                    try:
                        inner = json.loads(decoded)
                        if expected_type is None or isinstance(inner, expected_type):
                            return inner
                    except (ValueError, TypeError):
                        pass
                if expected_type is None:
                    if isinstance(decoded, (dict, list)):
                        return decoded
                elif isinstance(decoded, expected_type):
                    return decoded
            except (ValueError, TypeError):
                return value
    return value


class SafeJSON(TypeDecorator):
    """Cross-dialect JSON column that prevents double-encoding on write and heals stringified JSON on read."""

    impl = JSON
    cache_ok = True

    def __init__(self, expected_type: Optional[Type[Any]] = None, *args: Any, **kwargs: Any):
        super().__init__(*args, **kwargs)
        self.expected_type = expected_type

    def process_bind_param(self, value: Any, dialect: Any) -> Any:
        if value is None:
            return None
        if isinstance(value, str):
            decoded = decode_json_if_serialized(value, self.expected_type)
            if isinstance(decoded, (dict, list)):
                return normalize_json_value(decoded)
            return value
        return normalize_json_value(value)

    def process_result_value(self, value: Any, dialect: Any) -> Any:
        return decode_json_if_serialized(value, self.expected_type)
