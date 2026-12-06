import type { Filter, Lab, ThermalParams } from './physics';
import {
  AMBIENT_T, THERMAL_GAIN, deltaEab, nominalStroke, opticsAt, renderedStroke, thermalStep,
} from './physics';
import type { SealRequirement, Stroke } from '../model/marks';

export const SHOW_SECONDS = 18;
export const SIM_STEP = 0.02;

export type Key = { second: number; level: number };

export function sampleTrack(keys: readonly Key[], second: number) {
  if (keys.length === 0) return 0;
  if (second <= keys[0].second) return keys[0].level;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (second <= b.second) {
      const span = b.second - a.second;
      if (span <= 0) return b.level;
      return a.level + (b.level - a.level) * (second - a.second) / span;
    }
  }
  return keys[keys.length - 1].level;
}

/** 平顶脉冲 */
export function pulse(start: number, secs: number, level: number): Key[] {
  if (level <= 0 || secs <= 0) return [{ second: 0, level: 0 }];
  const a = Math.max(0, Math.round(start * 20) / 20);
  const b = Math.round((a + secs) * 20) / 20;
  return [
    { second: 0, level: 0 },
    { second: Math.max(0, a - .05), level: 0 },
    { second: a, level },
    { second: Math.max(a, b - .05), level },
    { second: b, level: 0 },
  ];
}

export const totalEnergy = (keys: readonly Key[], to = SHOW_SECONDS) => {
  let sum = 0;
  const steps = Math.round(to / SIM_STEP);
  for (let i = 0; i < steps; i++) sum += sampleTrack(keys, (i + .5) * SIM_STEP) * SIM_STEP;
  return sum;
};

export function makeParams(filter: Filter, sample: { heat: number; cool: number; hysteresis: number }): ThermalParams {
  return { heat:sample.heat, cool:sample.cool, hysteresis:sample.hysteresis, ambient:AMBIENT_T, gain:THERMAL_GAIN };
}

export function startTemperature(filter: Filter, sample?: { initial: number }) {
  const lo = Math.min(filter.initial[0], filter.initial[1]);
  const hi = Math.max(filter.initial[0], filter.initial[1]);
  return Math.max(lo, Math.min(hi, sample?.initial ?? filter.measured));
}

export type Sample = { t: number; temperature: number; feed: number };

export type FeedFn = (second: number) => number;

export function simulateFn(
  filter: Filter,
  params: ThermalParams,
  temperature: number,
  feed: FeedFn,
  from: number,
  to: number,
): Sample[] {
  const points: Sample[] = [{ t: from, temperature, feed: feed(from) }];
  const steps = Math.max(1, Math.round((to - from) / SIM_STEP));
  let current = temperature;
  for (let i = 1; i <= steps; i++) {
    const t = from + i * SIM_STEP;
    current = thermalStep(filter, params, current, feed(t), SIM_STEP);
    points.push({ t, temperature: current, feed: feed(t) });
  }
  return points;
}

export type Observation = {
  stroke: Stroke;
  actual: Lab;
  nominal: Lab;
  delta: number;
  ok: boolean;
};

export type KeyRead = {
  second: number;
  temperature: number;
  trans: number;
  drive: number;
  observations: Observation[];
  worstDelta: number;
  worstStroke: Stroke;
  pass: boolean;
};

/** 关键笔画亮起时读一次：色差、总亮度、笔画可见度 */
export function readMoment(
  filter: Filter,
  strokes: readonly Stroke[],
  second: number,
  temperature: number,
  drive: number,
  requirement: SealRequirement,
): KeyRead {
  const optics = opticsAt(filter, temperature);
  const observations = strokes.map(stroke => {
    const actual = renderedStroke(stroke.ink, filter, temperature, drive);
    const nominal = nominalStroke(stroke.ink, drive);
    const delta = deltaEab(actual, nominal);
    return {
      stroke, actual, nominal, delta,
      ok: delta <= requirement.limit
        && optics.transY >= requirement.minTrans
        && optics.transY <= requirement.maxTrans
        && actual.luminance >= requirement.minLuminance,
    };
  });
  const worst = observations.reduce((a, b) => (b.delta > a.delta ? b : a), observations[0]);
  return {
    second, temperature, trans: optics.transY, drive,
    observations,
    worstDelta: worst?.delta ?? 0,
    worstStroke: worst?.stroke ?? strokes[0],
    pass: observations.every(item => item.ok),
  };
}

