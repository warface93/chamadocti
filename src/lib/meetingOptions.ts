export const EQUIPMENT_OPTIONS = [
  { id: 'sem_equipamentos', label: 'Sem Equipamentos' },
  { id: 'notebook', label: 'Notebook' },
  { id: 'webcam', label: 'Webcam' },
  { id: 'microfone', label: 'Microfone' },
  { id: 'link_reuniao', label: 'Link de Reunião' },
  { id: 'caixa_som', label: 'Caixa de Som' },
  { id: 'fone_headset', label: 'Fone Headset' },
  { id: 'caixinha_som', label: 'Caixinha de Som' },
  { id: 'passador_slider', label: 'Passador Slider' },
];

export const PHYSICAL_EQUIPMENT = EQUIPMENT_OPTIONS.filter(o => !['sem_equipamentos', 'link_reuniao'].includes(o.id));

export function equipmentLabel(id: string): string {
  return EQUIPMENT_OPTIONS.find(o => o.id === id)?.label || id;
}

export function toggleEquipment(selected: string[], id: string): string[] {
  if (id === 'sem_equipamentos') return selected.includes(id) ? [] : [id];
  const others = selected.filter(item => item !== 'sem_equipamentos');
  return others.includes(id) ? others.filter(item => item !== id) : [...others, id];
}

export function locationDescription(location: string, description: string): string | null {
  return location === 'Outro Local' ? description.trim() || null : null;
}
/** Equipment ids that can be ADDED while editing: already linked items stay locked and are never removable. */
export const ADDABLE_EQUIPMENT = EQUIPMENT_OPTIONS.filter(o => o.id !== 'sem_equipamentos').map(o => o.id);

export function mergeEditEquipment(linked: string[], added: string[]): string[] {
  const extra = added.filter(id => ADDABLE_EQUIPMENT.includes(id) && !linked.includes(id));
  return [...new Set(extra)];
}

export function canAddEquipment(id: string, linked: string[], available: number): boolean {
  if (!ADDABLE_EQUIPMENT.includes(id) || linked.includes(id)) return false;
  return id === 'link_reuniao' || available > 0;
}

export type EquipmentQuantities = Record<string, number>;
export type EquipmentRequest = { equipment: string; quantity: number };

export function isPhysicalEquipment(id: string): boolean {
  return PHYSICAL_EQUIPMENT.some(option => option.id === id);
}

/** Keeps quantities only for selected physical equipment, defaulting new selections to one. */
export function syncEquipmentQuantities(selected: string[], current: EquipmentQuantities): EquipmentQuantities {
  return Object.fromEntries(selected.filter(isPhysicalEquipment).map(id => [id, current[id] ?? 1]));
}

export function buildEquipmentRequests(selected: string[], quantities: EquipmentQuantities): EquipmentRequest[] {
  return selected.filter(id => id !== 'sem_equipamentos').map(equipment => ({
    equipment,
    quantity: isPhysicalEquipment(equipment) ? quantities[equipment] ?? 1 : 1,
  }));
}

export function hasValidEquipmentQuantities(selected: string[], quantities: EquipmentQuantities, available: Record<string, number>): boolean {
  return selected.filter(isPhysicalEquipment).every(id => {
    const quantity = quantities[id] ?? 1;
    return Number.isInteger(quantity) && quantity >= 1 && quantity <= (available[id] ?? 0);
  });
}

export function equipmentRequestLabel(id: string, quantity = 1): string {
  return `${equipmentLabel(id)}${isPhysicalEquipment(id) ? ` × ${quantity}` : ''}`;
}
