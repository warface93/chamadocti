import { useState } from 'react';
import { Bell, Moon, Sun, Menu, PackageOpen, CalendarDays, Volume2, VolumeX, Play, BellRing } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAdminRequestNotifications } from '@/hooks/useAdminRequestNotifications';
import { useNotificationIndicators } from '@/hooks/useNotificationIndicators';
import { notificationDescription } from '@/lib/adminNotifications';
import { useNavigate } from 'react-router-dom';
import { usePendingReturns } from '@/hooks/usePendingReturns';
import { useData } from '@/contexts/DataContext';
import { cn } from '@/lib/utils';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useAuth } from '@/contexts/AuthContext';
import { useThemeToggle } from '@/hooks/useTheme';

interface HeaderProps {
  title: string;
  onMenuToggle?: () => void;
  showMenuButton?: boolean;
}

const Header = ({ title, onMenuToggle, showMenuButton }: HeaderProps) => {
  const { tickets, getNewTicketsCount, getCriticalTicketsCount } = useData();
  const { isAdmin } = useAuth();
  const { theme, toggleTheme } = useThemeToggle();
  const navigate = useNavigate();
  const pendingReturns = usePendingReturns();
  const notifications = useAdminRequestNotifications();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const newMeetings = notifications.requests.filter(n => n.kind === 'meeting');
  const ticketCount = getNewTicketsCount();
  const newCount = ticketCount + pendingReturns.length + newMeetings.length;
  const criticalCount = getCriticalTicketsCount();
  useNotificationIndicators(newCount, isAdmin);
  
  const newTickets = tickets.filter(t => t.is_new);

  return (
    <header className="h-14 md:h-16 border-b border-border bg-card/50 backdrop-blur-sm flex items-center justify-between px-3 md:px-6">
      <div className="flex items-center gap-2">
        {showMenuButton && (
          <Button variant="ghost" size="icon" aria-label="Abrir menu" onClick={onMenuToggle}>
            <Menu className="w-5 h-5 text-foreground" />
          </Button>
        )}
        <h1 className="text-lg md:text-xl font-semibold text-foreground truncate">{title}</h1>
      </div>

      <div className="flex items-center gap-1 md:gap-2">
        <Button variant="ghost" size="icon"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
          title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
        >
          {theme === 'dark' ? (
            <Sun className="w-5 h-5 text-warning" />
          ) : (
            <Moon className="w-5 h-5 text-muted-foreground" />
          )}
        </Button>

        {isAdmin && (
          <Popover open={notificationsOpen} onOpenChange={setNotificationsOpen}>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={`Notificações: ${newCount} pendentes`} className="relative">
                <Bell className={cn(
                  "w-5 h-5",
                  newCount > 0 ? "text-primary bell-blink" : "text-muted-foreground",
                  criticalCount > 0 && "text-critical"
                )} />
                {newCount > 0 && (
                  <span className={cn(
                     "absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full text-xs flex items-center justify-center font-medium",
                    criticalCount > 0 
                      ? "bg-critical text-critical-foreground pulse-critical" 
                      : "bg-primary text-primary-foreground"
                  )}>
                    {newCount}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-96 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-5rem)] p-0 bg-card border-border flex flex-col overflow-hidden" align="end">
              <div className="p-4 border-b border-border">
                <h3 className="font-semibold text-foreground">Notificações</h3>
                <p className="text-sm text-muted-foreground">
                  {ticketCount} chamado(s) • {newMeetings.length} reunião(ões){pendingReturns.length > 0 && ` • ${pendingReturns.length} devolução(ões)`}
                </p>
              </div>
              <div className="max-h-80 overflow-y-auto min-h-0">
                {newMeetings.map(n => (
                  <Button key={n.id} variant="ghost" onClick={() => { notifications.openRequest(n.kind, n.request_id); setNotificationsOpen(false); }}
                    className="w-full h-auto rounded-none p-4 whitespace-normal text-left justify-start border-b border-border">
                    <CalendarDays className="text-success shrink-0 self-start mt-1" />
                    <span className="min-w-0 break-words">
                      <span className="block font-medium text-success">Nova reunião</span>
                      <span className="block text-sm text-foreground mt-1">{notificationDescription(n)}</span>
                    </span>
                  </Button>
                ))}
                {pendingReturns.map(r => (
                  <Button variant="ghost" key={r.id} onClick={() => { navigate(`/reunioes?reuniao=${r.meeting_id}`); setNotificationsOpen(false); }}
                    className="w-full h-auto rounded-none whitespace-normal justify-start p-4 text-left border-b border-border bg-warning/10">
                    <div className="flex items-start gap-3">
                      <PackageOpen className="w-4 h-4 mt-0.5 text-warning shrink-0" />
                      <div>
                        <p className="font-medium text-foreground text-sm">Solicitação de devolução de equipamento</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          O usuário {r.requested_by_name || 'Usuário'} solicitou a devolução de {r.quantity > 1 ? `${r.quantity} un. de ` : 'um '}{r.equipment_label}{r.meeting_theme ? ` referente à reunião ${r.meeting_theme}` : ''}.
                        </p>
                      </div>
                    </div>
                  </Button>
                ))}
                {newTickets.length === 0 && pendingReturns.length === 0 && newMeetings.length === 0 ? (
                  <div className="p-4 text-center text-muted-foreground">
                    Nenhuma notificação
                  </div>
                ) : (
                  newTickets.map((ticket) => (
                     <Button variant="ghost"
                      key={ticket.id}
                       onClick={() => { notifications.openRequest('ticket', ticket.id); setNotificationsOpen(false); }}
                      className={cn(
                         "w-full h-auto rounded-none whitespace-normal justify-start p-4 text-left border-b border-border last:border-0",
                        ticket.status === 'critical' && "bg-critical/10"
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <div className={cn(
                          "w-2 h-2 rounded-full mt-2",
                          ticket.status === 'critical' ? "bg-critical pulse-critical" : "bg-primary"
                        )} />
                        <div>
                          <p className="font-medium text-foreground text-sm">{ticket.title}</p>
                          <p className="text-xs text-muted-foreground mt-1">
                            {ticket.status === 'critical' ? '🚨 CRÍTICO' : 'Novo chamado'}
                          </p>
                        </div>
                      </div>
                     </Button>
                  ))
                )}
              </div>
              <div className="p-3 border-t border-border space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <Button variant="ghost" size="sm" aria-pressed={notifications.soundEnabled} onClick={notifications.toggleSound}>
                    {notifications.soundEnabled ? <Volume2 /> : <VolumeX />} Sons {notifications.soundEnabled ? 'ativados' : 'desativados'}
                  </Button>
                  <span className="text-xs text-muted-foreground">{notifications.connected ? 'Conectado' : 'Reconectando…'}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button variant="outline" size="sm" onClick={() => notifications.testSound('ticket')} title="Testar som de chamado"><Play /> Chamado</Button>
                  <Button variant="outline" size="sm" onClick={() => notifications.testSound('meeting')} title="Testar som de reunião"><Play /> Reunião</Button>
                </div>
                {notifications.soundEnabled && !notifications.audioReady && <p className="text-xs text-muted-foreground">Teste um som para liberar o áudio nesta sessão.</p>}
                <Button variant="outline" size="sm" className="w-full" aria-pressed={notifications.nativeEnabled}
                  disabled={notifications.permission === 'unsupported' || notifications.permission === 'denied'} onClick={notifications.toggleNative}>
                  <BellRing /> {notifications.nativeEnabled ? 'Desativar avisos do navegador' : 'Ativar avisos do navegador'}
                </Button>
                {notifications.permission === 'denied' && <p className="text-xs text-muted-foreground">Avisos bloqueados. Permita notificações nas configurações do navegador para este site.</p>}
                {notifications.permission === 'unsupported' && <p className="text-xs text-muted-foreground">Este navegador não oferece avisos nativos.</p>}
              </div>
            </PopoverContent>
          </Popover>
        )}
      </div>
    </header>
  );
};

export default Header;
