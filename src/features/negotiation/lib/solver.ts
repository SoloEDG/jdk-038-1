import type {
  Corridor, JunctionSeizure, NegotiationTable, PassagePledge, Pledge, PledgeId, TileKey,
} from '../../../shared/negotiation';
import { blockedTiles } from '../lib/routing';

export interface Occupancy {
  pledgeId: PledgeId;
  corridorId: string;
  index: number;
  round: number;
  direction: 'east' | 'west';
  load: number;
}

export interface PassageSchedule {
  pledgeId: PledgeId;
  entryRound: number;
  exitRound: number;
  occupancies: Occupancy[];
}

export interface Conflict {
  type: 'capacity' | 'head-on' | 'window' | 'seizure' | 'garrison-control' | 'garrison-seized' | 'unknown-corridor';
  pledgeIds: PledgeId[];
  round?: number;
  corridorId?: string;
  tile?: string;
  message: string;
  /** 每条承诺单独看都可行，但联合执行才触发的冲突。 */
  jointOnly: boolean;
}

export interface RepairOption {
  cancelPledgeIds: PledgeId[];
  cost: number;
  restored: boolean;
  reason: string;
}

export interface FeasibilityReport {
  feasible: boolean;
  schedules: PassageSchedule[];
  conflicts: Conflict[];
  /** 单独评估即不可行的承诺（窗口内无路可走）。 */
  individuallyInfeasible: PledgeId[];
  /** 取消后可恢复联合可行的非必保方案（按代价升序）。 */
  repairs: RepairOption[];
  /** 必保条款彼此冲突时，指出取消哪条可恢复及代价。 */
  mandatoryBlockers: RepairOption[];
}

interface ActivePassage {
  pledge: PassagePledge;
  corridor: Corridor;
  startIndex: number;
  endIndex: number;
  clippedFrom: number;
  clippedTo: number;
}

interface SearchNode {
  active: ActivePassage;
  /** key: 进入轮次；value: 从进入轮到完成轮、每轮一个的完整占用序列（含等待轮）。 */
  entries: Map<number, Occupancy[]>;
}

const corridorCache = new WeakMap<NegotiationTable, Map<string, Corridor>>();

function corridorMap(table: NegotiationTable): Map<string, Corridor> {
  let map = corridorCache.get(table);
  if (!map) {
    map = new Map(table.corridors.map(corridor => [corridor.id, corridor]));
    corridorCache.set(table, map);
  }
  return map;
}

function isBlocked(corridor: Corridor, index: number, round: number, seizures: JunctionSeizure[]): boolean {
  return blockedTiles(seizures, round).has(corridor.tiles[index]);
}

/**
 * 单条通行承诺在走廊上的时间展开可达性：每轮可前进一格或原地等待，
 * 被夺取的格在夺取轮及之后不可进入。返回所有可行进入轮次与对应占用表。
 */
function individualEntries(active: ActivePassage, seizures: JunctionSeizure[], horizon: number): Map<number, Occupancy[]> {
  const { pledge, corridor, startIndex, endIndex, clippedFrom, clippedTo } = active;
  const east = pledge.direction === 'east';
  const results = new Map<number, Occupancy[]>();
  const limit = Math.min(clippedTo, horizon);
  for (let entry = clippedFrom; entry <= limit; entry++) {
    if (isBlocked(corridor, startIndex, entry, seizures)) continue;
    // frontier: 该轮每个可达位置 -> 走到该位置的完整占用序列（每轮一条，含等待）
    let frontier = new Map<number, Occupancy[]>([[
      startIndex,
      [{ pledgeId: pledge.id, corridorId: corridor.id, index: startIndex, round: entry, direction: pledge.direction, load: pledge.load }],
    ]]);
    let round = entry;
    while (round < limit && !frontier.has(endIndex)) {
      round += 1;
      const blocked = blockedTiles(seizures, round);
      const nextFrontier = new Map<number, Occupancy[]>();
      for (const [position, path] of frontier) {
        for (const next of [position, east ? position + 1 : position - 1]) {
          if (next < 0 || next >= corridor.tiles.length || blocked.has(corridor.tiles[next])) continue;
          if (nextFrontier.has(next)) continue;
          const occupancy: Occupancy = { pledgeId: pledge.id, corridorId: corridor.id, index: next, round, direction: pledge.direction, load: pledge.load };
          nextFrontier.set(next, [...path, occupancy]);
        }
      }
      frontier = nextFrontier;
    }
    const finish = frontier.get(endIndex);
    if (finish) results.set(entry, finish);
  }
  return results;
}

