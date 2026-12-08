import { serverSupabaseServiceRole, serverSupabaseClient } from '#supabase/server'
import { requireAdmin } from '../../utils/requireAdmin'

/**
 * POST /api/admin/start-championship
 * 
 * Inicia o bolão automaticamente:
 * 1. Consulta a API Football-Data para descobrir a rodada atual
 * 2. Importa rodadas passadas como 'finalizada' (com placares)
 * 3. Importa a rodada atual como 'aguardando_escolha'
 */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const supabase = await serverSupabaseServiceRole<any>(event)
  const client = await serverSupabaseClient(event)
  
  let adminUserId: string | null = null
  try {
    const { data: { user } } = await client.auth.getUser()
    adminUserId = user?.id || null
  } catch (err) {
    console.warn('[start-championship] Não foi possível obter o ID do admin para fallback:', err)
  }

  const FOOTBALL_DATA_KEY = process.env.FOOTBALL_DATA_KEY
  if (!FOOTBALL_DATA_KEY) {
    throw createError({ statusCode: 500, message: 'A chave FOOTBALL_DATA_KEY não está configurada no servidor.' })
  }

  const body = await readBody(event)
  const campeonato_id = body?.campeonato_id

  if (!campeonato_id) {
    throw createError({ statusCode: 400, message: 'O ID do campeonato é obrigatório (campeonato_id).' })
  }

  // Obter detalhes do campeonato para construir a request
  const { data: campeonato } = await supabase
    .from('campeonatos')
    .select('nome, api_competition_code, season, max_rodadas, formato, status')
    .eq('id', campeonato_id)
    .single()

  if (!campeonato) {
    throw createError({ statusCode: 404, message: 'Campeonato não encontrado.' })
  }

  const { nome, api_competition_code, season, max_rodadas, formato, status: campStatus } = campeonato

  // Detecção centralizada de Copa
  const COPA_CODES = ['WC', 'EC', 'CAF', 'AFC', 'CONC', 'OFC', 'CAN', 'CLI', 'CWC']
  const COPA_NAME_KEYWORDS = ['world cup', 'copa do mundo', 'copa mundial', 'copa america', 'eurocopa', 'nations cup', 'african cup', 'gold cup', 'continental']
  const isCopa = formato === 'copa' || 
    (formato !== 'liga' && (
      COPA_CODES.some(c => api_competition_code.toUpperCase() === c || api_competition_code.toUpperCase().startsWith(c)) || 
      COPA_NAME_KEYWORDS.some(k => (nome || '').toLowerCase().includes(k))
    ))

  // Verificar rodadas já existentes (permite retomada se ainda estiver em 'rascunho')
  const { data: existingRoundsData } = await supabase
    .from('rodadas')
    .select('numero_rodada')
    .eq('campeonato_id', campeonato_id)

  const existingRoundNumbers = new Set<number>(
    (existingRoundsData || []).map((r: any) => Number(r.numero_rodada))
  )

  if (existingRoundNumbers.size > 0 && campStatus !== 'rascunho') {
    throw createError({ statusCode: 409, message: 'Este campeonato já foi iniciado! Já existem rodadas nele.' })
  }

  console.log(`[start-championship] Iniciando campeonato ${campeonato_id} | code=${api_competition_code} season=${season} max_rodadas=${max_rodadas}`)

  try {
    // 1. Descobrir a rodada atual do Campeonato
    const competitionRes = await fetch(`https://api.football-data.org/v4/competitions/${api_competition_code}`, {
      headers: { 'X-Auth-Token': FOOTBALL_DATA_KEY }
    })

    if (!competitionRes.ok) {
      const errorText = await competitionRes.text()
      throw createError({ statusCode: competitionRes.status, message: `Erro ao consultar competição: ${errorText}` })
    }

    const competitionData = await competitionRes.json()
    const apiSeasonYear = competitionData.currentSeason?.startDate
      ? parseInt(String(competitionData.currentSeason.startDate).slice(0, 4))
      : null

    const matchingSeason =
      (competitionData.seasons || []).find(
        (s: any) => s.startDate && parseInt(String(s.startDate).slice(0, 4)) === Number(season)
      ) || (apiSeasonYear === Number(season) ? competitionData.currentSeason : null)

    let resolvedStartDate: string | null = matchingSeason?.startDate
      ? String(matchingSeason.startDate).slice(0, 10)
      : null
    let resolvedEndDate: string | null = matchingSeason?.endDate
      ? String(matchingSeason.endDate).slice(0, 10)
      : null
    let effectiveMaxRodadas: number = Number(max_rodadas) || 38

    let currentMatchday: number = competitionData.currentSeason?.currentMatchday || 1
    if (apiSeasonYear && Number(season) > apiSeasonYear) {
      // Se o admin cadastrou uma temporada futura (ex: 2027 enquanto API ainda aponta 2026),
      // evita importar 38 rodadas históricas da temporada anterior.
      currentMatchday = 1
    }
    console.log(`[start-championship] Rodada atual calculada: ${currentMatchday} (apiSeasonYear=${apiSeasonYear}, targetSeason=${season})`)

    const roundsToImport: number[] = []
    for (let md = 1; md <= currentMatchday; md++) {
      if (!existingRoundNumbers.has(md)) {
        roundsToImport.push(md)
      }
    }

    // 1.4 Para ligas, consultar calendário completo da temporada para validar max_rodadas e datas oficiais (não-bloqueante)
    if (!isCopa) {
      try {
        const allMatchesRes = await fetch(
          `https://api.football-data.org/v4/competitions/${api_competition_code}/matches?season=${season}`,
          { headers: { 'X-Auth-Token': FOOTBALL_DATA_KEY } }
        )
        if (allMatchesRes.ok) {
          const allMatchesData = await allMatchesRes.json()
          const allMatches = allMatchesData.matches || []
          if (allMatches.length > 0) {
            const apiMaxMatchday = Math.max(
              ...allMatches.map((m: any) => Number(m.matchday) || 0)
            )
            if (apiMaxMatchday > 0 && apiMaxMatchday !== effectiveMaxRodadas) {
              console.log(
                `[start-championship] Ajustando max_rodadas automaticamente pela API: ${effectiveMaxRodadas} -> ${apiMaxMatchday}`
              )
              effectiveMaxRodadas = apiMaxMatchday
            }

            if (!resolvedStartDate || !resolvedEndDate) {
              const validTimestamps = allMatches
                .map((m: any) => (m.utcDate ? new Date(m.utcDate).getTime() : NaN))
                .filter((ts: number) => !Number.isNaN(ts))
                .sort((a: number, b: number) => a - b)

              if (validTimestamps.length > 0) {
                if (!resolvedStartDate) {
                  resolvedStartDate = new Date(validTimestamps[0]!).toISOString().slice(0, 10)
                }
                if (!resolvedEndDate) {
                  resolvedEndDate = new Date(validTimestamps[validTimestamps.length - 1]!).toISOString().slice(0, 10)
                }
              }
            }
          }
        }
      } catch (seasonMetaErr) {
        console.warn('[start-championship] Warn: falha ao consultar calendário completo da temporada (não-bloqueante):', seasonMetaErr)
      }
    }

    // 1.5 Auto-sync escudos dos times desta temporada
    try {
      const seasonQuery = season ? `?season=${season}` : ''
      let teamsRes = await fetch(
        `https://api.football-data.org/v4/competitions/${api_competition_code}/teams${seasonQuery}`,
        { headers: { 'X-Auth-Token': FOOTBALL_DATA_KEY } }
      )
      if (!teamsRes.ok && seasonQuery) {
        teamsRes = await fetch(
          `https://api.football-data.org/v4/competitions/${api_competition_code}/teams`,
          { headers: { 'X-Auth-Token': FOOTBALL_DATA_KEY } }
        )
      }
      if (teamsRes.ok) {
        const teamsData = await teamsRes.json()
        const teams = teamsData.teams || []
        for (const team of teams) {
          const teamName = team.shortName || team.name || 'Desconhecido'
          const { data: existing } = await supabase
            .from('times')
            .select('id')
            .eq('api_team_id', team.id)
            .maybeSingle()

          if (existing) {
            await supabase.from('times')
              .update({ escudo_url: team.crest })
              .eq('id', existing.id)
          } else {
            await supabase.from('times')
              .insert({ api_team_id: team.id, escudo_url: team.crest || null, nome: teamName })
          }
        }
        console.log(`[start-championship] Synced ${teams.length} team crests for ${api_competition_code}`)
      }
      // Só aguarda rate limit se ainda houver múltiplas rodadas para buscar em sequência
      if (roundsToImport.length > 1) {
        await new Promise(resolve => setTimeout(resolve, 6500))
      }
    } catch (e) {
      console.warn('[start-championship] Warn: falha ao sincronizar escudos (não-bloqueante):', e)
    }

    // Buscar participantes DESTE campeonato específico via campeonato_acessos
    const { data: acessosData, count: totalParticipants } = await supabase
      .from('campeonato_acessos')
      .select('time_id, times(api_team_id)', { count: 'exact' })
      .eq('campeonato_id', campeonato_id)
      .not('time_id', 'is', null)

    const userTeamIds = new Set(
      acessosData?.map((a: any) => a.times?.api_team_id).filter(Boolean) || []
    )

    const results: Array<{ round: number; status: string; matches: number }> = []

    // 3. Loop: importar apenas rodadas faltantes de 1 até currentMatchday
    for (let idx = 0; idx < roundsToImport.length; idx++) {
      const matchday = roundsToImport[idx]!
      const isCurrentRound = matchday === currentMatchday
      const isPastRound = !isCurrentRound

      // Rate limit: delay de 6.5s entre chamadas (exceto a primeira)
      if (idx > 0) {
        await new Promise(resolve => setTimeout(resolve, 6500))
      }

      // Buscar partidas da API com a season específica
      const res = await fetch(
        `https://api.football-data.org/v4/competitions/${api_competition_code}/matches?matchday=${matchday}&season=${season}`,
        { headers: { 'X-Auth-Token': FOOTBALL_DATA_KEY } }
      )

      if (!res.ok) {
        console.error(`Erro ao buscar rodada ${matchday}: ${res.status}`)
        results.push({ round: matchday, status: 'erro', matches: 0 })
        continue
      }

      const data = await res.json()
      const matches = data.matches || []

      if (matches.length === 0) {
        results.push({ round: matchday, status: 'vazia', matches: 0 })
        continue
      }

      // Calcular jogos obrigatórios
      let mandatoryCount = 0
      const matchesProcessed = matches.map((m: any) => {
        let is_mandatory = false
        if (isCopa || matchday === effectiveMaxRodadas) {
          is_mandatory = true
        } else if (userTeamIds.has(m.homeTeam.id) || userTeamIds.has(m.awayTeam.id)) {
          is_mandatory = true
        }
        if (is_mandatory) mandatoryCount++
        return { ...m, is_mandatory }
      })

      // Regra: "dois jogos extras" + 1 por confronto direto entre times dos participantes
      let confrontations = 0
      matchesProcessed.forEach((m: any) => {
        if (userTeamIds.has(m.homeTeam.id) && userTeamIds.has(m.awayTeam.id)) {
          confrontations++
        }
      })
      const requiredExtras = (isCopa || matchday === effectiveMaxRodadas)
        ? 0
        : 1 + confrontations

      // Calcular deadlines (excluindo adiados)
      const nonPostponedMatches = matchesProcessed.filter((m: any) => !['POSTPONED', 'CANCELLED', 'SUSPENDED'].includes(m.status))
      const validMatchesForDeadline = nonPostponedMatches.length > 0 ? nonPostponedMatches : matchesProcessed
      const sortedMatches = [...validMatchesForDeadline].sort(
        (a, b) => new Date(a.utcDate).getTime() - new Date(b.utcDate).getTime()
      )
      const firstMatchDate = new Date(sortedMatches[0].utcDate)
      
      const isCopaMataMata = isCopa && matchday > 3
      const deadlineHours = isCopaMataMata ? 2 : 1
      const bettingDeadline = new Date(firstMatchDate.getTime() - deadlineHours * 3600000).toISOString()
      const organizerDeadline = new Date(firstMatchDate.getTime() - deadlineHours * 3600000).toISOString() // Prazo organizador: se não escolher, sistema auto-seleciona

      // Calcular organizador (apenas para rodada atual e futuras)
      let organizerId: string | null = null
      if (!isPastRound) {
        const { data: orgData, error: orgError } = await supabase.rpc('get_organizer_for_round', {
          p_numero_rodada: matchday,
          p_campeonato_id: campeonato_id
        })

        if (orgError) {
          console.error(`[start-championship] Erro no RPC organizador rodada ${matchday}:`, orgError.message)
        } else {
          organizerId = orgData
        }

        if (!organizerId) {
          console.warn(`[start-championship] Sem organizador para rodada ${matchday}, tentando buscar participante como fallback`)
          // Fallback: buscar qualquer participante não-admin
          const { data: acessosList } = await supabase
            .from('campeonato_acessos')
            .select('email')
            .eq('campeonato_id', campeonato_id)

          if (acessosList && acessosList.length > 0) {
            const emails = acessosList.map((a: any) => a.email.toLowerCase())
            const { data: fbUser } = await supabase
              .from('usuarios')
              .select('id')
              .in('email', emails)
              .eq('is_admin', false)
              .limit(1)
              .maybeSingle()
            organizerId = fbUser?.id || null
          }
        }
      } else {
        // Para rodadas passadas, pegar qualquer organizador válido (não é crítico)
        const { data: orgData } = await supabase.rpc('get_organizer_for_round', {
          p_numero_rodada: matchday,
          p_campeonato_id: campeonato_id
        })
        organizerId = orgData || null
        
        // Se mesmo assim não tiver, buscar fallback não-admin
        if (!organizerId) {
          const { data: acessosList } = await supabase
            .from('campeonato_acessos')
            .select('email')
            .eq('campeonato_id', campeonato_id)

          if (acessosList && acessosList.length > 0) {
            const emails = acessosList.map((a: any) => a.email.toLowerCase())
            const { data: fbUser } = await supabase
              .from('usuarios')
              .select('id')
              .in('email', emails)
              .eq('is_admin', false)
              .limit(1)
              .maybeSingle()
            organizerId = fbUser?.id || null
          }
        }
      }

      console.log(`[start-championship] Rodada ${matchday}: organizador=${organizerId}, status=${isPastRound ? 'finalizada' : 'atual'}`)

      // Determinar status da rodada
      let roundStatus: string
      if (isPastRound) {
        roundStatus = 'finalizada'
      } else if (isCopa || matchday === effectiveMaxRodadas) {
        roundStatus = 'aberta'
      } else {
        roundStatus = 'aguardando_escolha'
      }

      // Inserir rodada
      const { data: newRodada, error: rodadaError } = await supabase
        .from('rodadas')
        .insert({
          numero_rodada: matchday,
          campeonato_id: campeonato_id,
          status: roundStatus,
          organizer_id: organizerId,
          organizer_deadline: organizerDeadline,
          betting_deadline: bettingDeadline,
          required_extra_games: requiredExtras
        })
        .select('id')
        .single()

      if (rodadaError) {
        console.error(`[start-championship] Erro ao criar rodada ${matchday}:`, rodadaError.message, rodadaError.details)
        results.push({ round: matchday, status: 'erro_db', matches: 0 })
        continue
      }

      console.log(`[start-championship] Rodada ${matchday} criada com ID: ${newRodada.id}`)

      // Inserir partidas
      let insertedCount = 0
      for (const m of matchesProcessed) {
        let localStatus: string = 'agendado'
        if (m.status === 'FINISHED' || m.status === 'AWARDED') localStatus = 'finalizado'
        if (m.status === 'POSTPONED' || m.status === 'CANCELLED') localStatus = 'adiado'

        // Para rodadas passadas, forçar finalizado se tiver placar
        if (isPastRound && m.score?.fullTime?.home !== null && m.score?.fullTime?.away !== null) {
          localStatus = 'finalizado'
        }

        const matchDateToSave = (localStatus === 'adiado') ? firstMatchDate.toISOString() : m.utcDate

        const matchData = {
          api_match_id: m.id,
          rodada_id: newRodada.id,
          time_casa: m.homeTeam.shortName || m.homeTeam.name,
          time_fora: m.awayTeam.shortName || m.awayTeam.name,
          api_team_home_id: m.homeTeam.id,
          api_team_away_id: m.awayTeam.id,
          gols_casa: m.score?.fullTime?.home ?? null,
          gols_fora: m.score?.fullTime?.away ?? null,
          status: localStatus,
          data_partida: matchDateToSave,
          is_mandatory: m.is_mandatory
        }

        const { error } = await supabase
          .from('partidas')
          .upsert(matchData, { onConflict: 'api_match_id,rodada_id' })

        if (!error) insertedCount++
      }

      results.push({
        round: matchday,
        status: roundStatus,
        matches: insertedCount
      })
    }

    const successCount = results.filter(r => !r.status.startsWith('erro')).length
    const errorCount = results.filter(r => r.status.startsWith('erro')).length
    const totalRoundsReady = successCount + existingRoundNumbers.size

    const maxRodadasAdjusted = effectiveMaxRodadas !== Number(max_rodadas)

    if (totalRoundsReady > 0) {
      await supabase
        .from('campeonatos')
        .update({
          status: 'ativo',
          updated_at: new Date().toISOString(),
          ...(resolvedStartDate ? { start_date: resolvedStartDate } : {}),
          ...(resolvedEndDate ? { end_date: resolvedEndDate } : {}),
          ...(maxRodadasAdjusted ? { max_rodadas: effectiveMaxRodadas } : {})
        })
        .eq('id', campeonato_id)
    }

    console.log(`[start-championship] Concluído: ${successCount} rodadas importadas (${existingRoundNumbers.size} já existiam), ${errorCount} erros`)

    const adjustedSuffix = maxRodadasAdjusted
      ? ` Total de rodadas ajustado para ${effectiveMaxRodadas} conforme calendário da API.`
      : ''

    return {
      success: totalRoundsReady > 0,
      currentMatchday,
      totalRoundsImported: totalRoundsReady,
      totalErrors: errorCount,
      activeRound: currentMatchday,
      maxRodadas: effectiveMaxRodadas,
      startDate: resolvedStartDate,
      endDate: resolvedEndDate,
      details: results,
      message: totalRoundsReady > 0
        ? `Bolão iniciado! ${results.filter(r => r.status === 'finalizada').length} rodadas históricas + Rodada ${currentMatchday} ativa.${adjustedSuffix}`
        : `Falha ao importar rodadas. ${errorCount} erros encontrados. Verifique os logs do servidor.`
    }

  } catch (err: any) {
    console.error('Error in /api/admin/start-championship:', err)
    throw createError({
      statusCode: err.statusCode || 500,
      message: err.message || 'Internal Server Error'
    })
  }
})
