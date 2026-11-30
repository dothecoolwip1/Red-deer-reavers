-- Reavers app: donations through Square.
-- The website's "Donate now" button opens a Square donation payment link made in the Square Dashboard. Square sends
-- the payment to reavers-square-webhook like any other; a line named "...Donation..." or "Support the Red Deer Reavers"
-- is filed as kind 'donation' and booked in the ledger under "Donations". Treasury can also add a 'donation' item.
-- Run this BEFORE deploying the updated functions, or the webhook can't save a donation (kind check).

begin;

alter table public.reavers_app_square_items drop constraint if exists reavers_app_square_items_kind_check;
alter table public.reavers_app_square_items add constraint reavers_app_square_items_kind_check
  check (kind in ('tournament', 'visitor', 'sticker', 'trading_card', 'dues', 'donation', 'other'));

alter table public.reavers_app_square_payments drop constraint if exists reavers_app_square_payments_kind_check;
alter table public.reavers_app_square_payments add constraint reavers_app_square_payments_kind_check
  check (kind in ('tournament', 'visitor', 'sticker', 'trading_card', 'dues', 'donation', 'other', 'mixed'));

create or replace function public.reavers_app_square_set_kind(p_payment uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_pid text;
begin
  if not private.reavers_app_can_edit('sales') then raise exception 'You can''t change payments; ask treasury for edit access to Square sales'; end if;
  if p_kind not in ('tournament', 'visitor', 'sticker', 'trading_card', 'dues', 'donation', 'other') then raise exception 'Unknown kind %', p_kind; end if;
  update public.reavers_app_square_payments
     set kind = p_kind,
         items = (select coalesce(jsonb_agg(i || jsonb_build_object('kind', p_kind)), '[]'::jsonb) from jsonb_array_elements(items) i)
   where id = p_payment returning square_payment_id into v_pid;
  if v_pid is null then raise exception 'Payment not found'; end if;
  update public.reavers_app_transactions
     set category = case p_kind when 'tournament' then 'Event entry' when 'visitor' then 'Admissions'
                                when 'sticker' then 'Merch' when 'trading_card' then 'Merch' when 'dues' then 'Dues'
                                when 'donation' then 'Donations' else 'Other' end
   where source = 'square' and external_id like 'square-' || v_pid || '-%' and external_id not like '%-fee';
end $$;
revoke all on function public.reavers_app_square_set_kind(uuid, text) from public, anon;
grant execute on function public.reavers_app_square_set_kind(uuid, text) to authenticated;

commit;
