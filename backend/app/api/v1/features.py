"""What the website is allowed to show. Public: it names features, never people.

The website asks this before it renders any panel of the unified engine, so flipping the
engine's master switch (or one panel's) in the developer console changes the website on its
next load. If this endpoint cannot be reached, the website shows none of the panels.
"""

from __future__ import annotations

from fastapi import APIRouter

from backend.app.services import engine_switches

router = APIRouter()


@router.get("/features")
async def features() -> dict:
    return engine_switches.website()
