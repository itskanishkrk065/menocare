package com.menocare.app

import com.menocare.app.core.clinical.SymptomCodeMapper
import com.menocare.app.core.network.ApiClient
import com.menocare.app.core.theme.AccentPalette
import com.menocare.app.core.theme.AppearanceMode
import com.menocare.app.core.theme.TextScaleMode
import com.menocare.app.data.model.*
import org.junit.Assert.*
import org.junit.Test

class PatientMigrationModelTest {

    @Test
    fun `test AuthTokenResponse deserializes flat backend login payload`() {
        val raw = """
            {
              "access_token": "jwt-123",
              "token_type": "bearer",
              "user_id": "u-1",
              "role": "patient",
              "full_name": "Maya Lin",
              "profile_id": "p-1"
            }
        """.trimIndent()
        val parsed = ApiClient.json.decodeFromString<AuthTokenResponse>(raw)
        assertEquals("jwt-123", parsed.accessToken)
        assertEquals("patient", parsed.role)
        assertEquals("Maya Lin", parsed.fullName)
        assertEquals("p-1", parsed.profileId)
    }

    @Test
    fun `test PatientOverviewResponseDto deserializes v2 overview payload`() {
        val raw = """
            {
              "metric_version": "2.0.0",
              "timezone": "Asia/Kolkata",
              "period": { "days": 30, "logged_days": 12, "complete_days": 10, "adherence_pct": 40.0 },
              "overall_summary": {
                "headline": "Moderate symptom pattern",
                "avg_daily_burden": 9.5,
                "scale_max": 24,
                "burden_tier": "Moderate",
                "direction": "improving"
              },
              "burden_series": [
                { "date": "2026-12-01", "burden": 10.0, "sma_7": 9.8, "status": "complete" }
              ],
              "data_quality": { "has_checked_in_today": true }
            }
        """.trimIndent()
        val parsed = ApiClient.json.decodeFromString<PatientOverviewResponseDto>(raw)
        assertEquals("2.0.0", parsed.metricVersion)
        assertEquals(12, parsed.period.loggedDays)
        assertEquals(9.5, parsed.overallSummary.avgDailyBurden ?: 0.0, 0.01)
        assertTrue(parsed.dataQuality.hasCheckedInToday)
        assertEquals(1, parsed.burdenSeries.size)
    }

    @Test
    fun `test AdaptiveSessionDto deserializes core rotating and adaptive questions`() {
        val raw = """
            {
              "session_id": "sess-1",
              "assessment_date": "2026-12-08",
              "status": "in_progress",
              "core_count": 7,
              "rotating_count": 6,
              "adaptive_count": 1,
              "questions": [
                {
                  "code": "CORE_VM_HF",
                  "name": "Hot Flashes",
                  "prompt_text": "Did you experience hot flashes today?",
                  "domain": "vasomotor",
                  "input_type": "likert_0_4",
                  "requires_frequency": true,
                  "tier": "core"
                }
              ],
              "answers": {},
              "is_completed": false
            }
        """.trimIndent()
        val parsed = ApiClient.json.decodeFromString<AdaptiveSessionDto>(raw)
        assertEquals("sess-1", parsed.sessionId)
        assertEquals(1, parsed.questions.size)
        assertEquals("Hot Flashes", parsed.questions.first().resolvedTitle)
        assertEquals("Did you experience hot flashes today?", parsed.questions.first().resolvedPrompt)
        assertTrue(parsed.questions.first().requiresFrequency)
    }

    @Test
    fun `test BackendAnalyticsChartsDto, BackendAdherenceDto, and DifferentialResponseDto deserialize`() {
        val chartsRaw = """
            {
              "evaluation_window_days": 30,
              "adherence_rate_pct": 50.0,
              "total_recorded_days": 15,
              "symptom_summary": {
                "VM_HF": { "name": "Hot Flashes", "trend": "stable", "confidence": "low", "presence_rate_pct": 80.0, "mean_intensity": 2.1, "current_sma_30": 2.0 },
                "SL_SQ": { "name": "Sleep", "trend": "improving", "confidence": "high", "presence_rate_pct": 55.0, "mean_intensity": 1.6, "current_sma_30": 1.8 }
              },
              "time_series_data": {
                "VM_HF": [{ "date": "2026-12-01", "raw_score": 2.0, "sma_7": 2.1, "sma_30": 2.0 }]
              }
            }
        """.trimIndent()
        val charts = ApiClient.json.decodeFromString<BackendAnalyticsChartsDto>(chartsRaw)
        assertEquals(15, charts.totalRecordedDays)
        assertEquals(1, charts.timeSeriesData["VM_HF"]?.size)

        val adhRaw = """{"adherence_rate_pct": 64.0, "total_active_medications": 4, "total_doses_logged": 12, "streak_days": 5}"""
        val adh = ApiClient.json.decodeFromString<BackendAdherenceDto>(adhRaw)
        assertEquals(64.0, adh.adherenceRatePct, 0.01)

        val diffRaw = """{"patient_id": "p1", "screenings": [{"condition_code": "C1", "condition_name": "GSM", "confidence_score": 65.0, "is_gated": false}]}"""
        val diff = ApiClient.json.decodeFromString<DifferentialResponseDto>(diffRaw)
        assertEquals(1, diff.screenings.size)
        assertEquals("GSM", diff.screenings.first().conditionName)
    }

