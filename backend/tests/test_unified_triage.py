"""Triage wiring: stored snapshots, the three modes, and written reconciliations.

The rule under test throughout: in ``off`` and ``shadow`` the queue is exactly what it was;
in ``on`` it differs from the legacy evaluation in only two ways, both listed in
``apply_unified_evidence``.
"""

from __future__ import annotations

import copy
from datetime import date
from uuid import uuid4

import pytest
from sqlalchemy import select

from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.core.config import settings
from backend.app.core.database import Base, async_session_maker, engine
from backend.app.models import AnomalyAlert, ClinicalStateSnapshot, DoctorProfile, PatientDoctorAccess, PatientProfile, User
from backend.app.services.clinical_state_service import (
    load_triage_evidence,
    open_alerts_statement,
    refresh_snapshot,
    refresh_snapshot_isolated,
    triage_mode,
)
from backend.app.services.prioritisation_service import PatientPrioritisationService
from unified_cases import history, make_bundle


def _legacy(score=50.0, tier="clinical_attention", reasons=None, red=False):
    return {
        "score": score,
        "tier": tier,
        "reasons": reasons if reasons is not None else [],
        "has_emergency_or_red_flag_alert": red,
        "latest_red_flag_at": None,
    }


def _warnings(*codes):
    return [(f"alert-{code}", code) for code in codes]


def _warning_reasons(codes):
    return [
        {"category": "clinical_warning", "reason_text": f"Unreviewed clinical warning alert: {code}",
         "source_record_type": "anomaly_alert", "source_record_id": f"alert-{code}"}
        for code in codes
    ]


# ============================================================================================
# The pure rule
# ============================================================================================

def test_unified_view_equals_legacy_when_nothing_applies():
    legacy = _legacy(reasons=_warning_reasons(["GSM_ATROPHIC_VAGINITIS"]))
    before = copy.deepcopy(legacy)
    view = PatientPrioritisationService.apply_unified_evidence(
        legacy, {"ruled_out_codes": [], "tier_a_present": False}, warning_alerts=[], unhandled_tier_a=set()
    )
    assert view == {**legacy, "changes": []}
    assert legacy == before, "the legacy evaluation is never mutated"


def test_a_lab_ruled_out_alert_stops_counting():
    warnings = _warnings("THYROID_HYPO", "GSM_ATROPHIC_VAGINITIS")
    legacy = _legacy(score=50.0, reasons=_warning_reasons(["THYROID_HYPO", "GSM_ATROPHIC_VAGINITIS"]))
    view = PatientPrioritisationService.apply_unified_evidence(
        legacy, {"ruled_out_codes": ["THYROID_HYPO"]}, warning_alerts=warnings, unhandled_tier_a=set()
    )
    assert view["score"] == 25.0 and view["tier"] == "administrative_followup"
    assert [r["source_record_id"] for r in view["reasons"]] == ["alert-GSM_ATROPHIC_VAGINITIS"]
    assert view["changes"] == ["No longer counted (ruled out by a fresh lab): THYROID_HYPO"]


def test_warning_cap_is_respected_when_a_ruled_out_alert_is_removed():
    warnings = _warnings("THYROID_HYPO", "GSM_ATROPHIC_VAGINITIS", "UTERINE_FIBROIDS")
    legacy = _legacy(score=50.0, reasons=_warning_reasons(["THYROID_HYPO", "GSM_ATROPHIC_VAGINITIS", "UTERINE_FIBROIDS"]))
    view = PatientPrioritisationService.apply_unified_evidence(
        legacy, {"ruled_out_codes": ["THYROID_HYPO"]}, warning_alerts=warnings, unhandled_tier_a=set()
    )
    assert view["score"] == 50.0, "two remaining warnings still hit the 50-point cap"
    assert len(view["reasons"]) == 2


