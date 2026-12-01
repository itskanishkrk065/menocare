"""Pydantic v2 schemas for API requests and responses."""

from datetime import datetime, date
from typing import Optional, List, Dict, Any, Literal
from pydantic import BaseModel, EmailStr, Field, ConfigDict, field_validator


# ---------------------------------------------------------------------------
# Auth & User Schemas
# ---------------------------------------------------------------------------

class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    full_name: str
    role: Literal["patient", "doctor"] = "patient"
    birth_year: Optional[int] = None
    straw_stage: Optional[str] = "early_transition"
    amenorrhea_days: Optional[int] = 0
    prior_conditions: Optional[List[str]] = None
    surgical_history: Optional[Dict[str, Any]] = None
    current_medications: Optional[List[str]] = None
    doctor_practice_code: Optional[str] = None
    license_number: Optional[str] = None
    clinic_name: Optional[str] = None
    clinic_phone: Optional[str] = None


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: str
    role: str
    full_name: str
    profile_id: Optional[str] = None


class UserResponse(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Doctor & Practice Code Schemas
# ---------------------------------------------------------------------------

class DoctorProfileResponse(BaseModel):
    id: str
    user_id: str
    full_name: str
    license_number: Optional[str]
    specialty: str
    clinic_name: Optional[str]
    clinic_phone: Optional[str]
    clinic_address: Optional[str]
    active_code: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class PracticeCodeResponse(BaseModel):
    code: str
    doctor_name: str
    clinic_name: Optional[str]
    created_at: datetime


class LinkDoctorRequest(BaseModel):
    practice_code: str


# ---------------------------------------------------------------------------
# Patient Profile Schemas
# ---------------------------------------------------------------------------

class PatientProfileResponse(BaseModel):
    id: str
    user_id: str
    full_name: str
    birth_year: int
    straw_stage: str
    linked_doctor_name: Optional[str] = None
    linked_doctor_id: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Daily Assessment & Sentinel Check-in Schemas
# ---------------------------------------------------------------------------

class SentinelResponseItem(BaseModel):
    question_code: str
    intensity: int = Field(ge=0, le=4)
    frequency_count: int = Field(default=0, ge=0)
    functional_impact: int = Field(default=0, ge=0, le=3)
    notes: Optional[str] = None


class DailyCheckInRequest(BaseModel):
    assessment_date: date
    responses: List[SentinelResponseItem]
    bleeding_status: Literal["none", "spotting", "light", "normal", "heavy"] = "none"
    duration_days: int = 0
    has_clots: bool = False
    basal_body_temp: Optional[float] = None
    pelvic_pain_intensity: int = Field(default=0, ge=0, le=4)
    additional_symptom_notes: Optional[str] = None


class BaselineMRSRequest(BaseModel):
    responses: Dict[str, int]
    last_menstrual_period_date: Optional[date] = None
    cycle_length_variation_days: int = 0
    amenorrhea_days: int = 0
    is_bilateral_oophorectomy: bool = False


# ---------------------------------------------------------------------------
# Lab Report & Extraction Schemas
# ---------------------------------------------------------------------------

class ExtractedAnalyteSchema(BaseModel):
    id: Optional[str] = None
    analyte_name: str
    numeric_value: float
    unit: str
    reference_range_low: Optional[float] = None
    reference_range_high: Optional[float] = None
    flag: Literal["normal", "high", "low", "critical"] = "normal"
    is_verified_by_user: bool = False


class LabReportResponse(BaseModel):
    id: str
    patient_id: str
    file_name: str
    report_date: Optional[date]
    status: str
    created_at: datetime
    analytes: List[ExtractedAnalyteSchema]

    model_config = ConfigDict(from_attributes=True)


class VerifyAnalyteUpdate(BaseModel):
    analyte_name: str
    numeric_value: float
    unit: str
    reference_range_low: Optional[float] = None
    reference_range_high: Optional[float] = None
    flag: Literal["normal", "high", "low", "critical"] = "normal"


class VerifyLabReportRequest(BaseModel):
    analytes: List[VerifyAnalyteUpdate]


# ---------------------------------------------------------------------------
# Anomaly Alerts & Consultation Booking Schemas
# ---------------------------------------------------------------------------

class AnomalyAlertResponse(BaseModel):
    id: str
    patient_id: str
    doctor_id: Optional[str]
    trigger_type: str
    condition_code: Optional[str]
    condition_name: str
    confidence_score: float
    severity_level: str
    description: str
    recommended_action: str
    is_acknowledged_by_patient: bool
    is_acknowledged_by_doctor: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AppointmentRequestCreate(BaseModel):
    alert_id: Optional[str] = None
    requested_date: Optional[date] = None
    reason: str


class AppointmentRequestResponse(BaseModel):
    id: str
    patient_id: str
    patient_name: str
    doctor_id: str
    requested_date: Optional[date]
    reason: str
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Analytics & Clinical Reporting Schemas
# ---------------------------------------------------------------------------

class SymptomTimeSeriesPoint(BaseModel):
    date: str
    raw_intensity: Optional[int] = None
    sma_7: Optional[float] = None
    sma_30: Optional[float] = None
    frequency_count: Optional[int] = 0


class DifferentialMatchResult(BaseModel):
    condition_code: str
    condition_name: str
    category: str
    confidence_score: float
    risk_tier: Literal["low", "moderate", "high", "critical"]
    matching_criteria_met: List[str]
    recommended_workup: str


class DeterministicAnalyticsPayload(BaseModel):
    patient_id: str
    evaluation_window_days: int
    adherence_rate_pct: float
    total_recorded_days: int
    symptom_trends: Dict[str, Dict[str, Any]]
    differential_screenings: List[DifferentialMatchResult]
    active_red_flags: List[Dict[str, Any]]
    verified_lab_markers: List[Dict[str, Any]]


class ClinicalReportResponse(BaseModel):
    id: str
    patient_id: str
    start_date: date
    end_date: date
    analytical_payload: Dict[str, Any]
    ai_summary: Optional[Dict[str, Any]]
    is_fallback_template: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Patient Personalisation & Goals Schemas (Phase 1)
# ---------------------------------------------------------------------------

HealthPriorityCode = Literal[
    "hot_flashes_night_sweats",
    "sleep",
    "mood_wellbeing",
    "anxiety_stress",
    "fatigue_energy",
    "joint_muscle",
    "period_cycle",
    "intimate_pelvic",
]

DashboardSectionKey = Literal[
    "current_status",
    "doctor_pattern",
    "next_steps",
    "symptom_trend",
    "health_at_a_glance",
    "strongest_symptoms",
    "patterns_and_concentration",
]

SecondarySectionKey = Literal[
    "symptom_trend",
    "health_at_a_glance",
    "strongest_symptoms",
    "patterns_and_concentration",
]

DEFAULT_DASHBOARD_SECTION_ORDER: List[DashboardSectionKey] = [
    "current_status",
    "doctor_pattern",
    "next_steps",
    "symptom_trend",
    "health_at_a_glance",
    "strongest_symptoms",
    "patterns_and_concentration",
]

SECONDARY_SECTION_KEYS: List[SecondarySectionKey] = [
    "symptom_trend",
    "health_at_a_glance",
    "strongest_symptoms",
    "patterns_and_concentration",
]


AppearanceMode = Literal["light", "dark", "system"]
AccentPalette = Literal["sage", "lavender", "teal", "terracotta"]
TextScale = Literal["standard", "large", "xlarge"]
DisplayDensity = Literal["comfortable", "compact"]
MotionPreference = Literal["standard", "reduced"]


class PersonalisationPreferencesUpdate(BaseModel):
    preferred_display_name: Optional[str] = Field(default=None, max_length=80)
    health_priorities: Optional[List[HealthPriorityCode]] = None
    explanation_style: Optional[Literal["concise", "detailed"]] = None
    default_reporting_period: Optional[Literal[7, 30, 60, 90]] = None
    dashboard_section_order: Optional[List[DashboardSectionKey]] = None
    hidden_secondary_sections: Optional[List[SecondarySectionKey]] = None
    weekly_reflections_enabled: Optional[bool] = None
    # Phase 4 reminder & personal med notes
    reminder_appointments_enabled: Optional[bool] = None
    reminder_medication_time: Optional[str] = Field(default=None, max_length=8)
    reminder_checkin_enabled: Optional[bool] = None
    medication_personal_notes: Optional[str] = Field(default=None, max_length=2000)
    # Phase 5 visual & accessibility preferences
    appearance_mode: Optional[AppearanceMode] = None
    accent_palette: Optional[AccentPalette] = None
    text_scale: Optional[TextScale] = None
    display_density: Optional[DisplayDensity] = None
    motion_preference: Optional[MotionPreference] = None
    language: Optional[Literal["en"]] = None

    @field_validator("reminder_medication_time")
    @classmethod
    def validate_reminder_time(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        cleaned = v.strip()
        parts = cleaned.split(":")
        if len(parts) != 2 or not all(p.isdigit() for p in parts):
            raise ValueError("Reminder time must be HH:MM.")
        hh, mm = int(parts[0]), int(parts[1])
        if hh < 0 or hh > 23 or mm < 0 or mm > 59:
            raise ValueError("Reminder time must be a valid 24-hour time.")
        return f"{hh:02d}:{mm:02d}"

    @field_validator("preferred_display_name")
    @classmethod
    def clean_display_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned if cleaned else None

    @field_validator("health_priorities")
    @classmethod
    def validate_max_three_priorities(cls, v: Optional[List[HealthPriorityCode]]) -> Optional[List[HealthPriorityCode]]:
        if v is None:
            return None
        deduped = list(dict.fromkeys(v))
        if len(deduped) > 3:
            raise ValueError("You can select up to three primary health priorities.")
        return deduped

    @field_validator("dashboard_section_order")
    @classmethod
    def validate_section_order(cls, v: Optional[List[DashboardSectionKey]]) -> Optional[List[DashboardSectionKey]]:
        if v is None:
            return None
        deduped = list(dict.fromkeys(v))
        for key in DEFAULT_DASHBOARD_SECTION_ORDER:
            if key not in deduped:
                deduped.append(key)
        return deduped

    @field_validator("hidden_secondary_sections")
    @classmethod
    def validate_hidden_secondary(cls, v: Optional[List[SecondarySectionKey]]) -> Optional[List[SecondarySectionKey]]:
        if v is None:
            return None
        return list(dict.fromkeys(v))


class PersonalisationProfileResponse(BaseModel):
    patient_id: str
    full_name: str
    email: str
    birth_year: int
    straw_stage: str
    linked_doctor_name: Optional[str] = None
    preferred_display_name: Optional[str] = None
    health_priorities: List[HealthPriorityCode] = Field(default_factory=list)
    explanation_style: Literal["concise", "detailed"] = "concise"
    default_reporting_period: Literal[7, 30, 60, 90] = 30
    dashboard_section_order: List[DashboardSectionKey] = Field(
        default_factory=lambda: list(DEFAULT_DASHBOARD_SECTION_ORDER)
    )
    hidden_secondary_sections: List[SecondarySectionKey] = Field(default_factory=list)
    weekly_reflections_enabled: bool = True
    reminder_appointments_enabled: bool = True
    reminder_medication_time: Optional[str] = None
    reminder_checkin_enabled: bool = False
    medication_personal_notes: Optional[str] = None
    appearance_mode: AppearanceMode = "light"
    accent_palette: AccentPalette = "sage"
    text_scale: TextScale = "standard"
    display_density: DisplayDensity = "comfortable"
    motion_preference: MotionPreference = "standard"
    language: Literal["en"] = "en"
    updated_at: Optional[datetime] = None


class PersonalGoalCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: Optional[str] = Field(default=None, max_length=1000)
    review_date: Optional[date] = None

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Goal title cannot be empty.")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned if cleaned else None


class PersonalGoalUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=160)
    description: Optional[str] = Field(default=None, max_length=1000)
    status: Optional[Literal["active", "completed"]] = None
    review_date: Optional[date] = None
    clear_review_date: bool = False

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Goal title cannot be empty.")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned if cleaned else None


class PersonalGoalResponse(BaseModel):
    id: str
    title: str
    description: Optional[str] = None
    status: Literal["active", "completed"]
    review_date: Optional[date] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Phase 3: Health Journey, Journal, Milestones, Bookmarks & Reflection
# ---------------------------------------------------------------------------

class JournalEntryCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    body: str = Field(min_length=1, max_length=5000)
    entry_date: date
    category: Optional[str] = Field(default=None, max_length=64)

    @field_validator("title", "body")
    @classmethod
    def clean_required_text(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty.")
        return cleaned


class JournalEntryUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=160)
    body: Optional[str] = Field(default=None, min_length=1, max_length=5000)
    entry_date: Optional[date] = None
    category: Optional[str] = Field(default=None, max_length=64)

    @field_validator("title", "body")
    @classmethod
    def clean_optional_text(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty.")
        return cleaned


class JournalEntryResponse(BaseModel):
    id: str
    title: str
    body: str
    entry_date: date
    category: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class MilestoneResponse(BaseModel):
    id: str
    milestone_key: str
    title: str
    description: str
    category: str
    achieved_date: date
    source_ref_type: Optional[str] = None
    source_ref_id: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


SavedInsightType = Literal["observation", "pattern", "report", "article", "question"]


class SavedInsightCreate(BaseModel):
    item_type: SavedInsightType
    ref_id: str = Field(min_length=1, max_length=128)
    title: str = Field(min_length=1, max_length=200)
    category: Optional[str] = Field(default=None, max_length=64)
    personal_note: Optional[str] = Field(default=None, max_length=2000)


class SavedInsightUpdate(BaseModel):
    personal_note: Optional[str] = Field(default=None, max_length=2000)


class SavedInsightResponse(BaseModel):
    id: str
    item_type: SavedInsightType
    ref_id: str
    title: str
    category: Optional[str] = None
    personal_note: Optional[str] = None
    is_available: bool = True
    saved_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


TimelineCategory = Literal[
    "tracking",
    "journal",
    "medication",
    "appointments",
    "cycle",
    "milestones",
]

TimelineSourceType = Literal[
    "patient_recorded",
    "system_generated",
    "clinician_recorded",
]


class TimelineEventItem(BaseModel):
    id: str
    event_date: date
    event_timestamp: Optional[datetime] = None
    title: str
    description: str
    category: TimelineCategory
    source_type: TimelineSourceType
    source_label: str
    record_id: Optional[str] = None
    link_tab: Optional[str] = None
    priority_tags: List[HealthPriorityCode] = Field(default_factory=list)
    is_estimated: bool = False


class TimelineResponse(BaseModel):
    total: int
    limit: int
    offset: int
    has_more: bool
    items: List[TimelineEventItem]


class WeeklyReflectionResponse(BaseModel):
    enabled: bool
    period_days: int
    start_date: date
    end_date: date
    sufficient_data: bool
    completed_days: int
    incomplete_days: int
    missing_days: int
    summary_text: str
    most_frequent_symptoms: List[Dict[str, Any]] = Field(default_factory=list)
    intensity_frequency_notes: List[str] = Field(default_factory=list)
    priority_notes: List[str] = Field(default_factory=list)
    questions_for_doctor: List[str] = Field(default_factory=list)
    data_caveat: Optional[str] = None


# ---------------------------------------------------------------------------
# Phase 4: Care Companion — Questions for Doctor & Consultation Prep
# ---------------------------------------------------------------------------

QuestionStatus = Literal["unanswered", "discussed", "archived"]
QuestionSourceType = Literal["manual", "observation", "insight", "journal", "trend", "goal"]

PREP_SECTION_KEYS = Literal[
    "patient_context",
    "health_concerns",
    "symptom_history",
    "medications",
    "cycle_history",
    "saved_observations",
    "questions",
    "personal_notes",
]


class DoctorQuestionCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: Optional[str] = Field(default=None, max_length=2000)
    category: Optional[str] = Field(default=None, max_length=64)
    source_type: QuestionSourceType = "manual"
    source_ref_id: Optional[str] = Field(default=None, max_length=128)
    journal_entry_id: Optional[str] = None
    appointment_id: Optional[str] = None

    @field_validator("title")
    @classmethod
    def clean_q_title(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Question title cannot be empty.")
        return cleaned


class DoctorQuestionUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = Field(default=None, max_length=2000)
    category: Optional[str] = Field(default=None, max_length=64)
    status: Optional[QuestionStatus] = None
    appointment_id: Optional[str] = None

    @field_validator("title")
    @classmethod
    def clean_q_opt_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Question title cannot be empty.")
        return cleaned


class DoctorQuestionResponse(BaseModel):
    id: str
    title: str
    description: Optional[str] = None
    category: Optional[str] = None
    status: QuestionStatus
    source_type: QuestionSourceType
    source_ref_id: Optional[str] = None
    journal_entry_id: Optional[str] = None
    appointment_id: Optional[str] = None
    discussed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ConsultationPrepPreviewRequest(BaseModel):
    appointment_id: Optional[str] = None
    reporting_period_days: Literal[7, 30, 60, 90] = 30
    included_sections: List[PREP_SECTION_KEYS] = Field(
        default_factory=lambda: [
            "patient_context",
            "health_concerns",
            "symptom_history",
            "medications",
            "cycle_history",
            "saved_observations",
            "questions",
        ]
    )
    selected_question_ids: List[str] = Field(default_factory=list)
    selected_journal_ids: List[str] = Field(default_factory=list)


class ConsultationPrepSaveRequest(ConsultationPrepPreviewRequest):
    pass


class ConsultationPrepShareRequest(BaseModel):
    confirm_share: bool = False


class ConsultationPrepResponse(BaseModel):
    id: str
    appointment_id: Optional[str] = None
    reporting_period_days: int
    included_sections: List[str]
    selected_question_ids: List[str]
    selected_journal_ids: List[str]
    report_payload: Dict[str, Any]
    shared_with_doctor: bool
    shared_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
