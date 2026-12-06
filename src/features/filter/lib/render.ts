import type { Filter } from './physics';
import { deltaEab, labOf, nominalStroke, renderedStroke } from './physics';
import type { SealRequirement, Stroke } from '../model/marks';
import type { HintCue, PlanCell, Sample } from './simulation';
import { sampleTrack } from './simulation';

const FONT = '"Geist","PingFang SC","Hiragino Sans GB",sans-serif';
const MONO = '"IBM Plex Mono","Space Mono",monospace';

function setup(target: HTMLCanvasElement) {
  const rect = target.getBoundingClientRect();
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(40, Math.round(rect.width * scale));
  const height = Math.max(30, Math.round(rect.height * scale));
  if (target.width !== width || target.height !== height) {
    target.width = width;
    target.height = height;
  }
  const ctx = target.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  return { ctx, w: rect.width, h: rect.height };
}

/** 单条笔画：名义 / 滤后对照，圈出观众必须认得的那笔 */
export function paintStrokeCard(
  target: HTMLCanvasElement,
  filter: Filter,
  stroke: Stroke,
  temperature: number,
  drive: number,
  requirement: SealRequirement,
) {
  const view = setup(target);
  if (!view) return;
  const { ctx, w, h } = view;
  ctx.fillStyle = '#1b191d';
  ctx.fillRect(0, 0, w, h);

  const actual = renderedStroke(stroke.ink, filter, temperature, drive);
  const nominal = nominalStroke(stroke.ink, drive);
  const delta = deltaEab(actual, nominal);
  const pad = 10;
  const head = 15;
  const foot = 26;
  const plotTop = head + 4;
  const plotH = h - plotTop - foot;
  const plotW = w - pad * 2;
  const path = stroke.path;

  // 墙面底：让笔画亮度看得出来
  ctx.fillStyle = '#2c2730';
  ctx.fillRect(pad, plotTop, plotW, plotH);

  const drawPath = (color: string, factor: number, alpha: number) => {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, stroke.width * plotW * factor);
    ctx.beginPath();
    path.forEach(([u, v], index) => {
      const x = pad + u * plotW;
      const y = plotTop + v * plotH;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;
  };

  // 圈选：虚线范围
  const minU = Math.min(...path.map(p => p[0]));
  const maxU = Math.max(...path.map(p => p[0]));
  const minV = Math.min(...path.map(p => p[1]));
  const maxV = Math.max(...path.map(p => p[1]));
  ctx.strokeStyle = '#8d7c80';
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 1;
  ctx.strokeRect(
    pad + minU * plotW - 5,
    plotTop + minV * plotH - 5,
    (maxU - minU) * plotW + 10,
    (maxV - minV) * plotH + 10,
  );
  ctx.setLineDash([]);

  drawPath(nominal.hex, 1, .42);
  drawPath(actual.hex, .58, 1);

  // 头：名字 + ΔE
  ctx.font = '600 10px ' + FONT;
  ctx.fillStyle = '#e9dbd3';
  ctx.fillText(stroke.name, pad, head - 4);
  ctx.textAlign = 'right';
  ctx.font = '600 11px ' + MONO;
  ctx.fillStyle = delta <= requirement.limit ? '#9ee0ae' : '#ff8f7d';
  ctx.fillText('ΔE ' + delta.toFixed(1), w - pad, head - 3);
  ctx.textAlign = 'left';

  // 脚：两枚色块 + 标注
  const size = 15;
  const base = h - size - 5;
  ctx.fillStyle = nominal.hex;
  ctx.fillRect(pad, base, size, size);
  ctx.fillStyle = actual.hex;
  ctx.fillRect(pad + size + 4, base, size, size);
  ctx.font = '9px ' + FONT;
  ctx.fillStyle = '#9f9095';
  ctx.fillText('名义', pad, base - 2);
  ctx.fillText('滤后', pad + size + 4, base - 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#b9a8a3';
  ctx.font = '9px ' + FONT;
  ctx.fillText(stroke.seal + ' · ' + Math.round(actual.luminance * 100), w - pad, base + size - 3);
  ctx.textAlign = 'left';
}

/** 演出温度 / 铺光曲线 + 提示区间 */
export function paintShowStrip(
  target: HTMLCanvasElement,
  options: {
    samples: readonly Sample[];
    cues: readonly HintCue[];
    wash: readonly { second: number; level: number }[];
    time: number;
    violation?: { second: number };
    selectedCue?: string;
  },
) {
  const view = setup(target);
  if (!view) return;
  const { ctx, w, h } = view;
  const pad = { left: 26, right: 8, top: 30, bottom: 13 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;
  const xOf = (t: number) => pad.left + (t / 18) * plotW;
  const tMin = 18;
  const tMax = 44;
  const yOf = (t: number) => pad.top + (1 - (t - tMin) / (tMax - tMin)) * plotH;

  ctx.fillStyle = '#19171b';
  ctx.fillRect(0, 0, w, h);
  ctx.font = '9px ' + MONO;

  for (let t = tMin; t <= tMax; t += 4) {
    ctx.strokeStyle = '#312c33';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, yOf(t));
    ctx.lineTo(w - pad.right, yOf(t));
    ctx.stroke();
    ctx.fillStyle = '#8f8287';
    ctx.fillText(String(t), 3, yOf(t) + 3);
  }
  for (let s = 0; s <= 18; s += 3) {
    ctx.strokeStyle = '#28242b';
    ctx.beginPath();
    ctx.moveTo(xOf(s), pad.top - 6);
    ctx.lineTo(xOf(s), h - pad.bottom);
    ctx.stroke();
    ctx.fillStyle = '#8f8287';
    ctx.fillText(String(s), xOf(s) - 3, h - 3);
  }

  // 先画提示区间带
  for (const cue of options.cues) {
    const active = options.selectedCue === cue.id;
    const x1 = xOf(cue.window[0]);
    const x2 = xOf(cue.window[1]);
    ctx.fillStyle = active ? 'rgba(255,175,130,.26)' : 'rgba(255,175,130,.07)';
    ctx.fillRect(x1, pad.top, x2 - x1, plotH);
    ctx.strokeStyle = active ? '#ffaf82' : 'rgba(255,175,130,.38)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x1 + .5, pad.top + .5, x2 - x1 - 1, plotH - 1);
  }

  // 铺光面积条（底部 6px）
  ctx.fillStyle = 'rgba(141,168,255,.35)';
  for (let px = 0; px < plotW; px += 2) {
    const second = (px / plotW) * 18;
    const level = sampleTrack(options.wash, second);
    const bar = Math.round(Math.min(1, level) * 8);
    ctx.fillRect(pad.left + px, h - pad.bottom - 2 - bar, 2, bar);
  }

  // 温度线
  ctx.strokeStyle = '#ffb27a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  options.samples.forEach((point, index) => {
    const x = xOf(point.t);
    const y = yOf(point.temperature);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // 提示名字画在最上一条，避免与曲线打架
  ctx.font = '8px ' + FONT;
  options.cues.forEach((cue, index) => {
    const active = options.selectedCue === cue.id;
    ctx.fillStyle = active ? '#ffe2c8' : '#b59a8b';
    const x = Math.max(pad.left + 2, Math.min(w - 46, xOf(cue.start)));
    ctx.fillText(cue.name, x, 10 + (index % 2) * 9);
  });

  if (options.violation) {
    const x = xOf(options.violation.second);
    ctx.strokeStyle = '#ff6f5e';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x, pad.top);
    ctx.lineTo(x, h - pad.bottom);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ff8f7d';
    ctx.beginPath();
    ctx.arc(x, pad.top + 4, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const x = xOf(options.time);
  ctx.strokeStyle = '#ffaf82';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, pad.top - 6);
  ctx.lineTo(x, h - pad.bottom);
  ctx.stroke();
  ctx.fillStyle = '#ffd0ae';
  ctx.font = '600 10px ' + MONO;
  ctx.fillText(options.time.toFixed(2) + 's', Math.min(w - 40, Math.max(pad.left, x + 4)), h - pad.bottom + 11);
}

/** 方案格：温度对应的实际标记色 */
export function paintCellTile(target: HTMLCanvasElement, filter: Filter, stroke: Stroke, temperature: number, passCount: number, total: number, worst: number, limit: number) {
  const view = setup(target);
  if (!view) return;
  const { ctx, w, h } = view;
  const actual = renderedStroke(stroke.ink, filter, temperature, .78);
  ctx.fillStyle = actual.hex;
  ctx.fillRect(0, 0, w, h);
  const ok = passCount === total;
  const none = passCount === 0;
  ctx.fillStyle = ok ? 'rgba(16,44,26,.78)' : none ? 'rgba(58,18,18,.8)' : 'rgba(64,50,18,.8)';
  ctx.fillRect(0, h - 15, w, 15);
  ctx.fillStyle = '#f6e9e1';
  ctx.font = '9px ' + MONO;
  ctx.fillText(temperature.toFixed(1) + '°', 3, 12);
  ctx.fillText(passCount + '/' + total, 3, h - 4);
  ctx.fillStyle = worst > limit ? '#ffb2a4' : '#c7f0cf';
  ctx.fillText('Δ' + worst.toFixed(1), w - 25, h - 4);
  void labOf;
}

export type { PlanCell };
