-- MWDA security checks. Runs as one DO block and ALWAYS rolls back (raises at the end),
-- so it can be run against the live test project without leaving data behind.
do $$
declare
  a uuid := gen_random_uuid();  -- member doula
  b uuid := gen_random_uuid();  -- listing-only doula
  c uuid := gen_random_uuid();  -- no plan
  results text := '';
  n int; ok boolean; v text; cert record;
  procedure_name text;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role, instance_id)
  values (a, 'rls.a@example.com', '{"app":"mwda","first_name":"Ava","last_name":"Member","city":"Joplin","state":"MO"}', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
         (b, 'rls.b@example.com', '{"app":"mwda","first_name":"Ben","last_name":"Listing","city":"Tulsa","state":"OK"}', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
         (c, 'rls.c@example.com', '{"app":"mwda","first_name":"Cal","last_name":"Noplan","city":"Pittsburg","state":"KS"}', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');

  select count(*) into n from public.doula_profiles where id in (a, b, c);
  results := results || format(E'%s 1 sign-up creates doula profiles (%s/3)\n', case when n = 3 then 'PASS' else 'FAIL' end, n);
  select role into v from public.tenants where id = a;
  results := results || format(E'%s 2 tenant role = doula (%s)\n', case when v = 'doula' then 'PASS' else 'FAIL' end, v);

  insert into public.doula_memberships (user_id, plan, status, current_period_end) values
    (a, 'member', 'active', now() + interval '1 year'), (b, 'listing', 'active', now() + interval '1 year');
  update public.doula_profiles set published = true, bio = 'Test bio about vigils' where id in (a, b, c);

  -- Anonymous visitor
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.search_doulas(null, null) s where s.id in (a, b, c);
  results := results || format(E'%s 3 directory shows member + listing, hides no-plan (%s/2)\n', case when n = 2 then 'PASS' else 'FAIL' end, n);
  select count(*) into n from public.search_doulas('OK', null) s where s.id in (a, b, c);
  results := results || format(E'%s 4 state filter (%s/1)\n', case when n = 1 then 'PASS' else 'FAIL' end, n);
  select count(*) into n from public.get_doula(c);
  results := results || format(E'%s 5 no-plan profile not public (%s)\n', case when n = 0 then 'PASS' else 'FAIL' end, n);
  select count(*) into n from public.doula_profiles;
  results := results || format(E'%s 6 anon cannot read profile table directly (%s rows)\n', case when n = 0 then 'PASS' else 'FAIL' end, n);
  begin
    insert into public.lms_sco_progress (user_id, course_id, sco_id, lesson_status) values (a, 'facilitating-legacy-work', 'x', 'completed');
    results := results || E'FAIL 7 anon blocked from progress\n';
  exception when others then results := results || E'PASS 7 anon blocked from progress\n'; end;

  -- Doula C (no plan)
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.doula_profiles where id in (a, b);
  results := results || format(E'%s 8 doula cannot read others'' profiles (%s)\n', case when n = 0 then 'PASS' else 'FAIL' end, n);
  update public.doula_profiles set bio = 'hacked' where id = a;
  get diagnostics n = row_count;
  results := results || format(E'%s 9 doula cannot edit others'' profiles (%s rows)\n', case when n = 0 then 'PASS' else 'FAIL' end, n);
  begin
    insert into public.doula_memberships (user_id, plan, status) values (c, 'member', 'active');
    results := results || E'FAIL 10 doula cannot grant themselves a plan\n';
  exception when others then results := results || E'PASS 10 doula cannot grant themselves a plan\n'; end;
  update public.doula_memberships set status = 'active' where user_id = c;
  begin
    insert into public.lms_sco_progress (user_id, course_id, sco_id, lesson_status) values (c, 'facilitating-legacy-work', 'x', 'completed');
    results := results || E'FAIL 11 no-plan doula blocked from training\n';
  exception when others then results := results || E'PASS 11 no-plan doula blocked from training\n'; end;
  begin
    update public.doula_profiles set photo_url = 'https://evil.example.com/x.png' where id = c;
    results := results || E'FAIL 12 photo must be in our bucket\n';
  exception when others then results := results || E'PASS 12 photo must be in our bucket\n'; end;

  -- Doula B (listing only)
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    insert into public.lms_sco_progress (user_id, course_id, sco_id, lesson_status) values (b, 'facilitating-legacy-work', 'x', 'completed');
    results := results || E'FAIL 13 listing-only blocked from training\n';
  exception when others then results := results || E'PASS 13 listing-only blocked from training\n'; end;

  -- Doula A (member)
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.lms_sco_progress (user_id, course_id, sco_id, lesson_status, score_raw)
    select a, 'facilitating-legacy-work', 'sco' || g, 'completed', null from generate_series(1, 14) g;
  results := results || E'PASS 14 member can save progress\n';
  begin
    perform public.lms_issue_certificate('facilitating-legacy-work');
    results := results || E'FAIL 15 no certificate before all lessons done\n';
  exception when others then results := results || format(E'PASS 15 no certificate before all lessons done (%s)\n', sqlerrm); end;
  insert into public.lms_sco_progress (user_id, course_id, sco_id, lesson_status, score_raw) values (a, 'facilitating-legacy-work', 'quiz', 'passed', 70);
  begin
    perform public.lms_issue_certificate('facilitating-legacy-work');
    results := results || E'FAIL 16 no certificate below passing score\n';
  exception when others then results := results || format(E'PASS 16 no certificate below passing score (%s)\n', sqlerrm); end;
  update public.lms_sco_progress set score_raw = 90 where user_id = a and sco_id = 'quiz';
  select * into cert from public.lms_issue_certificate('facilitating-legacy-work');
  results := results || format(E'%s 17 certificate issued (%s, %s)\n', case when cert.verify_code is not null and cert.learner_name = 'Ava Member' then 'PASS' else 'FAIL' end, cert.verify_code, cert.learner_name);
  begin
    insert into public.lms_certificates (user_id, course_id, learner_name, course_title) values (a, 'professional-end-of-life-doula-certification', 'Fake', 'Fake');
    results := results || E'FAIL 18 certificates cannot be inserted directly\n';
  exception when others then results := results || E'PASS 18 certificates cannot be inserted directly\n'; end;

  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select valid into ok from public.verify_certificate(lower(cert.verify_code));
  results := results || format(E'%s 19 public verification works (%s)\n', case when ok then 'PASS' else 'FAIL' end, ok);
  select count(*) into n from public.verify_certificate('NOTREAL123');
  results := results || format(E'%s 20 unknown code returns nothing (%s)\n', case when n = 0 then 'PASS' else 'FAIL' end, n);

  perform set_config('role', 'postgres', true);
  update public.doula_memberships set status = 'canceled' where user_id = b;
  select count(*) into n from public.search_doulas(null, null) s where s.id = b;
  results := results || format(E'%s 21 canceled plan drops out of directory (%s)\n', case when n = 0 then 'PASS' else 'FAIL' end, n);

  raise exception E'ROLLED BACK. Results:\n%', results;
end $$;
