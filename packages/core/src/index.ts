/** @clubuptree/core — 순수 도메인 로직 진입점 (T-003 뼈대) */
export { clamp } from './math/clamp.js';
export {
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
  balanceTeams,
  createRng,
  findConstraintConflicts,
  ConstraintConflictError,
} from './teams/balance.js';
export type {
  BalanceInput,
  BalancePlayer,
  BalanceResult,
  BalancedTeam,
  RecentPair,
  TeamConstraint,
} from './teams/balance.js';
export {
  isCompleteSet,
  matchWinnerSide,
  validateJokguMatch,
} from './sports/jokgu.js';
export type { JokguRules, JokguSetScore, JokguValidation } from './sports/jokgu.js';
