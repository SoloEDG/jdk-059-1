export type Stroke = {
  id: string;
  name: string;
  surfaceId: string;
  regionId: string;
  /** 落在区域 u/v 内的折线：观众必须认得的细笔画 */
  path: readonly (readonly [number, number])[];
  ink: string;
  width: number;
  seal: string;
};

export const initialStrokes: Stroke[] = [
  { id:'wall-tide', name:'潮线细笔', surfaceId:'wall', regionId:'wall-pattern', seal:'星潮标识',
    ink:'#f8b77c', width:.03, path:[[.10,.30],[.26,.35],[.42,.29],[.58,.39],[.74,.31],[.90,.37]] },
  { id:'wall-braid', name:'回纹细笔', surfaceId:'wall', regionId:'wall-pattern', seal:'星潮标识',
    ink:'#f2a267', width:.024, path:[[.12,.57],[.28,.52],[.44,.61],[.60,.53],[.76,.60],[.88,.55]] },
  { id:'frieze-rule', name:'门楣刻线', surfaceId:'frieze', regionId:'frieze-pattern', seal:'门楣标识',
    ink:'#ffb27a', width:.05, path:[[.05,.52],[.24,.47],[.45,.55],[.66,.48],[.86,.53],[.95,.50]] },
  { id:'column-core', name:'柱心蓝线', surfaceId:'column-1', regionId:'pillar-1', seal:'立柱标识',
    ink:'#83a6fc', width:.05, path:[[.5,.06],[.5,.28],[.5,.62],[.5,.94]] },
];

export type SealRequirement = {
  /** 标识色差允许上限，ΔE(ab) */
  limit: number;
  /** 滤片总亮度相对名义值的允许区间 */
  minTrans: number;
  maxTrans: number;
  /** 笔画最小可见亮度 */
  minLuminance: number;
};

export const defaultRequirement: SealRequirement = { limit:5, minTrans:.6, maxTrans:1.08, minLuminance:.16 };

export type HintWindow = {
  id: string;
  name: string;
  strokeId: string;
  surfaceId: string;
  regionId: string;
  earliest: number;
  latest: number;
  duration: number;
  drive: number;
};

export const initialWindows: HintWindow[] = [
  { id:'hint-open', name:'开场标识', strokeId:'wall-tide', surfaceId:'wall', regionId:'wall-pattern',
    earliest:2.6, latest:6.4, duration:1.2, drive:.6 },
  { id:'hint-mid', name:'中段标识', strokeId:'frieze-rule', surfaceId:'frieze', regionId:'frieze-pattern',
    earliest:6.8, latest:10.8, duration:1.0, drive:.6 },
  { id:'hint-close', name:'收尾标识', strokeId:'column-core', surfaceId:'column-1', regionId:'pillar-1',
    earliest:11.0, latest:15.4, duration:1.4, drive:.6 },
];

export const initialPlacements: Record<string, number> = { 'hint-open':3.0, 'hint-mid':8.2, 'hint-close':12.0 };

export function clampHint(window: HintWindow, start: number) {
  const lo = Math.min(window.earliest, window.latest);
  const hi = Math.max(window.earliest, window.latest);
  const step = Math.round(start * 10) / 10;
  return Math.max(lo, Math.min(hi, step));
}
