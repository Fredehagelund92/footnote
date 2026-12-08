/**
 * What the pages say of agents and drivers (FR-150): the demo tells agents and Ask the published
 * drivers of a question that asks why, which a real install does not yet. `told` is the service's
 * word for it (`useDriversTold`).
 */
export const agentsAndDrivers = (told: boolean) =>
  told ? 'Agents read drivers on why questions.' : "Agents don't get drivers yet."
