"""Shared scenario builders for the unified-engine tests (kept for the existing imports).

The patients themselves live in backend.app.analytics.synthetic_patients so the developer
console and the tests use exactly the same ones.
"""

from backend.app.analytics.synthetic_patients import (  # noqa: F401
    CORE,
    SCENARIOS,
    TODAY,
    bundle_from_json,
    bundle_to_json,
    history,
    make_bundle,
    random_bundle,
)
