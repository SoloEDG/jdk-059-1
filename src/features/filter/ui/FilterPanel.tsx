import { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { Channel, ChannelId } from '../model/channels';
import { CHANNEL_ORDER, NANOMETERS, channelHues, channelNames } from '../model/channels';
import type { Filter } from '../lib/physics';
import { AMBIENT_T, opticsAt } from '../lib/physics';
import { paintCurves } from '../lib/curve';
import type { FilterStudioState } from './useFilterStudio';

export function FilterPanel({ studio }: { studio: FilterStudioState }) {
  return <section className="panel filter-panel" aria-labelledby="filter-heading">
    <div className="section-heading"><h2 id="filter-heading">可替换滤片</h2><SlidersHorizontal size={16}/></div>
    <div className="filter-list">{studio.filters.map(item => (
      <button key={item.id} className="filter-row" aria-pressed={item.id === studio.filter.id} onClick={() => studio.pickFilter(item.id)}>
        <i style={{ background: item.channels.map(c => channelHues[c.id]).join(',') }}/>
        <span><strong>{item.name}<b className={"role " + item.role}>{item.role === 'replacement' ? '替换' : '在装'}</b></strong><small>{item.serial} · {item.note}</small></span>
      </button>
    ))}</div>
    <ThermalRanges studio={studio}/>
  </section>;
}

function ThermalRanges({ studio }: { studio: FilterStudioState }) {
  const filter = studio.filter;
  const rows = [
    { key:'heat', label:'升温 τ', min:.4, max:4, step:.1, unit:'s' },
    { key:'cool', label:'冷却 τ', min:3, max:16, step:.5, unit:'s' },
    { key:'hysteresis', label:'回落滞后', min:0, max:1.6, step:.1, unit:'°C' },
    { key:'initial', label:'实测初温', min:19, max:27, step:.1, unit:'°C' },
  ] as const;
  return <div className="thermal-ranges">
    <p className="micro-label">按实测范围录入，场次判定取范围内的组合</p>
    {rows.map(row => <div className="range-row" key={row.key}>
      <span className="range-name">{row.label}</span>
      {([0,1] as const).map(index => <input key={index} type="range" aria-label={row.label + (index ? '上限' : '下限')}
        min={row.min} max={row.max} step={row.step} value={filter[row.key][index]}
        onChange={event => studio.setThermal(row.key, index, Number(event.target.value))}/>)}
      <output>{filter[row.key][0].toFixed(1)}–{filter[row.key][1].toFixed(1)}{row.unit}</output>
    </div>)}
    <div className="measure-row"><span>实测初温</span><output>{filter.measured.toFixed(1)}°C</output>
      <span className="muted">环境 {AMBIENT_T}°C</span></div>
  </div>;
}

export function CurvePanel({ studio }: { studio: FilterStudioState }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [temperature, setTemperature] = useState(36);
  const [marker, setMarker] = useState(560);
  const [mode, setMode] = useState<'knots' | 'compare'>('knots');
  const channel = studio.channel;
  const applied = studio.filter;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const paint = () => paintCurves(
      el,
      applied.channels,
      mode === 'knots'
        ? [{ temperature: 24, alpha: 1, dashed: false }, { temperature, alpha: .55, dashed: true }]
        : [{ temperature: 24, alpha: .85, dashed: false }, { temperature, alpha: .85, dashed: false }],
      mode === 'knots' ? channel.id : 'all',
      marker,
    );
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(el);
    return () => observer.disconnect();
  }, [applied, channel.id, temperature, marker, mode]);

  const knots = channel.curve;
  const optics = opticsAt(applied, temperature);

  return <section className="panel curve-panel" aria-labelledby="curve-heading">
    <div className="section-heading"><h2 id="curve-heading">吸收曲线</h2>
      <span className="micro-label">400–700nm · 13 节点</span></div>
    <div className="curve-toolbar">
      {CHANNEL_ORDER.map(id => {
        const item = applied.channels.find(c => c.id === id)!;
        return <button key={id} aria-pressed={studio.channelId === id} onClick={() => studio.setChannelId(id)}>
          <i style={{ background: channelHues[id] }}/>{channelNames[id]}</button>;
      })}
      <span className="spacer"/>
      <button className="subtle" aria-pressed={mode === 'knots'} onClick={() => setMode('knots')}>单通道</button>
      <button className="subtle" aria-pressed={mode === 'compare'} onClick={() => setMode('compare')}>三通道</button>
    </div>
    <div className="curve-stage"><canvas ref={canvas} aria-label="吸收曲线图"/></div>
    <div className="curve-readout">
      <label>读数波长 <input type="range" min={400} max={700} step={5} value={marker}
        onChange={event => setMarker(Number(event.target.value))} aria-label="读数波长"/><output>{marker}nm</output></label>
      <label>对照温度 <input type="range" min={AMBIENT_T} max={44} step={.5} value={temperature}
        onChange={event => setTemperature(Number(event.target.value))} aria-label="对照温度"/><output>{temperature.toFixed(1)}°C</output></label>
    </div>
    {mode === 'knots' && <>
      <div className="knot-grid" aria-label="吸收率节点">
        {NANOMETERS.map((lambda, index) => <label key={lambda} className="knot">
          <span>{lambda}</span>
          <input type="number" min={0} max={1} step={.01} value={Math.round(knots[index] * 100) / 100}
            aria-label={String(lambda) + 'nm 吸收率'}
            onChange={event => studio.setKnotValue(index, event.currentTarget.valueAsNumber)}/>
        </label>)}
      </div>
      <div className="range-row shift-row">
        <span className="range-name">热漂移</span>
        <input type="range" min={-4} max={4} step={.1} value={channel.shift} aria-label="热漂移"
          onChange={event => studio.setShiftValue(Number(event.target.value))}/>
        <output>{channel.shift.toFixed(1)} nm/K</output>
      </div>
      <div className="curve-actions">
        <button className="subtle" aria-pressed={channel.kind === 'edge'} onClick={() => studio.setChannelKind('edge')}>吸收边</button>
        <button className="subtle" aria-pressed={channel.kind === 'band'} onClick={() => studio.setChannelKind('band')}>吸收带</button>
        <button className="subtle" aria-pressed={channel.kind === 'broad'} onClick={() => studio.setChannelKind('broad')}>宽带</button>
        <button className="subtle" onClick={studio.resetCurrentChannel}>恢复标准</button>
      </div>
    </>}
    <div className="optics-readout">
      <span>总通过 <strong>{Math.round(optics.transY * 100)}%</strong></span>
      <span>吸收 <strong>{Math.round(optics.absorbed * 100)}%</strong></span>
      <span>红 <strong>{Math.round(optics.gain.R * 100)}%</strong></span>
      <span>绿 <strong>{Math.round(optics.gain.G * 100)}%</strong></span>
      <span>蓝 <strong>{Math.round(optics.gain.B * 100)}%</strong></span>
    </div>
    <ChannelSummary channels={applied.channels} active={studio.channelId}/>
  </section>;
}

