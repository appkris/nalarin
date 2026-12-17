package com.appvkotest

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.appvkotest.data.DataStoreProfileCache
import com.appvkotest.data.KeystoreTokenStore
import com.appvkotest.data.NetworkClientFactory
import com.appvkotest.data.NetworkPsychotestRepository
import com.appvkotest.data.OfflineFirstLearningRepository
import com.appvkotest.data.local.LearningLocalDatabase
import com.appvkotest.ui.AppRoute
import com.appvkotest.ui.LearningEngineViewModel
import com.appvkotest.ui.OnboardingUiState
import com.appvkotest.ui.OnboardingViewModel
import com.appvkotest.ui.TestPlayViewModel
import com.appvkotest.ui.screens.*
import com.appvkotest.ui.theme.StageThemeProvider

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        val tokenStore = KeystoreTokenStore(applicationContext)
        val profileCache = DataStoreProfileCache(applicationContext)
        val api = NetworkClientFactory.createApi(tokenStore)
        val repository = NetworkPsychotestRepository(api, tokenStore, profileCache)
        val localDb = LearningLocalDatabase(applicationContext)
        val learningRepository = OfflineFirstLearningRepository(api, localDb, tokenStore)

        setContent {
            val vm: OnboardingViewModel = viewModel(
                factory = object : ViewModelProvider.Factory {
                    @Suppress("UNCHECKED_CAST")
                    override fun <T : ViewModel> create(modelClass: Class<T>): T =
                        OnboardingViewModel(repository) as T
                },
            )
            val testVm: TestPlayViewModel = viewModel(
                factory = object : ViewModelProvider.Factory {
                    @Suppress("UNCHECKED_CAST")
                    override fun <T : ViewModel> create(modelClass: Class<T>): T =
                        TestPlayViewModel(repository) as T
                },
            )
            val learningVm: LearningEngineViewModel = viewModel(
                factory = object : ViewModelProvider.Factory {
                    @Suppress("UNCHECKED_CAST")
                    override fun <T : ViewModel> create(modelClass: Class<T>): T =
                        LearningEngineViewModel(learningRepository) as T
                },
            )
            val state by vm.uiState.collectAsState()
            AppVkoTestRoot(state = state, vm = vm, testVm = testVm, learningVm = learningVm)
        }
    }
}

