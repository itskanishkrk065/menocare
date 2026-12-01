import pytest
from httpx import ASGITransport, AsyncClient
from backend.app.core.database import Base, engine
from backend.app.main import app


@pytest.mark.asyncio
async def test_page_layouts_crud_permissions_and_isolation():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Register Patient A, Patient B, and Doctor
        p1_email = "page_p1@menocare.com"
        p2_email = "page_p2@menocare.com"
        d1_email = "page_d1@menocare.com"
        pw = "SecurePass123!"

        await client.post("/api/v1/auth/register", json={"email": p1_email, "password": pw, "full_name": "Page P1", "role": "patient"})
        await client.post("/api/v1/auth/register", json={"email": p2_email, "password": pw, "full_name": "Page P2", "role": "patient"})
        await client.post("/api/v1/auth/register", json={"email": d1_email, "password": pw, "full_name": "Dr Page", "role": "doctor"})

        t_p1 = (await client.post("/api/v1/auth/login", json={"email": p1_email, "password": pw})).json()["access_token"]
        t_p2 = (await client.post("/api/v1/auth/login", json={"email": p2_email, "password": pw})).json()["access_token"]
        t_d1 = (await client.post("/api/v1/auth/login", json={"email": d1_email, "password": pw})).json()["access_token"]

        h_p1 = {"Authorization": f"Bearer {t_p1}"}
        h_p2 = {"Authorization": f"Bearer {t_p2}"}
        h_d1 = {"Authorization": f"Bearer {t_d1}"}

        # 1. Default GET returns is_default=True
        g1 = await client.get("/api/v1/page-layouts/symptoms_factors", headers=h_p1)
        assert g1.status_code == 200
        assert g1.json()["is_default"] is True

        # 2. Save custom patient page layout (reordered, resized, hidden optional)
        payload = {
            "version": 1,
            "page_id": "symptoms_factors",
            "items": [
                {"instance_id": "sf_header", "component_id": "sf_header", "visible": True, "order": 0, "width_units": 12},
                {"instance_id": "sf_daily_life_factors", "component_id": "sf_daily_life_factors", "visible": True, "order": 1, "width_units": 8, "height_units": 16, "size_preset": "custom"},
                {"instance_id": "sf_trends_chart", "component_id": "sf_trends_chart", "visible": False, "order": 2, "width_units": 12},
            ],
        }
        p_res = await client.put("/api/v1/page-layouts/symptoms_factors", headers=h_p1, json=payload)
        assert p_res.status_code == 200
        assert p_res.json()["is_default"] is False
        assert len(p_res.json()["items"]) == 3

        # 3. Isolation: Patient B still sees default
        g2 = await client.get("/api/v1/page-layouts/symptoms_factors", headers=h_p2)
        assert g2.status_code == 200
        assert g2.json()["is_default"] is True

        # 4. Role isolation: Patient cannot access doctor page; Doctor cannot access patient page
        assert (await client.get("/api/v1/page-layouts/doctor_overview", headers=h_p1)).status_code == 403
        assert (await client.get("/api/v1/page-layouts/symptoms_factors", headers=h_d1)).status_code == 403

        # 5. Required component cannot be hidden or removed
        bad_hide = {
            "version": 1,
            "page_id": "symptoms_factors",
            "items": [{"instance_id": "sf_header", "component_id": "sf_header", "visible": False, "order": 0, "width_units": 12}],
        }
        assert (await client.put("/api/v1/page-layouts/symptoms_factors", headers=h_p1, json=bad_hide)).status_code == 422

        bad_remove = {
            "version": 1,
            "page_id": "symptoms_factors",
            "items": [{"instance_id": "sf_trends_chart", "component_id": "sf_trends_chart", "visible": True, "order": 0, "width_units": 12}],
        }
        assert (await client.put("/api/v1/page-layouts/symptoms_factors", headers=h_p1, json=bad_remove)).status_code == 422

        # 6. Disallowed component rejected
        bad_comp = {
            "version": 1,
            "page_id": "symptoms_factors",
            "items": [
                {"instance_id": "sf_header", "component_id": "sf_header", "visible": True, "order": 0, "width_units": 12},
                {"instance_id": "doc_priority_triage", "component_id": "doc_priority_triage", "visible": True, "order": 1, "width_units": 12},
            ],
        }
        assert (await client.put("/api/v1/page-layouts/symptoms_factors", headers=h_p1, json=bad_comp)).status_code == 422

        # 7. Doctor can save and reset doctor_overview
        doc_payload = {
            "version": 1,
            "page_id": "doctor_overview",
            "items": [
                {"instance_id": "doc_priority_triage", "component_id": "doc_priority_triage", "visible": True, "order": 0, "width_units": 12},
                {"instance_id": "doc_kpi_metrics", "component_id": "doc_kpi_metrics", "visible": True, "order": 1, "width_units": 8},
            ],
        }
        d_save = await client.put("/api/v1/page-layouts/doctor_overview", headers=h_d1, json=doc_payload)
        assert d_save.status_code == 200
        d_reset = await client.post("/api/v1/page-layouts/doctor_overview/reset", headers=h_d1)
        assert d_reset.status_code == 200
        assert d_reset.json()["is_default"] is True

        # 8. Reset patient page
        r_p1 = await client.post("/api/v1/page-layouts/symptoms_factors/reset", headers=h_p1)
        assert r_p1.status_code == 200
        assert r_p1.json()["is_default"] is True
