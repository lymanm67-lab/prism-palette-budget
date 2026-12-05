// Shared helpers for the neighborhood benchmark directory.
// Re-exported here so the directory has one import site and the math stays tested in propertyIntelligence.
export { available, monthsOfInventory, marketBalance, dropFrequency } from './propertyIntelligence';

export const pct = (n: number | null) => n === null ? 'Unknown' : `${n.toFixed(1)}%`;
