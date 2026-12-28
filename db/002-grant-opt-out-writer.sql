-- Run on the Local Sphere branch after provisioning the restricted login.
-- The existing email primary key handles duplicates across both sites.
GRANT USAGE ON SCHEMA public TO myprospects_optout_writer;
GRANT INSERT (email) ON public.local_sphere_opt_outs TO myprospects_optout_writer;
