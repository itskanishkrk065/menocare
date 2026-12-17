package com.menocare.app

import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScaffoldDefaults
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.menocare.app.core.network.SessionManager
import com.menocare.app.core.network.TokenManager
import com.menocare.app.core.theme.MenoCareTheme
import com.menocare.app.core.theme.ThemeUiConfig
import com.menocare.app.ui.auth.LoginScreen
import com.menocare.app.ui.auth.OnboardingWizardScreen
import com.menocare.app.ui.auth.RegisterWizardScreen
import com.menocare.app.ui.components.DoctorBottomNavBar
import com.menocare.app.ui.components.MenoCareTopBar
import com.menocare.app.ui.components.PatientBottomNavBar
import com.menocare.app.ui.doctor.*
import com.menocare.app.ui.navigation.Screen
import com.menocare.app.ui.patient.*
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val container = (application as MenoCareApplication).container

        setContent {
            val themeConfig by container.themePreferences.themeConfig.collectAsState(initial = ThemeUiConfig())
            MenoCareTheme(themeConfig = themeConfig) {
                val navController = rememberNavController()
                val navBackStackEntry by navController.currentBackStackEntryAsState()
                val currentRoute = navBackStackEntry?.destination?.route ?: Screen.Login.route
                val scope = rememberCoroutineScope()

                var userRole by remember { mutableStateOf(TokenManager.getUserRole() ?: "patient") }
                var userName by remember { mutableStateOf(TokenManager.getUserName()) }
                var strawStage by remember { mutableStateOf<String?>(null) }
                var refreshTrigger by remember { mutableIntStateOf(0) }

                var isCheckInOpen by remember { mutableStateOf(false) }
                var isMoreDrawerOpen by remember { mutableStateOf(false) }
                var isMrsOpen by remember { mutableStateOf(false) }
                var isBreathingOpen by remember { mutableStateOf(false) }

                fun signOut() {
                    val uid = TokenManager.getUserId()
                    TokenManager.clear()
                    scope.launch {
                        uid?.let { container.triggerFactorsStore.clearUser(it) }
                    }
                    userRole = "patient"
                    userName = null
                    strawStage = null
                    navController.navigate(Screen.Login.route) {
                        popUpTo(0) { inclusive = true }
                    }
                }

                LaunchedEffect(Unit) {
                    SessionManager.sessionExpired.collectLatest {
                        Toast.makeText(
                            this@MainActivity,
                            "Your session expired. Please sign in again.",
                            Toast.LENGTH_SHORT
                        ).show()
                        signOut()
                    }
                }

                LaunchedEffect(userRole, TokenManager.getToken(), refreshTrigger) {
                    if (TokenManager.getToken() != null && userRole == "patient") {
                        userName = TokenManager.getUserName()
                        container.repository.getPatientProfile().onSuccess { profile ->
                            strawStage = profile.strawStage
                        }
                    }
                }

                val isAuthRoute = currentRoute == Screen.Login.route ||
                    currentRoute == Screen.RegisterWizard.route ||
                    currentRoute == Screen.OnboardingWizard.route

                val primaryPatientRoutes = setOf(
                    Screen.PatientOverview.route,
                    Screen.PatientTrends.route,
                    Screen.PatientCare.route
                )
                val showBack = userRole == "patient" && !isAuthRoute && currentRoute !in primaryPatientRoutes

                Scaffold(
                    modifier = Modifier.fillMaxSize(),
                    topBar = {
                        if (!isAuthRoute) {
                            val title = if (userRole == "doctor") "MenoCare Clinical Suite" else "MenoCare"
                            val subtitle = userName ?: if (userRole == "doctor") "Clinician" else "Patient Portal"

                            MenoCareTopBar(
                                title = title,
                                subtitle = subtitle,
                                strawStage = if (userRole == "patient") strawStage else null,
                                showBackButton = showBack,
                                onBackClick = { navController.popBackStack() },
                                onSettingsClick = if (userRole == "patient") {
                                    { navController.navigate(Screen.MyMenoCareSettings.route) }
                                } else null,
                                onSignOutClick = { signOut() }
                            )
                        }
                    },
                    bottomBar = {
                        if (!isAuthRoute) {
                            if (userRole == "doctor") {
                                DoctorBottomNavBar(
                                    currentRoute = currentRoute,
                                    onNavigate = { route -> navController.navigate(route) }
                                )
                            } else {
                                PatientBottomNavBar(
                                    currentRoute = currentRoute,
                                    onNavigate = { route ->
                                        navController.navigate(route) {
                                            launchSingleTop = true
                                        }
                                    },
                                    onOpenCheckIn = { isCheckInOpen = true },
                                    onOpenMore = { isMoreDrawerOpen = true }
                                )
                            }
                        }
                    }
                ) { innerPadding ->
                    NavHost(
                        navController = navController,
                        startDestination = if (TokenManager.getToken() != null) {
                            if (userRole == "doctor") Screen.DoctorCommand.route else Screen.PatientOverview.route
                        } else {
                            Screen.Login.route
                        },
                        enterTransition = {
                            fadeIn(animationSpec = tween(if (themeConfig.reducedMotion) 0 else 180))
                        },
                        exitTransition = {
                            fadeOut(animationSpec = tween(if (themeConfig.reducedMotion) 0 else 140))
                        },
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(innerPadding)
                    ) {
                        // --- AUTH & ONBOARDING ---
                        composable(Screen.Login.route) {
                            LoginScreen(
                                onLoginSuccess = { role ->
                                    userRole = role
                                    userName = TokenManager.getUserName()
                                    val target = if (role == "doctor") Screen.DoctorCommand.route else Screen.PatientOverview.route
                                    navController.navigate(target) {
                                        popUpTo(Screen.Login.route) { inclusive = true }
                                    }
                                },
                                onNavigateToRegister = {
                                    navController.navigate(Screen.RegisterWizard.route)
                                }
                            )
                        }

                        composable(Screen.RegisterWizard.route) {
                            RegisterWizardScreen(
                                onBackToLogin = { navController.popBackStack() },
                                onRegistrationSuccess = {
                                    userRole = "patient"
                                    userName = TokenManager.getUserName()
                                    navController.navigate(Screen.OnboardingWizard.route) {
                                        popUpTo(Screen.Login.route) { inclusive = true }
                                    }
                                }
                            )
                        }

                        composable(Screen.OnboardingWizard.route) {
                            OnboardingWizardScreen(
                                onFinished = {
                                    navController.navigate(Screen.PatientOverview.route) {
                                        popUpTo(Screen.OnboardingWizard.route) { inclusive = true }
                                    }
                                }
                            )
                        }

                        // --- PATIENT ROUTES ---
                        composable(Screen.PatientOverview.route) {
                            PatientDashboardScreen(
                                onNavigate = { route -> navController.navigate(route) },
                                onOpenCheckIn = { isCheckInOpen = true },
                                onOpenMrs = { isMrsOpen = true },
                                onOpenBreathing = { isBreathingOpen = true },
                                refreshTrigger = refreshTrigger
                            )
                        }

                        composable(Screen.PatientTrends.route) {
                            PatientTrendsScreen(
                                onNavigate = { route -> navController.navigate(route) }
                            )
                        }

                        composable(Screen.PatientInsights.route) {
                            PatientInsightsScreen()
                        }

                        composable(Screen.PatientCare.route) {
                            PatientCareScreen()
                        }

                        composable(Screen.PatientCalendar.route) {
                            PatientCalendarScreen()
                        }

                        composable(Screen.PatientLabs.route) {
                            PatientLabsScreen()
                        }

                        composable(Screen.PatientTelehealth.route) {
                            PatientTelehealthScreen()
                        }

                        composable(Screen.PatientChat.route) {
                            PatientChatScreen()
                        }

                        composable(Screen.HealthJourney.route) {
                            HealthJourneyScreen()
                        }

                        composable(Screen.CareCompanion.route) {
                            CareCompanionScreen()
                        }

                        composable(Screen.SymptomsAndFactors.route) {
                            SymptomsAndFactorsScreen()
                        }

                        composable(Screen.ClinicalReports.route) {
                            ClinicalReportsScreen()
                        }

                        composable(Screen.MyMenoCareSettings.route) {
                            MyMenoCareSettingsScreen(onSignOut = { signOut() })
                        }

                        composable(Screen.ClinicalGlossary.route) {
                            ClinicalGlossaryScreen()
                        }

                        // --- DOCTOR ROUTES (preserved) ---
                        composable(Screen.DoctorCommand.route) {
                            DoctorDashboardScreen(
                                onNavigate = { route -> navController.navigate(route) }
                            )
                        }

                        composable(Screen.DoctorCohort.route) {
                            CohortDirectoryScreen(
                                onSelectPatient = { patientId ->
                                    navController.navigate(Screen.DoctorDossier.createRoute(patientId))
                                }
                            )
                        }

                        composable(Screen.DoctorDossier.route) { backStackEntry ->
                            val patientId = backStackEntry.arguments?.getString("patientId") ?: "118D96BF"
                            PatientDossierScreen(
                                patientId = patientId,
                                onNavigateBack = { navController.navigate(Screen.DoctorCohort.route) }
                            )
                        }

                        composable(Screen.DoctorVisits.route) {
                            ConsultationsScreen()
                        }

                        composable(Screen.DoctorDiagnostics.route) {
                            DiagnosticsScreen()
                        }

                        composable(Screen.DoctorChat.route) {
                            DoctorChatScreen()
                        }
                    }

                    // --- MODAL SHEETS & DIALOGS ---
                    if (isCheckInOpen) {
                        AdaptiveCheckInSheet(
                            onDismiss = { isCheckInOpen = false },
                            onSubmitSuccess = {
                                isCheckInOpen = false
                                refreshTrigger++
                                Toast.makeText(
                                    this@MainActivity,
                                    "Daily check-in saved successfully!",
                                    Toast.LENGTH_SHORT
                                ).show()
                            }
                        )
                    }

                    if (isMoreDrawerOpen) {
                        MoreDrawerSheet(
                            onDismiss = { isMoreDrawerOpen = false },
                            onNavigate = { route -> navController.navigate(route) },
                            onOpenMrs = { isMrsOpen = true },
                            onOpenBreathing = { isBreathingOpen = true },
                            onSignOut = { signOut() }
                        )
                    }

                    if (isBreathingOpen) {
                        BreathingReliefDialog(onDismiss = { isBreathingOpen = false })
                    }

                    if (isMrsOpen) {
                        MrsAssessmentDialog(
                            onDismiss = { isMrsOpen = false },
                            onCompleted = {
                                refreshTrigger++
                                Toast.makeText(
                                    this@MainActivity,
                                    "Baseline MRS updated!",
                                    Toast.LENGTH_SHORT
                                ).show()
                            }
                        )
                    }
                }
            }
        }
    }
}
