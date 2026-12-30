import type { AircraftDefinition } from './types';

export class AircraftRegistry {
  private readonly items = new Map<string, AircraftDefinition>();

  register(definition: AircraftDefinition): void {
    const errors = validateAircraft(definition);
    if (errors.length > 0) throw new Error(`Aircraft "${definition.id}": ${errors.join('; ')}`);
    if (this.items.has(definition.id)) throw new Error(`Aircraft "${definition.id}" is already registered`);
    this.items.set(definition.id, definition);
  }

  get(id: string): AircraftDefinition {
    const item = this.items.get(id);
    if (!item) throw new Error(`Unknown aircraft "${id}"`);
    return item;
  }

  list(): AircraftDefinition[] {
    return [...this.items.values()];
  }
}

export function validateAircraft(a: AircraftDefinition): string[] {
  const errors: string[] = [];
  if (!a.id) errors.push('empty id');
  for (const [key, value] of Object.entries(a.dimensions)) {
    if (!(value > 0)) errors.push(`dimensions.${key} must be positive`);
  }
  if (!(a.mass.emptyKg > 0)) errors.push('empty mass must be positive');
  if (!(a.mass.maxTakeoffKg > a.mass.emptyKg)) errors.push('MTOW must exceed empty mass');
  if (a.category === 'glider' && a.engine !== null) errors.push('a glider has no engine');
  if (a.category !== 'glider' && a.engine === null) errors.push('a powered aircraft needs an engine');
  return errors;
}
