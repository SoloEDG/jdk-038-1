<script setup lang="ts">
import { BookOpen, Trash2, Star } from 'lucide-vue-next';
import type { NegotiationTable } from '../../../shared/negotiation';
import { describePledge, signatoryLabel } from '../model/catalog';

defineProps<{ table: NegotiationTable; lastFulfilled: string[] }>();
const emit = defineEmits<{ toggleMandatory: [id: string]; remove: [id: string] }>();
</script>

<template>
  <div class="books">
    <section class="pledges" data-testid="pledge-list">
      <h3>桌上承诺（{{ table.pledges.length }}）</h3>
      <p v-if="!table.pledges.length" class="empty">尚无承诺，先在上方起草条款。</p>
      <ul>
        <li v-for="pledge in table.pledges" :key="pledge.id" :class="{ mandatory: pledge.mandatory, spent: pledge.window.to < table.currentRound }">
          <div class="line">
            <b>{{ signatoryLabel(pledge.signatory) }}</b>
            <span>{{ describePledge(pledge, table.corridors) }}</span>
          </div>
          <div class="actions">
            <button type="button" :class="{ starred: pledge.mandatory }" :title="pledge.mandatory ? '取消必保标记' : '标记为必保条款'" @click="emit('toggleMandatory', pledge.id)">
              <Star :size="13" />{{ pledge.mandatory ? '必保' : '普通' }}
            </button>
            <button type="button" title="撤回该承诺" @click="emit('remove', pledge.id)"><Trash2 :size="13" /></button>
          </div>
        </li>
      </ul>
    </section>

    <section class="ledger" data-testid="fulfillment-ledger">
      <h3><BookOpen :size="15" />履约账本（依原事实入账，不冲销）</h3>
      <p v-if="!table.ledger.length" class="empty">尚未推进谈判时钟，没有已履行记录。</p>
      <ul>
        <li v-for="(entry, i) in [...table.ledger].reverse()" :key="i" :class="{ fresh: lastFulfilled.includes(entry.detail) }">
          <span class="round">R{{ entry.round }}</span>{{ entry.detail }}
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
h3 { font-size: 13px; margin: 0 0 7px; display: flex; align-items: center; gap: 5px; }
.empty { color: var(--muted); font-size: 12px; margin: 0; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.pledges li { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; border: 1px solid #cfd4bf; border-radius: 5px; padding: 5px 7px; background: #fbfbf2; font-size: 12px; }
.pledges li.mandatory { border-color: #c9a44c; background: #fdf5dd; }
.pledges li.spent { opacity: .62; }
.line { display: grid; gap: 2px; }
.actions { display: flex; gap: 4px; flex-shrink: 0; }
.actions button { min-height: 0; padding: 3px 6px; font-size: 11px; }
.actions button.starred { background: #e6c873; }
.ledger { margin-top: 10px; }
.ledger li { font-size: 11.5px; padding: 3px 6px; border-bottom: 1px dotted #c9cdb8; display: flex; gap: 6px; }
.ledger li.fresh { background: #eef5e2; border-radius: 3px; }
.round { font-weight: 700; color: #2a5142; }
</style>
