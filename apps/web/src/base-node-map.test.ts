import { describe, expect, it } from 'vitest';
import {
  actionChips,
  buildNodes,
  commandOf,
  placesOfRegion,
  routesWithin,
  type LocationRow,
  type RouteRow,
} from './base-node-map';

const places: LocationRow[] = [
  {
    id: 'b_market',
    name: '坊市',
    kind: 'market',
    region: 'qingyue',
    desc: '',
    art: 'front_place_tianji_market',
    actions: [
      { id: 'market', label: '入市打探', kind: 'market' },
      { id: 'visit', label: '寻人叙话', kind: 'meet' },
    ],
  },
  {
    id: 'a_sect',
    name: '宗门',
    kind: 'sect',
    region: 'qingyue',
    desc: '',
    art: 'front_place_qingyun_sect',
    actions: [{ id: 'visit', label: '拜山访友', kind: 'meet' }],
  },
  {
    id: 'c_danger',
    name: '野径',
    kind: 'danger',
    region: 'qingyue',
    desc: '',
    art: 'front_kind_danger',
    actions: [{ id: 'explore', label: '循径而行', kind: 'explore' }],
  },
  {
    id: 'other',
    name: '他州地点',
    kind: 'market',
    region: 'nanyue',
    desc: '',
    art: '',
    actions: [{ id: 'market', label: '他州坊市', kind: 'market' }],
  },
];

const routes: RouteRow[] = [
  { id: 'r1', from: 'a_sect', to: 'b_market', days: 1, needRealm: 0, desc: '' },
  { id: 'r2', from: 'b_market', to: 'other', days: 2, needRealm: 0, desc: '' },
];

describe('L3 据点节点图模型', () => {
  it('只取本州地点，并按宗门→坊市→险地排序', () => {
    expect(placesOfRegion(places, 'qingyue').map((row) => row.id)).toEqual([
      'a_sect',
      'b_market',
      'c_danger',
    ]);
  });

  it('路线只保留两端都在本州的', () => {
    const inside = routesWithin(routes, ['a_sect', 'b_market', 'c_danger']);
    expect(inside.map((row) => row.id)).toEqual(['r1']);
  });

  it('节点链按本州路线连出后继，链尾为空', () => {
    const nodes = buildNodes(placesOfRegion(places, 'qingyue'), routes);
    expect(nodes.map((node) => [node.id, node.next])).toEqual([
      ['a_sect', ['b_market']],
      ['b_market', []],
      ['c_danger', []],
    ]);
  });

  it('此处可做按动作种类去重，保留首次文案并记录地点', () => {
    const chips = actionChips(placesOfRegion(places, 'qingyue'));
    expect(chips.map((chip) => chip.kind)).toEqual(['meet', 'market', 'explore']);
    expect(chips.find((chip) => chip.kind === 'meet')?.places).toEqual(['宗门', '坊市']);
  });

  it('动作到命令的映射只覆盖白名单内的六种', () => {
    expect(commandOf('market')).toEqual({ name: 'do_xing', args: ['market'] });
    expect(commandOf('combat')).toEqual({ name: 'start-combat', args: [] });
    expect(commandOf('unknown')).toBeNull();
  });

  it('空州不报错，返回空节点与空 chip', () => {
    expect(placesOfRegion(places, 'xisha')).toEqual([]);
    expect(buildNodes([], routes)).toEqual([]);
    expect(actionChips([])).toEqual([]);
  });
});