def test_an_uncovered_live_red_flag_raises_to_urgent_and_never_lowers():
    legacy = _legacy(score=10.0, tier="routine")
    view = PatientPrioritisationService.apply_unified_evidence(
        legacy, {"ruled_out_codes": [], "tier_a_present": True}, warning_alerts=[], unhandled_tier_a={"RED_CHEST"}
    )
    assert view["tier"] == "urgent_clinical" and view["score"] == 100.0
    assert view["has_emergency_or_red_flag_alert"] is True and view["latest_red_flag_at"] is not None
    assert [r["category"] for r in view["reasons"]] == ["tier_a_live"]
    assert view["changes"] == ["Raised to urgent by the live safety check: RED_CHEST"]

    already = _legacy(score=100.0, tier="urgent_clinical", red=True)
    kept = PatientPrioritisationService.apply_unified_evidence(
        already, {"ruled_out_codes": [], "tier_a_present": True}, warning_alerts=[], unhandled_tier_a={"RED_CHEST"}
    )
    assert kept["score"] == 100.0 and kept["tier"] == "urgent_clinical"


def test_mode_is_validated_and_never_falls_back_to_on(monkeypatch):
    assert triage_mode() in ("off", "shadow", "on")
    for bad in ("", "yes", "enabled", "oncall"):
        monkeypatch.setattr(settings, "UNIFIED_TRIAGE_MODE", bad)
        assert triage_mode() == "shadow"
    monkeypatch.setattr(settings, "UNIFIED_TRIAGE_MODE", "On")
    assert triage_mode() == "on"


# ============================================================================================
# Against the database
# ============================================================================================

def _alert(patient_id, code, *, trigger_type="disease_pattern", severity="warning", acknowledged=False):
    return AnomalyAlert(
        patient_id=patient_id, trigger_type=trigger_type, condition_code=code, condition_name=code,
        confidence_score=70.0 if severity == "warning" else 95.0, severity_level=severity,
        description="Seed alert.", recommended_action="Review.", is_acknowledged_by_doctor=acknowledged,
    )


