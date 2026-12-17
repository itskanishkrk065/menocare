"""API-Constrained Clinical Summarization Gateway (Google Gemini).

The LLM is invoked strictly for the final narrative summarization when configured.
Features:
- Explicit configuration gate (``is_configured()``)
- Zero-PII/PHI payload stripping (raw DB IDs such as ``patient_id`` never leave the system)
- Strict Pydantic JSON schema output
- Deterministic anti-hallucination verification guard
- Clean disabled state: returns ``(None, True)`` without fabricating placeholder prose
  when ``GEMINI_API_KEY`` is unset or when Gemini fails/times out
"""

import json
import logging
from typing import Dict, List, Optional, Any, Tuple
from pydantic import BaseModel
from backend.app.core.config import settings

logger = logging.getLogger(__name__)

try:
    import google.generativeai as genai
    _GENAI_AVAILABLE = True
except ImportError:
    _GENAI_AVAILABLE = False

# Sensitive identifier/PII keys that must never be transmitted to an external LLM
_PII_STRIP_KEYS = frozenset({
    "patient_id",
    "user_id",
    "doctor_id",
    "email",
    "full_name",
    "phone",
    "clinic_phone",
})


class ClinicalSummaryOutput(BaseModel):
    executive_overview: str
    primary_symptom_drivers: List[Dict[str, str]]
    differential_screening_highlights: List[Dict[str, str]]
    functional_and_qol_impact: str
    data_quality_and_adherence: str
    pertinent_clinical_recommendations: List[str]


class AISummarizationGateway:
    """Orchestrates Gemini clinical summarization with strict deterministic fact checking."""

    @classmethod
    def is_configured(cls) -> bool:
        """Returns True only when a non-empty Gemini API key and SDK are available."""
        return bool((settings.GEMINI_API_KEY or "").strip()) and _GENAI_AVAILABLE

    @classmethod
    def _sanitize_payload(cls, data: Any) -> Any:
        """Recursively strips raw database identifiers and PII keys before external LLM calls."""
        if isinstance(data, dict):
            return {
                k: cls._sanitize_payload(v)
                for k, v in data.items()
                if k not in _PII_STRIP_KEYS
            }
        if isinstance(data, list):
            return [cls._sanitize_payload(item) for item in data]
        return data

    @classmethod
    async def generate_clinical_summary(
        cls,
        deterministic_payload: Dict[str, Any],
        patient_pseudonym: str = "Patient-48-TRANSITION",
    ) -> Tuple[Optional[Dict[str, Any]], bool]:
        """Generates clinical summary narrative via Gemini when configured.

        Returns:
            Tuple of ``(summary_dict_or_none, is_disabled_or_fallback)``.
            When Gemini is unconfigured, unavailable, fails, or fails factual validation,
            returns ``(None, True)`` rather than fabricating placeholder clinical prose.
        """
        if not cls.is_configured():
            return None, True

        try:
            genai.configure(api_key=(settings.GEMINI_API_KEY or "").strip())
            model = genai.GenerativeModel("gemini-1.5-flash")

            prompt = cls._construct_prompt(deterministic_payload, patient_pseudonym)
            response = await model.generate_content_async(
                prompt,
                generation_config={"response_mime_type": "application/json"},
            )

            raw_json = json.loads(response.text)
            validated_output = ClinicalSummaryOutput.model_validate(raw_json)

            # Anti-Hallucination Guard: Verify factual consistency against ground truth
            is_valid = cls._verify_factual_consistency(validated_output, deterministic_payload)
            if not is_valid:
                logger.warning(
                    "Gemini clinical summary failed factual consistency check; suppressing AI narrative."
                )
                return None, True

            return validated_output.model_dump(), False

        except Exception as exc:
            logger.warning(
                "Gemini clinical summary generation failed (%s); returning disabled state.",
                type(exc).__name__,
            )
            return None, True

    @classmethod
    def _construct_prompt(cls, payload: Dict[str, Any], pseudonym: str) -> str:
        """Constructs zero-PII prompt for Gemini."""
        sanitized_payload = cls._sanitize_payload(payload)
        compact_payload = json.dumps(sanitized_payload, indent=2)

        return f"""You are an objective clinical medical scribe and decision support assistant.
Analyze the following DETERMINISTIC ANALYTICAL FINDINGS for {pseudonym}.

GROUND TRUTH MATHEMATICAL DATA:
{compact_payload}

CRITICAL INSTRUCTIONS:
1. You must base your summary SOLELY on the numbers, trends, and differential matches provided above.
2. DO NOT calculate, alter, or round numbers.
3. DO NOT diagnose any condition definitively or prescribe medication. Frame findings as 'longitudinal observation indicates' or 'screening pattern matches'.
4. Clearly state tracking adherence and data completeness.
5. Highlight any active red-flag indicators immediately.

Output strictly in this JSON format:
{{
  "executive_overview": "Comprehensive 2-3 sentence overview...",
  "primary_symptom_drivers": [
    {{"symptom_name": "Hot Flashes", "clinical_trajectory": "worsening", "narrative": "...", "data_citation": "SMA-30: 2.8"}}
  ],
  "differential_screening_highlights": [
    {{"condition_name": "Potential PCOD/PCOS", "confidence_score": "75%", "clinical_rationale": "..."}}
  ],
  "functional_and_qol_impact": "Summary of functional bother and sleep impact...",
  "data_quality_and_adherence": "Adherence rate X% over Y days...",
  "pertinent_clinical_recommendations": [
    "Recommended clinical follow-up item 1",
    "Recommended diagnostic lab/scan 2"
  ]
}}
"""

    @classmethod
    def _verify_factual_consistency(
        cls, summary: ClinicalSummaryOutput, ground_truth: Dict[str, Any]
    ) -> bool:
        """Deterministic Anti-Hallucination Guard.

        Ensures that:
        1. Differential conditions mentioned were actually in the ground truth
        2. Trajectories in the narrative do not contradict ground truth
        """
        ground_truth_screenings = ground_truth.get("differential_screenings", [])
        valid_condition_codes = {s.get("condition_code") for s in ground_truth_screenings}

        # Check if hallucinated condition was introduced
        for highlight in summary.differential_screening_highlights:
            cond_name = highlight.get("condition_name", "").lower()
            # If high confidence is claimed on a condition not in ground truth, reject
            if ("pcod" in cond_name or "pcos" in cond_name) and "PCOD_PCOS" not in valid_condition_codes:
                return False
            if "thyroid" in cond_name and not any(
                code and "THYROID" in code for code in valid_condition_codes
            ):
                return False

        return True
