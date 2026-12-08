package com.menocare.app.core.network

import com.jakewharton.retrofit2.converter.kotlinx.serialization.asConverterFactory
import com.menocare.app.BuildConfig
import com.menocare.app.data.api.MenoCareApiService
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import java.util.concurrent.TimeUnit

object ApiClient {
    @Volatile
    private var currentBaseUrl: String =
        runCatching { TokenManager.getSavedBaseUrl() }.getOrNull() ?: BuildConfig.API_BASE_URL

    val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        encodeDefaults = true
        coerceInputValues = true
    }

    val okHttpClient: OkHttpClient by lazy {
        val builder = OkHttpClient.Builder()
            .addInterceptor(AuthInterceptor())
            // 75s timeouts accommodate Render free-tier ~50s cold starts
            .connectTimeout(75, TimeUnit.SECONDS)
            .readTimeout(75, TimeUnit.SECONDS)
            .writeTimeout(75, TimeUnit.SECONDS)

        if (BuildConfig.DEBUG) {
            val logging = HttpLoggingInterceptor().apply {
                level = HttpLoggingInterceptor.Level.BODY
                redactHeader("Authorization")
            }
            builder.addInterceptor(logging)
        }
        builder.build()
    }

    @Volatile
    private var cachedService: MenoCareApiService? = null

    val service: MenoCareApiService
        get() = cachedService ?: synchronized(this) {
            cachedService ?: buildService(currentBaseUrl).also { cachedService = it }
        }

    private fun buildService(baseUrl: String): MenoCareApiService {
        return Retrofit.Builder()
            .baseUrl(baseUrl)
            .client(okHttpClient)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(MenoCareApiService::class.java)
    }

    fun normalizeApiUrl(raw: String): String {
        val trimmed = raw.trim().trimEnd('/')
        return when {
            trimmed.endsWith("/api/v1") -> "$trimmed/"
            trimmed.contains("/api/v1/") -> if (trimmed.endsWith("/")) trimmed else "$trimmed/"
            else -> "$trimmed/api/v1/"
        }
    }

    fun setBaseUrl(url: String) {
        val normalized = normalizeApiUrl(url)
        currentBaseUrl = normalized
        runCatching { TokenManager.saveBaseUrl(normalized) }
        cachedService = buildService(normalized)
    }

    fun getBaseUrl(): String = currentBaseUrl
}
