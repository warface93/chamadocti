import { describe, expect, it } from 'vitest';
import { buildEquipmentRequests, equipmentRequestLabel, hasValidEquipmentQuantities, mergeEditEquipment, syncEquipmentQuantities } from '@/lib/meetingOptions';

describe('quantidades solicitadas de equipamentos', () => {
  it('solicita 2 notebooks e 3 microfones, sem quantidade para o link', () => {
    expect(buildEquipmentRequests(['notebook', 'microfone', 'link_reuniao'], { notebook: 2, microfone: 3 })).toEqual([
      { equipment: 'notebook', quantity: 2 },
      { equipment: 'microfone', quantity: 3 },
      { equipment: 'link_reuniao', quantity: 1 },
    ]);
  });
  it('limita 2 notebooks a um estoque de pelo menos 2', () => expect(hasValidEquipmentQuantities(['notebook'], { notebook: 2 }, { notebook: 2 })).toBe(true));
  it('impede solicitar 3 notebooks quando restam 2', () => expect(hasValidEquipmentQuantities(['notebook'], { notebook: 3 }, { notebook: 2 })).toBe(false));
  it('impede selecionar quantidade com estoque zerado', () => expect(hasValidEquipmentQuantities(['webcam'], { webcam: 1 }, { webcam: 0 })).toBe(false));
  it('impede quantidade fracionada', () => expect(hasValidEquipmentQuantities(['microfone'], { microfone: 1.5 }, { microfone: 3 })).toBe(false));
  it('inicia uma nova seleção com 1 unidade', () => expect(syncEquipmentQuantities(['notebook'], {})).toEqual({ notebook: 1 }));
  it('Sem Equipamentos e Link de Reunião não guardam quantidade', () => expect(syncEquipmentQuantities(['sem_equipamentos', 'link_reuniao'], { notebook: 2 })).toEqual({}));
  it('edição altera somente a quantidade do novo equipamento', () => {
    const added = mergeEditEquipment(['notebook'], ['webcam']);
    expect(buildEquipmentRequests(added, { notebook: 5, webcam: 2 })).toEqual([{ equipment: 'webcam', quantity: 2 }]);
  });
  it('detalhes identificam a quantidade solicitada', () => expect(equipmentRequestLabel('notebook', 2)).toBe('Notebook × 2'));
});
