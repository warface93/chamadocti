import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { useAdminRequestNotifications } from '@/hooks/useAdminRequestNotifications';
import { AdminRequestNotification } from '@/lib/adminNotifications';

const mocks = vi.hoisted(() => {
  const channel = { on: vi.fn(), subscribe: vi.fn() };
  channel.on.mockReturnValue(channel);
  channel.subscribe.mockReturnValue(channel);
  return {
    auth: { isAdmin: true, user: { id: 'admin-1' } }, channel,
    rows: [] as AdminRequestNotification[],
    query: vi.fn(), createChannel: vi.fn(() => channel), removeChannel: vi.fn(),
    toast: vi.fn(), navigate: vi.fn(), play: vi.fn(), setAuth: vi.fn(),
  };
});

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('sonner', () => ({ toast: Object.assign(mocks.toast, { error: vi.fn() }) }));
vi.mock('@/lib/notificationAudio', () => ({ playNotificationSound: mocks.play, unlockNotificationAudio: vi.fn(async () => true) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: () => ({ select: () => ({ is: () => ({ order: mocks.query }) }) }),
  channel: mocks.createChannel, removeChannel: mocks.removeChannel,
  auth: { getSession: async () => ({ data: { session: null } }) },
  realtime: { setAuth: mocks.setAuth },
} }));

const request: AdminRequestNotification = {
  id: 'notice-1', request_id: 'meeting-1', kind: 'meeting', title: 'Planejamento', requester_name: 'Ana Silva',
  meeting_date: '2026-12-03', start_time: '10:00', end_time: '11:00', location: 'Auditório',
  created_at: '2026-12-02T12:00:00Z', read_at: null,
};

describe('integração dos avisos administrativos', () => {
  beforeEach(() => {
    vi.clearAllMocks(); localStorage.clear(); mocks.rows = []; mocks.auth.isAdmin = true;
    mocks.query.mockImplementation(async () => ({ data: [...mocks.rows], error: null }));
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('usuário comum não consulta nem assina avisos administrativos', async () => {
    mocks.auth.isAdmin = false;
    const { result, unmount } = renderHook(useAdminRequestNotifications);
    await act(async () => {});
    expect(result.current.requests).toEqual([]);
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.createChannel).not.toHaveBeenCalled();
    unmount();
  });

  it('assina somente o canal privado do administrador e remove ao sair', async () => {
    const { unmount } = renderHook(useAdminRequestNotifications);
    await waitFor(() => expect(mocks.channel.subscribe).toHaveBeenCalledTimes(1));
    expect(mocks.createChannel).toHaveBeenCalledWith('admin-requests:admin-1', { config: { private: true } });
    expect(mocks.channel.on).toHaveBeenCalledWith('broadcast', { event: 'requests_changed' }, expect.any(Function));
    unmount();
    expect(mocks.removeChannel).toHaveBeenCalledWith(mocks.channel);
  });

  it('uma rajada de sinais refaz uma consulta e alerta uma vez; leitura remove o aviso', async () => {
    const { result, unmount } = renderHook(useAdminRequestNotifications);
    await waitFor(() => expect(mocks.channel.subscribe).toHaveBeenCalled());
    const ring = mocks.channel.on.mock.calls[0][2] as () => void;
    mocks.rows = [request];
    act(() => { ring(); ring(); ring(); });
    await waitFor(() => expect(result.current.requests).toHaveLength(1));
    expect(mocks.query).toHaveBeenCalledTimes(2);
    expect(mocks.toast).toHaveBeenCalledTimes(1);
    expect(mocks.play).not.toHaveBeenCalled();
    act(() => ring());
    await waitFor(() => expect(mocks.query).toHaveBeenCalledTimes(3));
    expect(mocks.toast).toHaveBeenCalledTimes(1);
    mocks.rows = [];
    act(() => ring());
    await waitFor(() => expect(result.current.requests).toEqual([]));
    unmount();
  });

  it('reconexão consulta novamente para recuperar solicitações perdidas', async () => {
    const { result, unmount } = renderHook(useAdminRequestNotifications);
    await waitFor(() => expect(mocks.channel.subscribe).toHaveBeenCalled());
    const status = mocks.channel.subscribe.mock.calls[0][0] as (status: string) => void;
    act(() => status('SUBSCRIBED'));
    expect(result.current.connected).toBe(true);
    act(() => status('CHANNEL_ERROR'));
    expect(result.current.connected).toBe(false);
    mocks.rows = [request];
    act(() => status('SUBSCRIBED'));
    await waitFor(() => expect(result.current.requests).toHaveLength(1));
    expect(mocks.query).toHaveBeenCalledTimes(2);
    unmount();
  });
});