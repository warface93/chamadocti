ALTER TABLE public.tickets ADD COLUMN code text;
ALTER TABLE public.meetings ADD COLUMN code text;

CREATE TABLE public.record_code_counters (
  kind text NOT NULL,
  year integer NOT NULL,
  last_value bigint NOT NULL,
  PRIMARY KEY (kind, year),
  CONSTRAINT record_code_counters_kind_check CHECK (kind IN ('CH', 'RE')),
  CONSTRAINT record_code_counters_year_check CHECK (year BETWEEN 2000 AND 9999),
  CONSTRAINT record_code_counters_last_value_check CHECK (last_value > 0)
);
GRANT ALL ON public.record_code_counters TO service_role;
ALTER TABLE public.record_code_counters ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.next_record_code(_kind text, _year integer)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  sequence_value bigint;
BEGIN
  IF _kind NOT IN ('CH', 'RE') OR _year NOT BETWEEN 2000 AND 9999 THEN
    RAISE EXCEPTION 'Tipo ou ano inválido para código de identificação.';
  END IF;

  INSERT INTO public.record_code_counters (kind, year, last_value)
  VALUES (_kind, _year, 1)
  ON CONFLICT (kind, year)
  DO UPDATE SET last_value = record_code_counters.last_value + 1
  RETURNING last_value INTO sequence_value;

  RETURN _kind || '-' || _year::text || '-' || lpad(sequence_value::text, 6, '0');
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.next_record_code(text, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_record_code(text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.assign_record_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  record_kind text;
  creation_year integer;
BEGIN
  IF TG_TABLE_NAME = 'tickets' THEN
    record_kind := 'CH';
  ELSIF TG_TABLE_NAME = 'meetings' THEN
    record_kind := 'RE';
  ELSE
    RAISE EXCEPTION 'Tabela não suportada para código de identificação.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    creation_year := extract(year FROM (coalesce(NEW.created_at, now()) AT TIME ZONE 'America/Recife'))::integer;
    NEW.code := public.next_record_code(record_kind, creation_year);
    RETURN NEW;
  END IF;

  IF NEW.code IS DISTINCT FROM OLD.code THEN
    RAISE EXCEPTION 'O código de identificação não pode ser alterado.';
  END IF;

  RETURN NEW;
END;
$function$;

DO $backfill$
DECLARE
  record_row record;
  creation_year integer;
BEGIN
  FOR record_row IN
    SELECT id, created_at FROM public.tickets WHERE code IS NULL ORDER BY created_at, id
  LOOP
    creation_year := extract(year FROM (record_row.created_at AT TIME ZONE 'America/Recife'))::integer;
    UPDATE public.tickets SET code = public.next_record_code('CH', creation_year) WHERE id = record_row.id;
  END LOOP;

  FOR record_row IN
    SELECT id, created_at FROM public.meetings WHERE code IS NULL ORDER BY created_at, id
  LOOP
    creation_year := extract(year FROM (record_row.created_at AT TIME ZONE 'America/Recife'))::integer;
    UPDATE public.meetings SET code = public.next_record_code('RE', creation_year) WHERE id = record_row.id;
  END LOOP;
END;
$backfill$;

ALTER TABLE public.tickets ALTER COLUMN code SET NOT NULL;
ALTER TABLE public.meetings ALTER COLUMN code SET NOT NULL;
ALTER TABLE public.tickets ADD CONSTRAINT tickets_code_unique UNIQUE (code);
ALTER TABLE public.meetings ADD CONSTRAINT meetings_code_unique UNIQUE (code);

CREATE TRIGGER assign_ticket_code
BEFORE INSERT OR UPDATE ON public.tickets
FOR EACH ROW EXECUTE FUNCTION public.assign_record_code();

CREATE TRIGGER assign_meeting_code
BEFORE INSERT OR UPDATE ON public.meetings
FOR EACH ROW EXECUTE FUNCTION public.assign_record_code();