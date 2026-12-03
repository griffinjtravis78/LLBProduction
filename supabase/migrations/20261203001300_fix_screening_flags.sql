-- Fix: appending a text literal to text[] with || was parsed as array concatenation
-- ("malformed array literal"). Use array_append for each flag.
create or replace function public.submit_doula_screening(p_answers jsonb, p_signed_name text, p_refund_terms boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_flags text[] := '{}';
  v_required text[] := array['age_18','has_gov_id','agrees_background','agrees_monitoring','can_get_insurance',
    'agrees_nonmedical','conviction_7yr','pending_charge','registry_listing','abuse_finding','license_discipline',
    'prior_removal','truthful'];
  k text;
begin
  if v_uid is null then raise exception 'Please sign in.'; end if;
  foreach k in array v_required loop
    if coalesce(p_answers ->> k, '') not in ('yes', 'no') then raise exception 'Please answer every question.'; end if;
  end loop;
  if coalesce(p_refund_terms, false) is not true then raise exception 'Please accept the membership and refund terms.'; end if;
  if coalesce(trim(p_signed_name), '') = '' then raise exception 'Please type your full legal name to sign.'; end if;

  -- must be "yes"
  if p_answers ->> 'age_18' <> 'yes' then v_flags := array_append(v_flags, 'under_18'); end if;
  if p_answers ->> 'has_gov_id' <> 'yes' then v_flags := array_append(v_flags, 'no_government_id'); end if;
  if p_answers ->> 'agrees_background' <> 'yes' then v_flags := array_append(v_flags, 'declines_background_check'); end if;
  if p_answers ->> 'agrees_monitoring' <> 'yes' then v_flags := array_append(v_flags, 'declines_monitoring'); end if;
  if p_answers ->> 'agrees_nonmedical' <> 'yes' then v_flags := array_append(v_flags, 'declines_scope_of_practice'); end if;
  if p_answers ->> 'truthful' <> 'yes' then v_flags := array_append(v_flags, 'no_truthfulness_attestation'); end if;
  -- must be "no"
  if p_answers ->> 'conviction_7yr' <> 'no' then v_flags := array_append(v_flags, 'disqualifying_conviction'); end if;
  if p_answers ->> 'pending_charge' <> 'no' then v_flags := array_append(v_flags, 'disqualifying_pending_charge'); end if;
  if p_answers ->> 'registry_listing' <> 'no' then v_flags := array_append(v_flags, 'registry_listing'); end if;
  if p_answers ->> 'abuse_finding' <> 'no' then v_flags := array_append(v_flags, 'abuse_neglect_finding'); end if;
  -- review items (not automatically disqualifying)
  if p_answers ->> 'license_discipline' <> 'no' then v_flags := array_append(v_flags, 'review_license_discipline'); end if;
  if p_answers ->> 'prior_removal' <> 'no' then v_flags := array_append(v_flags, 'review_prior_removal'); end if;
  if p_answers ->> 'can_get_insurance' <> 'yes' then v_flags := array_append(v_flags, 'review_insurance'); end if;

  insert into public.doula_screenings (user_id, version, answers, eligible, flags, signed_name, refund_terms_accepted)
  values (v_uid, '2026-12-03', p_answers,
          not exists (select 1 from unnest(v_flags) f where f not like 'review_%'),
          v_flags, trim(p_signed_name), true);
  insert into public.doula_agreements (user_id, doc_key, doc_version, signed_name)
  values (v_uid, 'membership_terms', '2026-12-03', trim(p_signed_name));

  return jsonb_build_object('eligible', not exists (select 1 from unnest(v_flags) f where f not like 'review_%'),
                            'flags', v_flags);
end; $$;
revoke execute on function public.submit_doula_screening(jsonb, text, boolean) from public, anon;
grant execute on function public.submit_doula_screening(jsonb, text, boolean) to authenticated;
