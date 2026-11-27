import { adjacentKeys } from '../../terrain';
import type { MapState, TileKey } from '../../../shared/territory';
import type { Corridor, JunctionSeizure, RoundWindow } from '../../../shared/negotiation';

/** 自 round 起被第三方封闭的格。 */
export function blockedTiles(seizures: JunctionSeizure[], round: number): Set<string> {
  const blocked = new Set<string>();
  for (const seizure of seizures) if (seizure.round <= round) blocked.add(seizure.tile);
  return blocked;
}

/** 校验走廊每一步都落在地图相邻格上，且不存在重复格。 */
export function validateCorridor(corridor: Corridor, map: MapState): string | null {
  if (corridor.tiles.length < 2) return '走廊至少需要两个格';
  if (corridor.capacity < 1) return '走廊容量必须大于 0';
  const seen = new Set<string>();
  for (const key of corridor.tiles) {
    if (!map[key]) return `走廊经过不存在的格 ${key}`;
    if (seen.has(key)) return `走廊在 ${key} 处自交`;
    seen.add(key);
  }
  for (let i = 1; i < corridor.tiles.length; i++) {
    const previous = map[corridor.tiles[i - 1]];
    if (!adjacentKeys(previous).includes(corridor.tiles[i])) {
      return `走廊在 ${corridor.tiles[i - 1]} -> ${corridor.tiles[i]} 处不相邻`;
    }
  }
  return null;
}

export interface TimeRoute {
  /** 每一轮所在的格，route[0] 为起点。 */
  route: TileKey[];
  entryRound: number;
  exitRound: number;
}

/**
 * 时间展开 Dijkstra：节点为 (格, 轮次)。
 * 每轮可移动到相邻格或原地等待；被第三方夺取的格在夺取轮及以后不可进入。
 * 返回在窗口内能从起点抵达终点的最早时刻方案；找不到则返回 null ——
 * 这才是“真正能交换的时段”，单条路线各自可行不代表联合可行，联合可行性在 solver 里判。
 */
export function earliestRoute(
  map: MapState,
  origin: TileKey,
  destination: TileKey,
  window: RoundWindow,
  seizures: JunctionSeizure[],
  horizon: number,
): TimeRoute | null {
  if (!map[origin] || !map[destination]) return null;
  const startBlocked = blockedTiles(seizures, window.from);
  if (startBlocked.has(origin) || startBlocked.has(destination)) return null;

  interface Node { key: TileKey; round: number }
  const nodeId = (node: Node) => `${node.key}@${node.round}`;
  const start: Node = { key: origin, round: window.from };
  const distances = new Map<string, number>([[nodeId(start), 0]]);
  const parents = new Map<string, Node | null>([[nodeId(start), null]]);
  const queue: Node[] = [start];
  const settled = new Set<string>();
  const to = Math.min(window.to, horizon);

  while (queue.length) {
    let bestIndex = 0;
    for (let i = 1; i < queue.length; i++) {
      if ((distances.get(nodeId(queue[i])) ?? Infinity) < (distances.get(nodeId(queue[bestIndex])) ?? Infinity)) bestIndex = i;
    }
    const current = queue.splice(bestIndex, 1)[0];
    const currentId = nodeId(current);
    if (settled.has(currentId)) continue;
    settled.add(currentId);
    if (current.key === destination) {
      const route: TileKey[] = [];
      let cursor: Node | null = current;
      while (cursor) {
        route.unshift(cursor.key);
        cursor = parents.get(nodeId(cursor)) ?? null;
      }
      return { route, entryRound: window.from, exitRound: current.round };
    }
    const nextRound = current.round + 1;
    if (nextRound > to) continue;
    const blocked = blockedTiles(seizures, nextRound);
    const candidates: TileKey[] = [current.key, ...adjacentKeys(map[current.key])];
    for (const key of candidates) {
      if (!map[key] || blocked.has(key)) continue;
      const neighbor: Node = { key, round: nextRound };
      const neighborId = nodeId(neighbor);
      const candidateDistance = (distances.get(currentId) ?? Infinity) + 1;
      if (candidateDistance < (distances.get(neighborId) ?? Infinity)) {
        distances.set(neighborId, candidateDistance);
        parents.set(neighborId, current);
        queue.push(neighbor);
      }
    }
  }
  return null;
}
