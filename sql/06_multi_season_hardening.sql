-- Permite criar novas temporadas (ex: 2027) do mesmo campeonato e apelido_grupo
-- mantendo o histórico de temporadas anteriores intacto.
ALTER TABLE public.campeonatos
  DROP CONSTRAINT IF EXISTS campeonatos_nome_apelido_unique;

DROP INDEX IF EXISTS public.campeonatos_nome_apelido_unique;

ALTER TABLE public.campeonatos
  ADD CONSTRAINT campeonatos_nome_apelido_season_unique
  UNIQUE (nome, apelido_grupo, season);
