import { createError } from 'h3'
import { serverSupabaseClient } from '#supabase/server'

export default defineCachedEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const FOOTBALL_DATA_KEY = process.env.FOOTBALL_DATA_KEY

  if (!FOOTBALL_DATA_KEY) {
    throw createError({
      statusCode: 500,
      message: 'FOOTBALL_DATA_KEY não configurada no servidor.'
    })
  }

  try {
    const query = getQuery(event)
    const api_competition_code = String(query.api_competition_code || 'BSA')
    const season = query.season ? String(query.season) : ''
    const campeonato_id = query.campeonato_id ? String(query.campeonato_id) : ''
    const seasonQuery = season ? `?season=${season}` : ''

    const response = await fetch(`https://api.football-data.org/v4/competitions/${api_competition_code}/standings${seasonQuery}`, {
      headers: {
        'X-Auth-Token': FOOTBALL_DATA_KEY
      }
    })

    if (!response.ok) {
      throw createError({
        statusCode: response.status,
        message: 'Erro ao buscar dados da API externa'
      })
    }

    const data = await response.json()
    
    // Buscar nomes customizados locais no banco de dados
    const supabase = await serverSupabaseClient<any>(event)
    const { data: localTimes } = await supabase
      .from('times')
      .select('api_team_id, nome')

    const customNamesMap = new Map<number, string>()
    if (localTimes) {
      localTimes.forEach((t: any) => {
        customNamesMap.set(t.api_team_id, t.nome)
      })
    }

    // Buscar partidas finalizadas DESTE campeonato/temporada para calcular 'form' (últimas 5 partidas) se a API externa vier nula
    let scopedRoundIds: string[] = []
    if (campeonato_id) {
      const { data: rds } = await supabase
        .from('rodadas')
        .select('id')
        .eq('campeonato_id', campeonato_id)
      scopedRoundIds = (rds || []).map((r: any) => r.id)
    } else if (season) {
      const { data: camps } = await supabase
        .from('campeonatos')
        .select('id')
        .eq('api_competition_code', api_competition_code)
        .eq('season', Number(season))
      const campIds = (camps || []).map((c: any) => c.id)
      if (campIds.length > 0) {
        const { data: rds } = await supabase
          .from('rodadas')
          .select('id')
          .in('campeonato_id', campIds)
        scopedRoundIds = (rds || []).map((r: any) => r.id)
      }
    }

    const { data: finishedMatches } = scopedRoundIds.length > 0
      ? await supabase
          .from('partidas')
          .select('api_team_home_id, api_team_away_id, gols_casa, gols_fora, data_partida')
          .eq('status', 'finalizado')
          .in('rodada_id', scopedRoundIds)
          .order('data_partida', { ascending: false })
      : { data: [] as any[] }

    const teamFormsMap = new Map<number, string[]>()
    if (finishedMatches) {
      finishedMatches.forEach((m: any) => {
        const homeId = m.api_team_home_id
        const awayId = m.api_team_away_id
        if (homeId && (!teamFormsMap.has(homeId) || teamFormsMap.get(homeId)!.length < 5)) {
          const res = m.gols_casa > m.gols_fora ? 'W' : m.gols_casa === m.gols_fora ? 'D' : 'L'
          if (!teamFormsMap.has(homeId)) teamFormsMap.set(homeId, [])
          teamFormsMap.get(homeId)!.push(res)
        }
        if (awayId && (!teamFormsMap.has(awayId) || teamFormsMap.get(awayId)!.length < 5)) {
          const res = m.gols_fora > m.gols_casa ? 'W' : m.gols_fora === m.gols_casa ? 'D' : 'L'
          if (!teamFormsMap.has(awayId)) teamFormsMap.set(awayId, [])
          teamFormsMap.get(awayId)!.push(res)
        }
      })
    }

    const totalStandings = data.standings?.filter((s:any) => s.type === 'TOTAL') || []
    
    // Retornamos agrupado, pois Copas têm múltiplos grupos, enquanto Ligas têm 1 grupo principal
    return {
      competition: data.competition.name,
      season: data.filters.season || data.season?.startDate?.substring(0,4),
      standings: totalStandings.map((stdg: any) => ({
        group: stdg.group, // Nullable string como "GROUP_A"
        table: stdg.table.map((item: any) => {
          const customName = customNamesMap.get(item.team.id)
          const computedForm = item.form || teamFormsMap.get(item.team.id)?.join(',') || ''
          return {
            position: item.position,
            team: {
              id: item.team.id,
              name: customName || item.team.shortName || item.team.name,
              tla: item.team.tla,
              crest: item.team.crest
            },
            playedGames: item.playedGames,
            won: item.won,
            draw: item.draw,
            lost: item.lost,
            points: item.points,
            goalsFor: item.goalsFor,
            goalsAgainst: item.goalsAgainst,
            goalDifference: item.goalDifference,
            form: computedForm // Ex: W,D,L,W,W
          }
        })
      }))
    }
  } catch (err: any) {
    console.error('Erro standings api:', err)
    throw createError({
      statusCode: 500,
      message: 'Falha interna ao processar classificação'
    })
  }
}, {
  maxAge: 3 * 60, // 3 minutos (reduzido para atualização rápida)
  name: 'getStandings',
  getKey: (event) => {
    const query = getQuery(event)
    const code = String(query.api_competition_code || 'BSA')
    const season = String(query.season || '')
    const campId = String(query.campeonato_id || '')
    // Se forçar atualização via botão ou polling com refresh/force/t, ignora o cache do Nitro
    if (query.refresh === 'true' || query.force === 'true' || query.t) {
      return `standings-${code}-${season}-${campId}-${query.t || Date.now()}`
    }
    return `standings-${code}-${season}-${campId}`
  }
})
