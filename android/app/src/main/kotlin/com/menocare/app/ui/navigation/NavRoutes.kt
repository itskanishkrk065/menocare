package com.menocare.app.ui.navigation

sealed class Screen(val route: String) {
    // Auth & Onboarding
    data object Login : Screen("login")
    data object RegisterWizard : Screen("register_wizard")
    data object OnboardingWizard : Screen("onboarding_wizard")

    // Patient Primary Tabs & Flows
    data object PatientOverview : Screen("patient_overview")
    data object PatientTrends : Screen("patient_trends")
    data object PatientCare : Screen("patient_care")
    data object PatientCalendar : Screen("patient_calendar")
    data object PatientLabs : Screen("patient_labs")
    data object PatientTelehealth : Screen("patient_telehealth")
    data object PatientChat : Screen("patient_chat")

    // New Migrated Patient Destinations
    data object PatientInsights : Screen("patient_insights")
    data object HealthJourney : Screen("health_journey")
    data object CareCompanion : Screen("care_companion")
    data object SymptomsAndFactors : Screen("symptoms_factors")
    data object ClinicalReports : Screen("clinical_reports")
    data object MyMenoCareSettings : Screen("my_menocare_settings")
    data object ClinicalGlossary : Screen("clinical_glossary")

    // Doctor Tabs (preserved)
    data object DoctorCommand : Screen("doctor_command")
    data object DoctorCohort : Screen("doctor_cohort")
    data object DoctorDossier : Screen("doctor_dossier/{patientId}") {
        fun createRoute(patientId: String) = "doctor_dossier/$patientId"
    }
    data object DoctorVisits : Screen("doctor_visits")
    data object DoctorDiagnostics : Screen("doctor_diagnostics")
    data object DoctorChat : Screen("doctor_chat")
}
