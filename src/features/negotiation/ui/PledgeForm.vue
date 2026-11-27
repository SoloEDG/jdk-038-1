<script setup lang="ts">
import { reactive } from 'vue';
import type { MapState, TileKey } from '../../../shared/territory';
import type { Corridor, Signatory } from '../../../shared/negotiation';
import { signatoryLabel } from '../model/catalog';

const props = defineProps<{ corridors: Corridor[]; map: MapState; horizon: number }>();
const emit = defineEmits<{
  addPassage: [draft: { signatory: Signatory; corridorId: string; direction: 'east' | 'west'; load: number; from: number; to: number; mandatory: boolean }];
  addGarrison: [draft: { signatory: Signatory; tile: TileKey; from: number; to: number; mandatory: boolean }];
}>();

const passage = reactive({ signatory: 'cedar' as Signatory, corridorId: props.corridors[0]?.id ?? 'central', direction: 'east' as 'east' | 'west', load: 1, from: 1, to: 3, mandatory: false });
const garrison = reactive({ signatory: 'cedar' as Signatory, tile: '0,0' as TileKey, from: 1, to: 2, mandatory: false });
const tiles = Object.values(props.map).map(tile => tile.key);

function submitPassage() {
  emit('addPassage', { ...passage });
}
function submitGarrison() {
  emit('addGarrison', { ...garrison });
}
</script>

<template>
  <div class="draft">
    <form class="pledge-form" data-testid="passage-form" @submit.prevent="submitPassage">
      <h3>中立队借道承诺</h3>
      <label>承诺方
        <select v-model="passage.signatory"><option value="cedar">{{ signatoryLabel('cedar') }}</option><option value="ember">{{ signatoryLabel('ember') }}</option></select>
      </label>
      <label>走廊
        <select v-model="passage.corridorId"><option v-for="c in corridors" :key="c.id" :value="c.id">{{ c.label }}（容量 {{ c.capacity }}）</option></select>
      </label>
      <label>方向
        <select v-model="passage.direction"><option value="east">东向</option><option value="west">西向</option></select>
      </label>
      <label>队数<input v-model.number="passage.load" type="number" min="1" max="9" /></label>
      <label>自第<input v-model.number="passage.from" type="number" min="1" :max="horizon" />轮</label>
      <label>至第<input v-model.number="passage.to" type="number" min="1" :max="horizon" />轮</label>
      <label class="check"><input v-model="passage.mandatory" type="checkbox" />必保条款</label>
      <button type="submit" data-testid="add-passage">加入借道承诺</button>
    </form>
    <form class="pledge-form" data-testid="garrison-form" @submit.prevent="submitGarrison">
      <h3>据点不设防承诺</h3>
      <label>承诺方
        <select v-model="garrison.signatory"><option value="cedar">{{ signatoryLabel('cedar') }}</option><option value="ember">{{ signatoryLabel('ember') }}</option></select>
      </label>
      <label>据点
        <select v-model="garrison.tile"><option v-for="key in tiles" :key="key" :value="key">{{ key }}</option></select>
      </label>
      <label>自第<input v-model.number="garrison.from" type="number" min="1" :max="horizon" />轮</label>
      <label>至第<input v-model.number="garrison.to" type="number" min="1" :max="horizon" />轮</label>
      <label class="check"><input v-model="garrison.mandatory" type="checkbox" />必保条款</label>
      <button type="submit" data-testid="add-garrison">加入不设防承诺</button>
    </form>
  </div>
</template>

<style scoped>
.draft { display: grid; gap: 10px; }
.pledge-form { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 8px; border: 1px solid #c3c8b2; border-radius: 6px; padding: 9px; background: #f1f2e4; }
.pledge-form h3 { grid-column: 1/-1; margin: 0; font-size: 13px; color: #2a5142; }
.pledge-form label { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--muted); }
.pledge-form label.check { flex-direction: row; align-items: center; justify-content: flex-start; font-size: 12px; color: var(--ink); }
.pledge-form select, .pledge-form input[type="number"] { width: 100%; min-height: 30px; border: 1px solid #9aa38d; border-radius: 4px; padding: 2px 5px; font: inherit; background: #fff; }
.pledge-form button { grid-column: 1/-1; }
.form-error { color: #8a2f2f; font-size: 12px; margin: 0; }
</style>
