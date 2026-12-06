import type { Channel, ChannelId } from '../model/channels';
import { CHANNEL_BANDS, NANOMETERS, channelHues, channelNames } from '../model/channels';
import { absorptionAt } from './physics';

export type CurvePoint = { lambda: number; value: number };

export function sampleCurve(channel: Channel, temperature: number): CurvePoint[] {
  const points: CurvePoint[] = [];
  for (let lambda = 400; lambda <= 700; lambda += 2) points.push({ lambda, value: absorptionAt(channel, temperature, lambda) });
  return points;
}

export type CurveState = { temperature: number; alpha: number; dashed: boolean };

export function paintCurves(
  target: HTMLCanvasElement,
  channels: readonly Channel[],
  states: readonly CurveState[],
  highlight: ChannelId | 'all',
  marker: number,
) {
  const rect = target.getBoundingClientRect();
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(40, Math.round(rect.width * scale));
  const height = Math.max(40, Math.round(rect.height * scale));
  if (target.width !== width || target.height !== height) {
    target.width = width;
    target.height = height;
  }
  const ctx = target.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const w = rect.width;
  const h = rect.height;
  ctx.clearRect(0, 0, w, h);
  const pad = { left: 28, right: 6, top: 6, bottom: 16 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;
  const xOf = (lambda: number) => pad.left + ((lambda - 400) / 300) * plotW;
  const yOf = (value: number) => pad.top + (1 - value) * plotH;

  for (const channel of channels) {
    const [lo, hi] = CHANNEL_BANDS[channel.id];
    ctx.fillStyle = channelHues[channel.id] + '12';
    ctx.fillRect(xOf(lo), pad.top, xOf(hi) - xOf(lo), plotH);
  }
  ctx.strokeStyle = '#39333b';
  ctx.lineWidth = 1;
  ctx.font = '9px "IBM Plex Mono", monospace';
  for (let v = 0; v <= 1; v += .25) {
    ctx.beginPath();
    ctx.moveTo(pad.left, yOf(v));
    ctx.lineTo(w - pad.right, yOf(v));
    ctx.stroke();
    ctx.fillStyle = '#9b8d91';
    ctx.fillText(String(Math.round(v * 100)), 3, yOf(v) + 3);
  }
  for (let lambda = 400; lambda <= 700; lambda += 50) {
    ctx.beginPath();
    ctx.moveTo(xOf(lambda), pad.top);
    ctx.lineTo(xOf(lambda), h - pad.bottom);
    ctx.stroke();
    ctx.fillStyle = '#9b8d91';
    ctx.fillText(String(lambda), xOf(lambda) - 9, h - 5);
  }

  for (const state of states) {
    for (const channel of channels) {
      if (highlight !== 'all' && highlight !== channel.id) continue;
      ctx.globalAlpha = state.alpha;
      ctx.strokeStyle = channelHues[channel.id];
      ctx.lineWidth = state.dashed ? 1 : 1.8;
      ctx.setLineDash(state.dashed ? [4, 3] : []);
      ctx.beginPath();
      sampleCurve(channel, state.temperature).forEach((point, index) => {
        const x = xOf(point.lambda);
        const y = yOf(point.value);
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      if (!state.dashed) {
        ctx.fillStyle = channelHues[channel.id];
        channel.curve.forEach((value, index) => {
          const lambda = NANOMETERS[index];
          if (lambda < 400 || lambda > 700) return;
          ctx.fillRect(xOf(lambda) - 1.5, yOf(value) - 1.5, 3, 3);
        });
      }
    }
  }
  ctx.globalAlpha = 1;

  if (marker >= 400 && marker <= 700) {
    const x = xOf(marker);
    ctx.strokeStyle = '#ffd0ae';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, pad.top);
    ctx.lineTo(x, h - pad.bottom);
    ctx.stroke();
    const temperature = states[0]?.temperature ?? 24;
    ctx.font = '9px "IBM Plex Mono", monospace';
    channels.forEach((channel, index) => {
      const value = absorptionAt(channel, temperature, marker);
      ctx.fillStyle = channelHues[channel.id];
      ctx.fillText(channelNames[channel.id] + ' ' + (value * 100).toFixed(0) + '%', x + 4, pad.top + 11 + index * 11);
    });
  }
}
