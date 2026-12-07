create table brainstorms (
    owner_id bigint primary key references accounts(id) on delete cascade,
    revision bigint not null,
    diagram text not null
);