/** 走廊上一次移动（相邻轮之间跨越的边）：key 为 lowIndex:highIndex:fromRound。 */
interface EdgeFlow { edgeKey: string; low: number; high: number; fromRound: number; toRound: number; direction: 'east' | 'west'; load: number }

function edgeFlows(occupancies: Occupancy[]): EdgeFlow[] {
  const flows: EdgeFlow[] = [];
  for (let i = 1; i < occupancies.length; i++) {
    const from = occupancies[i - 1];
    const to = occupancies[i];
    if (from.index === to.index) continue; // 原地等待不产生边流量
    const low = Math.min(from.index, to.index);
    flows.push({ edgeKey: `${low}:${low + 1}:${from.round}`, low, high: low + 1, fromRound: from.round, toRound: to.round, direction: to.direction, load: to.load });
  }
  return flows;
}

function findConflict(existing: Occupancy[], candidate: Occupancy[], corridor: Corridor, pledgeIds: [PledgeId, PledgeId]): Conflict | null {
  // 节点级：同轮占据同一路段格
  for (const mine of candidate) {
    for (const theirs of existing) {
      if (theirs.corridorId !== mine.corridorId || theirs.index !== mine.index || theirs.round !== mine.round) continue;
      const headOn = theirs.direction !== mine.direction;
      const total = theirs.load + mine.load;
      if (headOn && total > corridor.capacity) {
        return {
          type: 'head-on', pledgeIds, round: mine.round, corridorId: corridor.id, tile: corridor.tiles[mine.index], jointOnly: true,
          message: `第 ${mine.round} 轮走廊「${corridor.id}」路段 #${mine.index} 对向会车 ${theirs.load}+${mine.load}，超过容量 ${corridor.capacity}：必须交换时段，不能把两份单独可走的路线当作可一起执行`,
        };
      }
      if (total > corridor.capacity) {
        return {
          type: 'capacity', pledgeIds, round: mine.round, corridorId: corridor.id, tile: corridor.tiles[mine.index], jointOnly: true,
          message: `第 ${mine.round} 轮走廊「${corridor.id}」路段 #${mine.index} 合计 ${total} 队超过容量 ${corridor.capacity}`,
        };
      }
    }
  }
  // 边级：同一轮次间隔内、同一条边上的对向交换（节点不相撞但物理会车）与同向超容
  const existingFlows = edgeFlows(existing);
  for (const mine of edgeFlows(candidate)) {
    for (const theirs of existingFlows) {
      if (theirs.edgeKey !== mine.edgeKey) continue;
      const total = theirs.load + mine.load;
      if (theirs.direction !== mine.direction) {
        return {
          type: 'head-on', pledgeIds, round: mine.toRound, corridorId: corridor.id, tile: `${corridor.tiles[mine.low]}↔${corridor.tiles[mine.high]}`, jointOnly: true,
          message: `第 ${mine.fromRound}→${mine.toRound} 轮走廊「${corridor.id}」边 ${corridor.tiles[mine.low]}↔${corridor.tiles[mine.high]} 上对向交换位置（${theirs.load}+${mine.load} 队）：同轮逆向通过超过容量 ${corridor.capacity}，必须另找可交换的时段`,
        };
      }
      if (total > corridor.capacity) {
        return {
          type: 'capacity', pledgeIds, round: mine.toRound, corridorId: corridor.id, tile: `${corridor.tiles[mine.low]}↔${corridor.tiles[mine.high]}`, jointOnly: true,
          message: `第 ${mine.fromRound}→${mine.toRound} 轮走廊「${corridor.id}」边 ${corridor.tiles[mine.low]}↔${corridor.tiles[mine.high]} 合计 ${total} 队超过容量 ${corridor.capacity}`,
        };
      }
    }
  }
  return null;
}

