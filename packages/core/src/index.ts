/** @clubuptree/core — 순수 도메인 로직 진입점 (T-003 뼈대) */
export { clamp } from './math/clamp.js';
export {
  eloDelta,
  eloK,
  expectedScore,
  marginWeight,
  round1,
  teamAverage,
} from './rating/elo.js';
export type { EloSide } from './rating/elo.js';