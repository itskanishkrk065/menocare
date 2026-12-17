package com.menocare.app

import android.app.Application
import com.menocare.app.core.theme.ThemePreferences
import com.menocare.app.data.local.TriggerFactorsStore
import com.menocare.app.data.repository.MenoCareRepository

class AppContainer(application: Application) {
    val repository: MenoCareRepository by lazy { MenoCareRepository() }
    val themePreferences: ThemePreferences by lazy { ThemePreferences(application) }
    val triggerFactorsStore: TriggerFactorsStore by lazy { TriggerFactorsStore(application) }
}

class MenoCareApplication : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        instance = this
        container = AppContainer(this)
    }

    companion object {
        lateinit var instance: MenoCareApplication
            private set
    }
}
