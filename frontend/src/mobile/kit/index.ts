/**
 * The shared visual kit. Built once, used by every patient screen on the phone and on the desktop.
 * Each visual takes a `summary` or `label` with the sentence a screen reader should say.
 */
import './kit.css';

export { ScoreGauge, LEVEL_COLOR, useCountUp } from './Gauge';
export { DotProgress, MiniBars7, DayStrip } from './Progress';
export type { DayPoint } from './Progress';
export {
  Bento,
  Cell,
  SectionTitle,
  HeroCard,
  StatTile,
  Button,
  IconLabelButton,
  Chip,
  Banner,
  EmptyStateRow,
  SymptomBar,
  GROUP_COLOR,
  Ring,
} from './Tiles';
export type { Tint } from './Tiles';
export { Sparkline, RangeBar, FlowDot, MiniBarChart } from './Charts';
export { resolveDataState, changeOf, isHigher, levelOf, levelWord, ENGINE_THRESHOLDS } from './state';
export type { DataState, Level } from './state';
export { strings } from './strings';
