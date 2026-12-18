# MenoCare Security & Privacy Audit

**Scope:** Healthcare PHI/PII handling across `android/`, `backend/`, and `frontend/`  
**Audit Basis:** Direct source inspection of `android/app/`, `backend/app/`, and `frontend/src/`

---

## 1. Critical & High-Severity Android Findings (`android/`)

| Severity | Finding | Verified Source Location | Remediation Required |
| :--- | :--- | :--- | :--- |
| **HIGH** | **Unencrypted JWT & Email Storage**: `TokenManager` stores `jwt_token`, `user_role`, `user_id`, `user_name`, `user_email` in plain `SharedPreferences` (`menocare_auth_prefs`). | `android/.../core/network/TokenManager.kt:14-16` | Migrate to `EncryptedSharedPreferences` backed by Android Keystore `MasterKey` (or Keystore AES-GCM + `DataStore`). |
| **HIGH** | **Device/Cloud Backup Exposes Unencrypted Auth**: `android:allowBackup="true"` is set without `fullBackupContent` or `dataExtractionRules` (both XML files contain only commented-out stubs). | `android/app/src/main/AndroidManifest.xml:9`, `res/xml/backup_rules.xml`, `res/xml/data_extraction_rules.xml` | Set `android:allowBackup="false"` (recommended for healthcare PHI) or explicitly exclude auth/DB prefs in both XML rule files. |
| **HIGH** | **Global Cleartext HTTP Enabled**: `android:usesCleartextTraffic="true"` permits plaintext HTTP to any domain in release builds. | `android/app/src/main/AndroidManifest.xml:14` | Remove `usesCleartextTraffic="true"`; add `network_security_config.xml` restricting cleartext solely to `10.0.2.2` / `localhost` in `debug` builds, enforcing HTTPS in `release`. |
| **HIGH** | **Unconditional HTTP Body Logging**: `HttpLoggingInterceptor.Level.BODY` logs `Authorization: Bearer ...` headers and full patient PHI payloads in all builds. | `android/.../core/network/ApiClient.kt:25-27` | Gate logging behind `BuildConfig.DEBUG` and redact `Authorization` header (`logging.redactHeader("Authorization")`). |
| **MEDIUM** | **No 401 Session Expiration / Token Refresh**: `AuthInterceptor` attaches Bearer token but never handles `401 Unauthorized` responses. | `android/.../core/network/AuthInterceptor.kt` | Add an OkHttp `Authenticator` or response interceptor that clears `TokenManager` and emits a global `SessionExpired` navigation event on `401`. |
| **MEDIUM** | **Mock Auth Bypasses in `LoginScreen`**: 1-click sandbox buttons inject `"mock-patient-jwt-token"` and Register dialog creates `"registered-patient-jwt-token"` without backend auth. | `android/.../ui/auth/LoginScreen.kt` | Wire Register to `POST /api/v1/auth/register` and restrict demo/sandbox shortcuts to `BuildConfig.DEBUG`. |
| **MEDIUM** | **No SSL Certificate Pinning / `setBaseUrl` Bug**: No pinning configured; `setBaseUrl()` mutates `customBaseUrl` after `service` (`by lazy`) is already constructed. | `android/.../core/network/ApiClient.kt:14, 37` | Use `BuildConfig.API_BASE_URL` cleanly and configure CertificatePinner for production domain. |
| **LOW** | **PHI in Screen Previews / Screenshots**: Healthcare apps should consider `FLAG_SECURE` option on sensitive views (e.g., Clinical Reports / Labs) or at minimum clear in-memory caches on sign-out. | `MainActivity.kt` | Clear all `ViewModel`/Repository/Room user-scoped caches on Sign Out. |

---

## 2. Backend Security & Privacy Findings Affecting Android (`backend/`)

> Note: Backend code must not be altered silently without explicit approval, but these findings directly affect patient data security and must be tracked.

| Severity | Finding | Verified Source Location | Impact / Recommendation |
| :--- | :--- | :--- | :--- |
| **CRITICAL** | **Hardcoded Neon DB Credentials & JWT Secret Fallback**: `DATABASE_URL` defaults to a live PostgreSQL URI with username/password; `SECRET_KEY` defaults to `"menopause-super-secret-production-key-2026-secure"`. | `backend/app/core/config.py` | Rotate credentials and require env vars in production (no hardcoded secrets in source). |
| **HIGH** | **IDOR / Missing Ownership Checks on Anomalies & Alerts**: `GET /anomalies/patient/{patient_id}`, `POST /anomalies/{id}/acknowledge`, `POST /anomalies/{id}/dismiss`, and `POST /alerts/{id}/acknowledge` only check `get_current_user` without verifying `patient_id` ownership or `PatientDoctorAccess`. | `backend/app/api/v1/clinical_anomalies.py`, `backend/app/api/v1/alerts.py` | Enforce patient ownership or active `PatientDoctorAccess` on every anomaly/alert read and mutation. |
| **HIGH** | **Missing `PatientDoctorAccess` Check on Doctor Notes & Messages**: `POST /doctors/patients/{id}/notes` and `POST /messages/` (doctor role) do not verify an active patient-doctor link. | `backend/app/api/v1/doctors.py`, `backend/app/api/v1/messages.py` | Add `PatientDoctorAccess(status="active")` verification. |
| **HIGH** | **Path Traversal & Unbounded Upload in Labs**: `POST /labs/upload` uses `file.filename` directly without `os.path.basename()` or size cap. | `backend/app/api/v1/labs.py` | Sanitize filename with UUID + strict MIME/size validation (`<= 10 MB`). |
| **MEDIUM** | **JWT Accepted in URL Query String (`?token=`)**: `get_current_user` accepts `token` query param (used by web PDF download), exposing JWTs in logs/history. | `backend/app/api/deps.py`, `frontend/src/api/client.ts:315` | **Android MUST NOT pass JWT in URL query strings.** Download PDFs via `OkHttp` with `Authorization: Bearer` header. |
| **MEDIUM** | **Real Patient Name Sent to Gemini API**: `reports.py:272` passes `patient_pseudonym=f"Patient-{patient.user.full_name}"` to external `AISummarizationGateway`. | `backend/app/api/v1/reports.py:272` | Replace with non-PII pseudonym (`Patient-${patient.id.take(8)}`) before external LLM calls. |
| **MEDIUM** | **Permissive CORS (`*` + `allow_credentials=True`)**: Configured in `main.py`. | `backend/app/main.py` | Restrict `BACKEND_CORS_ORIGINS` to explicit origins in production. |

---

## 3. Android Privacy & Data Lifecycle Checklist

- **Sign Out Cleanup**: Must wipe `EncryptedSharedPreferences`, any cached PDFs in `cacheDir`, and any local `Room` / `DataStore` user-scoped entries (such as daily trigger logs).
- **Lab & PDF File Handling**: Use `FileProvider` with `cache-path` for sharing/viewing downloaded PDFs; never write PHI PDFs to public external storage (`Downloads/` without user explicit export action).
- **Voice Input**: Prefer Android system `RecognizerIntent` (or explicit user-triggered mic permission) with clear disclosure before sending transcript text to `/api/v1/symptoms/classify`.
