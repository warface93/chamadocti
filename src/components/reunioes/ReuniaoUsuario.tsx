import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CalendarIcon, Send, Clock, MapPin, Monitor, Edit, CheckCircle, AlertTriangle, Phone, History, ChevronLeft, ChevronRight, Search, User } from 'lucide-react';
import { format, isAfter, parse, isToday, isBefore } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { ADMIN_TIME_SLOTS, USER_TIME_SLOTS, canScheduleHours, isPastTime, needsExceptionalJustification, violatesMinAdvance, MIN_ADVANCE_MESSAGE } from '@/lib/meetingTime';

import { EQUIPMENT_OPTIONS, toggleEquipment, locationDescription, mergeEditEquipment, buildEquipmentRequests, hasValidEquipmentQuantities, isPhysicalEquipment, syncEquipmentQuantities, equipmentRequestLabel, EquipmentQuantities } from '@/lib/meetingOptions';
import { useEquipmentAvailability } from '@/hooks/useEquipmentAvailability';
import MeetingLoans from './MeetingLoans';
import MeetingEditExtras from './MeetingEditExtras';
import EquipmentQuantitySelect from './EquipmentQuantitySelect';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from '@/components/ui/alert-dialog';
import RecordCode from '@/components/RecordCode';
import { matchesRecordCode, normalizeRecordSearch } from '@/lib/recordCode';

const LOCATIONS = ['3° Andar', '2° Andar', 'Auditório', 'Outro Local'];
const FIXED_LOCATIONS = ['3° Andar', '2° Andar', 'Auditório'];

const LINK_PLATFORMS = [
  { id: 'teams', label: 'TEAMS' },
  { id: 'zoom', label: 'ZOOM' },
  { id: 'meet', label: 'MEET' },
];

const MIN_TIME = '07:30';
const MAX_TIME = '17:00';

const USER_ITEMS_PER_PAGE = 6;

interface ExistingMeeting {
  id?: string;
  meeting_date: string;
  start_time: string;
  end_time: string;
  location: string;
}

interface UserMeeting {
  id: string;
  code: string;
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
  user_id: string;
  equipment: string[];
  equipmentQuantities: EquipmentQuantities;
  user_name?: string;
  theme?: string | null;
  cancelled_at?: string | null;
  cancelled_by_name?: string | null;
}

const isMeetingOverdue = (meeting: UserMeeting) => {
  if (meeting.status !== 'em_uso') return false;
  const now = new Date();
  const meetingDate = new Date(meeting.meeting_date + 'T00:00:00');
  const [endH, endM] = meeting.end_time.split(':').map(Number);
  const endDateTime = new Date(meetingDate);
  endDateTime.setHours(endH, endM, 0, 0);
  return isAfter(now, endDateTime);
};

const isTimeInRange = (time: string) => {
  return time >= MIN_TIME && time <= MAX_TIME;
};

const isTimePassed = (time: string, selectedDate: Date | undefined) => {
  if (!selectedDate || !isToday(selectedDate)) return false;
  const now = new Date();
  const [h, m] = time.split(':').map(Number);
  const slotDate = new Date();
  slotDate.setHours(h, m, 0, 0);
  return isBefore(slotDate, now);
};

