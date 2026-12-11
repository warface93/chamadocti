import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { isValidQuantity } from '@/lib/equipmentQuantity';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { CalendarIcon, Clock, MapPin, User, Package, Save, Filter, Edit, CheckCircle, AlertTriangle, Bell, Phone, Loader2, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { format, isAfter } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import MeetingLoans from './MeetingLoans';
import { usePendingReturns } from '@/hooks/usePendingReturns';
import { useSearchParams } from 'react-router-dom';
import MeetingEditExtras from './MeetingEditExtras';
import { mergeEditEquipment, buildEquipmentRequests, hasValidEquipmentQuantities, equipmentRequestLabel, EquipmentQuantities } from '@/lib/meetingOptions';
import { useEquipmentAvailability } from '@/hooks/useEquipmentAvailability';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { locationDescription } from '@/lib/meetingOptions';
import { ADMIN_TIME_SLOTS, canScheduleHours, violatesMinAdvance, isPastTime, needsExceptionalJustification } from '@/lib/meetingTime';
import RecordCode from '@/components/RecordCode';
import { isRecordCodeSearch, matchesRecordCode } from '@/lib/recordCode';

interface MeetingWithDetails {
  id: string;
  code: string;
  user_id: string;
  meeting_date: string;
  start_time: string;
  end_time: string;
  location: string;
  status: string;
  other_description: string | null;
  ramal: string | null;
  link_platform: string | null;
  link_creator: string | null;
  created_at: string;
  user_name: string;
  equipment: string[];
  equipmentQuantities: EquipmentQuantities;
  admin_items: AdminItem[];
  theme?: string | null;
  off_hours_justification?: string | null;
  cancelled_at?: string | null;
  cancelled_by_name?: string | null;
}

interface AdminItem {
  id: string;
  meeting_id: string;
  description: string;
  quantity: number;
  tombamento: string | null;
  equipment_id?: string | null;
  returned_at?: string | null;
  loaned_at?: string | null;
}

interface InventoryEquipment {
  id: string;
  type: string;
  brand: string;
  tombamento: string | null;
  status: string;
  current_meeting_id: string | null;
  total_quantity: number;
}

const LOCATIONS = ['3° Andar', '2° Andar', 'Auditório', 'Outro Local'];

const ADMIN_ITEMS_PER_PAGE = 12;

const isMeetingOverdue = (meeting: MeetingWithDetails) => {
  if (meeting.status !== 'em_uso') return false;
  const now = new Date();
  const meetingDate = new Date(meeting.meeting_date + 'T00:00:00');
  const [endH, endM] = meeting.end_time.split(':').map(Number);
  const endDateTime = new Date(meetingDate);
  endDateTime.setHours(endH, endM, 0, 0);
  return isAfter(now, endDateTime);
};

const MeetingCardSkeleton = () => (
  <Card className="border-border">
    <CardContent className="p-4 space-y-3">
      <div className="flex items-center justify-between"><Skeleton className="h-4 w-24" /><Skeleton className="h-5 w-16 rounded-full" /></div>
      <div className="flex items-center gap-4"><Skeleton className="h-3 w-28" /><Skeleton className="h-3 w-20" /></div>
      <Skeleton className="h-3 w-32" />
      <div className="flex gap-1"><Skeleton className="h-5 w-16 rounded-full" /><Skeleton className="h-5 w-20 rounded-full" /></div>
    </CardContent>
  </Card>
);

const ReuniaoAdmin = () => {
  const { user } = useAuth();
  const { available, refresh: refreshAvailability } = useEquipmentAvailability();
  const { toast } = useToast();
  const [meetings, setMeetings] = useState<MeetingWithDetails[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<string>('todas');
  const [selectedMeeting, setSelectedMeeting] = useState<MeetingWithDetails | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newItemDesc, setNewItemDesc] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemTomb, setNewItemTomb] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [inventoryEquipment, setInventoryEquipment] = useState<InventoryEquipment[]>([]);
  const [selectedEquipmentId, setSelectedEquipmentId] = useState('');
  const [loanQty, setLoanQty] = useState('1');
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, string>>({});
  const [loanedQtyMap, setLoanedQtyMap] = useState<Map<string, number>>(new Map());

  // Search filters
  const [searchDate, setSearchDate] = useState('');
  const [searchLocation, setSearchLocation] = useState('all');
  const [searchTheme, setSearchTheme] = useState('');

  // Edit state
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<MeetingWithDetails | null>(null);
  const [editDate, setEditDate] = useState<Date>();
  const [editStartTime, setEditStartTime] = useState('');
  const [editEndTime, setEditEndTime] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editOtherDescription, setEditOtherDescription] = useState('');
  const [editCalendarOpen, setEditCalendarOpen] = useState(false);
  const [editJustification, setEditJustification] = useState('');
  const [editTheme, setEditTheme] = useState('');
  const [editRamal, setEditRamal] = useState('');
  const [editAdded, setEditAdded] = useState<string[]>([]);
  const [editQuantities, setEditQuantities] = useState<EquipmentQuantities>({});
  const [cancelTarget, setCancelTarget] = useState<MeetingWithDetails | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const pendingReturns = usePendingReturns();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (!user) return;
    fetchMeetings();
    fetchInventory();
    const meetingsChannel = supabase
      .channel('meetings-admin-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meetings' }, () => { fetchMeetings(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meeting_equipment' }, () => { fetchMeetings(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meeting_admin_items' }, () => { fetchMeetings(); fetchInventory(); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'return_requests' }, (payload: any) => {
        toast({ title: 'Nova solicitação de devolução', description: `${payload.new?.requested_by_name || 'Usuário'} solicitou devolução de ${payload.new?.quantity} unidade(s).` });
        fetchMeetings();
      })
      .subscribe();
    const inventoryChannel = supabase
      .channel('equipment-inventory-admin-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'equipment_inventory' }, () => { fetchInventory(); })
      .subscribe();
    return () => {
      supabase.removeChannel(meetingsChannel);
      supabase.removeChannel(inventoryChannel);
    };
  }, [user?.id]);

  const fetchInventory = async () => {
    const [eqRes, loansRes] = await Promise.all([
      supabase.from('equipment_inventory').select('*').eq('active', true),
      supabase.from('meeting_admin_items').select('equipment_id, quantity').is('returned_at', null).not('equipment_id', 'is', null),
    ]);
    if (eqRes.data) setInventoryEquipment(eqRes.data as InventoryEquipment[]);
    const map = new Map<string, number>();
    (loansRes.data || []).forEach((item: any) => {
      map.set(item.equipment_id, (map.get(item.equipment_id) || 0) + item.quantity);
    });
    setLoanedQtyMap(map);
  };

  const getAvailableQty = (eq: InventoryEquipment) => eq.total_quantity - (loanedQtyMap.get(eq.id) || 0);

  const fetchMeetings = async () => {
    try {
      const [meetingsRes, profilesRes, equipmentRes, adminItemsRes] = await Promise.all([
        supabase.from('meetings').select('*').order('created_at', { ascending: false }),
        supabase.from('profiles').select('id, name'),
        supabase.from('meeting_equipment').select('meeting_id, equipment, quantity'),
        supabase.from('meeting_admin_items').select('*'),
      ]);
      if (!meetingsRes.data) return;

      const profileMap = new Map((profilesRes.data || []).map(p => [p.id, p.name]));
      const equipmentMap = new Map<string, string[]>();
      const quantityMap = new Map<string, EquipmentQuantities>();
      (equipmentRes.data || []).forEach(e => {
        const arr = equipmentMap.get(e.meeting_id) || [];
        arr.push(e.equipment);
        equipmentMap.set(e.meeting_id, arr);
        quantityMap.set(e.meeting_id, { ...quantityMap.get(e.meeting_id), [e.equipment]: e.quantity });
      });
      const adminItemsMap = new Map<string, AdminItem[]>();
      (adminItemsRes.data || []).forEach((item: AdminItem) => {
        const arr = adminItemsMap.get(item.meeting_id) || [];
        arr.push(item);
        adminItemsMap.set(item.meeting_id, arr);
      });

      const updatedMeetings = meetingsRes.data.map(m => ({
        ...m,
        user_name: profileMap.get(m.user_id) || 'Desconhecido',
        equipment: equipmentMap.get(m.id) || [],
        equipmentQuantities: quantityMap.get(m.id) || {},
        admin_items: adminItemsMap.get(m.id) || [],
        theme: (m as any).theme || null,
      }));
      setMeetings(updatedMeetings);
      setSelectedMeeting(previous => previous ? updatedMeetings.find(m => m.id === previous.id) || null : null);
    } finally {
      setIsLoading(false);
    }
  };

  const filteredMeetings = meetings.filter(m => {
    if (isRecordCodeSearch(searchTheme, 'RE')) return matchesRecordCode(m.code, searchTheme);
    if (filter === 'cancelada' && m.status !== 'cancelada') return false;
    if (filter === 'em_uso' && m.status !== 'em_uso') return false;
    if (filter === 'devolvido' && m.status !== 'devolvido') return false;
    if (filter === 'finalizado' && m.status !== 'finalizado') return false;
    if (searchDate && m.meeting_date !== searchDate) return false;
    if (searchLocation !== 'all' && m.location !== searchLocation) return false;
    if (searchTheme && !(m.theme || '').toLowerCase().includes(searchTheme.trim().toLowerCase())) return false;
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filteredMeetings.length / ADMIN_ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedMeetings = filteredMeetings.slice((safePage - 1) * ADMIN_ITEMS_PER_PAGE, safePage * ADMIN_ITEMS_PER_PAGE);

  const handleStatusChange = async (meetingId: string, newStatus: string) => {
    setSavingStatus(true);
    const { error } = await supabase.from('meetings').update({ status: newStatus }).eq('id', meetingId);
    if (error) {
      toast({ title: 'Erro ao atualizar status', variant: 'destructive' });
    } else {
      // Equipamentos são liberados automaticamente pelo gatilho do banco ao mudar para "devolvido"
      if (newStatus === 'devolvido') fetchInventory();
      toast({ title: 'Status atualizado com sucesso!' });
      fetchMeetings();
      setDialogOpen(false);
      setSelectedMeeting(null);
    }
    setSavingStatus(false);
  };

  const handleFinalize = async (meetingId: string) => {
    const meeting = meetings.find(m => m.id === meetingId);
    const isSemEquipamentos = meeting && (
      meeting.equipment.length === 0 ||
      (meeting.equipment.length === 1 && meeting.equipment[0] === 'sem_equipamentos')
    );
    const hasOutstanding = meeting?.admin_items.some(item => !item.returned_at);
    const newStatus = isSemEquipamentos && !hasOutstanding ? 'devolvido' : 'finalizado';
    const { error } = await supabase.from('meetings').update({ status: newStatus }).eq('id', meetingId);
    if (error) {
      toast({ title: 'Erro ao finalizar reunião', variant: 'destructive' });
    } else {
      if (newStatus === 'devolvido') fetchInventory();
      toast({ title: isSemEquipamentos ? 'Reunião finalizada e devolvida!' : 'Reunião finalizada!' });
      fetchMeetings();
    }
  };

  const handleAddItem = async () => {
    if (!selectedMeeting) return;

    // If an inventory equipment is selected, use it (via função segura do banco)
    if (selectedEquipmentId) {
      const eq = inventoryEquipment.find(e => e.id === selectedEquipmentId);
      if (!eq) return;
      const qty = Number(loanQty);
      if (!isValidQuantity(qty, getAvailableQty(eq))) {
        toast({ title: 'Informe uma quantidade inteira entre 1 e o estoque disponível', variant: 'destructive' }); return;
      }

      const { error } = await supabase.rpc('loan_equipment', {
        _meeting_id: selectedMeeting.id,
        _equipment_id: eq.id,
        _quantity: qty,
      });
      if (error) {
        toast({ title: 'Erro ao emprestar equipamento', description: error.message, variant: 'destructive' });
        return;
      }

      toast({ title: 'Equipamento emprestado!' });
      setSelectedEquipmentId('');
      setLoanQty('1');
      fetchInventory();
    } else if (newItemDesc.trim()) {
      if (!isValidQuantity(newItemQty, Number.MAX_SAFE_INTEGER)) {
        toast({ title: 'Quantidade inválida', variant: 'destructive' }); return;
      }
      // Manual entry fallback
      const { error } = await supabase.from('meeting_admin_items').insert({
        meeting_id: selectedMeeting.id,
        description: newItemDesc.trim(),
        quantity: parseInt(newItemQty) || 1,
        tombamento: newItemTomb.trim() || null,
      });
      if (error) {
        toast({ title: 'Erro ao cadastrar equipamento', variant: 'destructive' });
        return;
      }
      toast({ title: 'Equipamento cadastrado!' });
      setNewItemDesc(''); setNewItemQty('1'); setNewItemTomb('');
    } else {
      return;
    }

    fetchMeetings();
    const { data: items } = await supabase.from('meeting_admin_items').select('*').eq('meeting_id', selectedMeeting.id);
    setSelectedMeeting(prev => prev ? { ...prev, admin_items: (items as AdminItem[]) || [] } : null);
  };

  const handleReturnItem = async (item: AdminItem) => {
    const qty = Number(returnQtyMap[item.id] ?? String(item.quantity));
    if (!isValidQuantity(qty, item.quantity)) {
      toast({ title: 'Informe uma quantidade inteira entre 1 e as unidades emprestadas', variant: 'destructive' }); return;
    }
    const { error } = await supabase.rpc('return_loan_item', { _item_id: item.id, _quantity: qty });
    if (error) {
      toast({ title: 'Erro ao devolver', description: error.message, variant: 'destructive' });
      return;
    }
    setReturnQtyMap(previous => { const next = { ...previous }; delete next[item.id]; return next; });
    toast({ title: qty >= item.quantity ? 'Equipamento devolvido!' : `${qty} unidade(s) devolvida(s)!` });
    fetchInventory();
    fetchMeetings();
    if (selectedMeeting) {
      const { data: items } = await supabase.from('meeting_admin_items').select('*').eq('meeting_id', selectedMeeting.id);
      setSelectedMeeting(prev => prev ? { ...prev, admin_items: (items as AdminItem[]) || [] } : null);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget || cancelling) return;
    if (!cancelReason.trim()) { toast({ title: 'Informe o motivo do cancelamento.', variant: 'destructive' }); return; }
    setCancelling(true);
    const { error } = await supabase.rpc('cancel_meeting', { _meeting_id: cancelTarget.id, _reason: cancelReason.trim() });
    setCancelling(false);
    if (error) { toast({ title: 'Erro ao cancelar reunião', description: error.message, variant: 'destructive' }); return; }
    toast({ title: 'Reunião cancelada. Equipamentos emprestados aguardam devolução.' });
    setCancelTarget(null); setCancelReason(''); setDialogOpen(false);
    fetchMeetings();
  };

  const openDetail = (meeting: MeetingWithDetails) => {
    setSelectedMeeting(meeting); setDialogOpen(true);
    void supabase.rpc('mark_admin_request_read', { _kind: 'meeting', _request_id: meeting.id })
      .then(({ error }) => { if (error) toast({ title: 'Não foi possível marcar o aviso como lido', variant: 'destructive' }); });
  };
  const pendingByMeeting = (id: string) => pendingReturns.filter(r => r.meeting_id === id);

  // Bell notifications link here with ?reuniao=<id>
  useEffect(() => {
    const target = searchParams.get('reuniao');
    if (!target) return;
    const found = meetings.find(m => m.id === target);
    if (found) { openDetail(found); searchParams.delete('reuniao'); setSearchParams(searchParams, { replace: true }); }
  }, [searchParams, meetings]);

  const openEditDialog = (meeting: MeetingWithDetails) => {
    void supabase.rpc('mark_admin_request_read', { _kind: 'meeting', _request_id: meeting.id });
    setEditingMeeting(meeting);
    setEditDate(new Date(meeting.meeting_date + 'T00:00:00'));
    setEditStartTime(meeting.start_time); setEditEndTime(meeting.end_time); setEditLocation(meeting.location);
    setEditJustification(meeting.off_hours_justification || '');
    setEditOtherDescription(meeting.other_description || '');
    setEditTheme(meeting.theme || ''); setEditRamal(meeting.ramal || ''); setEditAdded([]); setEditQuantities({});
    setEditDialogOpen(true);
  };

  const handleEditSave = async () => {
    if (!editingMeeting || !editDate || !editStartTime || !editEndTime || !editLocation) {
      toast({ title: 'Preencha todos os campos', variant: 'destructive' }); return;
    }
    if (editStartTime >= editEndTime) {
      toast({ title: 'Horário de término deve ser após o início', variant: 'destructive' }); return;
    }
    if (isPastTime(editStartTime, editDate)) {
      toast({ title: 'Não é possível selecionar um horário que já passou.', variant: 'destructive' }); return;
    }
    if (violatesMinAdvance(editStartTime, editDate) && !editJustification.trim()) {
      toast({ title: 'Informe a justificativa para agendamento excepcional', variant: 'destructive' }); return;
    }
    if (!canScheduleHours(editStartTime, editEndTime, true, editJustification)) {
      toast({ title: 'Informe a justificativa para agendamento fora do horário padrão', variant: 'destructive' }); return;
    }
    if (editLocation === 'Outro Local' && !locationDescription(editLocation, editOtherDescription)) { toast({ title: 'Descreva o local da reunião.', variant: 'destructive' }); return; }
    const dateStr = format(editDate, 'yyyy-MM-dd');
    const FIXED = ['3° Andar', '2° Andar', 'Auditório'];
    if (FIXED.includes(editLocation)) {
      const { data: otherMeetings } = await supabase.from('meetings').select('meeting_date, start_time, end_time, location').eq('status', 'em_uso').neq('id', editingMeeting.id);
      const conflict = (otherMeetings || []).some(m => m.meeting_date === dateStr && m.location === editLocation &&
        ((editStartTime >= m.start_time && editStartTime < m.end_time) || (editEndTime > m.start_time && editEndTime <= m.end_time) || (editStartTime <= m.start_time && editEndTime >= m.end_time)));
      if (conflict) { toast({ title: 'Horário/local indisponível', variant: 'destructive' }); return; }
    }
    const newItems = mergeEditEquipment(editingMeeting.equipment, editAdded);
    const newEquipmentRequests = buildEquipmentRequests(newItems, editQuantities);
    if (newItems.length && !hasValidEquipmentQuantities(newItems, editQuantities, available)) {
      toast({ title: 'Revise as quantidades dos novos equipamentos.', variant: 'destructive' });
      void refreshAvailability();
      return;
    }
    const { error } = await supabase.from('meetings').update({ meeting_date: dateStr, start_time: editStartTime, end_time: editEndTime, location: editLocation, theme: editTheme.trim() || null, ramal: editRamal.trim() || null, other_description: locationDescription(editLocation, editOtherDescription), off_hours_justification: editJustification.trim() || null }).eq('id', editingMeeting.id);
    if (!error && newEquipmentRequests.length) {
      const { error: eqError } = await supabase.rpc('add_meeting_equipment_quantities', { _meeting_id: editingMeeting.id, _items: newEquipmentRequests });
      if (eqError) { toast({ title: 'Dados salvos, mas o equipamento não pôde ser acrescentado', description: eqError.message, variant: 'destructive' }); fetchMeetings(); return; }
    }
    if (error) { toast({ title: 'Erro ao editar reunião', description: error.message, variant: 'destructive' }); }
    else { toast({ title: 'Reunião editada com sucesso!' }); setEditDialogOpen(false); setEditingMeeting(null); fetchMeetings(); }
  };

  const finalizedCount = meetings.filter(m => m.status === 'finalizado').length;

  return (
    <div className="space-y-6">
      {finalizedCount > 0 && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-warning/10 border border-warning/30 text-warning">
          <Bell className="w-5 h-5 animate-pulse" />
          <span className="text-sm font-medium">{finalizedCount} reunião(ões) finalizada(s) pelo usuário aguardando confirmação de devolução</span>
        </div>
      )}

      {/* Filters */}
      <div className="space-y-3">
        <div className="flex items-center gap-3 flex-wrap">
          <Filter className="w-4 h-4 text-muted-foreground" />
          {[
            { value: 'todas', label: 'Todas Reuniões' },
            { value: 'em_uso', label: 'Reservado' },
            { value: 'finalizado', label: 'Finalizadas' },
            { value: 'devolvido', label: 'Devolvido' },
            { value: 'cancelada', label: 'Canceladas' },
          ].map(f => (
            <Button key={f.value} variant={filter === f.value ? 'default' : 'outline'} size="sm" onClick={() => { setFilter(f.value); setCurrentPage(1); }}>
              {f.label}
              {f.value === 'finalizado' && finalizedCount > 0 && (
                <Badge variant="destructive" className="ml-1 h-5 w-5 p-0 flex items-center justify-center text-xs">{finalizedCount}</Badge>
              )}
            </Button>
          ))}
        </div>
        <div className="flex flex-col md:flex-row gap-3">
          <Input type="date" value={searchDate} onChange={(e) => { setSearchDate(e.target.value); setCurrentPage(1); }} className="w-full md:w-48 bg-secondary/50" placeholder="Data" />
          <Select value={searchLocation} onValueChange={(v) => { setSearchLocation(v); setCurrentPage(1); }}>
            <SelectTrigger className="w-full md:w-48 bg-secondary/50"><SelectValue placeholder="Local" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os Locais</SelectItem>
              {LOCATIONS.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Buscar por tema ou código RE..." value={searchTheme} onChange={(e) => { setSearchTheme(e.target.value); setCurrentPage(1); }} className="pl-10 bg-secondary/50" />
          </div>
        </div>
      </div>

      {/* Cards */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <MeetingCardSkeleton key={i} />)}
        </div>
      ) : paginatedMeetings.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nenhuma reunião encontrada.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {paginatedMeetings.map(m => {
              const overdue = isMeetingOverdue(m);
              const isFinalized = m.status === 'finalizado';
              return (
                <Card key={m.id} className={cn(
                  'border-border cursor-pointer transition-all hover:-translate-y-1',
                  overdue ? 'bg-warning/10 border-warning/50' :
                  isFinalized ? 'bg-primary/5 border-primary/30' :
                  m.status === 'em_uso' ? 'bg-card glow-card' : 'bg-muted/20 opacity-50'
                )} onClick={() => openDetail(m)}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-foreground flex items-center gap-2">
                        {overdue && <AlertTriangle className="w-4 h-4 text-warning animate-pulse" />}
                        {isFinalized && <Bell className="w-4 h-4 text-primary animate-pulse" />}
                        {format(new Date(m.meeting_date + 'T00:00:00'), 'dd/MM/yyyy')}
                      </span>
                      <Badge variant={isFinalized ? 'default' : m.status === 'em_uso' ? 'default' : 'secondary'} className={isFinalized ? 'bg-primary' : ''}>
                        {isFinalized ? 'Finalizada' : m.status === 'em_uso' ? 'Reservado' : m.status === 'cancelada' ? 'Cancelada' : 'Devolvido'}
                      </Badge>
                    </div>
                    <RecordCode code={m.code} />
                    {pendingByMeeting(m.id).length > 0 && (
                      <Badge variant="destructive" className="animate-pulse">Devolução pendente • {pendingByMeeting(m.id).reduce((s, r) => s + r.quantity, 0)} un. ({pendingByMeeting(m.id).map(r => r.equipment_label).join(', ')})</Badge>
                    )}
                    {m.theme && <p className="text-xs text-primary font-medium truncate">Tema: {m.theme}</p>}
                    <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1"><Clock className="w-3 h-3 text-muted-foreground" /> {m.start_time} - {m.end_time}</span>
                      <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {m.location}</span>
                    </div>
                    <div className="flex items-center gap-1 text-sm text-muted-foreground"><User className="w-3 h-3" /><span>{m.user_name}</span></div>
                    {m.ramal && <p className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3" /> Ramal: {m.ramal}</p>}
                    <div className="flex flex-wrap gap-1">
                      {m.equipment.map(eq => <Badge key={eq} variant="outline" className="text-xs">{equipmentRequestLabel(eq, m.equipmentQuantities[eq] ?? 1)}</Badge>)}
                    </div>
                    {(m.status === 'em_uso' || m.status === 'finalizado') && (
                      <div className="flex gap-2 pt-2 border-t border-border" onClick={e => e.stopPropagation()}>
                        {m.status === 'em_uso' && (
                          <>
                            <Button size="sm" variant="outline" onClick={() => openEditDialog(m)}><Edit className="w-3 h-3 mr-1" /> Editar</Button>
                            <Button size="sm" variant="warning" onClick={() => handleFinalize(m.id)}><CheckCircle className="w-3 h-3 mr-1" /> Finalizar</Button>
                            <Button size="sm" variant="destructive" onClick={() => setCancelTarget(m)}>Cancelar</Button>
                          </>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <Button variant="outline" size="sm" disabled={safePage <= 1} onClick={() => setCurrentPage(safePage - 1)}><ChevronLeft className="w-4 h-4" /></Button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).filter(p => totalPages <= 7 || p === 1 || p === totalPages || Math.abs(p - safePage) <= 1).map((page, idx, arr) => {
                const showEllipsis = idx > 0 && page - arr[idx - 1] > 1;
                return (
                  <span key={page} className="flex items-center gap-1">
                    {showEllipsis && <span className="px-2 text-muted-foreground">...</span>}
                    <Button variant={safePage === page ? 'default' : 'outline'} size="sm" className="w-8 h-8 p-0" onClick={() => setCurrentPage(page)}>{page}</Button>
                  </span>
                );
              })}
              <Button variant="outline" size="sm" disabled={safePage >= totalPages} onClick={() => setCurrentPage(safePage + 1)}><ChevronRight className="w-4 h-4" /></Button>
              <span className="text-sm text-muted-foreground ml-2">{filteredMeetings.length} reunião(ões)</span>
            </div>
          )}
        </>
      )}

      {/* Detail dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="flex flex-wrap items-center gap-2">Detalhes da Reunião <RecordCode code={selectedMeeting?.code} /></DialogTitle></DialogHeader>
          {selectedMeeting && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">Data:</span><p className="font-medium text-foreground">{format(new Date(selectedMeeting.meeting_date + 'T00:00:00'), 'dd/MM/yyyy')}</p></div>
                <div><span className="text-muted-foreground">Horário:</span><p className="font-medium text-foreground">{selectedMeeting.start_time} - {selectedMeeting.end_time}</p></div>
                <div><span className="text-muted-foreground">Local:</span><p className="font-medium text-foreground">{selectedMeeting.location}</p></div>
                <div><span className="text-muted-foreground">Solicitante:</span><p className="font-medium text-foreground">{selectedMeeting.user_name}</p></div>
                {selectedMeeting.ramal && <div><span className="text-muted-foreground">Ramal:</span><p className="font-medium text-foreground">{selectedMeeting.ramal}</p></div>}
                {selectedMeeting.link_platform && <div><span className="text-muted-foreground">Plataforma:</span><p className="font-medium text-foreground">{selectedMeeting.link_platform.toUpperCase()}</p></div>}
              </div>

              {selectedMeeting.off_hours_justification && <div><Label>Justificativa para agendamento excepcional</Label><p className="text-sm text-foreground whitespace-pre-wrap">{selectedMeeting.off_hours_justification}</p></div>}
              {selectedMeeting.theme && (
                <div><span className="text-sm text-muted-foreground">Tema:</span><p className="text-sm text-foreground p-2 rounded bg-primary/5 border border-primary/20 mt-1">{selectedMeeting.theme}</p></div>
              )}

              {selectedMeeting.link_creator && (
                <div><span className="text-sm text-muted-foreground">Responsável pelo link:</span><p className="text-sm text-foreground p-2 rounded bg-primary/5 border border-primary/20 mt-1">{selectedMeeting.link_creator}</p></div>
              )}

              <div>
                <span className="text-sm text-muted-foreground">Equipamentos solicitados:</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {selectedMeeting.equipment.map(eq => <Badge key={eq} variant="outline">{equipmentRequestLabel(eq, selectedMeeting.equipmentQuantities[eq] ?? 1)}</Badge>)}
                </div>
                {selectedMeeting.other_description && (
                  <div className="mt-2">
                    <Label>Descreva o local da reunião</Label>
                    <p className="text-sm text-foreground mt-1 p-2 rounded bg-primary/5 border border-primary/20">{selectedMeeting.other_description}</p>
                  </div>
                )}
              </div>

              {selectedMeeting.cancelled_at && <p className="text-sm text-muted-foreground">Cancelada em {new Date(selectedMeeting.cancelled_at).toLocaleString('pt-BR')} por {selectedMeeting.cancelled_by_name}. Equipamentos pendentes devem ser devolvidos abaixo.</p>}
              {(selectedMeeting as any).cancel_reason && <p className="text-sm text-muted-foreground whitespace-pre-wrap">Motivo do cancelamento: {(selectedMeeting as any).cancel_reason}</p>}
              {selectedMeeting.status === 'em_uso' && <Button variant="destructive" size="sm" onClick={() => setCancelTarget(selectedMeeting)}>Cancelar Reunião</Button>}
              <MeetingLoans meetingId={selectedMeeting.id} mode="admin" onChanged={() => { fetchMeetings(); fetchInventory(); }} />
              <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg bg-secondary/30">
                <Label className="text-sm">Status:</Label>
                <Select disabled={selectedMeeting.status === 'cancelada'} value={selectedMeeting.status} onValueChange={(v) => setSelectedMeeting(prev => prev ? { ...prev, status: v } : null)}>
                  <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="em_uso">Reservado</SelectItem>
                    <SelectItem value="finalizado">Finalizada</SelectItem>
                    <SelectItem value="devolvido">Devolvido</SelectItem>
                    {selectedMeeting.status === 'cancelada' && <SelectItem value="cancelada">Cancelada</SelectItem>}
                  </SelectContent>
                </Select>
                <Button size="sm" disabled={savingStatus || selectedMeeting.status === 'cancelada'} onClick={() => handleStatusChange(selectedMeeting.id, selectedMeeting.status)}>
                  {savingStatus ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />} Salvar
                </Button>
              </div>

              <div className="space-y-3 border-t border-border pt-4">
                <h4 className="text-sm font-semibold text-foreground flex items-center gap-2"><Package className="w-4 h-4 text-primary" /> Cadastrar Equipamento Emprestado</h4>
                
                {/* Select from inventory */}
                <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                  <div className="flex-1 min-w-0 space-y-1">
                    <Label className="text-xs">Selecionar do Inventário</Label>
                    <Select value={selectedEquipmentId} onValueChange={setSelectedEquipmentId}>
                      <SelectTrigger className="w-full"><SelectValue placeholder="Selecione um equipamento cadastrado" /></SelectTrigger>
                      <SelectContent>
                        {inventoryEquipment.filter(e => getAvailableQty(e) > 0).map(eq => (
                          <SelectItem key={eq.id} value={eq.id}>
                            {eq.type} - {eq.brand}{eq.tombamento ? ` (${eq.tombamento})` : ''} — {getAvailableQty(eq)} disponível(is)
                          </SelectItem>
                        ))}
                        {inventoryEquipment.filter(e => getAvailableQty(e) > 0).length === 0 && (
                          <SelectItem value="none" disabled>Nenhum equipamento disponível</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="w-full sm:w-24 shrink-0 space-y-1">
                    <Label htmlFor="loan-quantity" className="text-xs">Quantidade</Label>
                    <Input id="loan-quantity" type="number" min="1" step="1" max={inventoryEquipment.find(e => e.id === selectedEquipmentId) ? getAvailableQty(inventoryEquipment.find(e => e.id === selectedEquipmentId) as InventoryEquipment) : 0} value={loanQty} onChange={e => setLoanQty(e.target.value)} />
                  </div>
                  <Button className="h-10 shrink-0 w-full sm:w-auto" onClick={handleAddItem} disabled={!selectedEquipmentId || selectedMeeting.status !== "em_uso"}>Emprestar</Button>
                </div>

                {/* Manual entry */}
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">Ou cadastro manual:</Label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="space-y-1"><Label className="text-xs">Descrição</Label><Input value={newItemDesc} onChange={e => setNewItemDesc(e.target.value)} placeholder="Ex: Notebook Dell" /></div>
                    <div className="space-y-1"><Label className="text-xs">Quantidade</Label><Input type="number" min="1" value={newItemQty} onChange={e => setNewItemQty(e.target.value)} /></div>
                    <div className="space-y-1"><Label className="text-xs">Tombamento</Label><Input value={newItemTomb} onChange={e => setNewItemTomb(e.target.value)} placeholder="Opcional" /></div>
                  </div>
                  <Button size="sm" onClick={handleAddItem} disabled={!newItemDesc.trim() || selectedMeeting.status !== 'em_uso'}>Adicionar Manual</Button>
                </div>
              </div>

              {selectedMeeting.admin_items.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-foreground">Equipamentos Registrados</h4>
                  <div className="space-y-1">
                    {selectedMeeting.admin_items.map(item => (
                      <div key={item.id} className="space-y-2 text-sm p-2 rounded bg-secondary/20">
                        <span className="text-foreground">{item.description} (x{item.quantity})</span>
                        <Badge variant={item.returned_at ? "secondary" : "outline"}>{item.returned_at ? "Devolvido" : "Em Empréstimo"}</Badge>
                        {item.loaned_at && <p className="text-xs text-muted-foreground">Emprestado: {new Date(item.loaned_at).toLocaleString("pt-BR")}{item.returned_at && ` • Devolvido: ${new Date(item.returned_at).toLocaleString("pt-BR")}`}</p>}
                        {!item.returned_at && <div className="flex items-end gap-2"><div><Label htmlFor={`return-${item.id}`} className="text-xs">Quantidade a devolver</Label><Input id={`return-${item.id}`} className="w-24" type="number" min="1" max={item.quantity} step="1" value={returnQtyMap[item.id] ?? String(item.quantity)} onChange={e => setReturnQtyMap(previous => ({ ...previous, [item.id]: e.target.value }))} /></div><Button size="sm" onClick={() => handleReturnItem(item)}>Devolver</Button></div>}
                        {item.tombamento && <span className="text-xs text-muted-foreground">Tomb: {item.tombamento}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!cancelTarget} onOpenChange={open => { if (!open && !cancelling) setCancelTarget(null); }}>
        <AlertDialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-lg">
          <AlertDialogHeader><AlertDialogTitle>Cancelar Reunião</AlertDialogTitle><AlertDialogDescription>Deseja realmente cancelar esta reunião? Essa ação não poderá ser desfeita. Equipamentos emprestados permanecem pendentes até a devolução ser registrada.</AlertDialogDescription></AlertDialogHeader>
          <div className="space-y-1"><Label htmlFor="admin-cancel-reason">Motivo do cancelamento <span className="text-destructive">*</span></Label><Textarea id="admin-cancel-reason" value={cancelReason} onChange={e => setCancelReason(e.target.value)} placeholder="Informe o motivo" /></div>
          <AlertDialogFooter><AlertDialogCancel disabled={cancelling}>Voltar</AlertDialogCancel><Button variant="destructive" disabled={cancelling} onClick={handleCancel}>{cancelling ? 'Cancelando...' : 'Confirmar cancelamento'}</Button></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="flex flex-wrap items-center gap-2">Editar Reunião <RecordCode code={editingMeeting?.code} /></DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Data</Label>
              <Popover open={editCalendarOpen} onOpenChange={setEditCalendarOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn('w-full justify-start text-left font-normal', !editDate && 'text-muted-foreground')}>
                    <CalendarIcon className="mr-2 h-4 w-4" />{editDate ? format(editDate, 'dd/MM/yyyy') : 'Selecione a data'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={editDate} onSelect={(d) => { setEditDate(d); setEditCalendarOpen(false); }} disabled={(d) => d < new Date(new Date().setHours(0,0,0,0))} locale={ptBR} className="p-3 pointer-events-auto" />
                </PopoverContent>
              </Popover>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label>Início</Label><Select value={editStartTime} onValueChange={setEditStartTime}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Array.from(new Set([...ADMIN_TIME_SLOTS, editStartTime])).filter(Boolean).sort().map(t => <SelectItem key={t} value={t} disabled={isPastTime(t, editDate)}>{t}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-2"><Label>Término</Label><Select value={editEndTime} onValueChange={setEditEndTime}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Array.from(new Set([...ADMIN_TIME_SLOTS, editEndTime])).filter(Boolean).sort().map(t => <SelectItem key={t} value={t} disabled={t <= editStartTime}>{t}</SelectItem>)}</SelectContent></Select></div>
            </div>
            <div className="space-y-2">
              <Label>Local</Label>
              <Select value={editLocation} onValueChange={value => { setEditLocation(value); if (value !== 'Outro Local') setEditOtherDescription(''); }}>
                <SelectTrigger><SelectValue placeholder="Local" /></SelectTrigger>
                <SelectContent>{LOCATIONS.map(loc => <SelectItem key={loc} value={loc}>{loc}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {editLocation === 'Outro Local' && <div className="space-y-2"><Label htmlFor="admin-edit-other-location">Descreva o local da reunião <span className="text-destructive">*</span></Label><Textarea id="admin-edit-other-location" required value={editOtherDescription} onChange={e => setEditOtherDescription(e.target.value)} placeholder="Informe o endereço ou descreva onde a reunião será realizada..." /></div>}
            {needsExceptionalJustification(editStartTime, editEndTime, editDate) && <div className="space-y-2"><Label htmlFor="edit-justification">Justificativa para agendamento excepcional <span className="text-destructive">*</span></Label><Textarea id="edit-justification" required value={editJustification} onChange={e => setEditJustification(e.target.value)} placeholder="Ex: Solicitação extraordinária da Diretoria, com necessidade de realização imediata." /></div>}
            {editingMeeting && <MeetingEditExtras linked={editingMeeting.equipment} theme={editTheme} onTheme={setEditTheme} ramal={editRamal} onRamal={setEditRamal} added={editAdded} onAdded={setEditAdded} quantities={editQuantities} onQuantities={setEditQuantities} />}
            <Button onClick={handleEditSave} className="w-full">Salvar Alterações</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ReuniaoAdmin;