/** 回溯搜索联合时段；全部个体可行但组合失败时，返回首个阻断冲突用于诊断。 */
function backtrack(nodes: SearchNode[]): { schedules: PassageSchedule[] } | { jointConflict: Conflict } {
  if (!nodes.length) return { schedules: [] };
  const ordered = [...nodes].sort((a, b) => a.entries.size - b.entries.size);
  const [first, ...rest] = ordered;
  let jointConflict: Conflict | null = null;
  for (const [entry, occupancies] of [...first.entries.entries()].sort((a, b) => a[0] - b[0])) {
    const filtered: SearchNode[] = [];
    let blocked = false;
    for (const node of rest) {
      const entries = new Map<number, Occupancy[]>();
      for (const [candidateEntry, candidate] of node.entries) {
        const hit = findConflict(occupancies, candidate, node.active.corridor, [first.active.pledge.id, node.active.pledge.id]);
        if (hit) {
          if (!jointConflict) jointConflict = hit;
          continue;
        }
        entries.set(candidateEntry, candidate);
      }
      if (entries.size === 0) { blocked = true; break; }
      filtered.push({ active: node.active, entries });
    }
    if (blocked) continue;
    const deeper = backtrack(filtered);
    if ('schedules' in deeper) {
      const exitRound = occupancies[occupancies.length - 1].round;
      return { schedules: [{ pledgeId: first.active.pledge.id, entryRound: entry, exitRound, occupancies }, ...deeper.schedules] };
    }
    if (!jointConflict) jointConflict = deeper.jointConflict;
  }
  return { jointConflict: jointConflict ?? { type: 'capacity', pledgeIds: ordered.map(n => n.active.pledge.id), jointOnly: true, message: '找不到可同时满足全部走廊容量的时段组合' } };
}

/** 夺点前已部分履行的通行承诺，其起点推进到账本中抵达的最远路段。 */
function furthestFulfilledIndex(table: NegotiationTable, pledge: PassagePledge, corridor: Corridor): number | null {
  const east = pledge.direction === 'east';
  let furthest: number | null = null;
  for (const entry of table.ledger) {
    if (entry.pledgeId !== pledge.id || entry.corridorId !== corridor.id || entry.segmentIndex === undefined) continue;
    if (furthest === null || (east ? entry.segmentIndex > furthest : entry.segmentIndex < furthest)) furthest = entry.segmentIndex;
  }
  return furthest;
}

function buildActivePassages(table: NegotiationTable): { active: ActivePassage[]; conflicts: Conflict[] } {
  const corridors = corridorMap(table);
  const active: ActivePassage[] = [];
  const conflicts: Conflict[] = [];
  for (const pledge of table.pledges) {
    if (pledge.kind !== 'passage' || pledge.window.to < table.currentRound) continue;
    const corridor = corridors.get(pledge.corridorId);
    if (!corridor) {
      conflicts.push({ type: 'unknown-corridor', pledgeIds: [pledge.id], corridorId: pledge.corridorId, jointOnly: false, message: `承诺 ${pledge.id} 引用了不存在的走廊 ${pledge.corridorId}` });
      continue;
    }
    const east = pledge.direction === 'east';
    const defaultStart = east ? 0 : corridor.tiles.length - 1;
    const defaultEnd = east ? corridor.tiles.length - 1 : 0;
    const reached = furthestFulfilledIndex(table, pledge, corridor);
    const startIndex = reached ?? defaultStart;
    if (startIndex === defaultEnd) continue;
    const clippedFrom = Math.max(pledge.window.from, table.currentRound);
    if (clippedFrom > pledge.window.to) {
      conflicts.push({ type: 'window', pledgeIds: [pledge.id], message: `承诺 ${pledge.id} 的窗口在当前轮次之前已关闭`, jointOnly: false });
      continue;
    }
    if (pledge.load > corridor.capacity) {
      conflicts.push({ type: 'capacity', pledgeIds: [pledge.id], corridorId: corridor.id, jointOnly: false, message: `承诺 ${pledge.id} 单批 ${pledge.load} 队已超过走廊「${corridor.id}」容量 ${corridor.capacity}，即使独自借道也不可行` });
      continue;
    }
    active.push({ pledge, corridor, startIndex, endIndex: defaultEnd, clippedFrom, clippedTo: pledge.window.to });
  }
  return { active, conflicts };
}