@Composable
fun AppVkoTestRoot(
    state: OnboardingUiState,
    vm: OnboardingViewModel,
    testVm: TestPlayViewModel? = null,
    learningVm: LearningEngineViewModel? = null,
) {
    val navController = rememberNavController()
    val testState by testVm?.uiState?.collectAsState() ?: remember { mutableStateOf(com.appvkotest.ui.TestPlayUiState()) }
    val learningState by learningVm?.uiState?.collectAsState() ?: remember { mutableStateOf(com.appvkotest.ui.LearningEngineUiState()) }

    LaunchedEffect(state.route) {
        if (state.route == AppRoute.HOME_STUB) {
            testVm?.loadProgress()
        }
        val target = state.route.name
        if (navController.currentDestination?.route != target) {
            navController.navigate(target) {
                popUpTo(navController.graph.id) { inclusive = true }
                launchSingleTop = true
            }
        }
    }

    val backTarget: AppRoute? = when (state.route) {
        AppRoute.O2 -> AppRoute.O1
        AppRoute.O3 -> AppRoute.O2
        AppRoute.O4 -> AppRoute.O2
        AppRoute.O5 -> AppRoute.O4
        AppRoute.O6 -> AppRoute.O4
        AppRoute.O7 -> AppRoute.O6
        AppRoute.LEVEL_MAP, AppRoute.HISTORY, AppRoute.SETTINGS, AppRoute.STAGE_DONE -> AppRoute.HOME_STUB
        AppRoute.SESSION_REVIEW -> AppRoute.HISTORY
        AppRoute.STAGE_CONFIRM -> AppRoute.SETTINGS
        AppRoute.TEST_PLAY, AppRoute.RESULT -> AppRoute.LEVEL_MAP
        else -> null
    }
    BackHandler(enabled = backTarget != null) {
        if (state.route == AppRoute.TEST_PLAY) {
            testVm?.cancelTimer()
        }
        backTarget?.let { vm.goTo(it) }
    }

    StageThemeProvider(stage = state.selectedStage) {
        Surface(
            modifier = Modifier.fillMaxSize(),
            color = MaterialTheme.colorScheme.background,
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .safeDrawingPadding()
                    .padding(20.dp),
            ) {
                NavHost(navController = navController, startDestination = AppRoute.LOADING.name) {
                    composable(AppRoute.LOADING.name) {
                        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator()
                        }
                    }
                    composable(AppRoute.LEARNING_ENGINE.name) {
                        if (learningVm != null) {
                            LearningEngineHost(
                                state = learningState,
                                vm = learningVm,
                                onOpenLegacySettings = { vm.goTo(AppRoute.SETTINGS) },
                            )
                        }
                    }
                    composable(AppRoute.O1.name) { OnboardingO1Welcome { vm.goTo(AppRoute.O2) } }
                    composable(AppRoute.O2.name) {
                        OnboardingO2BirthYear(
                            initialYear = state.birthYear,
                            errorMessage = state.errorMessage,
                            isBusy = state.isBusy,
                            onBack = { vm.goTo(AppRoute.O1) },
                            onNext = { vm.submitAge(it) },
                        )
                    }
                    composable(AppRoute.O3.name) { OnboardingO3Consent(state, vm) }
                    composable(AppRoute.O4.name) { OnboardingO4Stage(state, vm) }
                    composable(AppRoute.O5.name) { OnboardingO5Grade(state, vm) }
                    composable(AppRoute.O6.name) { OnboardingO6Profile(state, vm) }
                    composable(AppRoute.O7.name) { OnboardingO7Placement(state, vm) }
                    composable(AppRoute.PLACEMENT_TEST.name) { PlacementTestScreen(state, vm) }
                    composable(AppRoute.O8.name) { OnboardingO8Ready(state, vm) }
                    composable(AppRoute.HOME_STUB.name) {
                        if (testVm != null) {
                            HomeScreen(
                                onboardingState = state,
                                testState = testState,
                                onboardingVm = vm,
                                testVm = testVm,
                                onOpenLevelMap = { vm.goTo(AppRoute.LEVEL_MAP) },
                                onStartLevel = { cat, lv ->
                                    testVm.startLevelSession(cat, lv) { vm.goTo(AppRoute.TEST_PLAY) }
                                },
                                onOpenHistory = {
                                    testVm.loadHistory()
                                    vm.goTo(AppRoute.HISTORY)
                                },
                            )
                        } else {
                            HomeStubScreen(state, vm)
                        }
                    }
                    composable(AppRoute.LEVEL_MAP.name) {
                        val cat = testState.selectedCategory
                        val unlocked = testState.progress?.levels?.get(cat) ?: 0
                        val stars = testState.progress?.levelStars?.get(cat) ?: emptyMap()
                        LevelMapScreen(
                            categoryCode = cat,
                            unlockedLevel = unlocked,
                            starsMap = stars,
                            onBack = { vm.goTo(AppRoute.HOME_STUB) },
                            onSelectLevel = { lv ->
                                testVm?.startLevelSession(cat, lv) { vm.goTo(AppRoute.TEST_PLAY) }
                            },
                        )
                    }
                    composable(AppRoute.TEST_PLAY.name) {
                        if (testVm != null) {
                            QuestionScreen(
                                state = testState,
                                vm = testVm,
                                stage = state.selectedStage,
                                grade = state.profile?.grade,
                                onBackToMap = { vm.goTo(AppRoute.LEVEL_MAP) },
                                onResultReady = { vm.goTo(AppRoute.RESULT) },
                            )
                        }
                    }
                    composable(AppRoute.RESULT.name) {
                        ResultScreen(
                            onboardingState = state,
                            testState = testState,
                            onBackToMap = { vm.goTo(AppRoute.LEVEL_MAP) },
                            onBackToHome = { vm.goTo(AppRoute.HOME_STUB) },
                        )
                    }
                    composable(AppRoute.HISTORY.name) {
                        HistoryScreen(
                            testState = testState,
                            onBack = { vm.goTo(AppRoute.HOME_STUB) },
                            onRetry = { testVm?.loadHistory() },
                            onOpenReview = { sessionId ->
                                testVm?.loadSessionReview(sessionId)
                                vm.goTo(AppRoute.SESSION_REVIEW)
                            },
                            onPracticeCategory = { cat ->
                                testVm?.selectCategory(cat)
                                vm.goTo(AppRoute.LEVEL_MAP)
                            },
                        )
                    }
                    composable(AppRoute.SESSION_REVIEW.name) {
                        SessionReviewScreen(
                            testState = testState,
                            onBack = { vm.goTo(AppRoute.HISTORY) },
                        )
                    }
                    composable(AppRoute.SETTINGS.name) { SettingsScreen(state, vm) }
                    composable(AppRoute.STAGE_CONFIRM.name) { StageChangeConfirmScreen(state, vm) }
                    composable(AppRoute.STAGE_DONE.name) { StageDoneScreen(state, vm) }
                }
            }
        }
    }
}
