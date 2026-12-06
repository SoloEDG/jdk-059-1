import { useEffect, useRef } from 'react';
import type { HintWindow } from '../model/marks';
import { initialWindows } from '../model/marks';
import { paintShowStrip, paintStrokeCard, paintCellTile } from '../lib/render';
import { PLAN_LEVELS, PLAN_WAITS, verdictLabel, verdictOf } from '../lib/simulation';
import type { FilterStudioState } from './useFilterStudio';

export function ShowStrip({ studio }: { studio: FilterStudioState }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const paint = () => paintShowStrip(el, {
      samples: studio.live.samples,
      cues: studio.cues,
      wash: studio.DEFAULT_WASH,
      time: studio.clock,
      violation: studio.live.violation ? { second: studio.live.violation.second } : undefined,
      selectedCue: studio.selectedCue,
    });
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(el);
    return () => observer.disconnect();
  }, [studio.live, studio.cues, studio.clock, studio.selectedCue, studio.DEFAULT_WASH]);

  const active = studio.live.cueReads.find(read => read.cue.id === studio.selectedCue) ?? studio.live.cueReads[0];

  return <section className="panel show-panel" aria-labelledby="show-heading">
    <div className="section-heading"><h2 id="show-heading">演出时间轴</h2>
      <span className="micro-label">温度 / 铺光 / 提示区间</span></div>
    <div className="show-stage"><canvas ref={canvas} aria-label="演出温度轨迹"/></div>
    <div className="show-legend">
      <span><i className="temp"/>滤片温度</span><span><i className="feed"/>铺光</span>
      <span><i className="band"/>提示可挪区间</span>
      <button className="subtle" onClick={studio.seekToViolation}>回到第一次违约</button>
    </div>
    <div className="cue-list">
      {studio.cues.map(cue => {
        const read = studio.live.cueReads.find(item => item.cue.id === cue.id);
        const window = initialWindows.find(item => item.id === cue.id)!;
        return <CueRow key={cue.id} cue={cue} window={window} read={read} studio={studio}/>;
      })}
    </div>
    {active && <div className="live-read">
      <span className="live-title">{active.cue.name} · 亮起时读到的标识</span>
      <div className="read-chips">
        {active.observations.map(item => <span key={item.stroke.id} className={item.ok ? 'chip ok' : 'chip bad'}>
          {item.stroke.name} <b>Δ{item.delta.toFixed(1)}</b>
        </span>)}
      </div>
      <span className="muted">T = {active.temperature.toFixed(1)}°C · 滤片总亮度 {Math.round(active.trans * 100)}%
        {active.pass ? ' · 全部笔画可认' : ' · 有笔画超出可认范围'}</span>
    </div>}
  </section>;
}

function CueRow({ cue, window, read, studio }: {
  cue: FilterStudioState['cues'][number]; window: HintWindow; read: FilterStudioState['live']['cueReads'][number] | undefined;
  studio: FilterStudioState;
}) {
  const active = studio.selectedCue === cue.id;
  const over = read ? !read.pass : false;
  return <div className={'cue-row' + (active ? ' active' : '')}>
    <button className="cue-name" aria-pressed={active} onClick={() => { studio.setSelectedCue(cue.id); studio.seek(cue.start); }}>
      <i/><span>{cue.name}</span></button>
    <span className="cue-window">{window.earliest.toFixed(1)}–{window.latest.toFixed(1)}s</span>
    <input type="range" min={window.earliest} max={window.latest} step={.1} value={cue.start}
      aria-label={cue.name + ' 挪动'} onChange={event => studio.moveCue(cue.id, Number(event.target.value))}/>
    <output className="cue-time">{cue.start.toFixed(1)}s</output>
    <span className={'cue-verdict ' + (over ? 'fail' : 'pass')}>{read ? (over ? '违约' : '通过') : '—'}</span>
  </div>;
}

