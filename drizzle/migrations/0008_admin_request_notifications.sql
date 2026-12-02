CREATE TABLE public.admin_request_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK (kind IN ('ticket','meeting')),
 request_id uuid NOT NULL,
 title text NOT NULL,
 requester_name text NOT NULL,
 meeting_date date,
 start_time text,
 end_time text,
 location text,
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz,
 UNIQUE(kind, request_id)
);
GRANT SELECT ON public.admin_request_notifications TO authenticated;
GRANT ALL ON public.admin_request_notifications TO service_role;
ALTER TABLE public.admin_request_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read request notifications" ON public.admin_request_notifications FOR SELECT TO authenticated USING ((SELECT public.is_admin((SELECT auth.uid()))));
CREATE INDEX admin_request_notifications_unread_idx ON public.admin_request_notifications(created_at DESC) WHERE read_at IS NULL;

CREATE FUNCTION public.capture_admin_request_notification() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE _name text;
BEGIN
 SELECT p.name INTO _name FROM public.profiles p WHERE p.id = NEW.user_id;
 IF TG_TABLE_NAME = 'tickets' THEN
   INSERT INTO public.admin_request_notifications(kind,request_id,title,requester_name,created_at) VALUES ('ticket',NEW.id,NEW.title,coalesce(_name,'Solicitante'),coalesce(NEW.created_at,now()));
 ELSE
   INSERT INTO public.admin_request_notifications(kind,request_id,title,requester_name,meeting_date,start_time,end_time,location,created_at) VALUES ('meeting',NEW.id,coalesce(NEW.theme,'Reunião'),coalesce(_name,'Solicitante'),NEW.meeting_date,NEW.start_time,NEW.end_time,CASE WHEN NEW.location = 'Outro Local' THEN coalesce(NEW.other_description,NEW.location) ELSE NEW.location END,NEW.created_at);
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER capture_ticket_notification AFTER INSERT ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.capture_admin_request_notification();
CREATE TRIGGER capture_meeting_notification AFTER INSERT ON public.meetings FOR EACH ROW EXECUTE FUNCTION public.capture_admin_request_notification();

CREATE FUNCTION public.sync_ticket_notification_read() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN
 IF NEW.is_new IS FALSE AND OLD.is_new IS DISTINCT FROM FALSE THEN
 UPDATE public.admin_request_notifications SET read_at = now() WHERE kind='ticket' AND request_id=NEW.id AND read_at IS NULL;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sync_ticket_notification_read AFTER UPDATE OF is_new ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.sync_ticket_notification_read();

CREATE FUNCTION public.mark_admin_request_read(_kind text, _request_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN
 IF NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'Acesso restrito aos administradores' USING ERRCODE='42501'; END IF;
 UPDATE public.admin_request_notifications SET read_at=now() WHERE kind=_kind AND request_id=_request_id AND read_at IS NULL;
 IF _kind='ticket' THEN UPDATE public.tickets SET is_new=false WHERE id=_request_id AND is_new IS TRUE; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.mark_admin_request_read(text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_admin_request_read(text,uuid) TO authenticated, service_role;

CREATE FUNCTION public.ring_admin_request_notifications() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE _admin uuid;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM changed_rows) THEN RETURN NULL; END IF;
 FOR _admin IN SELECT DISTINCT r.user_id FROM public.user_roles r WHERE r.role='admin' LOOP
 PERFORM realtime.send('{}'::jsonb,'requests_changed','admin-requests:' || _admin::text,true);
 END LOOP;
 RETURN NULL;
END; $$;
CREATE TRIGGER ring_admin_requests_insert AFTER INSERT ON public.admin_request_notifications REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_admin_request_notifications();
CREATE TRIGGER ring_admin_requests_update AFTER UPDATE ON public.admin_request_notifications REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_admin_request_notifications();
CREATE TRIGGER ring_admin_requests_delete AFTER DELETE ON public.admin_request_notifications REFERENCING OLD TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_admin_request_notifications();
CREATE POLICY "Admins receive own request doorbell" ON realtime.messages FOR SELECT TO authenticated USING (realtime.topic() = 'admin-requests:' || (SELECT auth.uid())::text AND (SELECT public.is_admin((SELECT auth.uid()))));

INSERT INTO public.admin_request_notifications(kind,request_id,title,requester_name,created_at)
 SELECT 'ticket',t.id,t.title,coalesce(p.name,'Solicitante'),coalesce(t.created_at,now()) FROM public.tickets t LEFT JOIN public.profiles p ON p.id=t.user_id WHERE t.is_new IS TRUE;

CREATE FUNCTION public.remove_deleted_request_notification() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN
 DELETE FROM public.admin_request_notifications WHERE kind=CASE WHEN TG_TABLE_NAME='tickets' THEN 'ticket' ELSE 'meeting' END AND request_id=OLD.id;
 RETURN OLD;
END; $$;
CREATE TRIGGER remove_deleted_ticket_notification AFTER DELETE ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.remove_deleted_request_notification();
CREATE TRIGGER remove_deleted_meeting_notification AFTER DELETE ON public.meetings FOR EACH ROW EXECUTE FUNCTION public.remove_deleted_request_notification();
REVOKE ALL ON FUNCTION public.capture_admin_request_notification(), public.sync_ticket_notification_read(), public.ring_admin_request_notifications(), public.remove_deleted_request_notification() FROM PUBLIC, anon, authenticated;