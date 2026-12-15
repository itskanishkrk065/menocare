import asyncio
import json

from sqlalchemy import text
from backend.app.core.database import engine

COLUMNS = [
    "health_priorities",
    "dashboard_section_order",
    "hidden_secondary_sections",
    "dashboard_layout",
    "experience_settings",
]

async def main():
    repaired = 0

    async with engine.begin() as conn:
        for column in COLUMNS:
            rows = await conn.execute(text(
                f'SELECT id, "{column}" FROM public.patient_personalisation_profiles '
                f'WHERE "{column}" IS NOT NULL'
            ))

            for row_id, value in rows:
                if isinstance(value, str):
                    decoded = json.loads(value)

                    if not isinstance(decoded, (dict, list)):
                        raise ValueError(
                            f"Unexpected JSON type in {column}, row {row_id}"
                        )

                    await conn.execute(
                        text(
                            f'UPDATE public.patient_personalisation_profiles '
                            f'SET "{column}" = CAST(:value AS json) '
                            f'WHERE id = :id'
                        ),
                        {
                            "value": json.dumps(decoded),
                            "id": row_id,
                        }
                    )
                    repaired += 1

    print("Repair committed.")
    print("Values converted:", repaired)

    await engine.dispose()

asyncio.run(main())
