ALTER TABLE public.meeting_equipment
  ADD COLUMN quantity integer NOT NULL DEFAULT 1,
  ADD COLUMN fulfilled_quantity integer NOT NULL DEFAULT 0;

ALTER TABLE public.meeting_equipment
  ADD CONSTRAINT meeting_equipment_quantity_positive CHECK (quantity > 0),
  ADD CONSTRAINT meeting_equipment_fulfilled_valid CHECK (fulfilled_quantity >= 0 AND fulfilled_quantity <= quantity);

COMMENT ON COLUMN public.meeting_equipment.quantity IS 'Quantidade solicitada pelo usuário; reserva estoque enquanto a reunião está ativa.';
COMMENT ON COLUMN public.meeting_equipment.fulfilled_quantity IS 'Quantidade da solicitação já convertida em empréstimo; evita desconto duplicado e libera estoque na devolução.';

CREATE OR REPLACE FUNCTION public.equipment_type_available(_option text)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  WITH inventory AS (
    SELECT e.id, e.total_quantity
    FROM public.equipment_inventory e
    WHERE e.active AND lower(trim(e.type)) = CASE _option
      WHEN 'notebook' THEN 'notebook' WHEN 'webcam' THEN 'webcam' WHEN 'microfone' THEN 'microfone'
      WHEN 'caixa_som' THEN 'caixa de som' WHEN 'fone_headset' THEN 'fone headset'
      WHEN 'caixinha_som' THEN 'caixinha de som' WHEN 'passador_slider' THEN 'passador slider' ELSE NULL END
  ), active_loans AS (
    SELECT coalesce(sum(i.quantity), 0) AS quantity
    FROM public.meeting_admin_items i
    WHERE i.returned_at IS NULL AND i.equipment_id IN (SELECT id FROM inventory)
  ), pending_requests AS (
    SELECT coalesce(sum(greatest(me.quantity - me.fulfilled_quantity, 0)), 0) AS quantity
    FROM public.meeting_equipment me
    JOIN public.meetings m ON m.id = me.meeting_id
    WHERE me.equipment = _option AND m.status = 'em_uso'
  )
  SELECT greatest(
    coalesce((SELECT sum(total_quantity) FROM inventory), 0)
    - (SELECT quantity FROM active_loans)
    - (SELECT quantity FROM pending_requests),
    0
  )::integer;
$function$;

