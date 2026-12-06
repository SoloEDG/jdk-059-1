import { useEffect, useRef } from 'react';
import { Sparkles, TimerReset } from 'lucide-react';
import { deltaEab, renderedStroke } from '../lib/physics';
import { PLAN_LEVELS, PLAN_WAITS, verdictLabel, verdictOf } from '../lib/simulation';
import type { PlanCell, TrialRead } from '../lib/simulation';
import { paintCellTile } from '../lib/render';
import type { FilterStudioState } from './useFilterStudio';

export function TrialPanel({ studio }: { studio: FilterStudioState }) {
  const { trials, chain } = studio;
  return <section className="panel trial-panel" aria-labelledby="trial-heading">
    <div className="section-heading"><h2 id="trial-heading">三段试算并排</h2>
      <span className="micro-label">同样光能 · 短强 / 长弱 / 刚冷</span></div>
    <div className="trial-strip">{trials.map(item => <TrialCard key={item.spec.id} trial={item} studio={studio}/>)}</div>
    <div className="trial-chain">
      <span className="micro-label"><TimerReset size={12}/>试算段之间延续状态，替换滤片才从实测初温起跑</span>
      <div className="chain-rows">{chain.map((result, index) => <div key={result.spec.id} className="chain-row">
        <span>{index ? '承接' : '起跑'} {result.entry.toFixed(1)}°C</span>
        <i/>
        <span>末温 {result.temperature.toFixed(1)}°C</span>
        <span className={'chip ' + (result.read.pass ? 'ok' : 'bad')}>Δ{result.read.worstDelta.toFixed(1)}</span>
      </div>)}</div>
    </div>
  </section>;
}

function TrialCard({ trial, studio }: { trial: TrialRead; studio: FilterStudioState }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = studio.strokes.find(item => item.id === 'wall-tide')!;
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const paint = () => paintCellTile(el, studio.filter, stroke, trial.temperature, trial.read.pass ? 1 : 0, 1, trial.read.worstDelta, studio.requirement.limit);
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(el);
    return () => observer.disconnect();
  }, [studio.filter, stroke, trial, studio.requirement]);
  return <div className={'trial-card' + (trial.read.pass ? '' : ' fail')}>
    <div className="trial-head"><strong>{trial.spec.name}</strong>
      <span className={'verdict-pill ' + (trial.read.pass ? 'proved' : 'failed')}>{trial.read.pass ? '通过' : '失败'}</span></div>
    <canvas ref={canvas} aria-label={trial.spec.name + ' 标识色'}/>
    <div className="trial-metrics">
      <span><b>{trial.temperature.toFixed(1)}</b>°C</span>
      <span><b>Δ{trial.read.worstDelta.toFixed(1)}</b></span>
      <span><b>{Math.round(trial.read.trans * 100)}</b>%</span>
    </div>
    <p>{trial.spec.note}</p>
    <span className="micro-label">光能 {trial.energy.toFixed(2)} 光·秒</span>
  </div>;
}

export function PairPanel({ studio }: { studio: FilterStudioState }) {
  const { pair } = studio;
  const entry = pair.entry;
  const rows = [
    { key:'short', label:'短强光后标识', trial: pair.short, note:'1.5s 满载，立即亮标识' },
    { key:'long', label:'长弱光后标识', trial: pair.long, note:'6s 25%，同 1.5 光·秒' },
    { key:'cold', label:'刚冷却后标识', trial: pair.cold, note:'从 ' + pair.coldEntry.toFixed(1) + '°C 起跑' },
  ];
  return <section className="panel pair-panel" aria-labelledby="pair-heading">
    <div className="section-heading"><h2 id="pair-heading">同一滤片 · 三种光后</h2><span className="micro-label">并排比较</span></div>
    <div className="pair-grid">{rows.map(row => <div key={row.key} className="pair-card">
      <span className="pair-label">{row.label}</span>
      <PairSwatch trial={row.trial} studio={studio}/>
      <div className="pair-metrics">
        <span>T <b>{row.trial.temperature.toFixed(1)}</b>°C</span>
        <span>Δ <b>{row.trial.read.worstDelta.toFixed(1)}</b></span>
        <span>亮 <b>{Math.round(row.trial.read.trans * 100)}</b>%</span>
      </div>
      <span className={'verdict-pill ' + (row.trial.read.pass ? 'proved' : 'failed')}>{row.trial.read.pass ? '满足' : '不满足'}</span>
      <p>{row.note}</p>
    </div>)}
    </div>
    <div className="pair-energy">
      <Sparkles size={13}/>
      <span>短强与长弱吃下同样光能 <b>{pair.short.energy.toFixed(2)}</b> 光·秒；起跑于 {studio.filter.role === 'replacement'
        ? '替换片实测初温 ' : '演出承接温度 '}<b>{entry.toFixed(1)}°C</b>。</span>
    </div>
  </section>;
}

