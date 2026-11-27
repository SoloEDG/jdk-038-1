<script setup lang="ts">
import { AlertTriangle, CheckCircle2, Wrench } from 'lucide-vue-next';
import type { NegotiationTable, Pledge } from '../../../shared/negotiation';
import type { FeasibilityReport } from '../lib/solver';
import { describePledge, signatoryLabel } from '../model/catalog';

const props = defineProps<{ table: NegotiationTable; report: FeasibilityReport }>();
const emit = defineEmits<{ repair: [ids: string[]]; toggleMandatory: [id: string]; remove: [id: string] }>();

const pledgeById = (id: string): Pledge | undefined => props.table.pledges.find(p => p.id === id);
</script>

<template>
  <section class="verdict" :class="{ ok: report.feasible, bad: !report.feasible, idle: !table.pledges.length }" data-testid="feasibility-verdict" :data-feasible="report.feasible">
    <h3><CheckCircle2 v-if="report.feasible" :size="16" /><AlertTriangle v-else :size="16" />
      <template v-if="!table.pledges.length">谈判桌空置：起草条款后在此预览联合履约可行性</template>
      <template v-else>{{ report.feasible ? '全部承诺可同时履约' : '当前承诺组合无法同时履约' }}</template>
    </h3>

    <ul v-if="report.schedules.length" class="schedules" data-testid="joint-schedules">
      <li v-for="schedule in report.schedules" :key="schedule.pledgeId">
        <b>{{ pledgeById(schedule.pledgeId)?.signatory ? signatoryLabel(pledgeById(schedule.pledgeId)!.signatory) : '' }}</b>
        {{ pledgeById(schedule.pledgeId) ? describePledge(pledgeById(schedule.pledgeId)!, table.corridors) : schedule.pledgeId }}
        <span>建议进入第 {{ schedule.entryRound }} 轮，第 {{ schedule.exitRound }} 轮通过</span>
      </li>
    </ul>

    <ul v-if="report.conflicts.length" class="conflicts" data-testid="conflicts">
      <li v-for="(conflict, i) in report.conflicts" :key="i" :data-joint-only="conflict.jointOnly">
        <em>{{ conflict.jointOnly ? '联合冲突' : '个体不可行' }}</em>{{ conflict.message }}
      </li>
    </ul>

    <div v-if="report.mandatoryBlockers.length" class="repairs" data-testid="mandatory-blockers">
      <h4><AlertTriangle :size="14" />必保条款冲突（系统不会自动取消，需玩家拍板）</h4>
      <button v-for="option in report.mandatoryBlockers" :key="option.cancelPledgeIds.join('|')" type="button" @click="emit('repair', option.cancelPledgeIds)">
        <Wrench :size="14" />{{ option.reason }}
      </button>
    </div>

    <div v-if="report.repairs.length" class="repairs" data-testid="repairs">
      <h4><Wrench :size="14" />取消以下非必保条款可恢复可行（含代价）</h4>
      <button v-for="option in report.repairs" :key="option.cancelPledgeIds.join('|')" type="button" @click="emit('repair', option.cancelPledgeIds)">
        <Wrench :size="14" />{{ option.reason }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.verdict { border: 1px solid #b7c3ac; border-radius: 6px; padding: 9px 10px; font-size: 12px; }
.verdict.ok { background: #e7f0dd; border-color: #7fa36c; }
.verdict.bad { background: #f6e3dc; border-color: #c08a76; }
.verdict.idle { background: #eef0e4; border-color: #b7bda6; }
h3 { display: flex; align-items: center; gap: 6px; margin: 0 0 7px; font-size: 13px; }
.ok h3 { color: #2f5d2a; }
.bad h3 { color: #8a3b26; }
ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 5px; }
.schedules li { background: #ffffffa8; border-radius: 4px; padding: 5px 7px; }
.schedules span { display: block; color: var(--muted); margin-top: 2px; }
.conflicts li { background: #fff4ef; border-left: 3px solid #c0654b; padding: 4px 7px; border-radius: 3px; }
.conflicts em { font-style: normal; font-weight: 700; color: #9a442f; margin-right: 5px; }
.repairs { margin-top: 8px; display: grid; gap: 5px; }
.repairs h4 { margin: 0; font-size: 12px; display: flex; align-items: center; gap: 4px; }
.repairs button { justify-content: flex-start; text-align: left; min-height: 0; padding: 6px 8px; font-weight: 500; font-size: 12px; background: #fdf6ec; }
</style>
