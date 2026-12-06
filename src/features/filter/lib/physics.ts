import type { Channel, ChannelId } from '../model/channels';
import { CHANNEL_BANDS, REFERENCE_T } from '../model/channels';

export type Filter = {
  id: string;
  /** installed：正在用的滤片，随演出延续状态；replacement：替换片，从实测初温起跑 */
  role: 'installed' | 'replacement';
  name: string;
  serial: string;
  note: string;
  channels: Channel[];
  /** 升温 / 冷却时间常数范围，秒 */
  heat: readonly [number, number];
  cool: readonly [number, number];
  /** 回落滞后的死区范围，°C */
  hysteresis: readonly [number, number];
  /** 实测初温 */
  measured: number;
  /** 实测初温的不确定范围，°C */
  initial: readonly [number, number];
};

export const AMBIENT_T = 22;
export const THERMAL_GAIN = 18;
export const TEMP_MIN = 8;
export const TEMP_MAX = 64;

const GRID: number[] = [];
for (let l = 400; l <= 700; l += 5) GRID.push(l);

const SPD = GRID.map(l => 0.34 + 0.66 * Math.exp(-Math.pow((l - 540) / 215, 2)));
const CMF_Y = (l: number) =>
  0.821 * Math.exp(-0.5 * Math.pow((l - 568.8) / 46.9, 2)) +
  0.286 * Math.exp(-0.5 * Math.pow((l - 530.9) / 16.3, 2));

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function opticsBlend(a: Optics, b: Optics, t: number): Optics {
  return {
    gain: { R:mix(a.gain.R,b.gain.R,t), G:mix(a.gain.G,b.gain.G,t), B:mix(a.gain.B,b.gain.B,t) },
    transY: mix(a.transY,b.transY,t),
    absorbed: mix(a.absorbed,b.absorbed,t),
    bands: { R:mix(a.bands.R,b.bands.R,t), G:mix(a.bands.G,b.bands.G,t), B:mix(a.bands.B,b.bands.B,t) },
  };
}
export { opticsBlend };

function knot(curve: number[], lambda: number) {
  const p = (lambda - 400) / 25;
  if (p <= 0) return curve[0];
  if (p >= curve.length - 1) return curve[curve.length - 1];
  const i = Math.floor(p);
  const f = p - i;
  return curve[i] * (1 - f) + curve[i + 1] * f;
}

export function absorptionAt(channel: Channel, temperature: number, lambda: number) {
  return clamp01(knot(channel.curve, lambda - channel.shift * (temperature - REFERENCE_T)));
}

export type Optics = {
  gain: Record<ChannelId, number>;
  transY: number;
  absorbed: number;
  bands: Record<ChannelId, number>;
};

export function filterFingerprint(filter: Filter) {
  return filter.channels.map(channel => channel.id + ':' + channel.curve.join(',') + ':' + channel.shift).join('|');
}

function computeAt(filter: Filter, temperature: number): Optics {
  const bands: Record<ChannelId, number> = { R: 0, G: 0, B: 0 };
  const bandRef: Record<ChannelId, number> = { R: 0, G: 0, B: 0 };
  let numY = 0, refY = 0, absorbed = 0, total = 0;
  for (let i = 0; i < GRID.length; i++) {
    const lambda = GRID[i], weight = SPD[i];
    let tau = 1, refTau = 1;
    for (const channel of filter.channels) {
      tau *= 1 - absorptionAt(channel, temperature, lambda);
      refTau *= 1 - absorptionAt(channel, REFERENCE_T, lambda);
    }
    numY += weight * tau * CMF_Y(lambda);
    refY += weight * refTau * CMF_Y(lambda);
    absorbed += weight * (1 - tau);
    total += weight;
    for (const channel of filter.channels) {
      const [lo, hi] = CHANNEL_BANDS[channel.id];
      if (lambda >= lo && lambda <= hi) {
        bands[channel.id] += weight * tau;
        bandRef[channel.id] += weight * refTau;
      }
    }
  }
  const gain = {} as Record<ChannelId, number>;
  for (const channel of filter.channels) {
    gain[channel.id] = bandRef[channel.id] > 1e-9 ? bands[channel.id] / bandRef[channel.id] : 1;
  }
  return { gain, transY: refY > 1e-9 ? numY / refY : 1, absorbed: absorbed / total, bands };
}

