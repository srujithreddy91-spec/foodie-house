-- READ ONLY: inspect the current Foodie House schema, RPC response contracts,
-- and permissions; do not run the old supabase_setup.sql on the existing project.
SELECT n.nspname AS schema_name, p.proname AS function_name,
       pg_get_function_identity_arguments(p.oid) AS arguments,
       pg_get_functiondef(p.oid) AS definition,
       has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') AS staff_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prokind = 'f'
  AND p.proname IN ('identify_qr_table','place_qr_first_order','get_customer_session',
    'place_session_order','place_session_order_idempotent','get_session_bill',
    'request_session_bill','get_staff_session_bill','get_table_occupancy',
    'open_table_session','manage_table_session','record_session_payment',
    'place_takeaway_order','create_booking','advance_order_status','track_order')
ORDER BY p.proname, arguments;

SELECT table_schema, table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE (table_schema = 'private' AND table_name IN ('restaurant_tables','table_sessions',
 'session_payments','session_order_requests','pending_table_orders','reservation_email_queue'))
 OR (table_schema = 'public' AND table_name IN ('orders','table_bookings'))
ORDER BY table_schema,table_name,ordinal_position;

SELECT schemaname,tablename,policyname,roles,cmd,qual,with_check
FROM pg_policies WHERE schemaname IN ('public','private')
ORDER BY schemaname,tablename,policyname;