/* ---------------- 演出实况 ---------------- */

export type HintCue = {
  id: string;
  name: string;
  strokeId: string;
  surfaceId: string;
  window: readonly [number, number];
  start: number;
  duration: number;
  drive: number;
};

export function clampCueStart(window: { earliest:number; latest:number }, start: number) {
  const lo = Math.min(window.earliest, window.latest);
  const hi = Math.max(window.earliest, window.latest);
  return Math.max(lo, Math.min(hi, Math.round(start * 10) / 10));
}

export function cueEnd(cue: HintCue) {
  return Math.min(SHOW_SECONDS, cue.start + cue.duration);
}

export function cueFeed(wash: readonly Key[], cues: readonly HintCue[]): FeedFn {
  return second => {
    let level = sampleTrack(wash, second);
    for (const cue of cues) if (second >= cue.start && second <= cueEnd(cue)) level += cue.drive;
    return level;
  };
}

export type LiveRead = KeyRead & { cue: HintCue };

export type LiveShow = {
  samples: Sample[];
  cueReads: LiveRead[];
  /** 第一次违约：实际时刻与所在表面 */
  violation?: LiveRead;
};

/** 连续重演：关键笔画亮起时逐个读取，取第一次违约 */
export function liveShow(
  filter: Filter,
  params: ThermalParams,
  entry: number,
  wash: readonly Key[],
  cues: readonly HintCue[],
  strokes: readonly Stroke[],
  requirement: SealRequirement,
): LiveShow {
  const samples = simulateFn(filter, params, entry, cueFeed(wash, cues), 0, SHOW_SECONDS);
  const cueReads = cues
    .slice()
    .sort((a, b) => a.start - b.start)
    .map(cue => {
      const at = samples[Math.min(samples.length - 1, Math.max(0, Math.round(cue.start / SIM_STEP)))];
      return { ...readMoment(filter, strokes, cue.start, at.temperature, cue.drive, requirement), cue };
    });
  return { samples, cueReads, violation: cueReads.find(read => !read.pass) };
}

/* ---------------- 三段试算 ---------------- */

export type TrialId = 'short' | 'long' | 'cold';

export type TrialSpec = {
  id: TrialId;
  name: string;
  short: string;
  feed: readonly Key[];
  reveal: number;
  drive: number;
  note: string;
};

export const REVEAL_SECOND = 7.2;
export const DRIVE = .78;

/** 短强 1.5s@100% 与长弱 6s@25% 同为 1.5 光能·秒 */
export const trialSpecs: TrialSpec[] = [
  { id:'short', name:'短强光', short:'短强', reveal:REVEAL_SECOND, drive:DRIVE,
    feed:pulse(3.0, 1.5, 1), note:'3.0–4.5s 满载，4.5–7.2s 等候' },
  { id:'long', name:'长弱光', short:'长弱', reveal:REVEAL_SECOND, drive:DRIVE,
    feed:pulse(1.2, 6, .25), note:'1.2–7.2s 25%，同 1.5 光能·秒' },
  { id:'cold', name:'刚冷却后', short:'刚冷', reveal:REVEAL_SECOND, drive:DRIVE,
    feed:[{ second:0, level:0 }], note:'上一场满载 6s 后冷却 7.2s，不再打光' },
];

export type TrialRead = {
  spec: TrialSpec;
  entry: number;
  temperature: number;
  read: KeyRead;
  energy: number;
};

