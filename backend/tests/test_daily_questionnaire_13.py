"""Automated test suite for the 13-question Daily Check-In (7 fixed + 6 rotating + adaptive)."""

from datetime import date, timedelta
from unittest.mock import patch
import pytest
from httpx import AsyncClient, ASGITransport

from backend.app.main import app
from backend.app.services.adaptive_questionnaire import (
    AdaptiveQuestionnaireScheduler,
    CORE_QUESTIONS,
    ROTATING_QUESTION_BANK,
)


def _complete_answers_for_questions(questions: list[dict], trigger_adaptive: bool = False) -> dict:
    answers = {}
    for q in questions:
        if q["input_type"] == "categorical_bleeding":
            answers[q["code"]] = {"bleeding_status": "none", "intensity": 0}
        elif q["input_type"] == "likert_0_4":
            val = 3 if (trigger_adaptive and q["code"] == "CORE_VM_HF") else 1
            answers[q["code"]] = {"intensity": val, "frequency_count": 1 if val > 0 else 0}
    return answers


def test_canonical_dictionary_and_small_pool_error():
    core_codes = {q["code"] for q in CORE_QUESTIONS}
    rot_codes = {q["code"] for q in ROTATING_QUESTION_BANK}
    assert len(core_codes) == 7
    assert "CORE_BL_STAT" in core_codes
    assert len(rot_codes) >= 6
    # Fixed questions never enter rotation pool
    assert core_codes.isdisjoint(rot_codes)

    # Pool < 6 raises configuration error
    with patch(
        "backend.app.services.adaptive_questionnaire.ROTATING_QUESTION_BANK",
        ROTATING_QUESTION_BANK[:5],
    ):
        with pytest.raises(ValueError):
            AdaptiveQuestionnaireScheduler.calculate_cycle_length()


def test_non_divisible_rotation_pool_handled_fairly():
    from types import SimpleNamespace

    # 14 rotating items -> 3 days of 6 covers all 14 without duplicates on any day
    pool_14 = ROTATING_QUESTION_BANK[:14]
    with patch("backend.app.services.adaptive_questionnaire.ROTATING_QUESTION_BANK", pool_14):
        tracker = SimpleNamespace(
            assigned_pool_history=[],
            completed_pool_history=[],
            unanswered_recovery_pool=[],
        )
        day1 = AdaptiveQuestionnaireScheduler.select_rotating_questions_for_assessment(tracker)
        assert len(day1) == 6 and len(set(day1)) == 6
        tracker.assigned_pool_history.extend(day1)
        tracker.completed_pool_history.extend(day1)

        day2 = AdaptiveQuestionnaireScheduler.select_rotating_questions_for_assessment(tracker)
        assert len(day2) == 6 and len(set(day2)) == 6
        assert set(day1).isdisjoint(set(day2))
        tracker.assigned_pool_history.extend(day2)
        tracker.completed_pool_history.extend(day2)

        day3 = AdaptiveQuestionnaireScheduler.select_rotating_questions_for_assessment(tracker)
        assert len(day3) == 6 and len(set(day3)) == 6
        # Remaining 2 unseen items must be included on day 3
        unseen = {q["code"] for q in pool_14} - set(day1) - set(day2)
        assert unseen.issubset(set(day3))