function PairSwatch({ trial, studio }: { trial: TrialRead; studio: FilterStudioState }) {
  const stroke = studio.strokes.find(item => item.id === 'wall-tide')!;
  const actual = renderedStroke(stroke.ink, studio.filter, trial.temperature, trial.spec.drive);
  const nominal = renderedStroke(stroke.ink, studio.filter, 24, trial.spec.drive);
  return <div className="pair-swatch">
    <div className="swatch" style={{ background: actual.hex }} title={'ΔE ' + deltaEab(actual, nominal).toFixed(1)}/>
    <div className="swatch ghost" style={{ background: nominal.hex }} title="参考温度"/>
  </div>;
}

export function PlanPanel({ studio }: { studio: FilterStudioState }) {
  const analysis = studio.analysis;
  return <section className="panel plan-panel" aria-labelledby="plan-heading">
    <div className="section-heading"><h2 id="plan-heading">调光 · 等待方案</h2>
      <span className="micro-label">{analysis ? (analysis.plans.cells[0]?.total ?? 0) + ' 场 / 格' : ''}</span></div>
    <p className="micro-label">横轴等候秒数，纵轴先导驱动；格内数字是通过场次。</p>
    {analysis ? <div className="plan-layout">
      <PlanMatrix plan={analysis.plans} studio={studio}/>
      <PlanSummary cells={analysis.plans.cells} studio={studio}/>
    </div> : <p className="muted">复算中…</p>}
  </section>;
}

function PlanMatrix({ plan, studio }: { plan: NonNullable<FilterStudioState['analysis']>['plans']; studio: FilterStudioState }) {
  const best = plan.cells.slice().sort((a, b) => {
    const av = (a.passCount === a.total ? 2 : a.passCount > 0 ? 1 : 0);
    const bv = (b.passCount === b.total ? 2 : b.passCount > 0 ? 1 : 0);
    if (bv !== av) return bv - av;
    return a.energy - b.energy;
  })[0];
  return <div className="plan-matrix">
    <div className="matrix-head"><span/> {PLAN_WAITS.map(wait => <span key={wait}>{wait}</span>)}</div>
    {PLAN_LEVELS.map(level => <div className="matrix-row" key={level}>
      <span className="level-label">{Math.round(level * 100)}%</span>
      {PLAN_WAITS.map(wait => {
        const cell = plan.cells.find(item => item.level === level && item.wait === wait);
        if (!cell) return <span key={wait}/>;
        const selected = best && best.level === level && best.wait === wait;
        return <div key={wait} className={'cell ' + verdictOf(cell.passCount, cell.total) + (selected ? ' best' : '')}
          title={Math.round(level * 100) + '% × 1.5s，等 ' + wait + 's：' + cell.passCount + '/' + cell.total}>
          {cell.passCount ? cell.passCount : '·'}
        </div>;
      })}
    </div>)}
  </div>;
}

function PlanSummary({ cells, studio }: { cells: PlanCell[]; studio: FilterStudioState }) {
  const proved = cells.filter(cell => cell.passCount === cell.total);
  const possible = cells.filter(cell => cell.passCount > 0 && cell.passCount < cell.total);
  const failed = cells.filter(cell => cell.passCount === 0);
  const cheapestProved = proved.slice().sort((a, b) => a.energy - b.energy || a.wait - b.wait)[0];
  return <div className="plan-summary">
    <div className="plan-counts">
      <span className="ok-count">{proved.length} 可证</span>
      <span className="warn-count">{possible.length} 可能</span>
      <span className="fail-count">{failed.length} 确定失败</span>
    </div>
    {cheapestProved ? <div className="plan-best">
      <strong>最省光能的可证方案</strong>
      <span>{Math.round(cheapestProved.level * 100)}% × 1.5s · 等 {cheapestProved.wait}s · 光能 {cheapestProved.energy.toFixed(2)}</span>
      <span className="mono">Δ{cheapestProved.read.worstDelta.toFixed(1)} · 亮 {Math.round(cheapestProved.read.trans * 100)}%</span>
    </div> : <div className="plan-best"><strong>无</strong><span>当前要求下没有全通过方案</span></div>}
    <div className="plan-actions">
      <button className="subtle" aria-pressed={studio.deep} onClick={() => studio.setDeep(!studio.deep)}>
        {studio.deep ? '精细场次 81 场' : '抽样 16 场'}
      </button>
      {cheapestProved && <button className="subtle" onClick={() => studio.setMessage(
        '采纳：先导 ' + Math.round(cheapestProved.level * 100) + '%，等候 ' + cheapestProved.wait + 's')}>
        采纳最省方案
      </button>}
    </div>
  </div>;
}