export function StrokeGallery({ studio }: { studio: FilterStudioState }) {
  const read = studio.live.cueReads.find(item => item.cue.id === studio.selectedCue) ?? studio.live.cueReads[0];
  const stroke = studio.strokes.find(item => item.id === read?.cue.strokeId) ?? studio.strokes[0];
  return <section className="panel stroke-panel" aria-labelledby="stroke-heading">
    <div className="section-heading"><h2 id="stroke-heading">关键笔画</h2><span className="micro-label">圈出观众必须认得的细笔</span></div>
    <div className="stroke-grid">{studio.strokes.map(item => <StrokeCard key={item.id} stroke={item} studio={studio}
      active={read?.cue.strokeId === item.id}/>)}
    </div>
    <div className="stroke-detail">
      <strong>{stroke.name}</strong>
      <span className="muted">{stroke.seal} · {stroke.surfaceId} · 墨色 {stroke.ink}</span>
    </div>
  </section>;
}

function StrokeCard({ stroke, studio, active }: { stroke: FilterStudioState['strokes'][number]; studio: FilterStudioState; active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const read = studio.live.cueReads.find(item => item.cue.id === studio.selectedCue);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const paint = () => paintStrokeCard(el, studio.filter, stroke, read?.temperature ?? 24, read?.cue.drive ?? .6, studio.requirement);
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(el);
    return () => observer.disconnect();
  }, [studio.filter, stroke, read, studio.requirement]);
  const observation = read?.observations.find(item => item.stroke.id === stroke.id);
  return <div className={'stroke-card' + (active ? ' active' : '')}>
    <canvas ref={canvas} aria-label={stroke.name + ' 笔画对照'}/>
    <span className={'tag ' + (observation?.ok === false ? 'bad' : 'ok')}>{observation ? (observation.ok ? '可认' : '难认') : '待读'}</span>
  </div>;
}

export function FeasibilityPanel({ studio }: { studio: FilterStudioState }) {
  const analysis = studio.analysis;
  return <section className="panel feasibility-panel" aria-labelledby="feasibility-heading">
    <div className="section-heading"><h2 id="feasibility-heading">场次判定</h2>
      <span className={'verdict-pill ' + (analysis?.verdict ?? 'failed')}>{analysis ? verdictLabel(analysis.verdict) : '计算中'}</span></div>
    <p className="micro-label">参数只有范围时，按范围内的组合逐场重演；保留三种结果。</p>
    {analysis ? <>
      <div className="scene-bar">
        <span className="ok-count">{analysis.scenesPass}</span>
        <span className="warn-count">{analysis.scenesTotal - analysis.scenesPass}</span>
        <span className="total-count">{analysis.scenesTotal} 场</span>
      </div>
      <div className="verdict-grid">
        <div><strong className="ok-count">{analysis.scenesPass}</strong><span>可证通过</span></div>
        <div><strong className="warn-count">{analysis.scenesTotal - analysis.scenesPass}</strong><span>可能失败</span></div>
        <div><strong className="fail-count">{analysis.scenes.filter(s => s.violation).length}</strong><span>违约场次</span></div>
      </div>
      <div className="scene-list">
        {analysis.scenes.slice(0, 10).map(scene => <div key={scene.index} className="scene">
          <span className={'dot ' + (scene.pass ? 'ok' : 'bad')}/>
          <span className="mono">#{String(scene.index + 1).padStart(2, '0')}</span>
          <span>τ {scene.sample.heat.toFixed(1)}/{scene.sample.cool.toFixed(0)}s · 滞后 {scene.sample.hysteresis.toFixed(1)}</span>
          <span>初温 {scene.sample.initial.toFixed(1)}</span>
          <span className={scene.pass ? 'ok-count' : 'fail-count'}>
            {scene.violation ? scene.violation.cue.name.slice(0, 2) + ' ' + scene.violation.second.toFixed(1) + 's' : '通过'}
          </span>
        </div>)}
      </div>
      <div className="cue-verdicts">
        {studio.cues.map(cue => {
          const pass = analysis.cuePass[cue.id];
          const total = analysis.scenesTotal;
          return <div key={cue.id} className="cue-verdict">
            <span>{cue.name}</span><span className="mono">{pass}/{total}</span>
            <span className={'verdict-pill ' + verdictOf(pass, total)}>{verdictLabel(verdictOf(pass, total))}</span>
          </div>;
        })}
      </div>
    </> : <p className="muted">正在按参数区间复算场次…</p>}
  </section>;
}