function garrisonConflicts(table: NegotiationTable, excluded: Set<PledgeId>): Conflict[] {
  const conflicts: Conflict[] = [];
  const garrisons = table.pledges
    .filter((pledge): pledge is Extract<Pledge, { kind: 'openGarrison' }> => pledge.kind === 'openGarrison')
    .filter(pledge => !excluded.has(pledge.id) && pledge.window.to >= table.currentRound);
  const byTile = new Map<TileKey, typeof garrisons>();
  for (const pledge of garrisons) {
    const list = byTile.get(pledge.tile) ?? [];
    list.push(pledge);
    byTile.set(pledge.tile, list);
  }
  for (const [tile, list] of byTile) {
    for (const pledge of list) {
      const activeFrom = Math.max(pledge.window.from, table.currentRound);
      const seizure = table.seizures.find(item => item.tile === tile && item.round >= activeFrom && item.round <= pledge.window.to);
      if (seizure) {
        conflicts.push({ type: 'garrison-seized', pledgeIds: [pledge.id], tile, round: seizure.round, jointOnly: false, message: `据点 ${tile} 将于第 ${seizure.round} 轮被第三方夺取，该轮起不设防承诺 ${pledge.id} 无法继续履行` });
      }
    }
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a.signatory === b.signatory || b.window.to < a.window.from || a.window.to < b.window.from) continue;
        conflicts.push({ type: 'garrison-control', pledgeIds: [a.id, b.id], tile, jointOnly: true, message: `据点 ${tile} 上 ${a.signatory} 与 ${b.signatory} 的不设防承诺在第 ${Math.max(a.window.from, b.window.from)}–${Math.min(a.window.to, b.window.to)} 轮重叠，只有实际控制方能解除自己的驻军，需取消其中一条` });
      }
    }
  }
  return conflicts;
}

export function pledgeCost(pledge: Pledge, corridors: Map<string, Corridor>): number {
  if (pledge.kind === 'openGarrison') return Math.max(0, pledge.window.to - pledge.window.from + 1);
  const corridor = corridors.get(pledge.corridorId);
  const segments = corridor ? corridor.tiles.length - 1 : 1;
  return pledge.load * segments;
}

interface SolveResult {
  schedules: PassageSchedule[];
  conflicts: Conflict[];
  individuallyInfeasible: PledgeId[];
}