/** 上一场满载 6s 收工，余温尚在 */
export function carriedEntry(filter: Filter, params: ThermalParams) {
  const warm = simulateFn(filter, params, startTemperature(filter), second => sampleTrack(pulse(0, 6, 1), second), 0, 6);
  return warm[warm.length - 1].temperature;
}

export function runTrial(
  filter: Filter,
  params: ThermalParams,
  entry: number,
  spec: TrialSpec,
  strokes: readonly Stroke[],
  requirement: SealRequirement,
): TrialRead {
  const trace = simulateFn(filter, params, entry, second => sampleTrack(spec.feed, second), 0, spec.reveal);
  const temperature = trace[trace.length - 1].temperature;
  return {
    spec, entry, temperature, energy: totalEnergy(spec.feed, spec.reveal),
    read: readMoment(filter, strokes, spec.reveal, temperature, spec.drive, requirement),
  };
}

/** 试算段之间延续滤片状态：上一段末温即下一段初温 */
export function runTrialChain(
  filter: Filter,
  params: ThermalParams,
  entry: number,
  specs: readonly TrialSpec[],
  strokes: readonly Stroke[],
  requirement: SealRequirement,
): TrialRead[] {
  let temperature = entry;
  return specs.map(spec => {
    const result = runTrial(filter, params, temperature, spec, strokes, requirement);
    temperature = result.temperature;
    return result;
  });
}

/* ---------- 等能对照：先强后等 vs 均匀 ---------- */

export type PairSpec = { id: string; name: string; feed: readonly Key[]; reveal: number; drive: number };

export const equalEnergyPair: PairSpec[] = [
  { id:'burst', name:'先强光再等候', feed:pulse(3.0,1.5,1), reveal:REVEAL_SECOND, drive:DRIVE },
  { id:'even', name:'均匀打光', feed:pulse(1.2,6,.25), reveal:REVEAL_SECOND, drive:DRIVE },
];

/* ---------------- 调光 / 等待方案 ---------------- */

export type PlanCell = {
  level: number;
  wait: number;
  passCount: number;
  total: number;
  read: KeyRead;
  energy: number;
};

export function planFeed(level: number, seconds: number, wait: number, revealAt = REVEAL_SECOND) {
  return pulse(revealAt - wait - seconds, seconds, level);
}

export type ParamSample = { heat: number; cool: number; hysteresis: number; initial: number };

export function paramSamples(filter: Filter, coarse = 3): ParamSample[] {
  const spread = (range: readonly [number, number]) => {
    const lo = Math.min(range[0], range[1]);
    const hi = Math.max(range[0], range[1]);
    if (hi - lo < 1e-6 || coarse <= 1) return [lo];
    return Array.from({ length: coarse }, (_, i) => lo + (hi - lo) * i / (coarse - 1));
  };
  const samples: ParamSample[] = [];
  for (const heat of spread(filter.heat)) for (const cool of spread(filter.cool))
    for (const hysteresis of spread(filter.hysteresis)) for (const initial of spread(filter.initial))
      samples.push({ heat, cool, hysteresis, initial });
  return samples;
}

export type PlanOptions = {
  cells: PlanCell[];
  levels: number[];
  waits: number[];
};

export const PLAN_LEVELS = [1,.9,.8,.7,.6,.5,.4,.3,.2,.1,0];
export const PLAN_WAITS = [0,.5,1,1.5,2,3,3.5,4,4.5,5,6,7,8];

export function planCells(
  filter: Filter,
  strokes: readonly Stroke[],
  requirement: SealRequirement,
  samples: readonly ParamSample[],
  seconds = 1.5,
  revealAt = REVEAL_SECOND,
): PlanOptions {
  const cells: PlanCell[] = [];
  for (const level of PLAN_LEVELS) {
    for (const wait of PLAN_WAITS) {
      const feed = planFeed(level, seconds, wait, revealAt);
      const feedFn = (second: number) => sampleTrack(feed, second);
      const reads = samples.map(sample => {
        const params = makeParams(filter, sample);
        const entry = startTemperature(filter, sample);
        const trace = simulateFn(filter, params, entry, feedFn, 0, revealAt);
        /* 同一档驱动既做先导，也决定标识亮起时的亮度 */
        return readMoment(filter, strokes, revealAt, trace[trace.length - 1].temperature, level, requirement);
      });
      cells.push({
        level, wait, passCount: reads.filter(read => read.pass).length,
        total: reads.length, read: reads[Math.floor(reads.length / 2)],
        energy: level * seconds,
      });
    }
  }
  return { cells, levels: PLAN_LEVELS, waits: PLAN_WAITS };
}