CREATE OR REPLACE FUNCTION public.add_meeting_equipment_quantities(_meeting_id uuid, _items jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  m public.meetings%ROWTYPE;
  item jsonb;
  option text;
  requested_number numeric;
  requested integer;
  available integer;
  seen text[] := '{}';
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Autenticação necessária.'; END IF;
  SELECT * INTO m FROM public.meetings WHERE id = _meeting_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reunião não encontrada.'; END IF;
  IF m.user_id <> auth.uid() AND NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Sem permissão para editar esta reunião.'; END IF;
  IF m.status <> 'em_uso' THEN RAISE EXCEPTION 'Só é possível acrescentar equipamentos em reuniões reservadas.'; END IF;
  IF jsonb_typeof(coalesce(_items, '[]'::jsonb)) <> 'array' THEN RAISE EXCEPTION 'Lista de equipamentos inválida.'; END IF;

  FOR item IN
    SELECT value FROM jsonb_array_elements(coalesce(_items, '[]'::jsonb)) AS entries(value)
    ORDER BY value->>'equipment'
  LOOP
    IF jsonb_typeof(item) <> 'object' THEN RAISE EXCEPTION 'Equipamento inválido.'; END IF;
    option := item->>'equipment';
    IF option NOT IN ('notebook','webcam','microfone','caixa_som','link_reuniao','fone_headset','caixinha_som','passador_slider') THEN
      RAISE EXCEPTION 'Equipamento inválido: %', coalesce(option, 'não informado');
    END IF;
    IF option = ANY(seen) THEN RAISE EXCEPTION 'Equipamento repetido na solicitação.'; END IF;
    seen := array_append(seen, option);
    IF EXISTS (SELECT 1 FROM public.meeting_equipment WHERE meeting_id = _meeting_id AND equipment = option) THEN
      RAISE EXCEPTION 'Equipamento já vinculado à reunião.';
    END IF;

    requested_number := coalesce((item->>'quantity')::numeric, 1);
    IF requested_number < 1 OR requested_number <> trunc(requested_number) THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
    requested := requested_number::integer;
    IF option = 'link_reuniao' AND requested <> 1 THEN RAISE EXCEPTION 'Link de Reunião não possui quantidade.'; END IF;

    IF option <> 'link_reuniao' THEN
      PERFORM e.id FROM public.equipment_inventory e
        WHERE e.active AND lower(trim(e.type)) = CASE option
          WHEN 'notebook' THEN 'notebook' WHEN 'webcam' THEN 'webcam' WHEN 'microfone' THEN 'microfone'
          WHEN 'caixa_som' THEN 'caixa de som' WHEN 'fone_headset' THEN 'fone headset'
          WHEN 'caixinha_som' THEN 'caixinha de som' WHEN 'passador_slider' THEN 'passador slider' ELSE NULL END
        ORDER BY e.id FOR UPDATE;
      available := public.equipment_type_available(option);
      IF requested > available THEN
        RAISE EXCEPTION 'Quantidade indisponível para %. Disponível: %.', option, available;
      END IF;
    END IF;

    INSERT INTO public.meeting_equipment (meeting_id, equipment, quantity, fulfilled_quantity)
    VALUES (_meeting_id, option, requested, 0);
  END LOOP;

  IF coalesce(jsonb_array_length(_items), 0) > 0 THEN
    DELETE FROM public.meeting_equipment WHERE meeting_id = _meeting_id AND equipment = 'sem_equipamentos';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.add_meeting_equipment(_meeting_id uuid, _items text[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.add_meeting_equipment_quantities(
    _meeting_id,
    coalesce((SELECT jsonb_agg(jsonb_build_object('equipment', value, 'quantity', 1)) FROM unnest(_items) AS entries(value)), '[]'::jsonb)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.loan_equipment(_meeting_id uuid, _equipment_id uuid, _quantity integer)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  eq public.equipment_inventory%ROWTYPE;
  loaned integer;
  available integer;
  own_reserved integer := 0;
  option text;
  new_id uuid;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Apenas administradores podem emprestar equipamentos.'; END IF;
  IF _quantity IS NULL OR _quantity < 1 THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
  PERFORM 1 FROM public.meetings WHERE id = _meeting_id AND status = 'em_uso' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Só é possível emprestar para uma reunião em uso.'; END IF;

  SELECT * INTO eq FROM public.equipment_inventory WHERE id = _equipment_id AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Equipamento não encontrado.'; END IF;
  PERFORM e.id FROM public.equipment_inventory e
    WHERE e.active AND lower(trim(e.type)) = lower(trim(eq.type))
    ORDER BY e.id FOR UPDATE;
  SELECT * INTO eq FROM public.equipment_inventory WHERE id = _equipment_id AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Equipamento não encontrado.'; END IF;
  IF eq.tombamento IS NOT NULL AND _quantity <> 1 THEN RAISE EXCEPTION 'Equipamento tombado: empreste 1 unidade por vez.'; END IF;

  option := CASE lower(trim(eq.type))
    WHEN 'notebook' THEN 'notebook' WHEN 'webcam' THEN 'webcam' WHEN 'microfone' THEN 'microfone'
    WHEN 'caixa de som' THEN 'caixa_som' WHEN 'fone headset' THEN 'fone_headset'
    WHEN 'caixinha de som' THEN 'caixinha_som' WHEN 'passador slider' THEN 'passador_slider' ELSE NULL END;
  loaned := public.equipment_loaned_qty(_equipment_id);
  available := eq.total_quantity - loaned;
  IF option IS NOT NULL THEN
    SELECT greatest(me.quantity - me.fulfilled_quantity, 0) INTO own_reserved
      FROM public.meeting_equipment me WHERE me.meeting_id = _meeting_id AND me.equipment = option;
    available := least(available, public.equipment_type_available(option) + coalesce(own_reserved, 0));
  END IF;
  IF available < _quantity THEN RAISE EXCEPTION 'Quantidade indisponível. Disponível: %.', greatest(available, 0); END IF;

  INSERT INTO public.meeting_admin_items (meeting_id, description, quantity, tombamento, equipment_id)
  VALUES (_meeting_id, eq.type || ' - ' || eq.brand, _quantity, eq.tombamento, _equipment_id) RETURNING id INTO new_id;

  IF option IS NOT NULL THEN
    UPDATE public.meeting_equipment me
      SET fulfilled_quantity = least(me.quantity, me.fulfilled_quantity + _quantity)
      WHERE me.meeting_id = _meeting_id AND me.equipment = option;
  END IF;
  RETURN new_id;
END;
$function$;

DROP POLICY IF EXISTS "Users can insert equipment for own meetings" ON public.meeting_equipment;

REVOKE ALL ON FUNCTION public.add_meeting_equipment_quantities(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_meeting_equipment_quantities(uuid, jsonb) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.add_meeting_equipment(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_meeting_equipment(uuid, text[]) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.equipment_type_available(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.equipment_type_available(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.loan_equipment(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.loan_equipment(uuid, uuid, integer) TO authenticated, service_role;