function solveWith(table: NegotiationTable, excluded: Set<PledgeId>): SolveResult {
  const { active, conflicts: structural } = buildActivePassages(table);
  const nodes: SearchNode[] = [];
  const individuallyInfeasible: PledgeId[] = [];
  const conflicts = structural.filter(conflict => conflict.pledgeIds.every(id => !excluded.has(id)));
  for (const item of active) {
    if (excluded.has(item.pledge.id)) continue;
    const entries = individualEntries(item, table.seizures, table.horizon);
    if (entries.size === 0) {
      individuallyInfeasible.push(item.pledge.id);
      const hitBySeizure = table.seizures.some(seizure =>
        item.corridor.tiles.includes(seizure.tile) && seizure.round <= item.clippedTo && seizure.round >= item.clippedFrom);
      conflicts.push(hitBySeizure
        ? { type: 'seizure', pledgeIds: [item.pledge.id], corridorId: item.corridor.id, jointOnly: false, message: `承诺 ${item.pledge.id} 在窗口第 ${item.clippedFrom}–${item.clippedTo} 轮内找不到不被夺取阻断的走廊时段` }
        : { type: 'window', pledgeIds: [item.pledge.id], corridorId: item.corridor.id, jointOnly: false, message: `承诺 ${item.pledge.id} 的窗口第 ${item.clippedFrom}–${item.clippedTo} 轮不足以穿越走廊「${item.corridor.id}」（需 ${item.corridor.tiles.length} 个轮次以上）` });
      continue;
    }
    nodes.push({ active: item, entries });
  }
  conflicts.push(...garrisonConflicts(table, excluded));
  // 个体不可行的承诺不参与联合搜索，但其余承诺仍要给出可行组合
  const outcome = backtrack(nodes);
  if ('jointConflict' in outcome) {
    conflicts.push(outcome.jointConflict);
    return { schedules: [], conflicts, individuallyInfeasible };
  }
  return { schedules: outcome.schedules, conflicts, individuallyInfeasible };
}

export function evaluate(table: NegotiationTable): FeasibilityReport {
  const corridors = corridorMap(table);
  const baseline = solveWith(table, new Set());
  const report: FeasibilityReport = {
    feasible: baseline.conflicts.length === 0,
    schedules: baseline.schedules,
    conflicts: baseline.conflicts,
    individuallyInfeasible: baseline.individuallyInfeasible,
    repairs: [],
    mandatoryBlockers: [],
  };
  if (report.feasible) return report;

  const future = table.pledges.filter(p => p.window.to >= table.currentRound);
  const optional = future.filter(p => !p.mandatory);
  const mandatory = future.filter(p => p.mandatory);

  // 必保条款内部是否自相矛盾：只保留必保集合再求解
  const mandatoryOnly = solveWith(table, new Set(optional.map(p => p.id)));
  if (mandatoryOnly.conflicts.length > 0) {
    for (const pledge of mandatory) {
      const probe = solveWith(table, new Set([...optional.map(p => p.id), pledge.id]));
      report.mandatoryBlockers.push({
        cancelPledgeIds: [pledge.id],
        cost: pledgeCost(pledge, corridors),
        restored: probe.conflicts.length === 0,
        reason: `取消必保条款 ${pledge.id}（${pledge.kind === 'passage' ? '中立队借道' : '据点不设防'}，代价 ${pledgeCost(pledge, corridors)}）${probe.conflicts.length === 0 ? '后其余必保条款恢复可行' : '后仍不足以恢复，还需继续取消'}`,
      });
    }
  }

  // 非必保取消方案：单条与成对，按代价升序，最多保留三条
  const options: RepairOption[] = [];
  const combinations: PledgeId[][] = optional.map(p => [p.id]);
  for (let i = 0; i < optional.length; i++) {
    for (let j = i + 1; j < optional.length; j++) combinations.push([optional[i].id, optional[j].id]);
  }
  for (const cancelIds of combinations) {
    const probe = solveWith(table, new Set(cancelIds));
    if (probe.conflicts.length === 0) {
      const cost = cancelIds.reduce((sum, id) => sum + pledgeCost(future.find(p => p.id === id)!, corridors), 0);
      options.push({ cancelPledgeIds: cancelIds, cost, restored: true, reason: `取消 ${cancelIds.join('、')}，共付出代价 ${cost}（通行按 队×路段、不设防按 暴露轮次 计）` });
    }
  }
  report.repairs = options.sort((a, b) => a.cost - b.cost || a.cancelPledgeIds.length - b.cancelPledgeIds.length).slice(0, 3);
  return report;
}
