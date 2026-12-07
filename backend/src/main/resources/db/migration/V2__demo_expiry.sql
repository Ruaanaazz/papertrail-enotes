alter table accounts add column demo_expires_at timestamp with time zone;
create index accounts_demo_expiry on accounts(demo_expires_at);
