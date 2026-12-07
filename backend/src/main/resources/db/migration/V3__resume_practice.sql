alter table accounts add column demo_token_hash varchar(64);
create unique index accounts_demo_token on accounts(demo_token_hash);
