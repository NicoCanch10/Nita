export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  flag: string;
  country: string;
}

export interface Translations {
  months: string[];
  daysShort: string[];
  appTitle: string;
  monthYear: string;
  previousMonth: string;
  nextMonth: string;
  
  // Navigation Tabs
  tabAll: string;
  tabJars: string;
  tabFixed: string;
  tabDaily: string;
  tabExtraIncomes: string;
  
  // Metric Cards
  netIncome: string;
  confirmAmount: string;
  cancel: string;
  variableExpenses: string;
  percentOfIncome: string;
  shortcuts: string;
  adjustSavingsSlider: string;
  
  // Savings Bar
  savingsBarTitle: string;
  savingsAmountLabel: string;
  savingsRateLabel: string;
  
  // 5 Jars Section
  fiveJarsTitle: string;
  fourJarsTitle: string;
  extraDaysLabel: string;
  extraDaysFirst: string;
  extraDaysLast: string;
  inProgress: string;
  available: string;
  leftover: string;
  zeroBalance: string;
  overBudget: string;
  spent: string;
  assignedAmount: string;
  noExtraDays: string;
  daysUnitSingular: string;
  daysUnitPlural: string;
  extraDaysFormula: string;
  weeklyJarFormula: string;
  jarExtraDaysTitle: string;
  jarWeekPrefix: string;
  jarOverbudgetPromptTitle: string;
  jarOverbudgetConfirmBtn: string;
  jarOverbudgetDismissBtn: string;
  jarOverbudgetRevertBtn: string;
  jarAdjustedPositive: string;
  jarAdjustedNegative: string;
  
  // Fixed Expenses Section
  fixedExpensesTitleLine1: string;
  fixedExpensesTitleLine2: string;
  fixedTotalMonthly: string;
  paidStatus: string;
  pendingStatus: string;
  expenseConceptPlaceholder: string;
  dueDatePlaceholder: string;
  addButton: string;
  filterAll: string;
  filterPending: string;
  filterPaid: string;
  searchFixedPlaceholder: string;
  markPaid: string;
  markPending: string;
  deleteExpense: string;
  saveChanges: string;
  noFixedExpenses: string;
  noMatchingFixed: string;
  dueDayShort: string;
  customCategoryTag: string;
  categoriesAndColorsBtn: string;
  
  // Daily Expenses Section
  dailyExpensesTitle: string;
  totalSpent: string;
  dailyAverage: string;
  perDay: string;
  descPlaceholder: string;
  searchDailyPlaceholder: string;
  allCategoriesFilter: string;
  noDailyExpenses: string;
  noMatchingDaily: string;
  
  // Extra Incomes Section
  extraIncomesTitle: string;
  totalExtraIncome: string;
  searchExtraIncomesPlaceholder: string;
  noExtraIncomes: string;
  noMatchingExtraIncomes: string;
  addExtraIncomeModalTitle: string;
  editExtraIncomeModalTitle: string;
  submitExtraIncomeBtn: string;
  editExtraIncomeTooltip: string;
  deleteExtraIncomeTooltip: string;
  extraIncomeShortLabel: string;
  extraIncomeImpactFieldLabel: string;
  extraIncomeImpactJarLabel: string;
  extraIncomeImpactIncomeLabel: string;
  extraIncomeImpactJarHint: string;
  extraIncomeImpactIncomeHint: string;
  extraIncomeSelectJarLabel: string;
  extraIncomeSelectJarPlaceholder: string;
  
  // Due Alert Banner & Notifications
  alertDueTodayTitle: string;
  alertDueSoonTitle: string;
  alertDueBothTitle: string;
  markPaidBtn: string;
  dismissAlert: string;
  notificationsTitle: string;
  noUpcomingDues: string;
  upcomingCountTitle: string;
  enableNotificationsPrompt: string;
  enableNotificationsBtn: string;
  daysBeforeDue: string;
  dueTodayNotice: string;
  
