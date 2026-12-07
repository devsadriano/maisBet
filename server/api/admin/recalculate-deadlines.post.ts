import { serverSupabaseServiceRole } from '#supabase/server'
import { requireAdmin } from '../../utils/requireAdmin'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const supabase = await serverSupabaseServiceRole<any>(event)

  const body = await readBody(event).catch(() => ({}))
  const campeonato_id = typeof body?.campeonato_id === 'string' && body.campeonato_id ? body.campeonato_id : null

  try {
    // 1. Fetch active rounds (status 'aberta' or 'aguardando_escolha' or 'fechada')
    let roundsQuery = supabase
      .from('rodadas')
      .select('id, numero_rodada, status, campeonato_id, betting_deadline, campeonato:campeonatos!campeonato_id(fuso_horario, formato)')
      .in('status', ['aberta', 'aguardando_escolha', 'fechada'])
      .order('numero_rodada', { ascending: false })

    if (campeonato_id) {
      roundsQuery = roundsQuery.eq('campeonato_id', campeonato_id)
    }

    const { data: rounds, error: roundsErr } = await roundsQuery

    if (roundsErr || !rounds || rounds.length === 0) {
      return { success: true, message: 'Nenhuma rodada ativa encontrada para ajustar.', updated: 0 }
    }

    const updatedRounds: any[] = []

    for (const r of rounds) {
      const fusoHorario = (r.campeonato as any)?.fuso_horario || 'America/Sao_Paulo'
      const formato = (r.campeonato as any)?.formato || 'liga'

      // 2. Fetch matches for this round sorted by data_partida
      const { data: matches } = await supabase
        .from('partidas')
        .select('data_partida, status')
        .eq('rodada_id', r.id)
        .order('data_partida', { ascending: true })

      if (!matches || matches.length === 0) continue

      // Filter out postponed ('adiado') and already finished ('finalizado') matches when calculating round start deadline
      const scheduledMatches = matches.filter((m: any) => m.status !== 'adiado' && m.status !== 'finalizado')
      const activeMatches = matches.filter((m: any) => m.status !== 'adiado')
      const targetMatches = scheduledMatches.length > 0 ? scheduledMatches : (activeMatches.length > 0 ? activeMatches : matches)

      const validDates = targetMatches
        .map((m: any) => new Date(m.data_partida))
        .filter((d: Date) => !isNaN(d.getTime()))

      if (validDates.length === 0) continue

      // Earliest scheduled match date
      const earliestMatch = validDates[0]
      const isCopaMataMata = formato === 'copa' && r.numero_rodada > 3
      const deadlineHours = isCopaMataMata ? 2 : 1

      const newBettingDeadline = new Date(earliestMatch.getTime() - deadlineHours * 3600000).toISOString()
      const newOrganizerDeadline = new Date(earliestMatch.getTime() - deadlineHours * 3600000).toISOString()

      // Apenas reabre rodadas 'fechada' se o 1º jogo voltou a ficar no futuro;
      // nunca pula 'aguardando_escolha' para 'aberta' automaticamente!
      const isFuture = earliestMatch.getTime() > Date.now()
      const newStatus = (r.status === 'fechada' && isFuture) ? 'aberta' : r.status

      await supabase
        .from('rodadas')
        .update({
          betting_deadline: newBettingDeadline,
          organizer_deadline: newOrganizerDeadline,
          status: newStatus
        })
        .eq('id', r.id)

      // Regra: Atualizar data_partida de todos os jogos adiados da rodada para coincidir com a primeira partida agendada
      await supabase
        .from('partidas')
        .update({ data_partida: earliestMatch.toISOString() })
        .eq('rodada_id', r.id)
        .eq('status', 'adiado')

      updatedRounds.push({
        rodada: r.numero_rodada,
        fusoHorario,
        firstMatch: earliestMatch.toISOString(),
        firstMatchLocal: earliestMatch.toLocaleString('pt-BR', { timeZone: fusoHorario }),
        newDeadline: newBettingDeadline,
        newDeadlineLocal: new Date(newBettingDeadline).toLocaleString('pt-BR', { timeZone: fusoHorario }),
        status: newStatus
      })
    }

    return {
      success: true,
      message: `Prazos recalculados para ${updatedRounds.length} rodada(s) considerando o fuso horário de cada campeonato.`,
      updatedRounds
    }
  } catch (err: any) {
    console.error('Error in recalculate-deadlines:', err)
    throw createError({ statusCode: 500, message: err.message || 'Erro ao recalcular prazos.' })
  }
})
