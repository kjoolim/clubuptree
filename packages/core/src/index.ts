/** @clubuptree/core — 순수 도메인 로직 진입점 (T-003 뼈대) */
export { clamp } from './math/clamp.js';
export {
  ELO_INITIAL_RATING,
  eloDelta,
  eloK,
  expectedScore,
  marginWeight,
  marginWeightFromSets,
  round1,
  teamAverage,
} from './rating/elo.js';
export type { EloSide, SetScore } from './rating/elo.js';
export {
  combineNineHoleDifferentials,
  computeClubHandicap,
  handicapFromDifferentials,
  roundDifferential,
  whsSelection,
} from './rating/handicap.js';
export type {
  GolfRoundInput,
  GolfRoundKind,
  HandicapComputeOptions,
  HandicapResult,
} from './rating/handicap.js';
export {
  balanceTeams,
  countUnknownGenders,
  createRng,
  expandTeamConstraints,
  extractGenderMixMode,
  findConstraintConflicts,
  genderMixSoftCost,
  summarizeTeamGenders,
  ConstraintConflictError,
} from './teams/balance.js';
export type {
  BalanceInput,
  BalancePlayer,
  BalanceResult,
  BalancedTeam,
  GenderMixConstraint,
  GenderMixMode,
  PlayerGender,
  RecentPair,
  TeamConstraint,
  TeamConstraintInput,
  TeamGenderSummary,
  TogetherConstraint,
} from './teams/balance.js';
export {
  defaultGroupCount,
  groupsFit,
  MAX_GROUP_SIZE,
  MAX_GROUPS,
  MIN_GROUP_SIZE,
  MIN_GROUPS,
  resolveGroupHandicaps,
  defaultStartMode,
  startSlots,
} from './teams/groupHandicaps.js';
export { DEFAULT_TEAM_RATING, resolveTeamRatings } from './teams/teamRatings.js';
export type { ResolvedTeamRatings, TeamRatingEntry } from './teams/teamRatings.js';
export type {
  GroupHandicapEntry,
  ResolvedGroupHandicaps,
  StartMode,
  StartSlot,
} from './teams/groupHandicaps.js';
export {
  isCompleteSet,
  jokguSetWinner,
  matchWinnerSide,
  summarizeJokguSets,
  validateJokguMatch,
} from './sports/jokgu.js';
export type {
  JokguRules,
  JokguSeriesSummary,
  JokguSetScore,
  JokguValidation,
} from './sports/jokgu.js';
export { rankTournamentStandings } from './tournament/standings.js';
export type { StandingRow, StandingRowInput } from './tournament/standings.js';
export {
  computeAge,
  computeMemberHandicap,
  standardTestPolicy,
} from './handicap/policy.js';
export type {
  AgeBasis,
  AppliedHandicapRule,
  HandicapCombine,
  HandicapComputeContext,
  HandicapComputeResult,
  HandicapMemberInput,
  HandicapPolicy,
  HandicapPolicyBase,
  HandicapRounding,
  HandicapRule,
  HandicapRuleAdjust,
  HandicapRuleWhen,
} from './handicap/policy.js';
export {
  assignAwards,
  standardTestAwardTypes,
  STANDARD_GROSS_STANDINGS,
  STANDARD_NET_STANDINGS,
} from './awards/assign.js';
export type {
  AssignAwardsInput,
  AssignAwardsResult,
  AwardAssignment,
  AwardDedupe,
  AwardHistoryEntry,
  AwardTypeInput,
  ManualAwardPick,
  SkippedCandidate,
  SkipReasonCode,
  StandingLine,
  StatLine,
} from './awards/assign.js';
export {
  addDaysToDate,
  addMonthsToDate,
  continuousHorizon,
  expandRecurrence,
  formatRRule,
  MAX_SERIES_COUNT,
  oneYearUntil,
  parseRRule,
  yearEndUntil,
} from './events/recurrence.js';
export type {
  ExpandInput,
  MonthlyNth,
  RecurrenceResult,
  RecurrenceRule,
  Weekday,
} from './events/recurrence.js';
export {
  canPickBack,
  combineCourses,
  COURSE_LABEL_MAX,
  defaultCoursePick,
  pickBack,
  pickFront,
} from './golf/venueCourses.js';
export type { CourseCombo, CoursePick, VenueCourse } from './golf/venueCourses.js';
export {
  canSubmitCourses,
  COURSE_ENTRY_MAX,
  COURSE_NAME_MAX,
  courseEntryError,
  courseEntryErrors,
  defaultPar,
  holeCheck,
  initialCourseEntries,
} from './golf/courseEntry.js';
export type { CourseEntry, CourseEntryError, HoleCheck } from './golf/courseEntry.js';
export {
  canSaveCourseHolesSetup,
  courseHoleSourceKey,
  defaultHolePars,
  holeParsSum,
  HOLE_PAR_OPTIONS,
  normalizeHoleHandicaps,
  validateHoleHandicaps,
} from './golf/courseHolesSetup.js';
export type { CourseHoleSource, HoleParOption } from './golf/courseHolesSetup.js';
export {
  buildScorecard,
  combineHolePars,
  cumulativeVsPar,
  defaultHoleStroke,
  holeMark,
  holeMarkGlyph,
  strokeForQuickMark,
  summarizeHoleScores,
  validateHolePars,
  validateHoleScores,
} from './golf/scorecard.js';
export type {
  HoleCell,
  HoleMark,
  HoleQuickKind,
  HoleScoreSummary,
  Scorecard,
  ScorecardBlock,
} from './golf/scorecard.js';
export {
  BULK_EXCEL_HEADERS,
  BULK_EXCEL_MAX_BYTES,
  BULK_EXCEL_MAX_CELL_CHARS,
  BULK_EXCEL_MAX_COLS,
  BULK_EXCEL_MAX_ROWS,
  BULK_EXCEL_MAX_SHEETS,
  buildBulkExcelSheetRows,
  bulkExcelSavableRows,
  parseBulkExcelSheet,
  validateBulkExcelByteSize,
  validateBulkExcelGrid,
  validateBulkExcelSheetCount,
} from './golf/bulkExcel.js';
export type {
  BulkExcelFailReason,
  BulkExcelMeta,
  BulkExcelParseResult,
  BulkExcelPreviewRow,
  BulkExcelRosterMember,
  BulkExcelRowStatus,
} from './golf/bulkExcel.js';
export {
  mapOcrRowsToBulkPreview,
  reclassifyBulkPreviewRow,
} from './golf/scorecardOcr.js';
export type { ScorecardOcrHole, ScorecardOcrRow } from './golf/scorecardOcr.js';
export {
  gradeIndexOf,
  matchBadmintonGames,
  partitionsOfFour,
} from './badminton/matchmaking.js';
export type {
  BmConstraint,
  BmDeferReason,
  BmDeferReasonCode,
  BmGameType,
  BmGender,
  BmHistory,
  BmMatchedGame,
  BmMatchInput,
  BmMatchResult,
  BmMatchRules,
  BmPairCount,
  BmPlayer,
  BmQueueEntry,
  BmQueueMode,
} from './badminton/matchmaking.js';
export {
  DEFAULT_XP_RULES,
  MAX_LEVEL,
  applyXpAward,
  buildLevelThresholds,
  hasFourWeekAttendanceStreak,
  levelFromXp,
  xpRequiredForLevel,
} from './gamification/xp.js';
export type {
  ApplyXpAwardInput,
  ApplyXpAwardResult,
  XpRule,
  XpRuleKey,
} from './gamification/xp.js';
export {
  DEFAULT_BADGES,
  evaluateBadges,
  isGolfLifeBest,
  validateFeaturedBadgeIds,
  winStreakReached,
} from './gamification/badges.js';
export type {
  BadgeCode,
  BadgeDef,
  BadgeEvalInput,
  BadgeEvalResult,
  BadgeRuleJson,
  BadgeSport,
  FeedKind,
} from './gamification/badges.js';
export { DEFAULT_TITLES, isTitleUnlocked } from './gamification/titles.js';
export type { TitleDef, TitleUnlock } from './gamification/titles.js';
export {
  DEFAULT_RULE_SYNONYMS,
  expandChosungQuery,
  isChosungQuery,
  normalizeRuleQuery,
  searchRuleDocs,
  toChosung,
} from './rules/search.js';
export type {
  PreparedRuleQuery,
  RuleHitSource,
  RuleSearchDoc,
  RuleSport,
  RuleSynonym,
} from './rules/search.js';
export {
  LOCAL_RULE_SCOPES,
  ackRate,
  defaultLocalRuleValue,
  diffLocalRuleSnapshots,
  formatLocalRuleValue,
  isLocalRuleScope,
  localRuleBodyOk,
  localRuleTitleOk,
  localRuleValueOk,
  normalizeLocalRuleScope,
  parseLocalRuleValue,
  parseLocalRuleValueSchema,
} from './rules/localRule.js';
export type {
  LocalRuleDiff,
  LocalRuleScope,
  LocalRuleSnapshot,
  LocalRuleValue,
  LocalRuleValueSchema,
} from './rules/localRule.js';
export { parseBylawText } from './bylaws/parse.js';
export type {
  BylawArticleDraft,
  BylawParseResult,
  BylawParseWarning,
  BylawParseWarningCode,
} from './bylaws/parse.js';
export { compareBylawArticles } from './bylaws/compare.js';
export type { BylawArticleRef, BylawDiffKind, BylawDiffRow } from './bylaws/compare.js';
export {
  STANDARD_BYLAW_TEMPLATE_TEXT,
  standardBylawTemplate,
} from './bylaws/template.js';
export { tallyBylawVote } from './bylaws/vote.js';
export type { BylawVoteTally, BylawVoteTallyInput } from './bylaws/vote.js';
export {
  ANALYTICS_EVENT_NAMES,
  KPI_IDS,
  KPI_TARGETS,
  PILOT_LAUNCH_MIN_MET,
  aggregateWeeklyKpis,
  computeAdminSatisfaction,
  computeAdminWeeklyUsage,
  computeConfirmRate,
  computeJoinRate,
  computeRsvpRate,
  computeWauRate,
  isAnalyticsEventName,
  isInWeek,
  rateAsPercent,
  safeRate,
  summarizeEventWeek,
  weekBoundsUtc,
} from './analytics/kpi.js';
export type {
  AnalyticsEventName,
  AnalyticsEventRow,
  EventWeekCounts,
  KpiId,
  KpiResult,
  RateKpiResult,
  UsageKpiResult,
  WeeklyKpiInput,
  WeeklyKpiReport,
} from './analytics/kpi.js';
export {
  DEFAULT_DAILY_UPLOAD_BYTES,
  DEFAULT_DAILY_UPLOAD_FILES,
  DEFAULT_PLANS,
  GiB,
  MiB,
  QUOTA_ALERT_THRESHOLDS,
  activePlans,
  checkDailyUploadLimit,
  checkFileAgainstPlan,
  checkQuota,
  computeQuotaBytes,
  effectiveAlertFloor,
  estimateDailyStorageUsdMicros,
  isUploadBlocked,
  mediaKeyPrefix,
  mediaObjectKey,
  nextAlertPct,
  resolveBasePlan,
  usagePercent,
} from './media/quota.js';
export type {
  AddonQty,
  DailyLimitCheckResult,
  FileAgainstPlanFail,
  FileAgainstPlanInput,
  FileAgainstPlanResult,
  MediaFileKind,
  PlanDef,
  PlanKind,
  QuotaAlertPct,
  QuotaCheckFail,
  QuotaCheckOk,
  QuotaCheckResult,
} from './media/quota.js';
export {
  SUPPORTED_UPLOAD_MIMES,
  detectMimeFromMagic,
  extForMime,
  isSupportedUploadMime,
  kindForMime,
  magicMatchesMime,
} from './media/magicBytes.js';
export type { DetectedMediaMime, SupportedUploadMime } from './media/magicBytes.js';
export {
  kakaoOpenExternalUrl,
  parseBrowserContext,
  pushEntryFor,
} from './platform/browserContext.js';
export type {
  BrowserContext,
  BrowserSignals,
  PushEntry,
} from './platform/browserContext.js';
export {
  EMPTY_INSTALL_PROMPT_STATE,
  INSTALL_PROMPT_DISMISS_MS,
  INSTALL_PROMPT_INTERVAL_MS,
  installPromptKind,
  markFirstRsvp,
  markInstallPromptDismissed,
  markInstallPromptShown,
  shouldShowInstallPrompt,
} from './platform/installPromptPolicy.js';
export type {
  InstallPromptKind,
  InstallPromptKindInput,
  InstallPromptState,
  ShouldShowInstallPromptInput,
} from './platform/installPromptPolicy.js';
export {
  settlementNeedsBalanceWarning,
  splitSettlement,
} from './settlement/split.js';
export type {
  RemainderBearer,
  RemainderRound,
  SettlementLineInput,
  SettlementLineResult,
  SettlementSplitType,
  SettlementTier,
  SplitSettlementInput,
  SplitSettlementResult,
  TierFees,
} from './settlement/split.js';
export { computePrepaidMemberBalance } from './settlement/prepaidBalance.js';
export type {
  PrepaidBalancePolicy,
  PrepaidMemberBalanceInput,
  PrepaidMemberBalanceResult,
} from './settlement/prepaidBalance.js';
export { computeFlatCashLedger } from './settlement/flatCash.js';
export type { FlatCashLedgerInput, FlatCashLedgerResult } from './settlement/flatCash.js';
export { computeLateCancelFee, lateCancelMemberNotice } from './settlement/lateCancel.js';
export type {
  LateCancelFeeInput,
  LateCancelMemberNotice,
  LateCancelPolicy,
} from './settlement/lateCancel.js';
export { applySettlementPreset, SETTLEMENT_PRESETS } from './settlement/preset.js';
export type {
  AppliedSettlementDefaults,
  SettlementPreset,
  SettlementPresetConfig,
} from './settlement/preset.js';
