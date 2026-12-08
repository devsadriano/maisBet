import { serverSupabaseServiceRole } from '#supabase/server'
import { requireAdmin } from '../../../../utils/requireAdmin'

const ALLOWED_TIMEZONES = new Set([
  'America/Sao_Paulo',
  'America/Campo_Grande',
  'America/Manaus',
  'America/Rio_Branco',
  'America/Noronha',
])

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

function parseOptionalDate(value: unknown, label: string): string | null {
  if (value === null || value === '') return null
  if (typeof value !== 'string') {
    throw createError({ statusCode: 400, message: `${label} inválida. Use o formato AAAA-MM-DD.` })
  }
  const trimmed = value.trim()
  if (!trimmed) return null
  if (!DATE_REGEX.test(trimmed)) {
    throw createError({ statusCode: 400, message: `${label} inválida. Use o formato AAAA-MM-DD.` })
  }
  return trimmed
}

export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const supabase = await serverSupabaseServiceRole<any>(event)
  const id = getRouterParam(event, 'id')
  const body = await readBody(event)

  if (!id) {
    throw createError({ statusCode: 400, message: 'O ID do campeonato é obrigatório.' })
  }

  const { data: camp, error: campErr } = await supabase
    .from('campeonatos')
    .select('id, status, season, scoring_system_id')
    .eq('id', id)
    .maybeSingle()

  if (campErr) {
    throw createError({ statusCode: 500, message: campErr.message })
  }

  if (!camp) {
    throw createError({ statusCode: 404, message: 'Campeonato não encontrado.' })
  }

  const updatePayload: Record<string, any> = {}

  if (body?.nome !== undefined) {
    const nome = String(body.nome).trim()
    if (!nome) {
      throw createError({ statusCode: 400, message: 'O nome do bolão/liga não pode ficar vazio.' })
    }
    updatePayload.nome = nome
  }

  if (body?.apelido_grupo !== undefined) {
    const apelido = String(body.apelido_grupo).trim()
    if (!apelido) {
      throw createError({ statusCode: 400, message: 'O apelido do grupo é obrigatório.' })
    }
    updatePayload.apelido_grupo = apelido
  }

  if (body?.max_rodadas !== undefined) {
    const maxRodadas = Number(body.max_rodadas)
    if (!Number.isInteger(maxRodadas) || maxRodadas < 1 || maxRodadas > 100) {
      throw createError({ statusCode: 400, message: 'Rodadas Totais deve ser um número inteiro entre 1 e 100.' })
    }

    const { data: highestRoundRow, error: roundErr } = await supabase
      .from('rodadas')
      .select('numero_rodada')
      .eq('campeonato_id', id)
      .order('numero_rodada', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (roundErr) {
      throw createError({ statusCode: 500, message: roundErr.message })
    }

    const highestRound = Number(highestRoundRow?.numero_rodada || 0)
    if (highestRound > 0 && maxRodadas < highestRound) {
      throw createError({
        statusCode: 400,
        message: `Rodadas Totais não pode ser menor que a maior rodada já importada (${highestRound}).`,
      })
    }

    updatePayload.max_rodadas = maxRodadas
  }

  if (body?.fuso_horario !== undefined) {
    const tz = String(body.fuso_horario).trim()
    if (!ALLOWED_TIMEZONES.has(tz)) {
      throw createError({ statusCode: 400, message: 'Fuso horário inválido.' })
    }
    updatePayload.fuso_horario = tz
  }

  if (body?.detalhes_premiacao !== undefined) {
    updatePayload.detalhes_premiacao = body.detalhes_premiacao === null
      ? null
      : String(body.detalhes_premiacao).trim() || null
  }

  if (body?.start_date !== undefined) {
    updatePayload.start_date = parseOptionalDate(body.start_date, 'Data de início')
  }

  if (body?.end_date !== undefined) {
    updatePayload.end_date = parseOptionalDate(body.end_date, 'Data de fim')
  }

  if (body?.season !== undefined) {
    const nextSeason = Number(body.season)
    if (!Number.isInteger(nextSeason) || nextSeason < 2020 || nextSeason > 2100) {
      throw createError({ statusCode: 400, message: 'Temporada (Ano) deve ser um número inteiro entre 2020 e 2100.' })
    }
    if (nextSeason !== Number(camp.season)) {
      if (camp.status !== 'rascunho') {
        throw createError({ statusCode: 400, message: 'A Temporada só pode ser alterada enquanto o campeonato estiver em rascunho.' })
      }
      updatePayload.season = nextSeason
    }
  }

  if (body?.scoring_system_id !== undefined) {
    const nextScoringId = body.scoring_system_id ? String(body.scoring_system_id) : ''
    if (!nextScoringId) {
      throw createError({ statusCode: 400, message: 'O Motor de Pontuação é obrigatório.' })
    }
    if (nextScoringId !== String(camp.scoring_system_id || '')) {
      if (camp.status !== 'rascunho') {
        throw createError({ statusCode: 400, message: 'O Motor de Pontuação só pode ser alterado enquanto o campeonato estiver em rascunho.' })
      }
      updatePayload.scoring_system_id = nextScoringId
    }
  }

  const { data: updated, error: updateErr } = await supabase
    .from('campeonatos')
    .update({
      ...updatePayload,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*, scoring_systems(*)')
    .single()

  if (updateErr) {
    if (updateErr.code === '23505') {
      throw createError({
        statusCode: 409,
        message: 'Já existe um campeonato com este Nome, Apelido do Grupo e Temporada.',
      })
    }
    throw createError({ statusCode: 500, message: updateErr.message })
  }

  return {
    success: true,
    campeonato: updated,
  }
})

