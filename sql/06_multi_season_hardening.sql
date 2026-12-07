-- Permite criar novas temporadas (ex: 2027) do mesmo campeonato e apelido_grupo
-- mantendo o histórico de temporadas anteriores intacto.
DROP INDEX IF EXISTS public.campeonatos_nome_apelido_unique;
CREATE UNIQUE INDEX IF NOT EXISTS campeonatos_nome_apelido_season_unique
  ON public.campeonatos USING btree (nome, apelido_grupo, season);

