-- One puzzle per game per day. Nothing in the table said so, and from
-- 11/27 to 12/5/2026 the bot's nightly run wrote the same days again every
-- night: its read of the table stopped at 1,000 rows, so the newest days
-- looked empty to it. 115 extra rows built up across 12/9 to 12/18 before
-- they were found and deleted. With this index a second puzzle for a taken
-- day is refused outright, and the bot's run alerts Jett instead of carrying
-- on. Admin already checks before it adds one, and edits change a row in
-- place, so neither is affected. Custom games live in their own table (019).
--
-- This fails if any day still has two puzzles for one game. Check first:
--   select game_slug, scheduled_date, count(*) from puzzles
--   group by 1, 2 having count(*) > 1;

create unique index if not exists puzzles_one_per_game_day
  on puzzles (game_slug, scheduled_date);
