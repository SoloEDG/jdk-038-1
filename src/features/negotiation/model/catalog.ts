import type { Corridor, OpenGarrisonPledge, PassagePledge, Pledge, Signatory } from '../../../shared/negotiation';
import type { RoundWindow } from '../../../shared/negotiation';

/**
 * 默认走廊均取自六边形地图上的真实相邻链，可用 adjacentKeys 校验。
 * capacity 是该走廊每个路段、每一轮的通行容量（对向会合并计入）。
 */
export function defaultCorridors(): Corridor[] {
  return [
    { id: 'central', label: '中央走廊', capacity: 2, tiles: ['-2,0', '-1,0', '0,0', '1,0', '2,0'] },
    { id: 'north-pass', label: '北隘走廊', capacity: 1, tiles: ['-1,-1', '0,-1', '1,-1', '1,0'] },
    { id: 'south-pass', label: '南隘走廊', capacity: 1, tiles: ['-1,1', '0,1', '1,1', '1,0'] },
  ];
}

let passageSeq = 0;
let garrisonSeq = 0;

export function makePassage(partial: Omit<PassagePledge, 'id' | 'kind' | 'mandatory'> & { mandatory?: boolean }): PassagePledge {
  passageSeq += 1;
  return { kind: 'passage', id: `passage-${passageSeq}`, mandatory: false, ...partial };
}

export function makeOpenGarrison(partial: Omit<OpenGarrisonPledge, 'id' | 'kind' | 'mandatory'> & { mandatory?: boolean }): OpenGarrisonPledge {
  garrisonSeq += 1;
  return { kind: 'openGarrison', id: `garrison-${garrisonSeq}`, mandatory: false, ...partial };
}

export function describePledge(pledge: Pledge, corridors: Corridor[]): string {
  const windowText = (w: RoundWindow) => w.from === w.to ? `第 ${w.from} 轮` : `第 ${w.from}–${w.to} 轮`;
  if (pledge.kind === 'passage') {
    const corridor = corridors.find(item => item.id === pledge.corridorId);
    const dir = pledge.direction === 'east' ? '东向借道' : '西向借道';
    return `${corridor?.label ?? pledge.corridorId} · ${dir} ${pledge.load} 队 · ${windowText(pledge.window)}`;
  }
  return `据点 ${pledge.tile} 不设防 · ${windowText(pledge.window)}`;
}

export function signatoryLabel(side: Signatory): string {
  return side === 'cedar' ? '杉卫' : '赤庭';
}