  // Settings Menu
  settingsTitle: string;
  settingsSubtitle: string;
  visualTheme: string;
  whiteMode: string;
  darkMode: string;
  currencyFormat: string;
  appLanguage: string;
  dueAlertsTitle: string;
  dueAlertsSubtitle: string;
  alertAdvanceLabel: string;
  daysInAdvanceUnit: string;
  alertsDisabledNotice: string;
  alertScheduleNote: string;
  downloadAppTitle: string;
  appUpdatesTitle: string;
  newVersionAvailable: string;
  updateNowBtn: string;
  checkForUpdatesBtn: string;
  checkingBtn: string;
  autoUpdateNotice: string;
  guideTutorialBtn: string;
  dayBeforeSingular: string;
  dayBeforePlural: string;
  subtractDayTitle: string;
  addDayTitle: string;
  resetMonthSectionTitle: string;
  resetMonthBtn: string;
  resetMonthModalTitle: string;
  resetMonthConfirmDesc: string;
  resetMonthConfirmBtn: string;
  
  // Onboarding & Modals
  closeModal: string;
  stepNext: string;
  stepPrev: string;
  stepFinish: string;
  stepOf: string;
  
  // Category Manager Modal
  catManagerTitle: string;
  catManagerSubtitle: string;
  createNewCat: string;
  catNamePlaceholder: string;
  chooseColor: string;
  existingCats: string;
  cannotDeleteDefaultCat: string;
  
  // Footer & Misc
  copyPreviousMonthTitle: string;
  copyPreviousMonthBtn: string;
  confirmCopy: string;
  noPreviousMonthData: string;
  understood: string;

  // Auth & Loading
  authTagline: string;
  authSecureLoginLoading: string;
  authSyncingFinances: string;
  authOfflineTitle: string;
  authOfflineDesc: string;
  authConnectingGoogle: string;
  authContinueGoogle: string;
  authOrWithCredentials: string;
  authSignInTab: string;
  authRegisterTab: string;
  authUsernameLabel: string;
  authUsernamePlaceholder: string;
  authUsernameHint: string;
  authPasswordLabel: string;
  authPasswordHint: string;
  authPassReqLength: string;
  authPassReqCase: string;
  authPassReqNumber: string;
  authPassReqSymbol: string;
  authPassReqNotCommon: string;
  authConfirmPasswordLabel: string;
  authSigningInBtn: string;
  authCreatingAccountBtn: string;
  authOrAlso: string;
  authContinueGuest: string;
  authWhySignInTitle: string;
  authWhySignInDesc: string;
  authErrGoogle: string;
  authErrMissingUsername: string;
  authErrMissingPassword: string;
  authErrInvalidUsername: string;
  authErrInvalidPassword: string;
  authErrPasswordsMismatch: string;
  authErrSignIn: string;
  authErrCreateAccount: string;
  authLoginIdentifierLabel: string;
  authLoginIdentifierPlaceholder: string;
  authRecoveryEmailLabel: string;
  authRecoveryEmailOptionalHint: string;
  authForgotPasswordLink: string;
  authResetTitle: string;
  authResetDesc: string;
  authResetEmailLabel: string;
  authResetEmailPlaceholder: string;
  authResetSendBtn: string;
  authResetSendingBtn: string;
  authBackToLoginBtn: string;
  authBackToAppBtn: string;
  authResetNewPassTitle: string;
  authResetNewPassDesc: string;
  authResetConfirmBtn: string;
  authResetConfirmSuccess: string;
  authErrMissingIdentifier: string;

  // Header Greeting & Guest Banner
  headerGreeting: string;
  guestBannerTitle: string;
  guestBannerDesc: string;
  guestBannerAction: string;

  // App Toast & Summary Bar
  appAutoUpdatedToast: string;
  mobileNavAria: string;