    @Test
    fun `test AssessmentHistoryItemDto deserializes nested responses and bleeding`() {
        val raw = """
            [
              {
                "assessment_id": "a-1",
                "date": "2026-12-07",
                "responses": {
                  "CORE_VM_HF": { "intensity": 3, "frequency": 4 }
                },
                "bleeding": {
                  "status": "spotting",
                  "duration_days": 1,
                  "has_clots": false,
                  "pelvic_pain_intensity": 1
                }
              }
            ]
        """.trimIndent()
        val parsed = ApiClient.json.decodeFromString<List<AssessmentHistoryItemDto>>(raw)
        assertEquals(1, parsed.size)
        assertEquals(3, parsed.first().responses["CORE_VM_HF"]?.intensity)
        assertEquals("spotting", parsed.first().bleeding?.status)
    }

    @Test
    fun `test Theme enum key mapping falls back safely`() {
        assertEquals(AccentPalette.BLUSH, AccentPalette.fromKey("blush"))
        assertEquals(AccentPalette.SAGE, AccentPalette.fromKey("unknown"))
        assertEquals(AppearanceMode.DARK, AppearanceMode.fromKey("dark"))
        assertEquals(TextScaleMode.LARGE, TextScaleMode.fromKey("large"))
        assertEquals(1.125f, TextScaleMode.LARGE.factor, 0.001f)
    }

    @Test
    fun `test ApiClient normalizeApiUrl appends api v1 cleanly`() {
        assertEquals("http://127.0.0.1:8000/api/v1/", ApiClient.normalizeApiUrl("http://127.0.0.1:8000/api/v1"))
        assertEquals("https://menocare.onrender.com/api/v1/", ApiClient.normalizeApiUrl("https://menocare.onrender.com"))
        assertEquals("https://menocare.onrender.com/api/v1/", ApiClient.normalizeApiUrl("https://menocare.onrender.com/"))
    }

    @Test
    fun `test BackendLabReportDto and BackendMedicationDto deserialize cleanly`() {
        val labRaw = """
            {
              "id": "lab-1",
              "file_name": "hormone_panel.pdf",
              "report_date": "2026-11-20",
              "status": "pending_verification",
              "analytes": [
                {
                  "id": "an-1",
                  "analyte_name": "FSH",
                  "numeric_value": 42.5,
                  "unit": "mIU/mL",
                  "flag": "high",
                  "is_verified_by_user": false
                }
              ]
            }
        """.trimIndent()
        val lab = ApiClient.json.decodeFromString<BackendLabReportDto>(labRaw)
        assertEquals("hormone_panel.pdf", lab.fileName)
        assertEquals(42.5, lab.analytes.first().numericValue, 0.01)

        val medRaw = """
            {
              "id": "med-1",
              "name": "Estradiol Patch",
              "dosage": "50 mcg",
              "frequency": "Twice weekly",
              "category": "hrt",
              "is_active": true,
              "taken_today": true
            }
        """.trimIndent()
        val med = ApiClient.json.decodeFromString<BackendMedicationDto>(medRaw)
        assertEquals("Estradiol Patch", med.name)
        assertTrue(med.takenToday)
    }

    @Test
    fun `test SymptomCodeMapper returns patient friendly names without internal codes`() {
        assertEquals("Hot Flashes", SymptomCodeMapper.labelFor("CORE_VM_HF"))
        assertEquals("Back & Pelvic Ache", SymptomCodeMapper.labelFor("ROT_MSK_BCK"))
        assertEquals("Time to Fall Asleep", SymptomCodeMapper.labelFor("ADAPT_SL_LAT"))
        assertEquals("Hot Flashes", SymptomCodeMapper.labelFor("VM_HF"))
        assertEquals("Early Transition", SymptomCodeMapper.stageLabel("early_perimenopause"))
        assertFalse(SymptomCodeMapper.labelFor("ROT_CUSTOM_CHECK").contains("_"))
    }
}