@pytest.mark.asyncio
async def test_13_question_api_lifecycle_isolation_and_analytics():
    import uuid
    run_id = uuid.uuid4().hex[:8]
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Register 2 isolated patients
        tokens = {}
        for idx in (1, 2):
            email = f"q13_{run_id}_{idx}@menocare.com"
            pw = "SecurePass123#"
            await client.post(
                "/api/v1/auth/register",
                json={
                    "email": email,
                    "password": pw,
                    "full_name": f"Q13 Patient {idx}",
                    "role": "patient",
                    "birth_year": 1977,
                    "straw_stage": "early_transition",
                },
            )
            r = await client.post("/api/v1/auth/login", json={"email": email, "password": pw})
            assert r.status_code == 200
            tokens[idx] = r.json()["access_token"]

        h1 = {"Authorization": f"Bearer {tokens[1]}"}
        h2 = {"Authorization": f"Bearer {tokens[2]}"}

        d1 = "2026-11-20"
        d2 = "2026-11-22"  # skipped 2026-11-21 (missed day)

        # 1. Fetch day 1 session -> 7 core + 6 rotating = 13 unique questions
        s1 = await client.get(f"/api/v1/adaptive/session/daily?target_date={d1}", headers=h1)
        assert s1.status_code == 200
        data1 = s1.json()
        assert data1["core_count"] == 7
        assert data1["rotating_count"] == 6
        q1_codes = [q["code"] for q in data1["questions"]]
        assert len(q1_codes) == 13 and len(set(q1_codes)) == 13

        rot_bank_codes = {q["code"] for q in ROTATING_QUESTION_BANK}
        core_bank_codes = {q["code"] for q in CORE_QUESTIONS}
        assigned_core = {q["code"] for q in data1["questions"] if q["category"] == "core"}
        assigned_rot = {q["code"] for q in data1["questions"] if q["category"] == "rotating"}
        assert assigned_core == core_bank_codes
        assert len(assigned_rot) == 6 and assigned_rot.issubset(rot_bank_codes)

        # 2. Reopening preserves exact 13 questions
        s1_reopen = await client.get(f"/api/v1/adaptive/session/daily?target_date={d1}", headers=h1)
        assert s1_reopen.status_code == 200
        assert [q["code"] for q in s1_reopen.json()["questions"]] == q1_codes

        # 3. Incomplete draft saves & resumes, and cannot complete with missing base questions
        partial = {"CORE_VM_HF": {"intensity": 3, "frequency_count": 2}}
        draft_res = await client.post(
            f"/api/v1/adaptive/session/{data1['session_id']}/draft",
            json={"answers": partial},
            headers=h1,
        )
        assert draft_res.status_code == 200
        # Adaptive follow-up triggered additively (still 7 core + 6 rotating!)
        draft_qs = draft_res.json()["questions"]
        assert len([q for q in draft_qs if q["category"] == "core"]) == 7
        assert len([q for q in draft_qs if q["category"] == "rotating"]) == 6
        assert len([q for q in draft_qs if q["category"] == "adaptive"]) >= 1

        bad_complete = await client.post(
            f"/api/v1/adaptive/session/{data1['session_id']}/complete",
            json={"final_answers": partial, "time_to_complete_seconds": 30},
            headers=h1,
        )
        assert bad_complete.status_code == 422

        # Rotation coverage must still be 0 before valid completion
        rot_stat_before = await client.get("/api/v1/adaptive/rotation/status", headers=h1)
        assert rot_stat_before.json()["completed_count"] == 0

        # 4. Complete day 1 with all 13 answers -> coverage advances by 6
        full_ans = _complete_answers_for_questions(data1["questions"], trigger_adaptive=True)
        comp_res = await client.post(
            f"/api/v1/adaptive/session/{data1['session_id']}/complete",
            json={"final_answers": full_ans, "time_to_complete_seconds": 65},
            headers=h1,
        )
        assert comp_res.status_code == 200
        assert comp_res.json()["core_answered"] == 7
        assert comp_res.json()["rotating_answered"] == 6

        rot_stat_after = await client.get("/api/v1/adaptive/rotation/status", headers=h1)
        assert rot_stat_after.json()["completed_count"] == 6

        # 5. Day 2 (after missed day 2026-11-21) assigns next 6 unseen rotating questions
        s2 = await client.get(f"/api/v1/adaptive/session/daily?target_date={d2}", headers=h1)
        assert s2.status_code == 200
        rot2 = {q["code"] for q in s2.json()["questions"] if q["category"] == "rotating"}
        assert len(rot2) == 6
        assert rot2.isdisjoint(assigned_rot)

        # 6. Historical assignment for day 1 remains unchanged
        s1_hist = await client.get(f"/api/v1/adaptive/session/daily?target_date={d1}", headers=h1)
        assert {q["code"] for q in s1_hist.json()["questions"] if q["category"] == "rotating"} == assigned_rot
        assert s1_hist.json()["is_completed"] is True

        # 7. Patient 2 is completely isolated
        p2_rot = await client.get("/api/v1/adaptive/rotation/status", headers=h2)
        assert p2_rot.json()["completed_count"] == 0

        # 8. Analytics compatibility & 30-day buffer:
        # Day 1 alone -> canonical score is gated (None, building_baseline), while window_avg_burden = 8.0 (CORE_BL_STAT excluded!)
        ov = await client.get(
            f"/api/v1/analytics/patient-overview?days=30&client_date={d1}",
            headers=h1,
        )
        assert ov.status_code == 200
        ov_body = ov.json()
        assert ov_body["overall_summary"]["avg_daily_burden"] is None
        assert ov_body["canonical_symptom_score"]["status"] == "building_baseline"
        assert ov_body["history_window_summary"]["window_avg_burden"] == 8.0
