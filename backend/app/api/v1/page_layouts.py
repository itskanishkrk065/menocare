from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.database import get_db
from backend.app.api.deps import get_current_user
from backend.app.models import User, UserPageLayout

router = APIRouter()

# Role-scoped page & component allowlists
PATIENT_PAGE_COMPONENTS: Dict[str, Dict[str, Any]] = {
    "symptoms_factors": {
        "required": {"sf_header"},
        "allowed": {
            "sf_header",
            "sf_body_map",
            "sf_trends_chart",
            "sf_ranked_breakdown",
            "sf_distribution_donut",
            "sf_daily_life_factors",
            "sleep_recovery",
            "hot_flashes_night_sweats",
            "mood_energy",
            "symptom_calendar",
        },
        "multi": set(),
    },
    "calendar_meds": {
        "required": {"cm_subnav"},
        "allowed": {
            "cm_subnav",
            "cm_cycle_calendar",
            "cm_medication_adherence",
            "cycle_period",
            "todays_checkin",
        },
        "multi": set(),
    },
    "care_visits": {
        "required": {"cv_subnav"},
        "allowed": {
            "cv_subnav",
            "cv_appointments",
            "cv_care_messages",
            "cv_care_companion",
            "cv_labs_biomarkers",
        },
        "multi": set(),
    },
    "insights": {
        "required": {"ins_header"},
        "allowed": {
            "ins_header",
            "ins_observations",
            "ins_symptom_patterns",
            "ins_saved_articles",
        },
        "multi": set(),
    },
    "journey": {
        "required": {"jr_header"},
        "allowed": {
            "jr_header",
            "jr_timeline",
            "jr_journal",
            "jr_goals_progress",
        },
        "multi": set(),
    },
}

DOCTOR_PAGE_COMPONENTS: Dict[str, Dict[str, Any]] = {
    "doctor_overview": {
        "required": set(),
        "allowed": {
            "doc_practice_code",
            "doc_kpi_metrics",
            "doc_kpi_total_patients",
            "doc_kpi_attention",
            "doc_kpi_upcoming_visits",
            "doc_kpi_followups",
            "doc_priority_triage",
            "doc_todays_schedule",
            "doc_recent_patients",
            "doc_quick_metrics",
            "doc_stage_distribution",
            "doc_clinical_status",
            "doc_age_distribution",
            "doc_patient_growth",
            "doc_review_status",
            "doc_patients_attention",
            "doc_followup_status",
            "doc_lab_review_status",
            "doc_checkin_participation",
            "doc_engagement_trend",
            "doc_medication_adherence",
            "doc_symptom_progress",
            "doc_biomarker_monitoring",
            "doc_bleeding_patterns",
            "doc_symptom_severity_profile",
            "doc_symptom_heatmap",
            "doc_appointment_distribution",
            "doc_consultation_activity",
            "doc_outstanding_workload",
            "doc_clinical_queue",
            "doc_upcoming_appointments",
            "doc_recent_activity",
        },
        "multi": set(),
    },
    "doctor_patient_profile": {
        "required": {"dpp_identity_header"},
        "allowed": {
            "dpp_identity_header",
            "dpp_timeline",
            "dpp_biometrics",
            "dpp_diagnostic_matrix",
            "dpp_lab_vault",
            "dpp_hrt_advisor",
            "dpp_soap_plan",
        },
        "multi": set(),
    },
}


class PageComponentItem(BaseModel):
    instance_id: str = Field(min_length=1, max_length=64)
    component_id: str = Field(min_length=1, max_length=64)
    visible: bool = True
    order: int = Field(default=0, ge=0, le=100)
    width_units: int = Field(default=12, ge=2, le=12)
    height_units: Optional[int] = Field(default=None, ge=4, le=40)
    size: Optional[Literal["S", "M", "L"]] = None
    size_preset: Optional[Literal["S", "M", "L", "custom"]] = None
    orientation: Optional[Literal["horizontal", "vertical"]] = None
    view: Optional[Literal["chart", "summary"]] = None
    x: Optional[float] = Field(default=None, ge=0, le=100)
    y: Optional[float] = Field(default=None, ge=0, le=50000)
    config: Dict[str, Any] = Field(default_factory=dict)


class PageLayoutPayload(BaseModel):
    version: int = Field(default=1, ge=1, le=10)
    page_id: str = Field(min_length=1, max_length=64)
    layout_mode: Literal["grid", "free"] = "grid"
    items: List[PageComponentItem] = Field(min_length=1, max_length=30)

    @field_validator("items")
    @classmethod
    def validate_unique_instances(cls, items: List[PageComponentItem]) -> List[PageComponentItem]:
        seen: set[str] = set()
        for it in items:
            if it.instance_id in seen:
                raise ValueError(f"Duplicate instance_id '{it.instance_id}'.")
            seen.add(it.instance_id)
        return items


