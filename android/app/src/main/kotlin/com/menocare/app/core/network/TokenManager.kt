package com.menocare.app.core.network

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.menocare.app.MenoCareApplication

object TokenManager {
    private const val ENCRYPTED_PREFS_NAME = "menocare_secure_auth_prefs"
    private const val LEGACY_PREFS_NAME = "menocare_auth_prefs"
    private const val KEY_TOKEN = "jwt_token"
    private const val KEY_USER_ROLE = "user_role"
    private const val KEY_USER_ID = "user_id"
    private const val KEY_PROFILE_ID = "profile_id"
    private const val KEY_USER_NAME = "user_name"
    private const val KEY_USER_EMAIL = "user_email"
    private const val KEY_BASE_URL = "api_base_url"

    private val prefs: SharedPreferences by lazy {
        val context = MenoCareApplication.instance
        // Clear any legacy unencrypted prefs from earlier builds
        context.getSharedPreferences(LEGACY_PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            ENCRYPTED_PREFS_NAME,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    fun saveToken(token: String) {
        prefs.edit().putString(KEY_TOKEN, token).apply()
    }

    fun getToken(): String? = prefs.getString(KEY_TOKEN, null)

    fun saveUserData(
        role: String,
        name: String,
        email: String,
        userId: String = "",
        profileId: String = ""
    ) {
        prefs.edit()
            .putString(KEY_USER_ROLE, role)
            .putString(KEY_USER_NAME, name)
            .putString(KEY_USER_EMAIL, email)
            .putString(KEY_USER_ID, userId)
            .putString(KEY_PROFILE_ID, profileId)
            .apply()
    }

    fun getUserRole(): String? = prefs.getString(KEY_USER_ROLE, null)
    fun getUserName(): String? = prefs.getString(KEY_USER_NAME, null)
    fun getUserEmail(): String? = prefs.getString(KEY_USER_EMAIL, null)
    fun getUserId(): String? = prefs.getString(KEY_USER_ID, null)?.takeIf { it.isNotBlank() }
    fun getProfileId(): String? = prefs.getString(KEY_PROFILE_ID, null)?.takeIf { it.isNotBlank() }

    fun saveBaseUrl(url: String) {
        prefs.edit().putString(KEY_BASE_URL, url).apply()
    }

    fun getSavedBaseUrl(): String? = prefs.getString(KEY_BASE_URL, null)?.takeIf { it.isNotBlank() }

    fun clear() {
        val savedUrl = getSavedBaseUrl()
        prefs.edit().clear().apply()
        if (savedUrl != null) saveBaseUrl(savedUrl)
    }
}
