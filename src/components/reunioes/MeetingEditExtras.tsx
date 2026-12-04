import { useEquipmentAvailability } from '@/hooks/useEquipmentAvailability';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Lock } from 'lucide-react';
import { EQUIPMENT_OPTIONS, ADDABLE_EQUIPMENT, canAddEquipment, EquipmentQuantities, isPhysicalEquipment, syncEquipmentQuantities } from '@/lib/meetingOptions';
import EquipmentQuantitySelect from './EquipmentQuantitySelect';

interface Props {
  linked: string[];
  theme: string; onTheme: (v: string) => void;
  ramal: string; onRamal: (v: string) => void;
  added: string[]; onAdded: (v: string[]) => void;
  quantities: EquipmentQuantities; onQuantities: (v: EquipmentQuantities) => void;
}

/** Theme, ramal and add-only equipment fields shared by user and admin edit dialogs. */
const MeetingEditExtras = ({ linked, theme, onTheme, ramal, onRamal, added, onAdded, quantities, onQuantities }: Props) => {
  const { available } = useEquipmentAvailability();

  const toggleAdded = (id: string, checked: boolean) => {
    const next = checked ? [...added, id] : added.filter(item => item !== id);
    onAdded(next);
    onQuantities(syncEquipmentQuantities(next, quantities));
  };

  return (
    <>
      <div className="space-y-2"><Label htmlFor="edit-theme">Tema</Label><Input id="edit-theme" value={theme} onChange={e => onTheme(e.target.value)} placeholder="Tema da reunião" /></div>
      <div className="space-y-2"><Label htmlFor="edit-ramal">Ramal</Label><Input id="edit-ramal" value={ramal} onChange={e => onRamal(e.target.value)} placeholder="Ramal do solicitante" /></div>
      <div className="space-y-2">
        <Label>Equipamentos</Label>
        <p className="text-xs text-muted-foreground">Os já vinculados não podem ser removidos nem ter suas quantidades alteradas aqui; use "Solicitar devolução" nos detalhes da reunião.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {EQUIPMENT_OPTIONS.filter(o => ADDABLE_EQUIPMENT.includes(o.id)).map(o => {
            const isLinked = linked.includes(o.id);
            const stock = available[o.id] ?? 0;
            const enabled = canAddEquipment(o.id, linked, o.id === 'link_reuniao' ? 1 : stock);
            const isAdded = added.includes(o.id);
            return (
              <div key={o.id} className="rounded-md border border-border p-2 text-sm">
                <div className="flex items-center gap-2">
                  <Checkbox id={`edit-equipment-${o.id}`} checked={isLinked || isAdded} disabled={!enabled && !isAdded}
                    onCheckedChange={checked => toggleAdded(o.id, checked === true)} />
                  <Label htmlFor={`edit-equipment-${o.id}`} className="flex-1 cursor-pointer font-normal">{o.label}</Label>
                  {isLinked ? <Lock className="w-3 h-3 text-muted-foreground" aria-label="Vinculado" />
                    : o.id !== 'link_reuniao' && stock < 1 && <span className="text-xs text-destructive">Indisponível</span>}
                </div>
                {isAdded && isPhysicalEquipment(o.id) && (
                  <EquipmentQuantitySelect equipmentId={`edit-${o.id}`} label={o.label} value={quantities[o.id] ?? 1} maximum={stock}
                    onChange={quantity => onQuantities({ ...quantities, [o.id]: quantity })} />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
};

export default MeetingEditExtras;