export function findCell(options: PlanOptions, level: number, wait: number) {
  return options.cells.find(cell => cell.level === level && cell.wait === wait);
}

export type Verdict = 'proved' | 'possible' | 'failed';

export function verdictOf(passCount: number, total: number): Verdict {
  if (total === 0 || passCount === 0) return 'failed';
  if (passCount === total) return 'proved';
  return 'possible';
}

export function verdictLabel(verdict: Verdict) {
  return verdict === 'proved' ? '可证通过' : verdict === 'possible' ? '可能失败' : '确定失败';
}

export function verdictClass(verdict: Verdict) {
  return verdict === 'proved' ? 'pass' : verdict === 'possible' ? 'warn' : 'fail';
}

/** 参数样本场次：每个组合的运行结果 */
export type RunScene = { index: number; sample: ParamSample; reads: LiveRead[]; pass: boolean };

/** 每个参数样本作为一场：整场演出是否通过、第一次违约在哪 */
export type SceneRun = {
  index: number;
  sample: ParamSample;
  pass: boolean;
  violation?: LiveRead;
  cueReads: LiveRead[];
};

export function sceneRuns(
  filter: Filter,
  wash: readonly Key[],
  cues: readonly HintCue[],
  strokes: readonly Stroke[],
  requirement: SealRequirement,
  samples = paramSamples(filter, 3),
): SceneRun[] {
  return samples.map((sample, index) => {
    const params = makeParams(filter, sample);
    const entry = startTemperature(filter, sample);
    const show = liveShow(filter, params, entry, wash, cues, strokes, requirement);
    return { index, sample, pass: !show.violation, violation: show.violation, cueReads: show.cueReads };
  });
}

export function summarizeScenes(runs: readonly SceneRun[]) {
  const proved = runs.filter(run => run.pass).length;
  const total = runs.length;
  return {
    proved,
    possible: runs.filter(run => !run.pass).length,
    total,
    verdict: verdictOf(proved, total),
  };
}

/** 三段试算：短强、长弱、刚冷却，从同一实测初温起跑 */
/** 三段并排：短强 / 长弱从同一承接温度起跑，刚冷从上一场余温起跑 */
export function trialPair(
  filter: Filter,
  params: ThermalParams,
  entry: number,
  strokes: readonly Stroke[],
  requirement: SealRequirement,
) {
  const coldEntry = carriedEntry(filter, params);
  const short = runTrial(filter, params, entry, trialSpecs[0], strokes, requirement);
  const long = runTrial(filter, params, entry, trialSpecs[1], strokes, requirement);
  const cold = runTrial(filter, params, coldEntry, trialSpecs[2], strokes, requirement);
  return { entry, coldEntry, short, long, cold };
}

/** 承接点：演出在该时刻的滤片温度 */
export function showHandoff(samples: readonly Sample[], second = 6.0) {
  const point = samples[Math.min(samples.length - 1, Math.max(0, Math.round(second / SIM_STEP)))];
  return point?.temperature ?? AMBIENT_T;
}

export function evaluatePair(
  filter: Filter,
  params: ThermalParams,
  strokes: readonly Stroke[],
  requirement: SealRequirement,
  entry: number,
) {
  return equalEnergyPair.map(spec => ({
    spec,
    result: runTrial(filter, params, entry, {
      id:'short', name:spec.name, short:spec.id, feed:spec.feed, reveal:spec.reveal, drive:spec.drive, note:'',
    }, strokes, requirement),
  }));
}
