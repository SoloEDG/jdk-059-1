export const NANOMETERS = [400,425,450,475,500,525,550,575,600,625,650,675,700] as const;
export const REFERENCE_T = 24;
export const CHANNEL_BANDS = { R: [600,700], G: [500,600], B: [400,500] } as const;

export type ChannelId = keyof typeof CHANNEL_BANDS;
export type ChannelKind = 'edge' | 'band' | 'broad';
export const CHANNEL_ORDER: ChannelId[] = ['R','G','B'];
export const channelNames: Record<ChannelId, string> = { R:'红通道', G:'绿通道', B:'蓝通道' };
export const channelHues: Record<ChannelId, string> = { R:'#ff8a6f', G:'#7fd4a1', B:'#7fa6ff' };

export type Channel = {
  id: ChannelId;
  name: string;
  /** 吸收率 0–1，按 NANOMETERS 的 13 个节点录入 */
  curve: number[];
  /** 热漂移 nm/K：升温时吸收带沿波长移动 */
  shift: number;
  kind: ChannelKind;
};

export const initialChannels: Channel[] = [
  { id:'R', name:'红通道', kind:'edge', shift:-1.4,
    curve:[.01,.01,.01,.01,.01,.01,.02,.05,.21,.60,.86,.93,.95] },
  { id:'G', name:'绿通道', kind:'band', shift:1.9,
    curve:[.06,.06,.06,.07,.17,.48,.76,.55,.20,.08,.06,.06,.06] },
  { id:'B', name:'蓝通道', kind:'broad', shift:2.4,
    curve:[.90,.90,.88,.80,.57,.25,.08,.03,.02,.02,.02,.02,.02] },
];

export const curveTemplates: Record<ChannelKind, readonly number[]> = {
  edge: [.32,.30,.26,.18,.10,.06,.06,.10,.24,.52,.78,.88,.92],
  band: [.08,.06,.06,.08,.24,.60,.82,.52,.16,.05,.03,.03,.03],
  broad: [.42,.44,.46,.44,.38,.30,.24,.20,.16,.12,.10,.09,.08],
};

export function setKnot(channel: Channel, index: number, value: number): Channel {
  if (!Number.isFinite(value)) return channel;
  const next = channel.curve.slice();
  next[index] = Math.max(0, Math.min(1, value));
  return { ...channel, curve: next };
}

export function setShift(channel: Channel, value: number): Channel {
  if (!Number.isFinite(value)) return channel;
  return { ...channel, shift: Math.max(-6, Math.min(6, value)) };
}

export function resetChannel(channel: Channel): Channel {
  return { ...initialChannels.find(item => item.id === channel.id)! };
}

export function curveLoad(channel: Channel) {
  return channel.curve.reduce((sum, value) => sum + value, 0) / channel.curve.length;
}
