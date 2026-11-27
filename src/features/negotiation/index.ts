export { defaultCorridors, describePledge, signatoryLabel } from './model/catalog';
export { useNegotiation } from './model/useNegotiation';
export type { PassageDraft, GarrisonDraft } from './model/useNegotiation';
export { evaluate } from './lib/solver';
export type { FeasibilityReport, Conflict, RepairOption, PassageSchedule } from './lib/solver';
export { earliestRoute, validateCorridor, blockedTiles } from './lib/routing';
export { advanceRounds, registerSeizure, recomputeAfterSeizure } from './lib/timeline';
export { default as NegotiationDesk } from './ui/NegotiationDesk.vue';
