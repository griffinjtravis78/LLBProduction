-- LLB Wave 1: convert Module 1.0 answers saved by the older page format
-- (street_address, city, state, zip, objectives at the top level) into the
-- current format (residence { street, city, state, zip }, estate_objectives).
-- Rows already in the current format are not touched.

update public.modules_data
set payload = (payload - 'street_address' - 'city' - 'state' - 'zip' - 'objectives')
  || jsonb_build_object(
       'residence', jsonb_build_object(
         'street', coalesce(payload ->> 'street_address', ''),
         'city',   coalesce(payload ->> 'city', ''),
         'state',  coalesce(payload ->> 'state', ''),
         'zip',    coalesce(payload ->> 'zip', '')),
       'estate_objectives', coalesce(payload ->> 'estate_objectives', payload ->> 'objectives', ''))
where module_number = 1.0
  and payload ? 'street_address'
  and not payload ? 'residence';