function ChannelSummary({ channels, active }: { channels: Channel[]; active: ChannelId }) {
  return <div className="channel-summary">{channels.map(channel => <span key={channel.id} className={channel.id === active ? 'active' : ''}>
    <i style={{ background: channelHues[channel.id] }}/>
    {(channel.curve.reduce((sum, value) => sum + value, 0) / channel.curve.length * 100).toFixed(0)}%
    <b>{channel.shift > 0 ? '+' : ''}{channel.shift.toFixed(1)}</b>
  </span>)}</div>;
}

export function RequirementPanel({ studio }: { studio: FilterStudioState }) {
  const requirement = studio.requirement;
  return <section className="panel requirement-panel" aria-labelledby="require-heading">
    <div className="section-heading"><h2 id="require-heading">标识要求</h2><span className="micro-label">观众必须认得</span></div>
    <div className="range-row">
      <span className="range-name">色差上限</span>
      <input type="range" min={1} max={12} step={.5} value={requirement.limit} aria-label="色差上限"
        onChange={event => studio.setRequire('limit', Number(event.target.value))}/>
      <output>ΔE ≤ {requirement.limit.toFixed(1)}</output>
    </div>
    <div className="range-row">
      <span className="range-name">亮度下限</span>
      <input type="range" min={.2} max={1} step={.02} value={requirement.minTrans} aria-label="亮度下限"
        onChange={event => studio.setRequire('minTrans', Number(event.target.value))}/>
      <output>{Math.round(requirement.minTrans * 100)}%</output>
    </div>
    <div className="range-row">
      <span className="range-name">笔画亮度</span>
      <input type="range" min={.04} max={.3} step={.01} value={requirement.minLuminance} aria-label="笔画最小亮度"
        onChange={event => studio.setRequire('minLuminance', Number(event.target.value))}/>
      <output>≥ {Math.round(requirement.minLuminance * 100)}%</output>
    </div>
    <div className="range-row">
      <span className="range-name">亮度上限</span>
      <input type="range" min={.6} max={1.3} step={.02} value={requirement.maxTrans} aria-label="亮度上限"
        onChange={event => studio.setRequire('maxTrans', Number(event.target.value))}/>
      <output>{Math.round(requirement.maxTrans * 100)}%</output>
    </div>
    <p className="requirement-note">亮起时同时比较标识色差、滤片总亮度与笔画可见亮度；任何一项超限即判违约。</p>
  </section>;
}
