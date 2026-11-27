<script setup lang="ts">
import { ref } from 'vue';
import { Map, RotateCcw, ShieldAlert } from 'lucide-vue-next';
import { TacticalMap } from '../features/terrain';
import { OrdersPanel } from '../features/deploy';
import { SupplyLedger } from '../features/economy';
import { TurnPanel } from '../features/round';
import { OutcomePanel, ControlBalance } from '../features/victory';
import { NegotiationDesk } from '../features/negotiation';
import { useSession } from './session';

const { battle, selected, strength, reports, busy, supply, points, outcome, income, current, forecast, allowed, deploy, pass, reset } = useSession();
const deskOpen = ref(false);
</script>

<template>
  <header class="top"><div class="title"><Map :size="23" /><h1>六边疆域</h1></div>
    <div class="actions">
      <button type="button" class="desk-entry" data-testid="open-negotiation" @click="deskOpen = true"><ShieldAlert :size="16" />停战谈判桌</button>
      <button type="button" :disabled="busy" @click="reset"><RotateCcw :size="16" />新战局</button>
    </div>
  </header>
  <main>
    <div class="field">
      <TacticalMap :map="battle.map" :supply="supply" :selected="selected" :allowed="allowed" @choose="selected=$event" />
      <ControlBalance :points="points" />
      <OutcomePanel v-if="outcome" :outcome="outcome" />
    </div>
    <aside>
      <TurnPanel :battle="battle" :reports="reports" :locked="busy||!!outcome" @pass="pass" />
      <OrdersPanel :tile="current" :strength="strength" :forecast="forecast" :locked="busy||!!outcome" @strength="strength=$event" @deploy="deploy" />
      <SupplyLedger :reserve="battle.reserve" :supply="supply" :income="income" />
    </aside>
  </main>
  <NegotiationDesk :map="battle.map" :open="deskOpen" @close="deskOpen = false" />
</template>
