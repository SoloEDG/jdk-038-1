import { computed, ref, shallowRef } from 'vue';
import type { MapState, TileKey } from '../../../shared/territory';
import type { NegotiationTable, PassagePledge, Pledge, Signatory } from '../../../shared/negotiation';
import { defaultCorridors, makeOpenGarrison, makePassage } from '../model/catalog';
import { evaluate } from '../lib/solver';
import { advanceRounds, registerSeizure } from '../lib/timeline';
import { validateCorridor } from '../lib/routing';

export interface PassageDraft {
  signatory: Signatory;
  corridorId: string;
  direction: PassagePledge['direction'];
  load: number;
  from: number;
  to: number;
  mandatory: boolean;
}

export interface GarrisonDraft {
  signatory: Signatory;
  tile: TileKey;
  from: number;
  to: number;
  mandatory: boolean;
}

export function useNegotiation(getMap: () => MapState, horizon = 10) {
  const table = shallowRef<NegotiationTable>({
    horizon,
    currentRound: 1,
    corridors: defaultCorridors(),
    pledges: [],
    seizures: [],
    ledger: [],
    previewOnly: true,
  });
  const lastFulfilled = ref<string[]>([]);
  const notice = ref<string>('');

  const corridorErrors = computed(() => table.value.corridors
    .map(corridor => ({ id: corridor.id, error: validateCorridor(corridor, getMap()) }))
    .filter(item => item.error !== null));
  const report = computed(() => evaluate(table.value));

  function addPassage(draft: PassageDraft): string | null {
    if (draft.from > draft.to) return '起始轮不能晚于结束轮';
    if (draft.to > table.value.horizon) return `承诺不能超出谈判时限（第 ${table.value.horizon} 轮）`;
    if (draft.load < 1) return '通行队数至少为 1';
    const pledge = makePassage({
      signatory: draft.signatory,
      corridorId: draft.corridorId,
      direction: draft.direction,
      load: draft.load,
      window: { from: draft.from, to: draft.to },
      mandatory: draft.mandatory,
    });
    table.value = { ...table.value, pledges: [...table.value.pledges, pledge] };
    notice.value = '';
    return null;
  }

  function addGarrison(draft: GarrisonDraft): string | null {
    if (draft.from > draft.to) return '起始轮不能晚于结束轮';
    if (draft.to > table.value.horizon) return `承诺不能超出谈判时限（第 ${table.value.horizon} 轮）`;
    if (!getMap()[draft.tile]) return '据点不在当前地图上';
    const pledge = makeOpenGarrison({
      signatory: draft.signatory,
      tile: draft.tile,
      window: { from: draft.from, to: draft.to },
      mandatory: draft.mandatory,
    });
    table.value = { ...table.value, pledges: [...table.value.pledges, pledge] };
    notice.value = '';
    return null;
  }

  function toggleMandatory(id: string) {
    table.value = {
      ...table.value,
      pledges: table.value.pledges.map(pledge => pledge.id === id ? { ...pledge, mandatory: !pledge.mandatory } : pledge),
    };
  }

  function removePledge(id: string) {
    table.value = { ...table.value, pledges: table.value.pledges.filter(pledge => pledge.id !== id) };
  }

  function applyRepair(ids: string[]) {
    table.value = { ...table.value, pledges: table.value.pledges.filter((pledge: Pledge) => !ids.includes(pledge.id)) };
    notice.value = `已按建议取消 ${ids.join('、')}，剩余承诺重新评估`;
  }

  function seizeJunction(tile: TileKey, round: number): string | null {
    if (!getMap()[tile]) return '该格不在地图上';
    if (round < table.value.currentRound || round > table.value.horizon) return `夺点轮次须在 ${table.value.currentRound}–${table.value.horizon} 之间`;
    const next = registerSeizure(table.value, tile, round);
    if (next === table.value) return '该路口已登记过夺取';
    table.value = next;
    notice.value = `第三方第 ${round} 轮夺取路口 ${tile}：已履行承诺保留原入账，未来承诺已重新求解`;
    return null;
  }

  function advance(to: number) {
    if (to <= table.value.currentRound) return;
    const result = advanceRounds(table.value, to);
    table.value = result.table;
    lastFulfilled.value = result.newlyFulfilled.map(entry => entry.detail);
    notice.value = `谈判时钟推进至第 ${result.table.currentRound} 轮，新入账 ${result.newlyFulfilled.length} 条`;
  }

  function reset() {
    table.value = {
      horizon,
      currentRound: 1,
      corridors: defaultCorridors(),
      pledges: [],
      seizures: [],
      ledger: [],
      previewOnly: true,
    };
    lastFulfilled.value = [];
    notice.value = '';
  }

  return {
    table, report, corridorErrors, lastFulfilled, notice,
    addPassage, addGarrison, toggleMandatory, removePledge, applyRepair, seizeJunction, advance, reset,
  };
}