const ReuniaoUsuario = ({ formOnly = false }: { formOnly?: boolean }) => {
  const { user, isAdmin } = useAuth();
  const { available, refresh: refreshAvailability } = useEquipmentAvailability();
  const timeSlots = isAdmin ? ADMIN_TIME_SLOTS : USER_TIME_SLOTS;
  const [justification, setJustification] = useState('');
  const [editJustification, setEditJustification] = useState('');
  const [editTheme, setEditTheme] = useState('');
  const [editRamal, setEditRamal] = useState('');
  const [editAdded, setEditAdded] = useState<string[]>([]);
  const [editQuantities, setEditQuantities] = useState<EquipmentQuantities>({});
  const { toast } = useToast();
  const [date, setDate] = useState<Date>();
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [location, setLocation] = useState('');
  const [theme, setTheme] = useState('');
  const [selectedEquipment, setSelectedEquipment] = useState<string[]>([]);
  const [equipmentQuantities, setEquipmentQuantities] = useState<EquipmentQuantities>({});
  const [otherDescription, setOtherDescription] = useState('');
  const [ramal, setRamal] = useState('');
  const [linkPlatform, setLinkPlatform] = useState('');
  const [linkCreator, setLinkCreator] = useState('');
  const [existingMeetings, setExistingMeetings] = useState<ExistingMeeting[]>([]);
  const [myMeetings, setMyMeetings] = useState<UserMeeting[]>([]);
  const [myHistory, setMyHistory] = useState<UserMeeting[]>([]);
  const [myAwaiting, setMyAwaiting] = useState<UserMeeting[]>([]);
  const [allActiveMeetings, setAllActiveMeetings] = useState<UserMeeting[]>([]);
  const [loading, setLoading] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [customStartTime, setCustomStartTime] = useState('');
  const [customEndTime, setCustomEndTime] = useState('');

  // Pagination
  const [myMeetingsPage, setMyMeetingsPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [historySearch, setHistorySearch] = useState('');
  const HISTORY_PER_PAGE = 6;

  // Edit state
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<UserMeeting | null>(null);
  const [editDate, setEditDate] = useState<Date>();
  const [editStartTime, setEditStartTime] = useState('');
  const [editEndTime, setEditEndTime] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editOtherDescription, setEditOtherDescription] = useState('');
  const [detailMeeting, setDetailMeeting] = useState<UserMeeting | null>(null);
  const [cancelTarget, setCancelTarget] = useState<UserMeeting | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [editCalendarOpen, setEditCalendarOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    fetchExistingMeetings();
    fetchMyMeetings();
    fetchAllActiveMeetings();

    const channel = supabase
      .channel('meetings-user-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meetings' }, () => {
        fetchMyMeetings();
        fetchAllActiveMeetings();
        fetchExistingMeetings();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meeting_equipment' }, () => { fetchMyMeetings(); fetchAllActiveMeetings(); })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user?.id]);

  const fetchAllActiveMeetings = async () => {
    const { data: meetings } = await supabase
      .from('meetings')
      .select('*')
      .eq('status', 'em_uso')
      .order('meeting_date', { ascending: true });

    if (meetings) {
      // Filter out "Outro Local" from active meetings display
      const fixedMeetings = meetings.filter(m => FIXED_LOCATIONS.includes(m.location));
      const [namesRes, eqRes] = await Promise.all([
        supabase.rpc('get_meeting_user_names'),
        supabase.from('meeting_equipment').select('meeting_id, equipment, quantity'),
      ]);
      const profileMap = new Map((namesRes.data || []).map((p: any) => [p.user_id, p.name]));
      const eqMap = new Map<string, string[]>();
      const quantityMap = new Map<string, EquipmentQuantities>();
      (eqRes.data || []).forEach(e => {
        const arr = eqMap.get(e.meeting_id) || [];
        arr.push(e.equipment);
        eqMap.set(e.meeting_id, arr);
        quantityMap.set(e.meeting_id, { ...quantityMap.get(e.meeting_id), [e.equipment]: e.quantity });
      });

      const enriched: UserMeeting[] = fixedMeetings.map(m => ({
        ...m,
        equipment: eqMap.get(m.id) || [],
        equipmentQuantities: quantityMap.get(m.id) || {},
        user_name: profileMap.get(m.user_id) || 'Desconhecido',
        theme: (m as any).theme || null,
      }));
      setAllActiveMeetings(enriched);
    }
  };

  const fetchExistingMeetings = async () => {
    const { data } = await supabase
      .from('meetings')
      .select('id, meeting_date, start_time, end_time, location')
      .eq('status', 'em_uso');
    if (data) setExistingMeetings(data);
  };

  const fetchMyMeetings = async () => {
    if (!user) return;
    const { data: meetings } = await supabase
      .from('meetings')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (meetings) {
      const { data: eqData } = await supabase.from('meeting_equipment').select('meeting_id, equipment, quantity');
      const eqMap = new Map<string, string[]>();
      const quantityMap = new Map<string, EquipmentQuantities>();
      (eqData || []).forEach(e => {
        const arr = eqMap.get(e.meeting_id) || [];
        arr.push(e.equipment);
        eqMap.set(e.meeting_id, arr);
        quantityMap.set(e.meeting_id, { ...quantityMap.get(e.meeting_id), [e.equipment]: e.quantity });
      });

      const enriched: UserMeeting[] = meetings.map(m => ({
        ...m,
        equipment: eqMap.get(m.id) || [],
        equipmentQuantities: quantityMap.get(m.id) || {},
        theme: (m as any).theme || null,
      }));
      
      setMyMeetings(enriched.filter(m => m.status === 'em_uso'));
      setMyAwaiting(enriched.filter(m => m.status === 'finalizado'));
      setMyHistory(enriched.filter(m => m.status === 'devolvido' || m.status === 'cancelada'));
      setDetailMeeting(previous => previous ? enriched.find(m => m.id === previous.id) || null : null);
    }
  };

  const isTimeSlotTaken = (time: string, forLocation: string, excludeMeetingId?: string) => {
    if (!date && !editDate) return false;
    if (!FIXED_LOCATIONS.includes(forLocation)) return false;
    const currentDate = editDialogOpen ? editDate : date;
    if (!currentDate) return false;
    const dateStr = format(currentDate, 'yyyy-MM-dd');
    return existingMeetings.some(
      m => m.meeting_date === dateStr && m.location === forLocation &&
        time >= m.start_time && time < m.end_time &&
        (!excludeMeetingId || m.id !== excludeMeetingId)
    );
  };

  const isLocationAvailable = (loc: string, sTime?: string, eTime?: string, selectedDate?: Date, excludeMeetingId?: string) => {
    if (!FIXED_LOCATIONS.includes(loc)) return true;
    const d = selectedDate || date;
    const st = sTime || startTime || customStartTime;
    const et = eTime || endTime || customEndTime;
    if (!d || !st || !et) return true;
    const dateStr = format(d, 'yyyy-MM-dd');
    return !existingMeetings.some(
      m => m.meeting_date === dateStr && m.location === loc &&
        ((st >= m.start_time && st < m.end_time) ||
         (et > m.start_time && et <= m.end_time) ||
         (st <= m.start_time && et >= m.end_time)) &&
        (!excludeMeetingId || m.id !== excludeMeetingId)
    );
  };

  const handleEquipmentToggle = (equipmentId: string) => {
    const next = toggleEquipment(selectedEquipment, equipmentId);
    setSelectedEquipment(next);
    setEquipmentQuantities(previous => syncEquipmentQuantities(next, previous));
    if (equipmentId === 'sem_equipamentos') {
      setLinkPlatform(''); setLinkCreator('');
    }
    if (equipmentId === 'link_reuniao' && selectedEquipment.includes('link_reuniao')) {
      setLinkPlatform('');
      setLinkCreator('');
    }
  };

  const getEffectiveTime = (selected: string, custom: string) => {
    if (custom && /^\d{2}:\d{2}$/.test(custom)) return custom;
    return selected;
  };

  const handleCustomStartTimeChange = (value: string) => {
    setCustomStartTime(value);
    setStartTime('');
    if (value && /^\d{2}:\d{2}$/.test(value) && !isTimeInRange(value)) {
      toast({ title: 'Horário fora do intervalo permitido (07:30 - 17:00)', variant: 'destructive' });
    }
  };

  const handleCustomEndTimeChange = (value: string) => {
    setCustomEndTime(value);
    setEndTime('');
    if (value && /^\d{2}:\d{2}$/.test(value) && !isTimeInRange(value)) {
      toast({ title: 'Horário fora do intervalo permitido (07:30 - 17:00)', variant: 'destructive' });
    }
  };

  const handleSubmit = async () => {
    const effectiveStart = getEffectiveTime(startTime, customStartTime);
    const effectiveEnd = getEffectiveTime(endTime, customEndTime);

    if (!user || !date || !effectiveStart || !effectiveEnd || !location) {
      toast({ title: 'Preencha todos os campos obrigatórios', variant: 'destructive' });
      return;
    }

    if (!theme.trim()) {
      toast({ title: 'Informe o Tema da Reunião', variant: 'destructive' });
      return;
    }

    if (!ramal.trim()) {
      toast({ title: 'Informe o Ramal', variant: 'destructive' });
      return;
    }

    if (!canScheduleHours(effectiveStart, effectiveEnd, isAdmin, justification)) {
      toast({ title: isAdmin ? 'Informe horários válidos e a justificativa para agendamento fora do horário padrão' : 'Horário deve estar entre 07:30 e 17:00', variant: 'destructive' });
      return;
    }

    if (effectiveStart >= effectiveEnd) {
      toast({ title: 'Horário de término deve ser após o início', variant: 'destructive' });
      return;
    }

    // Horários passados são bloqueados para todos
    if (isPastTime(effectiveStart, date)) {
      toast({ title: 'Não é possível selecionar um horário que já passou.', variant: 'destructive' });
      return;
    }

    // Antecedência mínima de 10 minutos: usuários comuns são bloqueados;
    // administradores podem agendar com justificativa (agendamento excepcional)
    if (violatesMinAdvance(effectiveStart, date)) {
      if (!isAdmin) {
        toast({ title: MIN_ADVANCE_MESSAGE, variant: 'destructive' });
        return;
      }
      if (!justification.trim()) {
        toast({ title: 'Informe a justificativa para agendamento excepcional', variant: 'destructive' });
        return;
      }
    }

    // Only validate conflict for fixed locations
    if (FIXED_LOCATIONS.includes(location) && !isLocationAvailable(location, effectiveStart, effectiveEnd, date)) {
      toast({ title: 'Conflito de horário! Já existe uma reunião neste local e horário.', variant: 'destructive' });
      return;
    }

    if (selectedEquipment.length === 0) {
      toast({ title: 'Selecione pelo menos uma opção de equipamento', variant: 'destructive' });
      return;
    }

    if (selectedEquipment.includes('link_reuniao') && !linkPlatform) {
      toast({ title: 'Selecione a plataforma do link de reunião', variant: 'destructive' });
      return;
    }

    const equipmentRequests = buildEquipmentRequests(selectedEquipment, equipmentQuantities);
    if (!hasValidEquipmentQuantities(selectedEquipment, equipmentQuantities, available)) {
      toast({ title: 'Revise as quantidades: o estoque disponível foi atualizado.', variant: 'destructive' });
      void refreshAvailability();
      return;
    }

    if (location === 'Outro Local' && !locationDescription(location, otherDescription)) {
      toast({ title: 'Descreva o local da reunião.', variant: 'destructive' }); return;
    }
    setLoading(true);
    try {
      const availability = await Promise.all(equipmentRequests.filter(item => isPhysicalEquipment(item.equipment)).map(async item => {
        const { data, error } = await supabase.rpc('equipment_type_available', { _option: item.equipment });
        if (error) throw error;
        return { ...item, available: Number(data) || 0 };
      }));
      if (availability.some(item => item.available < item.quantity)) {
        toast({ title: 'A quantidade solicitada não está mais disponível. Revise sua seleção.', variant: 'destructive' });
        void refreshAvailability();
        return;
      }
      const { data: meeting, error } = await supabase.from('meetings').insert({
        user_id: user.id,
        meeting_date: format(date, 'yyyy-MM-dd'),
        start_time: effectiveStart,
        end_time: effectiveEnd,
        location,
        other_description: locationDescription(location, otherDescription),
        ramal: ramal.trim(),
        link_platform: selectedEquipment.includes('link_reuniao') ? linkPlatform : null,
        link_creator: selectedEquipment.includes('link_reuniao') ? linkCreator : null,
        theme: theme.trim(),
        off_hours_justification: isAdmin ? justification.trim() || null : null,
      } as any).select().single();

      if (error) throw error;

      if (equipmentRequests.length > 0) {
        const { error: equipmentError } = await supabase.rpc('add_meeting_equipment_quantities', { _meeting_id: meeting.id, _items: equipmentRequests });
        if (equipmentError) {
          toast({ title: 'Reunião criada, mas os equipamentos não foram vinculados. Abra Editar Reunião para acrescentá-los.', variant: 'destructive' });
          fetchMyMeetings();
          return;
        }
      }

      toast({ title: 'Solicitação enviada com sucesso!' });
      setDate(undefined); setStartTime(''); setEndTime(''); setCustomStartTime(''); setCustomEndTime('');
      setLocation(''); setSelectedEquipment([]); setEquipmentQuantities({}); setOtherDescription(''); setRamal('');
      setLinkPlatform(''); setLinkCreator(''); setTheme(''); setJustification('');
      fetchExistingMeetings(); fetchMyMeetings(); fetchAllActiveMeetings();
    } catch (err: any) {
      toast({ title: 'Erro ao enviar solicitação', description: err.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handleFinalize = async (meetingId: string) => {
    const meeting = myMeetings.find(m => m.id === meetingId);
    const isSemEquipamentos = meeting && (
      meeting.equipment.length === 0 ||
      (meeting.equipment.length === 1 && meeting.equipment[0] === 'sem_equipamentos')
    );
    const { data: outstanding, error: loansError } = await supabase.from('meeting_admin_items').select('id').eq('meeting_id', meetingId).is('returned_at', null);
    if (loansError) { toast({ title: 'Erro ao verificar equipamentos emprestados', variant: 'destructive' }); return; }
    const newStatus = isSemEquipamentos && !outstanding?.length ? 'devolvido' : 'finalizado';

    const { error } = await supabase.from('meetings').update({ status: newStatus }).eq('id', meetingId);
    if (error) {
      toast({ title: 'Erro ao finalizar reunião', variant: 'destructive' });
    } else {
      toast({ title: 'Reunião finalizada com sucesso!' });
      fetchMyMeetings(); fetchAllActiveMeetings(); fetchExistingMeetings();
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
    setCancelTarget(null); setCancelReason(''); setDetailMeeting(null);
    fetchMyMeetings(); fetchAllActiveMeetings(); fetchExistingMeetings();
  };

  const openEditDialog = (meeting: UserMeeting) => {
    setEditingMeeting(meeting);
    setEditDate(new Date(meeting.meeting_date + 'T00:00:00'));
    setEditStartTime(meeting.start_time);
    setEditEndTime(meeting.end_time);
    setEditLocation(meeting.location);
    setEditOtherDescription(meeting.other_description || "");
    setEditJustification((meeting as any).off_hours_justification || '');
    setEditTheme(meeting.theme || ''); setEditRamal(meeting.ramal || ''); setEditAdded([]); setEditQuantities({});
    setEditDialogOpen(true);
  };

  const handleEditSave = async () => {
    if (!editingMeeting || !editDate || !editStartTime || !editEndTime || !editLocation) {
      toast({ title: 'Preencha todos os campos', variant: 'destructive' });
      return;
    }
    if (!canScheduleHours(editStartTime, editEndTime, isAdmin, editJustification)) {
      toast({ title: 'Horário deve estar entre 07:30 e 17:00', variant: 'destructive' });
      return;
    }
    if (editStartTime >= editEndTime) {
      toast({ title: 'Horário de término deve ser após o início', variant: 'destructive' });
      return;
    }

    if (isPastTime(editStartTime, editDate)) {
      toast({ title: 'Não é possível selecionar um horário que já passou.', variant: 'destructive' });
      return;
    }

    if (violatesMinAdvance(editStartTime, editDate)) {
      if (!isAdmin) {
        toast({ title: MIN_ADVANCE_MESSAGE, variant: 'destructive' });
        return;
      }
      if (!editJustification.trim()) {
        toast({ title: 'Informe a justificativa para agendamento excepcional', variant: 'destructive' });
        return;
      }
    }

    if (isAdmin && needsExceptionalJustification(editStartTime, editEndTime, editDate) && !editJustification.trim()) {
      toast({ title: 'Informe a justificativa para agendamento excepcional', variant: 'destructive' });
      return;
    }

    if (editLocation === 'Outro Local' && !locationDescription(editLocation, editOtherDescription)) {
      toast({ title: 'Descreva o local da reunião.', variant: 'destructive' }); return;
    }
    if (FIXED_LOCATIONS.includes(editLocation)) {
      const dateStr = format(editDate, 'yyyy-MM-dd');
      const { data: otherMeetings } = await supabase
        .from('meetings')
        .select('meeting_date, start_time, end_time, location')
        .eq('status', 'em_uso')
        .neq('id', editingMeeting.id);

      const realConflict = (otherMeetings || []).some(
        m => m.meeting_date === dateStr && m.location === editLocation &&
          ((editStartTime >= m.start_time && editStartTime < m.end_time) ||
           (editEndTime > m.start_time && editEndTime <= m.end_time) ||
           (editStartTime <= m.start_time && editEndTime >= m.end_time))
      );
      if (realConflict) {
        toast({ title: 'Horário/local indisponível', variant: 'destructive' });
        return;
      }
    }

    const newItems = mergeEditEquipment(editingMeeting.equipment, editAdded);
    const newEquipmentRequests = buildEquipmentRequests(newItems, editQuantities);
    if (newItems.length && !hasValidEquipmentQuantities(newItems, editQuantities, available)) {
      toast({ title: 'Revise as quantidades dos novos equipamentos.', variant: 'destructive' });
      void refreshAvailability();
      return;
    }
    const { error } = await supabase
      .from('meetings')
      .update({ meeting_date: format(editDate, 'yyyy-MM-dd'), start_time: editStartTime, end_time: editEndTime, location: editLocation, theme: editTheme.trim() || null, ramal: editRamal.trim() || null, other_description: locationDescription(editLocation, editOtherDescription), off_hours_justification: isAdmin ? editJustification.trim() || null : null } as any)
      .eq('id', editingMeeting.id);
    if (!error && newEquipmentRequests.length) {
      const { error: eqError } = await supabase.rpc('add_meeting_equipment_quantities', { _meeting_id: editingMeeting.id, _items: newEquipmentRequests });
      if (eqError) { toast({ title: 'Dados salvos, mas o equipamento não pôde ser acrescentado', description: eqError.message, variant: 'destructive' }); fetchExistingMeetings(); fetchMyMeetings(); fetchAllActiveMeetings(); return; }
    }

    if (error) {
      toast({ title: 'Erro ao editar reunião', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Reunião editada com sucesso!' });
      setEditDialogOpen(false); setEditingMeeting(null);
      fetchExistingMeetings(); fetchMyMeetings(); fetchAllActiveMeetings();
    }
  };

  const effectiveStartForDisplay = getEffectiveTime(startTime, customStartTime);
  const effectiveEndForDisplay = getEffectiveTime(endTime, customEndTime);

  const matchesMeetingSearch = (meeting: UserMeeting) => {
    const term = normalizeRecordSearch(historySearch);
    return !term || (meeting.theme || '').toLowerCase().includes(term) || matchesRecordCode(meeting.code, historySearch);
  };
  const visibleMyMeetings = myMeetings.filter(matchesMeetingSearch);
  const visibleMyAwaiting = myAwaiting.filter(matchesMeetingSearch);
  const filteredHistory = myHistory.filter(matchesMeetingSearch);

  // Pagination for my meetings
  const myMeetingsTotalPages = Math.max(1, Math.ceil(visibleMyMeetings.length / USER_ITEMS_PER_PAGE));
  const myMeetingsPaginated = visibleMyMeetings.slice((myMeetingsPage - 1) * USER_ITEMS_PER_PAGE, myMeetingsPage * USER_ITEMS_PER_PAGE);

  return (
    <div className="space-y-6">
      <Card className="border-border bg-card">
        <CardHeader>
          <CardTitle className="text-foreground flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-primary" />
            Nova Solicitação de Reunião
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-start gap-3 p-3 rounded-lg border border-warning/40 bg-warning/10">
            <AlertTriangle className="w-4 h-4 text-warning mt-0.5 shrink-0" />
            <p className="text-xs text-muted-foreground leading-relaxed">
              <span className="font-semibold text-foreground">Atenção ao agendar sua reunião:</span> as solicitações devem ser feitas com pelo menos <span className="font-semibold text-foreground">10 minutos de antecedência</span> em relação ao horário de início. Esse intervalo é necessário para que a equipe de TI organize os recursos e prepare os equipamentos solicitados a tempo.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>Data da Reunião</Label>
              <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn('w-full justify-start text-left font-normal', !date && 'text-muted-foreground')}>
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {date ? format(date, 'dd/MM/yyyy') : 'Selecione a data'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={date} onSelect={(d) => { setDate(d); setCalendarOpen(false); }} disabled={(d) => d < new Date(new Date().setHours(0,0,0,0))} locale={ptBR} className="p-3 pointer-events-auto" />
                </PopoverContent>
              </Popover>
            </div>

            <div className="space-y-2">
              <Label>Horário Início</Label>
              <Select value={startTime} onValueChange={(v) => { setStartTime(v); setCustomStartTime(''); }}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Início" /></SelectTrigger>
                <SelectContent>
                  {timeSlots.map(t => {
                    const taken = location && FIXED_LOCATIONS.includes(location) ? isTimeSlotTaken(t, location) : false;
                    const blocked = isAdmin ? isPastTime(t, date) : violatesMinAdvance(t, date);
                    return (
                      <SelectItem key={t} value={t} disabled={taken || blocked}>
                        <span className="flex items-center gap-2">
                          {t}
                          {taken && <span className="text-destructive text-xs">Indisponível</span>}
                          {blocked && !taken && <span className="text-muted-foreground text-xs">Indisponível</span>}
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Horário Término</Label>
              <Select value={endTime} onValueChange={(v) => { setEndTime(v); setCustomEndTime(''); }}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Término" /></SelectTrigger>
                <SelectContent>
                  {timeSlots.map(t => {
                    const effectiveStart = getEffectiveTime(startTime, customStartTime);
                    const taken = location && FIXED_LOCATIONS.includes(location) ? isTimeSlotTaken(t, location) : false;
                    return (
                      <SelectItem key={t} value={t} disabled={taken || (!!effectiveStart && t <= effectiveStart)}>
                        <span className="flex items-center gap-2">
                          {t}
                          {taken && <span className="text-destructive text-xs">Indisponível</span>}
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Local da Reunião</Label>
              <Select value={location} onValueChange={value => { setLocation(value); if (value !== 'Outro Local') setOtherDescription(''); }}>
                <SelectTrigger><SelectValue placeholder="Local" /></SelectTrigger>
                <SelectContent>
                  {LOCATIONS.map(loc => {
                    const isFixed = FIXED_LOCATIONS.includes(loc);
                    const available = isFixed ? isLocationAvailable(loc, effectiveStartForDisplay, effectiveEndForDisplay, date) : true;
                    return (
                      <SelectItem key={loc} value={loc} disabled={isFixed && !available}>
                        <span className="flex items-center gap-2">
                          {loc}
                          {isFixed && !available && <span className="text-destructive text-xs font-semibold">Indisponível</span>}
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          </div>

          {location === 'Outro Local' && <div className="space-y-2"><Label htmlFor="other-location">Descreva o local da reunião <span className="text-destructive">*</span></Label><Textarea id="other-location" required value={otherDescription} onChange={e => setOtherDescription(e.target.value)} placeholder="Informe o endereço ou descreva onde a reunião será realizada..." /></div>}
          {isAdmin && needsExceptionalJustification(getEffectiveTime(startTime, customStartTime), getEffectiveTime(endTime, customEndTime), date) && <div className="space-y-2"><Label htmlFor="create-justification">Justificativa para agendamento excepcional <span className="text-destructive">*</span></Label><Textarea id="create-justification" required value={justification} onChange={e => setJustification(e.target.value)} placeholder="Ex: Solicitação extraordinária da Diretoria, com necessidade de realização imediata." /></div>}
          {/* Theme */}
          <div className="space-y-2">
            <Label>Tema da Reunião <span className="text-destructive">*</span></Label>
            <Input value={theme} onChange={(e) => setTheme(e.target.value)} placeholder="Informe o tema da reunião..." className="max-w-md" />
          </div>

          {/* Ramal */}
          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-primary" />
              Ramal <span className="text-destructive">*</span>
            </Label>
            <Input value={ramal} onChange={(e) => setRamal(e.target.value)} placeholder="Informe o ramal..." className="max-w-xs" />
          </div>

          {/* Equipment */}
          <div className="space-y-3">
            <Label className="flex items-center gap-2">
              <Monitor className="w-4 h-4 text-primary" />
              Escolher Equipamento
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {EQUIPMENT_OPTIONS.map(eq => {
                const selected = selectedEquipment.includes(eq.id);
                const stock = available[eq.id] ?? 0;
                return (
                  <div key={eq.id} className="rounded-md border border-border p-3">
                    <div className="flex items-center gap-2">
                      <Checkbox id={eq.id} checked={selected} disabled={isPhysicalEquipment(eq.id) && stock < 1 && !selected} onCheckedChange={() => handleEquipmentToggle(eq.id)} />
                      <Label htmlFor={eq.id} className="flex-1 text-sm font-medium text-foreground cursor-pointer">{eq.label}</Label>
                      {isPhysicalEquipment(eq.id) && stock < 1 && <span className="text-xs text-destructive">Indisponível</span>}
                    </div>
                    {selected && isPhysicalEquipment(eq.id) && (
                      <EquipmentQuantitySelect equipmentId={eq.id} label={eq.label} value={equipmentQuantities[eq.id] ?? 1} maximum={stock}
                        onChange={quantity => setEquipmentQuantities(previous => ({ ...previous, [eq.id]: quantity }))} />
                    )}
                  </div>
                );
              })}
            </div>

            {selectedEquipment.includes('link_reuniao') && (
              <div className="ml-6 space-y-3 p-3 rounded-lg border border-border bg-secondary/20">
                <Label className="text-sm">Plataforma do Link:</Label>
                <div className="flex gap-4">
                  {LINK_PLATFORMS.map(p => (
                    <div key={p.id} className="flex items-center space-x-2">
                      <Checkbox id={`link-${p.id}`} checked={linkPlatform === p.id} onCheckedChange={() => setLinkPlatform(linkPlatform === p.id ? '' : p.id)} />
                      <label htmlFor={`link-${p.id}`} className="text-sm font-medium text-foreground cursor-pointer">{p.label}</label>
                    </div>
                  ))}
                </div>
                <div className="space-y-1">
                  <Label className="text-sm">Quem vai criar o link?</Label>
                  <Textarea placeholder="Informe quem será responsável por criar o link..." value={linkCreator} onChange={(e) => setLinkCreator(e.target.value)} />
                </div>
              </div>
            )}
          </div>

          <Button onClick={handleSubmit} disabled={loading} className="w-full md:w-auto">
            <Send className="w-4 h-4 mr-2" />
            {loading ? 'Enviando...' : 'Enviar Solicitação'}
          </Button>
        </CardContent>
      </Card>

      {/* My meetings list */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-foreground">Minhas Solicitações</h2>
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={historySearch}
            onChange={(e) => { setHistorySearch(e.target.value); setHistoryPage(1); setMyMeetingsPage(1); }}
            placeholder="Buscar por tema ou código RE..."
            className="pl-9"
          />
        </div>
        {visibleMyMeetings.length === 0 ? (
          <p className="text-muted-foreground text-sm">{historySearch ? 'Nenhuma reunião encontrada para esta busca.' : 'Nenhuma solicitação encontrada.'}</p>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myMeetingsPaginated.map(m => {
                const overdue = isMeetingOverdue(m);
                return (
                  <Card key={m.id} onClick={() => setDetailMeeting(m)} className={cn('border-border transition-all cursor-pointer', overdue ? 'bg-warning/10 border-warning/50' : 'bg-card glow-card')}>
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-foreground flex items-center gap-2">
                          {overdue && <AlertTriangle className="w-4 h-4 text-warning animate-pulse" />}
                          {format(new Date(m.meeting_date + 'T00:00:00'), 'dd/MM/yyyy')}
                        </span>
                        <Badge variant="default">Reservado</Badge>
                      </div>
                      <RecordCode code={m.code} />
                      {m.other_description && <p className="text-sm text-muted-foreground break-words">Local: {m.other_description}</p>}
                      {m.theme && <p className="text-xs text-primary font-medium">Tema: {m.theme}</p>}
                      <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1"><Clock className="w-3 h-3 text-muted-foreground" /> {m.start_time} - {m.end_time}</span>
                        <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {m.location}</span>
                      </div>
                      {m.ramal && <p className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3" /> Ramal: {m.ramal}</p>}
                      {m.status === 'cancelada' && m.cancelled_at && <p className="text-xs text-muted-foreground">Cancelada em {new Date(m.cancelled_at).toLocaleString('pt-BR')} por {m.cancelled_by_name}</p>}
                      <div className="flex flex-wrap gap-1">
                        {m.equipment.map(eq => <Badge key={eq} variant="outline" className="text-xs">{equipmentRequestLabel(eq, m.equipmentQuantities[eq] ?? 1)}</Badge>)}
                      </div>
                      {m.link_platform && (
                        <p className="text-xs text-muted-foreground">
                          Plataforma: {m.link_platform.toUpperCase()}{m.link_creator && ` — Responsável: ${m.link_creator}`}
                        </p>
                      )}
                      {m.status === 'em_uso' && m.user_id === user?.id && (
                        <div className="flex flex-wrap gap-2 pt-2 border-t border-border" onClick={e => e.stopPropagation()}>
                          <Button size="sm" variant="outline" onClick={() => openEditDialog(m)}><Edit className="w-3 h-3 mr-1" /> Editar</Button>
                          <Button size="sm" variant="warning" onClick={() => handleFinalize(m.id)}><CheckCircle className="w-3 h-3 mr-1" /> Finalizar Reunião</Button>
                          <Button size="sm" variant="destructive" onClick={() => setCancelTarget(m)}>Cancelar Reunião</Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
            {myMeetingsTotalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <Button variant="outline" size="sm" disabled={myMeetingsPage <= 1} onClick={() => setMyMeetingsPage(p => p - 1)}><ChevronLeft className="w-4 h-4" /></Button>
                {Array.from({ length: myMeetingsTotalPages }, (_, i) => i + 1).map(p => (
                  <Button key={p} variant={p === myMeetingsPage ? 'default' : 'outline'} size="sm" className="w-8 h-8 p-0" onClick={() => setMyMeetingsPage(p)}>{p}</Button>
                ))}
                <Button variant="outline" size="sm" disabled={myMeetingsPage >= myMeetingsTotalPages} onClick={() => setMyMeetingsPage(p => p + 1)}><ChevronRight className="w-4 h-4" /></Button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Awaiting return meetings */}
      {visibleMyAwaiting.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-warning" />
            Reuniões Finalizadas em Aguardo
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleMyAwaiting.map(m => (
              <Card key={m.id} onClick={() => setDetailMeeting(m)} className="border-border bg-warning/5 border-warning/30 cursor-pointer">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-foreground">{format(new Date(m.meeting_date + 'T00:00:00'), 'dd/MM/yyyy')}</span>
                    <Badge variant="secondary" className="bg-warning/20 text-warning">Aguardando Devolução</Badge>
                  </div>
                  <RecordCode code={m.code} />
                  {m.theme && <p className="text-xs text-primary font-medium">Tema: {m.theme}</p>}
                  <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1"><Clock className="w-3 h-3 text-muted-foreground" /> {m.start_time} - {m.end_time}</span>
                    <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {m.location}</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {m.equipment.map(eq => <Badge key={eq} variant="outline" className="text-xs">{equipmentRequestLabel(eq, m.equipmentQuantities[eq] ?? 1)}</Badge>)}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Finalized meetings history */}
      {myHistory.length > 0 && (() => {
        const historyTotalPages = Math.max(1, Math.ceil(filteredHistory.length / HISTORY_PER_PAGE));
        const safeHistoryPage = Math.min(historyPage, historyTotalPages);
        const paginatedHistory = filteredHistory.slice((safeHistoryPage - 1) * HISTORY_PER_PAGE, safeHistoryPage * HISTORY_PER_PAGE);
        return (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
              <History className="w-5 h-5 text-muted-foreground" />
              Reuniões Finalizadas ({myHistory.length})
            </h2>
            {filteredHistory.length === 0 ? (
              <p className="text-muted-foreground text-sm">Nenhuma reunião encontrada para esta busca</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {paginatedHistory.map(m => (
                  <Card key={m.id} onClick={() => setDetailMeeting(m)} className="cursor-pointer border-border bg-muted/20 opacity-70">
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-foreground">{format(new Date(m.meeting_date + 'T00:00:00'), 'dd/MM/yyyy')}</span>
                        <Badge variant={m.status === 'cancelada' ? 'destructive' : 'secondary'}>{m.status === 'cancelada' ? 'Cancelada' : 'Devolvido'}</Badge>
                      </div>
                      <RecordCode code={m.code} />
                      {m.other_description && <p className="text-sm text-muted-foreground break-words">Local: {m.other_description}</p>}
                      {m.theme && <p className="text-xs text-primary font-medium">Tema: {m.theme}</p>}
                      <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1"><Clock className="w-3 h-3 text-muted-foreground" /> {m.start_time} - {m.end_time}</span>
                        <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {m.location}</span>
                      </div>
                      {m.status === 'cancelada' && m.cancelled_at && <p className="text-xs text-muted-foreground">Cancelada em {new Date(m.cancelled_at).toLocaleString('pt-BR')} por {m.cancelled_by_name}</p>}
                      <div className="flex flex-wrap gap-1">
                        {m.equipment.map(eq => <Badge key={eq} variant="outline" className="text-xs">{equipmentRequestLabel(eq, m.equipmentQuantities[eq] ?? 1)}</Badge>)}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
            {historyTotalPages > 1 && filteredHistory.length > 0 && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <Button variant="outline" size="sm" disabled={safeHistoryPage <= 1} onClick={() => setHistoryPage(safeHistoryPage - 1)}><ChevronLeft className="w-4 h-4" /></Button>
                <span className="text-sm text-muted-foreground">Página {safeHistoryPage} de {historyTotalPages}</span>
                <Button variant="outline" size="sm" disabled={safeHistoryPage >= historyTotalPages} onClick={() => setHistoryPage(safeHistoryPage + 1)}><ChevronRight className="w-4 h-4" /></Button>
              </div>
            )}
          </div>
        );
      })()}

      {/* All active meetings (only fixed locations) */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
          <CalendarIcon className="w-5 h-5 text-primary" />
          Reuniões em Aberto ({allActiveMeetings.length})
        </h2>
        {allActiveMeetings.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhuma reunião em aberto no momento.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {allActiveMeetings.map(m => {
              const overdue = isMeetingOverdue(m);
              return (
                <Card key={m.id} className={cn('border-border transition-all', overdue ? 'bg-warning/10 border-warning/50' : 'bg-card glow-card')}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-foreground flex items-center gap-2">
                        {overdue && <AlertTriangle className="w-4 h-4 text-warning animate-pulse" />}
                        {format(new Date(m.meeting_date + 'T00:00:00'), 'dd/MM/yyyy')}
                      </span>
                      <Badge variant="default">Reservado</Badge>
                    </div>
                    <RecordCode code={m.code} />
                    {m.theme && <p className="text-xs text-primary font-medium">Tema: {m.theme}</p>}
                    <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1"><Clock className="w-3 h-3 text-muted-foreground" /> {m.start_time} - {m.end_time}</span>
                      <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {m.location}</span>
                    </div>
                    {m.user_name && <p className="text-xs text-muted-foreground flex items-center gap-1"><User className="w-3 h-3" /> Solicitante: <span className="text-foreground font-medium">{m.user_name}</span></p>}
                    {m.ramal && <p className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3" /> Ramal: <span className="text-foreground font-medium">{m.ramal}</span></p>}
                    <div className="flex flex-wrap gap-1">
                      {m.equipment.map(eq => <Badge key={eq} variant="outline" className="text-xs">{equipmentRequestLabel(eq, m.equipmentQuantities[eq] ?? 1)}</Badge>)}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={!!detailMeeting} onOpenChange={open => { if (!open) setDetailMeeting(null); }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="flex flex-wrap items-center gap-2">Detalhes da Reunião <RecordCode code={detailMeeting?.code} /></DialogTitle></DialogHeader>
          {detailMeeting && <div className="space-y-4 text-sm">
            <Badge>{detailMeeting.status === 'em_uso' ? 'Reservado' : detailMeeting.status === 'cancelada' ? 'Cancelada' : detailMeeting.status === 'finalizado' ? 'Aguardando Devolução' : 'Devolvido'}</Badge>
            <p>Tema: {detailMeeting.theme}</p>
            <p>Data: {format(new Date(detailMeeting.meeting_date + 'T00:00:00'), 'dd/MM/yyyy')}</p>
            <p>Horário: {detailMeeting.start_time} - {detailMeeting.end_time}</p>
            <p>Local: {detailMeeting.location}</p>
            {detailMeeting.other_description && <p className="whitespace-pre-wrap break-words">Descreva o local da reunião: {detailMeeting.other_description}</p>}
            <p>Ramal: {detailMeeting.ramal}</p>
            <p>Equipamentos: {detailMeeting.equipment.map(eq => equipmentRequestLabel(eq, detailMeeting.equipmentQuantities[eq] ?? 1)).join(', ') || 'Sem Equipamentos'}</p>
            {detailMeeting.cancelled_at && <p>Cancelada em {new Date(detailMeeting.cancelled_at).toLocaleString('pt-BR')} por {detailMeeting.cancelled_by_name}</p>}
            {(detailMeeting as any).cancel_reason && <p className="whitespace-pre-wrap break-words">Motivo do cancelamento: {(detailMeeting as any).cancel_reason}</p>}
            {detailMeeting.user_id === user?.id && <MeetingLoans meetingId={detailMeeting.id} mode="user" />}
            {detailMeeting.status === 'em_uso' && <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              <Button variant="outline" onClick={() => { openEditDialog(detailMeeting); setDetailMeeting(null); }}>Editar Reunião</Button>
              <Button variant="warning" onClick={() => { handleFinalize(detailMeeting.id); setDetailMeeting(null); }}>Finalizar Reunião</Button>
              <Button variant="destructive" onClick={() => setCancelTarget(detailMeeting)}>Cancelar Reunião</Button>
            </div>}
          </div>}
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!cancelTarget} onOpenChange={open => { if (!open && !cancelling) setCancelTarget(null); }}>
        <AlertDialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-lg">
          <AlertDialogHeader><AlertDialogTitle>Cancelar Reunião</AlertDialogTitle><AlertDialogDescription>Deseja realmente cancelar esta reunião? Essa ação não poderá ser desfeita. Equipamentos já emprestados permanecem pendentes até a devolução ser registrada pelo administrador.</AlertDialogDescription></AlertDialogHeader>
          <div className="space-y-1"><Label htmlFor="cancel-reason">Motivo do cancelamento <span className="text-destructive">*</span></Label><Textarea id="cancel-reason" value={cancelReason} onChange={e => setCancelReason(e.target.value)} placeholder="Informe o motivo" /></div>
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
              <div className="space-y-2">
                <Label>Início</Label>
                <Select value={editStartTime} onValueChange={setEditStartTime}>
                  <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>
                    {timeSlots.map(t => {
                      const blocked = isAdmin ? isPastTime(t, editDate) : violatesMinAdvance(t, editDate);
                      const taken = isTimeSlotTaken(t, editLocation, editingMeeting?.id);
                      const disabled = blocked || taken;
                      return (
                        <SelectItem key={t} value={t} disabled={disabled}>
                          <span className="flex items-center gap-2">{t}{blocked && <span className="text-destructive text-xs">indisponível</span>}{!blocked && taken && <span className="text-destructive text-xs">ocupado</span>}</span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Término</Label>
                <Select value={editEndTime} onValueChange={setEditEndTime}>
                  <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>
                    {timeSlots.map(t => {
                      const passed = isTimePassed(t, editDate);
                      const beforeStart = editStartTime ? t <= editStartTime : false;
                      const disabled = passed || beforeStart;
                      return (
                        <SelectItem key={t} value={t} disabled={disabled}>
                          <span className="flex items-center gap-2">{t}{passed && <span className="text-destructive text-xs">passado</span>}</span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Local</Label>
              <Select value={editLocation} onValueChange={value => { setEditLocation(value); if (value !== 'Outro Local') setEditOtherDescription(''); }}>
                <SelectTrigger><SelectValue placeholder="Local" /></SelectTrigger>
                <SelectContent>
                  {LOCATIONS.map(loc => {
                    const isFixed = FIXED_LOCATIONS.includes(loc);
                    const available = isFixed && editDate && editStartTime && editEndTime
                      ? isLocationAvailable(loc, editStartTime, editEndTime, editDate, editingMeeting?.id)
                      : true;
                    return (
                      <SelectItem key={loc} value={loc} disabled={isFixed && !available}>
                        <span className="flex items-center gap-2">{loc}{isFixed && !available && <span className="text-destructive text-xs font-semibold">Indisponível</span>}</span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            {editLocation === 'Outro Local' && <div className="space-y-2"><Label htmlFor="edit-other-location">Descreva o local da reunião <span className="text-destructive">*</span></Label><Textarea id="edit-other-location" required value={editOtherDescription} onChange={e => setEditOtherDescription(e.target.value)} placeholder="Informe o endereço ou descreva onde a reunião será realizada..." /></div>}
            {isAdmin && needsExceptionalJustification(editStartTime, editEndTime, editDate) && (
              <div className="space-y-2">
                <Label htmlFor="edit-justification">Justificativa para agendamento excepcional <span className="text-destructive">*</span></Label>
                <Textarea id="edit-justification" required value={editJustification} onChange={e => setEditJustification(e.target.value)} placeholder="Ex: Solicitação extraordinária da Diretoria, com necessidade de realização imediata." />
              </div>
            )}
            {editingMeeting && <MeetingEditExtras linked={editingMeeting.equipment} theme={editTheme} onTheme={setEditTheme} ramal={editRamal} onRamal={setEditRamal} added={editAdded} onAdded={setEditAdded} quantities={editQuantities} onQuantities={setEditQuantities} />}
            <Button onClick={handleEditSave} className="w-full">Salvar Alterações</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ReuniaoUsuario;