const TABLE_STEP = 0.25;
const tables = new Map<string, Optics[]>();

function tableFor(filter: Filter) {
  const key = filterFingerprint(filter);
  const cached = tables.get(key);
  if (cached) return cached;
  const count = Math.round((TEMP_MAX - TEMP_MIN) / TABLE_STEP) + 1;
  const optics: Optics[] = [];
  for (let i = 0; i < count; i++) optics.push(computeAt(filter, TEMP_MIN + i * TABLE_STEP));
  if (tables.size > 10) tables.clear();
  tables.set(key, optics);
  return optics;
}

export function opticsAt(filter: Filter, temperature: number): Optics {
  const table = tableFor(filter);
  const raw = (temperature - TEMP_MIN) / TABLE_STEP;
  if (raw <= 0) return table[0];
  if (raw >= table.length - 1) return table[table.length - 1];
  const index = Math.floor(raw);
  return opticsBlend(table[index], table[index + 1], raw - index);
}

const toLinear = (value: number) =>
  value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);

export function hexToLinear(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [toLinear(((n >> 16) & 255) / 255), toLinear(((n >> 8) & 255) / 255), toLinear((n & 255) / 255)];
}

const toSrgb = (value: number) =>
  value <= 0.0031308 ? 12.92 * value : 1.055 * Math.pow(value, 0.41666) - 0.055;

export function linearToHex(rgb: readonly number[]) {
  const enc = (v: number) => Math.round(Math.max(0, Math.min(1, toSrgb(clamp01(v)))) * 255).toString(16).padStart(2, '0');
  return '#' + enc(rgb[0]) + enc(rgb[1]) + enc(rgb[2]);
}

export type Lab = { l: number; a: number; b: number; hex: string; luminance: number };

export function labOf(rgb: readonly number[]): Lab {
  const [r, g, b] = rgb;
  const X = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b;
  const Y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b;
  const Z = 0.0193339 * r + 0.1191920 * g + 0.9503041 * b;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(X / 0.95047), fy = f(Y / 1.0), fz = f(Z / 1.08883);
  return { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz), hex: linearToHex(rgb), luminance: Math.max(0, Y) };
}

export function renderedStroke(inkHex: string, filter: Filter, temperature: number, level: number): Lab {
  const ink = hexToLinear(inkHex);
  const optics = opticsAt(filter, temperature);
  return labOf(ink.map((value, index) => {
    const channel: ChannelId = index === 0 ? 'R' : index === 1 ? 'G' : 'B';
    return clamp01(value * optics.gain[channel] * optics.transY * level);
  }));
}

export function nominalStroke(inkHex: string, level: number): Lab {
  return labOf(hexToLinear(inkHex).map(value => value * level));
}

export function deltaEab(a: Lab, b: Lab) {
  return Math.hypot(a.a - b.a, a.b - b.b);
}

export type ThermalParams = { heat: number; cool: number; hysteresis: number; ambient: number; gain: number };

export function makeParams(sample: { heat: number; cool: number; hysteresis: number }): ThermalParams {
  return { heat: sample.heat, cool: sample.cool, hysteresis: sample.hysteresis, ambient: AMBIENT_T, gain: THERMAL_GAIN };
}

/** 受光升温 / 失光冷却，回落死区内停住；目标温度随吸收率升高（正反馈） */
export function thermalStep(filter: Filter, params: ThermalParams, temperature: number, level: number, dt: number) {
  const target = params.ambient + params.gain * opticsAt(filter, temperature).absorbed * level;
  if (target > temperature + params.hysteresis / 2) {
    return temperature + (target - temperature) * (1 - Math.exp(-dt / params.heat));
  }
  if (target < temperature - params.hysteresis / 2) {
    return temperature + (target - temperature) * (1 - Math.exp(-dt / params.cool));
  }
  return temperature;
}

export function midRange(range: readonly [number, number]) {
  return (range[0] + range[1]) / 2;
}
