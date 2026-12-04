import { useEffect } from 'react';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface Props {
  equipmentId: string;
  label: string;
  value: number;
  maximum: number;
  onChange: (quantity: number) => void;
}

/** Dropdown-only quantity selection bounded by the live available stock. */
const EquipmentQuantitySelect = ({ equipmentId, label, value, maximum, onChange }: Props) => {
  const max = Math.max(0, Math.floor(maximum));

  useEffect(() => {
    if (max > 0 && value > max) onChange(max);
  }, [max, onChange, value]);

  if (max < 1) return null;

  return (
    <div className="flex items-center gap-2 pt-1" onClick={event => event.stopPropagation()}>
      <Label htmlFor={`quantity-${equipmentId}`} className="text-xs text-muted-foreground">Quantidade</Label>
      <Select value={String(Math.min(value, max))} onValueChange={next => onChange(Number(next))}>
        <SelectTrigger id={`quantity-${equipmentId}`} aria-label={`Quantidade de ${label}`} className="h-8 w-20">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: max }, (_, index) => index + 1).map(quantity => (
            <SelectItem key={quantity} value={String(quantity)}>{quantity}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};

export default EquipmentQuantitySelect;
