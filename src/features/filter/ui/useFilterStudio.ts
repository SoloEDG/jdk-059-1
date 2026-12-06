import { useEffect, useMemo, useState } from 'react';
import type { Filter, ThermalParams } from '../lib/physics';
import type { Channel, ChannelId } from '../model/channels';
import { curveTemplates, resetChannel, setKnot, setShift } from '../model/channels';
import type { SealRequirement, Stroke } from '../model/marks';
import { defaultRequirement, initialPlacements, initialStrokes, initialWindows } from '../model/marks';
import { initialFilters } from '../model/filters';
import type { HintCue, PlanCell, PlanOptions, ParamSample, SceneRun, TrialRead, Verdict } from '../lib/simulation';
import {
  clampCueStart, liveShow, makeParams, paramSamples, planCells, runTrial, runTrialChain,
  sceneRuns, startTemperature, totalEnergy, trialPair, trialSpecs, showHandoff, carriedEntry, verdictOf,
} from '../lib/simulation';

export const DEFAULT_WASH = [
  { second:0, level:.32 },
  { second:2.4, level:.03 },
  { second:10.4, level:.04 },
  { second:12.4, level:.32 },
  { second:17.4, level:.4 },
];

export type ShowPlacement = Record<string, number>;

export type Analysis = {
  scenes: SceneRun[];
  plans: PlanOptions;
  cuePass: Record<string, number>;
  verdict: Verdict;
  scenesTotal: number;
  scenesPass: number;
};

export function buildCues(placements: ShowPlacement): HintCue[] {
  return initialWindows.map(window => ({
    id: window.id,
    name: window.name,
    strokeId: window.strokeId,
    surfaceId: window.surfaceId,
    window: [window.earliest, window.latest] as const,
    start: clampCueStart(window, placements[window.id] ?? initialPlacements[window.id]),
    duration: window.duration,
    drive: window.drive,
  }));
}

