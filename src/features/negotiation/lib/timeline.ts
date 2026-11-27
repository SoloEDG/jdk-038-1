import type { FulfillmentEntry, JunctionSeizure, NegotiationTable, PassagePledge, Pledge, TileKey } from '../../../shared/negotiation';
import { blockedTiles } from './routing';
import { evaluate, type Occupancy, type PassageSchedule } from './solver';

/** 登记第三方夺取路口：只影响谈判事实层，不触碰正式战局。 */
export function registerSeizure(table: NegotiationTable, tile: TileKey, round: number): NegotiationTable {
  if (table.seizures.some(item => item.tile === tile)) return table;
  return { ...table, seizures: [...table.seizures, { tile, round }] };
}

/** 账本中该承诺已抵达的最远路段（夺点后续算起点用）。 */
function furthestIndex(table: NegotiationTable, pledge: PassagePledge): number | null {
  const east = pledge.direction === 'east';
  let furthest: number | null = null;
  for (const entry of table.ledger) {
    if (entry.pledgeId !== pledge.id || entry.segmentIndex === undefined) continue;
    if (furthest === null || (east ? entry.segmentIndex > furthest : entry.segmentIndex < furthest)) furthest = entry.segmentIndex;
  }
  return furthest;
}

/**
 * 部分履行模拟：当一条通行承诺没有可全程执行的联合排程时（例如路口将被夺取），
 * 按“尽早进入、能走则走、遇封停在原地”的确定规则，独立模拟它在 targetRound 前
 * 实际能占住的路段。这些既成事实必须入账，事后不冲销；它不代表承诺整体仍可行。
 */
function partialOccupancies(table: NegotiationTable, pledge: PassagePledge, targetRound: number): Occupancy[] {
  const corridor = table.corridors.find(item => item.id === pledge.corridorId);
  if (!corridor) return [];
  const east = pledge.direction === 'east';
  const end = east ? corridor.tiles.length - 1 : 0;
  const reached = furthestIndex(table, pledge);
  let index = reached ?? (east ? 0 : corridor.tiles.length - 1);
  const stop = Math.min(targetRound, pledge.window.to, table.horizon);
  const occupancies: Occupancy[] = [];
  for (let round = Math.max(pledge.window.from, table.currentRound); round <= stop; round++) {
    if (blockedTiles(table.seizures, round).has(corridor.tiles[index])) break;
    occupancies.push({ pledgeId: pledge.id, corridorId: corridor.id, index, round, direction: pledge.direction, load: pledge.load });
    if (index === end) break;
    const next = east ? index + 1 : index - 1;
    if (!blockedTiles(table.seizures, round + 1).has(corridor.tiles[next])) index = next;
  }
  return occupancies;
}

/**
 * 推进谈判时钟到 targetRound：
 * 1. 可行承诺按联合排程入账；被阻断的承诺按既成推进部分入账（依原事实永久保留）；
 * 2. 已被第三方夺取的格，其未来时段不会进入排程，自然终止；
 * 3. 入账完成后重新求解剩余承诺，给出夺点后的新可行组合。
 */
export function advanceRounds(table: NegotiationTable, targetRound: number): { table: NegotiationTable; report: ReturnType<typeof evaluate>; newlyFulfilled: FulfillmentEntry[] } {
  const report = evaluate(table);
  const entries: FulfillmentEntry[] = [];
  const scheduleByPledge = new Map(report.schedules.map(schedule => [schedule.pledgeId, schedule]));

  for (const pledge of table.pledges) {
    const windowRounds = roundsBetween(pledge, table.currentRound, targetRound);
    if (pledge.kind === 'openGarrison') {
      for (const round of windowRounds) {
        if (blockedTiles(table.seizures, round).has(pledge.tile)) continue;
        entries.push({ pledgeId: pledge.id, round, detail: `第 ${round} 轮据点 ${pledge.tile} 保持不设防` });
      }
      continue;
    }
    const schedule = scheduleByPledge.get(pledge.id);
    const occupancies = schedule
      ? schedule.occupancies
      : partialOccupancies(table, pledge, targetRound);
    for (const occupancy of occupancies) {
      if (occupancy.round < table.currentRound || occupancy.round > targetRound) continue;
      entries.push({
        pledgeId: pledge.id,
        round: occupancy.round,
        corridorId: occupancy.corridorId,
        segmentIndex: occupancy.index,
        detail: `第 ${occupancy.round} 轮中立队占用走廊「${occupancy.corridorId}」路段 #${occupancy.index}（${occupancy.direction === 'east' ? '东向' : '西向'} ${occupancy.load} 队）`,
      });
    }
  }

  entries.sort((a, b) => a.round - b.round || a.pledgeId.localeCompare(b.pledgeId));
  const next: NegotiationTable = {
    ...table,
    currentRound: Math.min(targetRound, table.horizon),
    ledger: [...table.ledger, ...entries],
  };
  return { table: next, report: evaluate(next), newlyFulfilled: entries };
}

function roundsBetween(pledge: Pledge, from: number, to: number): number[] {
  const start = Math.max(pledge.window.from, from);
  const end = Math.min(pledge.window.to, to);
  const rounds: number[] = [];
  for (let round = start; round <= end; round++) rounds.push(round);
  return rounds;
}

/** 夺点后重算：直接对当前表重新评估，已入账部分不参与也不被冲销。 */
export function recomputeAfterSeizure(table: NegotiationTable): ReturnType<typeof evaluate> {
  return evaluate(table);
}

export function scheduleOf(report: ReturnType<typeof evaluate>, pledgeId: string): PassageSchedule | undefined {
  return report.schedules.find(schedule => schedule.pledgeId === pledgeId);
}

export function seizureAt(seizures: JunctionSeizure[], tile: string): JunctionSeizure | undefined {
  return seizures.find(item => item.tile === tile);
}
