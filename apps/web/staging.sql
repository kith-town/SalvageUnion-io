-- What staging's database alone has, run after its migrations by the staging deploy
-- (tools/workers-builds.ts) and safe to run again. Every Campaign there counts as bound to a
-- Discord channel, so nobody runs `/su bind`: each gets ids of its own, made up, and staging's bot
-- posts to the one Staging channel whatever id it is given.

CREATE TRIGGER IF NOT EXISTS staging_game AFTER INSERT ON games
WHEN NOT EXISTS (SELECT 1 FROM channel_bindings WHERE game_id = NEW.game_id) BEGIN
  INSERT INTO channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at, category_id, guild_id)
  VALUES (
    '9' || printf('%016d', abs(random()) % 10000000000000000),
    NEW.game_id,
    coalesce(NEW.mediated_by, ''),
    'staging',
    NEW.updated_at,
    NULL,
    '9' || printf('%016d', abs(random()) % 10000000000000000)
  );
END;
