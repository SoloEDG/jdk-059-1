import type { Filter } from '../lib/physics';
import { initialChannels } from './channels';

export const initialFilters: Filter[] = [
  { id:'primary', role:'installed', name:'主滤片 A', serial:'FL-01', note:'红端陡边，蓝端最不耐热',
    channels: initialChannels.map(channel => ({ ...channel, curve: channel.curve.slice() })),
    heat:[1.0,2.0], cool:[8,13], hysteresis:[.3,.7], measured:23.4, initial:[23.1,23.7] },
  { id:'spare', role:'replacement', name:'替换滤片 B', serial:'FL-02', note:'实测初温偏低；吸收带向蓝端平移',
    channels: initialChannels.map(channel => ({
      ...channel,
      curve: channel.curve.slice(),
      shift: channel.shift + (channel.id === 'R' ? 2 : channel.id === 'B' ? -3 : 0),
    })),
    heat:[.8,1.7], cool:[6,11], hysteresis:[.4,.9], measured:22.1, initial:[21.9,22.3] },
];
