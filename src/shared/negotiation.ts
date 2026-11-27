import type { Team, TileKey } from './territory';

export type { TileKey };

/** 调停第三方：不占据正式战局的 Team 枚举，只在谈判推演中作为事实方存在。 */
export const neutralParty = 'neutral' as const;
export type Signatory = Team;

/** 走廊：中立队可借用的指定通道，capacity 为每个路段每轮可承受的同/对向通行量。 */
export interface Corridor {
  id: string;
  label: string;
  /** 从西到东（杉卫侧 -> 赤庭侧）依次经过的格，端点包含两侧边界格。 */
  tiles: TileKey[];
  capacity: number;
}

/** 限定轮次区间（含端点）。 */
export interface RoundWindow { from: number; to: number }

export interface PassagePledge {
  kind: 'passage';
  id: string;
  signatory: Signatory;
  corridorId: string;
  /** 中立队借道的行进方向：east 沿 tiles 正向，west 逆向。 */
  direction: 'east' | 'west';
  load: number;
  window: RoundWindow;
  /** 玩家标记的必保条款，冲突时不参与自动取消。 */
  mandatory: boolean;
}

export interface OpenGarrisonPledge {
  kind: 'openGarrison';
  id: string;
  signatory: Signatory;
  tile: TileKey;
  window: RoundWindow;
  mandatory: boolean;
}

export type Pledge = PassagePledge | OpenGarrisonPledge;
export type PledgeId = string;

/** 第三方夺取路口事件：自 round 起该格对中立队封闭，且不能再履行不设防。 */
export interface JunctionSeizure {
  tile: TileKey;
  round: number;
}

/** 已履行承诺的入账记录（依据当时事实，事后不冲销）。 */
export interface FulfillmentEntry {
  pledgeId: PledgeId;
  round: number;
  detail: string;
  /** 通行承诺专用：所在走廊与路段下标，供夺点后续算起点。 */
  corridorId?: string;
  segmentIndex?: number;
}

/** 谈判桌快照。previewOnly 标记其内容绝不回写正式战局。 */
export interface NegotiationTable {
  horizon: number;
  currentRound: number;
  corridors: Corridor[];
  pledges: Pledge[];
  seizures: JunctionSeizure[];
  ledger: FulfillmentEntry[];
  previewOnly: true;
}

/** 走廊上某轮某路段的占用事实。 */
export interface SegmentLoad { corridorId: string; index: number; round: number; east: number; west: number }