export function useFilterStudio() {
  const [filters, setFilters] = useState<Filter[]>(initialFilters);
  const [activeId, setActiveId] = useState(initialFilters[0].id);
  const [channelId, setChannelId] = useState<ChannelId>('R');
  const [strokes] = useState<Stroke[]>(initialStrokes);
  const [requirement, setRequirement] = useState<SealRequirement>(defaultRequirement);
  const [placements, setPlacements] = useState<ShowPlacement>(initialPlacements);
  const [selectedCue, setSelectedCue] = useState(initialWindows[0].id);
  const [clock, setClock] = useState(6.2);
  const [message, setMessage] = useState('');
  const [deep, setDeep] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [computing, setComputing] = useState(true);

  const filter = filters.find(item => item.id === activeId) ?? filters[0];
  const channel = filter.channels.find(item => item.id === channelId) ?? filter.channels[0];
  const cues = useMemo(() => buildCues(placements), [placements]);
  const samples = useMemo(() => paramSamples(filter, deep ? 3 : 2), [filter, deep]);
  const params = useMemo(() => makeParams(filter, samples[Math.floor(samples.length / 2)]), [filter, samples]);
  const entry = startTemperature(filter);

  const live = useMemo(
    () => liveShow(filter, params, entry, DEFAULT_WASH, cues, strokes, requirement),
    [filter, params, entry, cues, strokes, requirement],
  );

  const handoff = useMemo(() => showHandoff(live.samples), [live.samples]);
  /* 在装滤片承接演出状态；替换片从它的实测初温起跑 */
  const startPoint = filter.role === 'replacement' ? startTemperature(filter) : handoff;
  const trials = useMemo(
    () => trialSpecs.map(spec => runTrial(filter, params, spec.id === 'cold' ? carriedEntry(filter, params) : startPoint, spec, strokes, requirement)),
    [filter, params, startPoint, strokes, requirement],
  );
  const chain = useMemo(
    () => runTrialChain(filter, params, startPoint, trialSpecs, strokes, requirement),
    [filter, params, startPoint, strokes, requirement],
  );
  const pair = useMemo(() => trialPair(filter, params, startPoint, strokes, requirement), [filter, params, startPoint, strokes, requirement]);

  const filterKey = useMemo(() => JSON.stringify([
    filter.channels.map(item => [item.id, item.curve, item.shift]),
    filter.heat, filter.cool, filter.hysteresis, filter.initial,
    requirement, cues.map(cue => [cue.id, cue.start, cue.duration]),
    deep,
  ]), [filter, requirement, cues, deep]);

  useEffect(() => {
    setComputing(true);
    const handle = window.setTimeout(() => {
      const nextSamples = paramSamples(filter, deep ? 3 : 2);
      const scenes = sceneRuns(filter, DEFAULT_WASH, cues, strokes, requirement, nextSamples);
      const plans = planCells(filter, strokes, requirement, nextSamples);
      const cuePass: Record<string, number> = {};
      for (const cue of cues) {
        cuePass[cue.id] = scenes.filter(scene =>
          scene.cueReads.find(read => read.cue.id === cue.id)?.pass).length;
      }
      const pass = scenes.filter(scene => scene.pass).length;
      setAnalysis({
        scenes, plans, cuePass,
        verdict: verdictOf(pass, scenes.length),
        scenesTotal: scenes.length, scenesPass: pass,
      });
      setComputing(false);
    }, 260);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  function updateFilter(next: Filter) {
    setFilters(list => list.map(item => item.id === next.id ? next : item));
  }

  function editChannel(next: Channel) {
    updateFilter({ ...filter, channels: filter.channels.map(item => item.id === next.id ? next : item) });
  }

  function setKnotValue(index: number, value: number) {
    editChannel(setKnot(channel, index, value));
  }

  function setShiftValue(value: number) {
    editChannel(setShift(channel, value));
  }

  function setChannelKind(kind: Channel['kind']) {
    editChannel({ ...channel, kind, curve: curveTemplates[kind].slice() });
    setMessage(channel.name + ' 已套用' + (kind === 'edge' ? '吸收边' : kind === 'band' ? '吸收带' : '宽带') + '模板');
  }

  function resetCurrentChannel() {
    editChannel(resetChannel(channel));
    setMessage('已恢复 ' + channel.name + ' 的标准曲线');
  }

  function setThermal(key: 'heat' | 'cool' | 'hysteresis' | 'initial', index: 0 | 1, value: number) {
    if (!Number.isFinite(value)) return;
    const pair: [number, number] = [index === 0 ? value : filter[key][0], index === 1 ? value : filter[key][1]];
    const sorted: [number, number] = [Math.min(pair[0], pair[1]), Math.max(pair[0], pair[1])];
    const next: Filter = { ...filter, [key]: sorted };
    if (key === 'initial') next.measured = (sorted[0] + sorted[1]) / 2;
    updateFilter(next);
  }

  function moveCue(cueId: string, start: number) {
    setPlacements(current => ({ ...current, [cueId]: Math.round(start * 10) / 10 }));
    setSelectedCue(cueId);
  }

  function pickFilter(id: string) {
    setActiveId(id);
    setMessage('当前滤片：' + (filters.find(item => item.id === id)?.name ?? id));
  }

  function seekToViolation() {
    if (!analysis?.scenes.length) return;
    const failing = analysis.scenes.filter(scene => scene.violation);
    if (!failing.length) {
      setMessage('参数区间内所有场次都通过，没有违约可回放');
      return;
    }
    const first = failing.slice().sort((a, b) => (a.violation?.second ?? 99) - (b.violation?.second ?? 99))[0];
    const violation = first.violation!;
    setClock(violation.second);
    setSelectedCue(violation.cue.id);
    setMessage('已回到第一次违约：' + violation.second.toFixed(2) + 's · ' + violation.worstStroke.surfaceId
      + ' · ΔE ' + violation.worstDelta.toFixed(1));
  }

  function seek(second: number) {
    setClock(Math.max(0, Math.min(18, Math.round(second * 100) / 100)));
  }

  function setRequire(key: keyof SealRequirement, value: number) {
    if (!Number.isFinite(value)) return;
    setRequirement(current => ({ ...current, [key]: value }));
  }

  const cueReads = live.cueReads;
  return {
    filters, filter, channel, channelId, strokes, requirement, cues, params, entry, samples, clock, handoff: startPoint,
    selectedCue, message, deep, computing, analysis, live, trials, chain, pair, cueReads, DEFAULT_WASH,
    setMessage, pickFilter, setChannelId, moveCue, setSelectedCue, seek, seekToViolation, setRequire,
    setKnotValue, setShiftValue, setChannelKind, resetCurrentChannel, setThermal, setDeep,
    energy: totalEnergy, verdictOf,
    cell: (level: number, wait: number): PlanCell | undefined =>
      analysis?.plans.cells.find(item => item.level === level && item.wait === wait),
  };
}

export type FilterStudioState = ReturnType<typeof useFilterStudio>;
export type { PlanOptions, SceneRun, TrialRead, ParamSample, ThermalParams, Verdict };
