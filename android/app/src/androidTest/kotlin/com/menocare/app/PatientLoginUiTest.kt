package com.menocare.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import com.menocare.app.core.theme.MenoCareTheme
import com.menocare.app.ui.auth.LoginScreen
import org.junit.Rule
import org.junit.Test

class PatientLoginUiTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun loginScreenDisplaysMenoCareAndSignIn() {
        composeRule.setContent {
            MenoCareTheme {
                LoginScreen(onLoginSuccess = {})
            }
        }
        composeRule.onNodeWithText("MenoCare").assertIsDisplayed()
        composeRule.onNodeWithText("Sign In").assertIsDisplayed()
        composeRule.onNodeWithText("Create Patient Account").assertIsDisplayed()
    }
}
