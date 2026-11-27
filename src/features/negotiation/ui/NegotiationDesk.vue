<script setup lang="ts">
import { computed, ref } from 'vue';
import { Flag, History, ShieldAlert, X } from 'lucide-vue-next';
import type { MapState, TileKey } from '../../../shared/territory';
import { useNegotiation } from '../model/useNegotiation';
import PledgeForm from './PledgeForm.vue';
import FeasibilityReportView from './FeasibilityReport.vue';
import PledgeLedger from './PledgeLedger.vue';

const props = defineProps<{ map: MapState; open: boolean }>();
const emit = defineEmits<{ close: [] }>();

const {
  table, report, corridorErrors, lastFulfilled, notice,
  addPassage, addGarrison, toggleMandatory, removePledge, applyRepair, seizeJunction, advance, reset,
} = useNegotiation(() => props.map);

const seizureTile = ref<TileKey>('0,0');
const seizureRound = ref(3);
const advanceTo = ref(3);
const seizureError = ref('');
const formError = ref('');
const tiles = computed(() => Object.values(props.map).map(tile => tile.key));

function doSeize() {
  seizureError.value = seizeJunction(seizureTile.value, seizureRound.value) ?? '';
}
function submitPassage(draft: Parameters<typeof addPassage>[0]) {
  formError.value = addPassage(draft) ?? '';
}
function submitGarrison(draft: Parameters<typeof addGarrison>[0]) {
  formError.value = addGarrison(draft) ?? '';
}
</script>

<template>
  <div v-if="open" class="overlay" data-testid="negotiation-overlay" @click.self="emit('close')">
    <div class="desk" role="dialog" aria-modal="true" aria-label="三方停战谈判桌">
      <header>
        <h2><ShieldAlert :size="18" />三方停战谈判桌 · 中立调停</h2>
        <button type="button" class="icon-btn" aria-label="关闭谈判桌" @click="emit('close')"><X :size="17" /></button>
      </header>

      <p class="preview-banner" data-testid="preview-banner">谈判预览仅在谈判桌内推演，不改变正式战局；签字前可反复调整条款。</p>

      <div v-if="corridorErrors.length" class="corridor-errors" data-testid="corridor-errors">
        <p v-for="item in corridorErrors" :key="item.id">走廊 {{ item.id }} 配置无效：{{ item.error }}</p>
      </div>

      <div class="grid">
        <div class="col">
          <PledgeForm :corridors="table.corridors" :map="map" :horizon="table.horizon" @add-passage="submitPassage" @add-garrison="submitGarrison" />
          <p v-if="formError" class="form-error" role="alert" data-testid="form-error">{{ formError }}</p>

          <section class="controls" data-testid="negotiation-controls">
            <h3><Flag :size="15" />第三方夺取路口（事实输入）</h3>
            <div class="row">
              <label>路口<select v-model="seizureTile"><option v-for="key in tiles" :key="key" :value="key">{{ key }}</option></select></label>
              <label>第<input v-model.number="seizureRound" type="number" min="1" :max="table.horizon" />轮</label>
              <button type="button" data-testid="seize-btn" @click="doSeize">登记夺取</button>
            </div>
            <p v-if="seizureError" class="form-error" role="alert">{{ seizureError }}</p>
            <ul v-if="table.seizures.length" class="seizures">
              <li v-for="s in table.seizures" :key="s.tile">路口 {{ s.tile }} 自第 {{ s.round }} 轮起被第三方封闭</li>
            </ul>

            <h3><History :size="15" />谈判时钟与履约入账</h3>
            <div class="row">
              <label>推进到第<input v-model.number="advanceTo" type="number" :min="table.currentRound" :max="table.horizon" />轮</label>
              <button type="button" data-testid="advance-btn" :disabled="advanceTo <= table.currentRound" @click="advance(advanceTo)">推进并入账</button>
              <button type="button" class="ghost" @click="reset">清空谈判桌</button>
            </div>
            <p class="clock">当前谈判轮次：<b data-testid="negotiation-round">{{ table.currentRound }}</b> / {{ table.horizon }}</p>
            <p v-if="notice" class="notice" aria-live="polite">{{ notice }}</p>
          </section>
        </div>

        <div class="col">
          <FeasibilityReportView :table="table" :report="report" @repair="applyRepair" @toggle-mandatory="toggleMandatory" @remove="removePledge" />
          <PledgeLedger :table="table" :last-fulfilled="lastFulfilled" @toggle-mandatory="toggleMandatory" @remove="removePledge" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; background: rgba(28, 35, 29, .45); display: flex; align-items: flex-start; justify-content: center; padding: 26px 14px; overflow-y: auto; z-index: 40; }
.desk { width: min(980px, 100%); background: #f6f7ec; border: 1px solid #8d977f; border-radius: 10px; box-shadow: 0 18px 48px rgba(20, 28, 22, .35); padding: 16px 18px 22px; }
header { display: flex; align-items: center; justify-content: space-between; gap: 10px; border-bottom: 2px solid #98a58d; padding-bottom: 9px; }
h2 { display: flex; align-items: center; gap: 7px; margin: 0; font-size: 17px; color: #234c3a; }
h3 { font-size: 13px; margin: 12px 0 6px; display: flex; align-items: center; gap: 5px; }
.icon-btn { min-height: 0; padding: 5px 8px; }
.preview-banner { margin: 10px 0; padding: 7px 10px; background: #e3ecdb; border: 1px dashed #7d9470; border-radius: 5px; font-size: 12px; color: #37553c; }
.corridor-errors { background: #f6e3dc; border: 1px solid #c08a76; border-radius: 5px; padding: 6px 10px; font-size: 12px; color: #8a3b26; margin-bottom: 8px; }
.corridor-errors p { margin: 2px 0; }
.grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
@media (max-width: 820px) { .grid { grid-template-columns: 1fr; } }
.controls { border-top: 2px solid #98a58d; margin-top: 12px; padding-top: 4px; }
.row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px; }
.row label { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--muted); }
.row select, .row input { min-height: 30px; border: 1px solid #9aa38d; border-radius: 4px; padding: 2px 6px; font: inherit; background: #fff; }
.ghost { background: #dcdccb; }
.seizures { list-style: none; margin: 6px 0 0; padding: 0; font-size: 12px; color: #7a4a32; display: grid; gap: 3px; }
.clock { font-size: 12px; margin: 8px 0 0; }
.notice { font-size: 12px; color: #2a5142; background: #eef5e2; border-radius: 4px; padding: 5px 8px; }
.form-error { color: #8a2f2f; font-size: 12px; margin: 5px 0 0; }
</style>