class PageLayoutResponse(BaseModel):
    version: int = 1
    page_id: str
    layout_mode: Literal["grid", "free"] = "grid"
    is_default: bool = False
    items: List[PageComponentItem] = Field(default_factory=list)


def _get_page_rule(page_id: str, role: str) -> Dict[str, Any]:
    if role == "patient":
        if page_id not in PATIENT_PAGE_COMPONENTS:
            if page_id in DOCTOR_PAGE_COMPONENTS:
                raise HTTPException(status_code=403, detail="Patients cannot access doctor page layouts.")
            raise HTTPException(status_code=404, detail=f"Unknown patient page '{page_id}'.")
        return PATIENT_PAGE_COMPONENTS[page_id]
    if role == "doctor":
        if page_id not in DOCTOR_PAGE_COMPONENTS:
            if page_id in PATIENT_PAGE_COMPONENTS:
                raise HTTPException(status_code=403, detail="Doctors cannot access patient page layouts.")
            raise HTTPException(status_code=404, detail=f"Unknown doctor page '{page_id}'.")
        return DOCTOR_PAGE_COMPONENTS[page_id]
    raise HTTPException(status_code=403, detail="Unsupported user role for page layouts.")


@router.get("/{page_id}", response_model=PageLayoutResponse)
async def get_page_layout(
    page_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Returns the authenticated user's saved layout for an eligible page."""
    _get_page_rule(page_id, user.role)
    res = await db.execute(
        select(UserPageLayout).where(
            UserPageLayout.user_id == user.id,
            UserPageLayout.page_id == page_id,
        )
    )
    row = res.scalar_one_or_none()
    if not row or not isinstance(row.layout_json, dict):
        return PageLayoutResponse(version=1, page_id=page_id, is_default=True, items=[])

    try:
        parsed = PageLayoutPayload.model_validate(row.layout_json)
        return PageLayoutResponse(
            version=parsed.version,
            page_id=page_id,
            layout_mode=parsed.layout_mode,
            is_default=False,
            items=parsed.items,
        )
    except Exception:
        return PageLayoutResponse(version=1, page_id=page_id, layout_mode="grid", is_default=True, items=[])


@router.put("/{page_id}", response_model=PageLayoutResponse)
async def save_page_layout(
    page_id: str,
    payload: PageLayoutPayload,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Validates and saves the authenticated user's custom layout for a specific page."""
    if payload.page_id != page_id:
        raise HTTPException(status_code=422, detail="Payload page_id does not match URL page_id.")
    rule = _get_page_rule(page_id, user.role)

    seen_components: set[str] = set()
    for it in payload.items:
        if it.component_id not in rule["allowed"]:
            raise HTTPException(
                status_code=422,
                detail=f"Component '{it.component_id}' is not allowed on page '{page_id}'.",
            )
        if it.component_id in seen_components and it.component_id not in rule["multi"]:
            raise HTTPException(
                status_code=422,
                detail=f"Component '{it.component_id}' cannot be duplicated on '{page_id}'.",
            )
        seen_components.add(it.component_id)
        if it.component_id in rule["required"] and not it.visible:
            raise HTTPException(
                status_code=422,
                detail=f"Required component '{it.component_id}' cannot be hidden.",
            )

    for req_id in rule["required"]:
        if req_id not in seen_components:
            raise HTTPException(
                status_code=422,
                detail=f"Required component '{req_id}' cannot be removed from '{page_id}'.",
            )

    res = await db.execute(
        select(UserPageLayout).where(
            UserPageLayout.user_id == user.id,
            UserPageLayout.page_id == page_id,
        )
    )
    row = res.scalar_one_or_none()
    data = payload.model_dump()
    if row is None:
        row = UserPageLayout(
            user_id=user.id,
            role=user.role,
            page_id=page_id,
            layout_json=data,
        )
        db.add(row)
    else:
        row.layout_json = data
        row.updated_at = datetime.now(timezone.utc)

    await db.commit()
    return PageLayoutResponse(
        version=payload.version,
        page_id=page_id,
        layout_mode=payload.layout_mode,
        is_default=False,
        items=payload.items,
    )


@router.post("/{page_id}/reset", response_model=PageLayoutResponse)
async def reset_page_layout(
    page_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Restores the default layout for the given page by removing saved overrides."""
    _get_page_rule(page_id, user.role)
    await db.execute(
        delete(UserPageLayout).where(
            UserPageLayout.user_id == user.id,
            UserPageLayout.page_id == page_id,
        )
    )
    await db.commit()
    return PageLayoutResponse(version=1, page_id=page_id, is_default=True, items=[])