async def _panel():
    """One doctor, three linked patients."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    tag = uuid4().hex[:8]
    async with async_session_maker() as session:
        doc_user = User(email=f"doc_{tag}@menocare.com", hashed_password="x", role="doctor", full_name="Dr Unified")
        session.add(doc_user)
        await session.flush()
        doctor = DoctorProfile(user_id=doc_user.id, specialty="Gynecology")
        session.add(doctor)
        await session.flush()
        patient_ids = []
        for index in range(3):
            user = User(email=f"pat_{tag}_{index}@menocare.com", hashed_password="x", role="patient", full_name=f"Patient {index}")
            session.add(user)
            await session.flush()
            patient = PatientProfile(user_id=user.id, birth_year=1978, straw_stage="late_transition")
            session.add(patient)
            await session.flush()
            session.add(PatientDoctorAccess(patient_id=patient.id, doctor_id=doctor.id, status="active"))
            patient_ids.append(patient.id)
        session.add(_alert(patient_ids[0], "THYROID_HYPO"))
        session.add(_alert(patient_ids[0], "GSM_ATROPHIC_VAGINITIS"))
        await session.commit()
        return doctor.id, patient_ids


async def _queue(doctor_id):
    async with async_session_maker() as session:
        tasks = await PatientPrioritisationService.refresh_doctor_triage_queue(session, doctor_id)
        return {t.patient_id: t for t in tasks}


@pytest.fixture
def shadow(monkeypatch):
    monkeypatch.setattr(settings, "UNIFIED_TRIAGE_MODE", "shadow")


@pytest.mark.asyncio
async def test_off_and_shadow_leave_the_queue_exactly_as_it_was(monkeypatch):
    doctor_id, patients = await _panel()
    monkeypatch.setattr(settings, "UNIFIED_TRIAGE_MODE", "off")
    off = await _queue(doctor_id)
    # two warnings (50 points, the cap) plus "no check-in recorded yet" (10 points)
    assert off[patients[0]].priority_tier == "clinical_attention" and off[patients[0]].priority_score == 60.0
    assert all(getattr(t, "_unified_evaluation", None) is None for t in off.values())
    async with async_session_maker() as session:
        assert await load_triage_evidence(session, patients, date.today()) == {}, "off stores nothing"

    monkeypatch.setattr(settings, "UNIFIED_TRIAGE_MODE", "shadow")
    queued = await _queue(doctor_id)
    # Shadow never makes the queue wait for the engine: the first load refreshes the missing
    # snapshots in the background, the next one carries the comparison.
    from backend.app.services.clinical_state_service import wait_for_background_refreshes

    await wait_for_background_refreshes()
    queued = await _queue(doctor_id)
    for patient_id, task in queued.items():
        assert task.priority_tier == off[patient_id].priority_tier
        assert task.priority_score == off[patient_id].priority_score
        assert task.reasons == off[patient_id].reasons
        assert task._unified_evaluation is not None, "shadow computes the unified view alongside"
    # The patient with two warnings and a snapshot that rules the thyroid out:
    thyroid_view = queued[patients[0]]._unified_evaluation
    assert thyroid_view["tier"] == "clinical_attention" and thyroid_view["changes"] == []


@pytest.mark.asyncio
async def test_a_missing_snapshot_is_created_once_and_then_only_read(shadow):
    doctor_id, patients = await _panel()
    await _queue(doctor_id)  # no snapshots exist yet: the refreshes are scheduled, not awaited
    from backend.app.services.clinical_state_service import wait_for_background_refreshes

    await wait_for_background_refreshes()
    async with async_session_maker() as session:
        rows = (await session.execute(
            select(ClinicalStateSnapshot).where(ClinicalStateSnapshot.patient_id.in_(patients))
        )).scalars().all()
        assert len(rows) == 3
        evidence = await load_triage_evidence(session, patients, date.today())
    assert set(evidence) == set(patients)
    assert all(item["tier_a_present"] is False for item in evidence.values())


@pytest.mark.asyncio
async def test_on_mode_stops_counting_a_lab_ruled_out_alert(monkeypatch):
    doctor_id, patients = await _panel()
    today = date.today()
    # A real snapshot: the thyroid is ruled out because this patient has a fresh normal TSH.
    records = history(45, end=today, value={"VM_HF": 1, "VM_NS": 1, "SL_SQ": 1, "PS_MD": 1, "PS_AX": 1, "PH_FT": 3},
                      extra=lambda o, d: {"ROT_THY_CHL": 2})
    async with async_session_maker() as session:
        snapshot = await refresh_snapshot(
            session, patient_id=patients[0], as_of=today, source="test",
            bundle=make_bundle(records, patient_id=patients[0], as_of=today, lab_observations=[
                {"analyte_name": "TSH", "numeric_value": 2.0, "unit": "", "report_date": today.isoformat()}]),
            apply_reconciliation=False,
        )
        await session.commit()
    assert snapshot.triage_evidence["ruled_out_codes"] == ["THYROID_HYPO"]

    monkeypatch.setattr(settings, "UNIFIED_TRIAGE_MODE", "on")
    task = (await _queue(doctor_id))[patients[0]]
    assert task.priority_score == 35.0 and task.priority_tier == "administrative_followup"
    assert [r["reason_text"] for r in task.reasons if r["category"] == "clinical_warning"] == [
        "Unreviewed clinical warning alert: GSM_ATROPHIC_VAGINITIS (WARNING)"
    ]
    async with async_session_maker() as session:
        alert = (await session.execute(AnomalyAlert.__table__.select().where(
            AnomalyAlert.condition_code == "THYROID_HYPO"))).first()
        assert alert.resolved_at is None, "the queue itself never writes; evaluation and writing are separate"


@pytest.mark.asyncio
async def test_on_mode_writes_recommended_resolutions_but_never_for_red_flags(monkeypatch):
    doctor_id, patients = await _panel()
    today = date.today()
    records = history(45, end=today, value={"VM_HF": 1, "VM_NS": 1, "SL_SQ": 1, "PS_MD": 1, "PS_AX": 1, "PH_FT": 3},
                      extra=lambda o, d: {"ROT_THY_CHL": 2})
    labs = [{"analyte_name": "TSH", "numeric_value": 2.0, "unit": "", "report_date": today.isoformat()}]
    async with async_session_maker() as session:
        session.add(_alert(patients[1], "RED_CHEST", trigger_type="red_flag", severity="emergency"))
        await session.commit()

    monkeypatch.setattr(settings, "UNIFIED_TRIAGE_MODE", "on")
    snapshot = await refresh_snapshot_isolated(
        patient_id=patients[0], as_of=today, source="test",
        bundle=make_bundle(records, patient_id=patients[0], as_of=today, lab_observations=labs),
    )
    assert snapshot is not None
    async with async_session_maker() as session:
        rows = (await session.execute(select(AnomalyAlert))).scalars().all()
    by_code = {row.condition_code: row for row in rows}
    assert by_code["THYROID_HYPO"].resolved_at is not None
    assert "Ruled out by fresh normal TSH" in by_code["THYROID_HYPO"].resolution_reason
    assert by_code["GSM_ATROPHIC_VAGINITIS"].resolved_at is None, "a confidence-drop is reported, never written"
    assert by_code["RED_CHEST"].resolved_at is None, "a red flag is never auto-resolved"
    async with async_session_maker() as session:
        still_open = (await session.execute(open_alerts_statement(patients[0]))).scalars().all()
        assert [a.condition_code for a in still_open] == ["GSM_ATROPHIC_VAGINITIS"]


@pytest.mark.asyncio
async def test_live_red_flag_safety_net_respects_an_alert_that_already_covers_it(monkeypatch):
    doctor_id, patients = await _panel()
    today = date.today()
    chest = history(20, end=today, notes=lambda o, d: "Crushing chest pain tonight." if o == 0 else None)
    async with async_session_maker() as session:
        snapshot = await refresh_snapshot(
            session, patient_id=patients[1], as_of=today, source="test",
            bundle=make_bundle(chest, patient_id=patients[1], as_of=today), apply_reconciliation=False,
        )
        await session.commit()
    assert snapshot.triage_evidence["tier_a_codes"] == ["RED_CHEST"]

    monkeypatch.setattr(settings, "UNIFIED_TRIAGE_MODE", "on")
    raised = (await _queue(doctor_id))[patients[1]]
    assert raised.priority_tier == "urgent_clinical"
    assert [r["category"] for r in raised.reasons].count("tier_a_live") == 1
    assert raised.priority_score == 100.0

    # A clinician has an alert for it (here already acknowledged): the finding is covered.
    async with async_session_maker() as session:
        session.add(_alert(patients[1], "RED_CHEST", trigger_type="red_flag", severity="emergency", acknowledged=True))
        await session.commit()
    covered = (await _queue(doctor_id))[patients[1]]
    assert "tier_a_live" not in [r["category"] for r in covered.reasons]


# ============================================================================================
# Evaluate-then-suppress and the ungated research switch
# ============================================================================================

def _kwargs(records, labs=None, **extra):
    base = dict(patient_age=48, straw_stage="late_transition", daily_records=records, bleeding_records=[],
                verified_labs={}, total_recorded_days=None, today=date(2026, 12, 20), lab_observations=labs)
    base.update(extra)
    return base


def test_a_ruled_out_rule_is_still_evaluated_and_recorded():
    records = history(45, value={"VM_HF": 1 + 0, "VM_NS": 1, "SL_SQ": 1, "PS_MD": 1, "PS_AX": 1, "PH_FT": 3},
                      extra=lambda o, d: {"ROT_THY_CHL": 2})
    results, ctx = DifferentialScreeningEngine.evaluate_patient_differential_with_context(
        **_kwargs(records, [{"analyte_name": "TSH", "numeric_value": 2.0, "unit": "", "report_date": "2026-12-10"}])
    )
    assert "THYROID_HYPO" in ctx["suppressed_rules"]
    assert [r["condition_code"] for r in results if r["condition_code"] == "THYROID_HYPO"] == []
    record = next(ev for ev in ctx["rule_evaluations"] if ev["condition_code"] == "THYROID_HYPO")
    assert record["emitted"] is False and record["suppressed_reason"] == "fresh normal TSH"
    assert record["symptom_points"] == 50.0, "the evidence the rule found is kept for ablations"
    assert all("suppressed_reason" in ev for ev in ctx["rule_evaluations"])


def test_ungated_run_is_opt_in_and_marked():
    records = history(5)  # five days: the gate is shut
    _, gated = DifferentialScreeningEngine.evaluate_patient_differential_with_context(**_kwargs(records))
    _, ungated = DifferentialScreeningEngine.evaluate_patient_differential_with_context(**_kwargs(records, force_tier_b=True))
    assert gated["tier_executed"] == "A_only" and "tier_b_forced" not in gated
    assert [ev["condition_code"] for ev in gated["rule_evaluations"]] == []
    assert ungated["tier_b_forced"] is True
    assert len(ungated["rule_evaluations"]) >= 5, "the chronic rules ran for the study"