  // Settings Account, Sync, Password, Updates & Version
  settingsButtonTitle: string;
  settingsButtonAria: string;
  toggleAlertsOnTitle: string;
  toggleAlertsOffTitle: string;
  updatingNita: string;
  forceCleanReloadBtn: string;
  accountSyncTitle: string;
  statusOnlineBadge: string;
  statusOfflineBadge: string;
  statusSyncErrorBadge: string;
  statusPendingSyncBadge: string;
  statusLocalModeBadge: string;
  accountUserLabel: string;
  accountUserFallback: string;
  accountEmailLabel: string;
  accountStatusLabel: string;
  accountSyncActive: string;
  accountSavedLocal: string;
  accountSyncError: string;
  accountPendingSyncStatus: string;
  accountSyncingCloud: string;
  accountSyncNowBtn: string;
  accountChangePasswordBtn: string;
  accountHidePasswordBtn: string;
  accountPasswordOfflineWarn: string;
  accountCurrentPassword: string;
  accountNewPasswordLabel: string;
  accountConfirmNewPassword: string;
  accountUpdatingPasswordBtn: string;
  accountSaveNewPasswordBtn: string;
  accountPasswordMissingCurrent: string;
  accountPasswordInvalidNew: string;
  accountPasswordMismatch: string;
  accountPasswordUpdated: string;
  accountPasswordFailed: string;
  accountRecoveryEmailBtn: string;
  accountHideRecoveryEmailBtn: string;
  accountRecoveryStatusLabel: string;
  accountRecoveryVerified: string;
  accountRecoveryPending: string;
  accountRecoveryMissing: string;
  accountRecoveryInputLabel: string;
  accountRecoveryHint: string;
  accountSaveRecoveryBtn: string;
  accountSavingRecoveryBtn: string;
  accountRecoverySentSuccess: string;
  accountResendVerificationBtn: string;
  accountVerificationResent: string;
  accountRefreshVerificationBtn: string;
  accountSignOutBtn: string;
  accountGuestHeading: string;
  accountGuestDesc: string;
  accountSignInCreateBtn: string;
  versionLabel: string;

  // Expense Modals & Tooltips
  addExpenseTriggerBtn: string;
  addFixedModalTitle: string;
  editFixedModalTitle: string;
  addDailyModalTitle: string;
  editDailyModalTitle: string;
  conceptFieldLabel: string;
  descriptionFieldLabel: string;
  amountFieldLabel: string;
  categoryFieldLabel: string;
  dateFieldLabel: string;
  submitExpenseBtn: string;
  saveChangesBtn: string;
  deleteBtnLabel: string;
  editFixedTooltip: string;
  editDailyTooltip: string;
  colorTagTitle: string;
  optionalSuffix: string;

  // Five Jars Overbudget, Tooltips & Calendar Formulas
  daysRangeTemplate: string;
  noExtraDaysFormula: string;
  extraDaysStartTooltip: string;
  extraDaysEndTooltip: string;
  jarPromptJarLabel: string;
  jarPromptAssignedLabel: string;
  jarPromptSpentLabel: string;
  jarPromptExcessLabel: string;
  jarAdjustExplainHeading: string;
  jarAdjustExplainSameMonth: string;
  jarAdjustExplainNextMonth: string;
  jarAdjustSuccessSameMonth: string;
  jarAdjustSuccessNextMonth: string;
  jarOtherExceededLabel: string;
  jarUndoBtn: string;
  jarCardExcessLabel: string;
  jarAdjustNextBtn: string;
  jarActiveRedistributionsNotice: string;
  jarActiveRedistributionsNextMonth: string;

  // Sync Conflict Resolution
  conflictBannerTitle: string;
  conflictBannerDesc: string;
  conflictResolveBtn: string;
  conflictModalTitle: string;
  conflictModalSubtitle: string;
  conflictLocalVersion: string;
  conflictRemoteVersion: string;
  conflictKeepLocalBtn: string;
  conflictUseRemoteBtn: string;
  conflictIncomeLabel: string;
  conflictSavingsLabel: string;
  conflictFixedLabel: string;
  conflictVariableLabel: string;
  conflictExtraIncomesLabel: string;
  conflictItemsCount: string;
  conflictDetectedAtLabel: string;
  conflictResolvingBtn: string;
  conflictResolveError: string;

  // PWA Update Status Messages
  pwaUpdateReady: string;
  pwaUpdateFound: string;
  pwaUpToDate: string;
  pwaUpdateCheckedOk: string;
  pwaUpdatingProgress: string;
  pwaClearingCache: string;

  // Offline Mode Indicator Banner
  offlineBannerTitle: string;
  offlineBannerDesc: string;
  offlineBannerPending: string;
}
