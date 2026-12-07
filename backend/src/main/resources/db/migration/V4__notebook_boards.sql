create table board_positions (
  category_id bigint not null references categories(id) on delete cascade,
  note_id bigint not null references notes(id) on delete cascade,
  x integer not null check (x between 0 and 700),
  y integer not null check (y between 0 and 20000),
  primary key (category_id, note_id)
);
create table notebook_links (
  first_id bigint not null references categories(id) on delete cascade,
  second_id bigint not null references categories(id) on delete cascade,
  primary key (first_id, second_id),
  check (first_id < second_id)
);
create index notebook_links_second on notebook_links(second_id);
