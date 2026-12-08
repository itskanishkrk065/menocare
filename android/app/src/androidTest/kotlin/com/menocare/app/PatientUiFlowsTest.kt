package com.menocare.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.menocare.app.core.theme.AccentPalette
import com.menocare.app.core.theme.AppearanceMode
import com.menocare.app.core.theme.MenoCareTheme
import com.menocare.app.core.theme.ThemeUiConfig
import com.menocare.app.ui.patient.BreathingReliefDialog
import com.menocare.app.ui.patient.ClinicalGlossaryScreen
import org.junit.Rule
import org.junit.Test

class PatientUiFlowsTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun breathingReliefDialogShows478TimerAndPauseButton() {
        composeRule.setContent {
            MenoCareTheme(
                themeConfig = ThemeUiConfig(
                    appearanceMode = AppearanceMode.DARK,
                    palette = AccentPalette.BLUSH
                )
            ) {
                BreathingReliefDialog(onDismiss = {})
            }
        }
        composeRule.onNodeWithText("4-7-8 Breathing Relief").assertIsDisplayed()
        composeRule.onNodeWithText("Pause").assertIsDisplayed()
        composeRule.onNodeWithText("Pause").performClick()
        composeRule.onNodeWithText("Resume").assertIsDisplayed()
    }

    @Test
    fun clinicalGlossaryDisplaysCoreTerms() {
        composeRule.setContent {
            MenoCareTheme {
                ClinicalGlossaryScreen()
            }
        }
        composeRule.onNodeWithText("Clinical Science & Glossary").assertIsDisplayed()
        composeRule.onNodeWithText("STRAW+10 Staging").assertIsDisplayed()
        composeRule.onNodeWithText("Menopause Rating Scale (MRS)").assertIsDisplayed()
    }
}
