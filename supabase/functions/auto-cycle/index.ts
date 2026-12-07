// @ts-nocheck
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-auto-cycle-secret',
}

async function getChampionshipTeamIds(sb: any, campeonatoId: string): Promise<Set<number>> {
  const { data: acessosData } = await sb
    .from('campeonato_acessos')
    .select('times(api_team_id)')
    .eq('campeonato_id', campeonatoId)
    .not('time_id', 'is', null)

  return new Set(
    acessosData
      ?.map((a: any) => Array.isArray(a.times) ? a.times[0]?.api_team_id : a.times?.api_team_id)
      .filter(Boolean) || []
  )
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  const logs: string[] = []
  const log = (m: string) => { console.log(m); logs.push(`[${new Date().toISOString()}] ${m}`) }

  try {
    // Auth via secret (optional - only enforced if env var is set)
    const secret = req.headers.get('x-auto-cycle-secret')
    const expected = Deno.env.get('AUTO_CYCLE_SECRET')
    if (expected && secret !== expected) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...cors, 'Content-Type': 'application/json' },
      })
    }

    const url = Deno.env.get('SUPABASE_URL')!
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const fdKey = Deno.env.get('FOOTBALL_DATA_KEY')!
    if (!url || !key || !fdKey) throw new Error('Missing env vars.')
    const sb = createClient(url, key)

    log('--- INICIANDO CICLO DE AUTOMACAO ---')
    const { data: camps } = await sb.from('campeonatos')
      .select('id, api_competition_code, season, max_rodadas, status, formato')
      .eq('status', 'ativo')

    if (!camps || camps.length === 0) {
      log('Nenhum campeonato ativo.')
    } else {
      for (const c of camps) {
        log(`\n>>> ${c.api_competition_code} (${c.season}) <<<`)

        // == ETAPA 1: Sync results de TODAS as rodadas abertas/fechadas ==
        log(`[${c.api_competition_code}] ETAPA 1: Sync resultados...`)
        const { data: rdsSync } = await sb.from('rodadas')
          .select('id, numero_rodada')
          .eq('campeonato_id', c.id)
          .in('status', ['aberta', 'fechada'])

        if (rdsSync && rdsSync.length > 0) {
          for (const rd of rdsSync) {
            const { data: pend } = await sb.from('partidas')
              .select('id').eq('rodada_id', rd.id).eq('status', 'agendado')
            if (!pend || pend.length === 0) {
              log(`[${c.api_competition_code}] Rd ${rd.numero_rodada}: sem pendentes.`)
              continue
            }
            log(`[${c.api_competition_code}] Rd ${rd.numero_rodada}: ${pend.length} pendentes...`)
            const apiRes = await fetch(
              `https://api.football-data.org/v4/competitions/${c.api_competition_code}/matches?matchday=${rd.numero_rodada}&season=${c.season}`,
              { headers: { 'X-Auth-Token': fdKey } }
            )
            if (apiRes.ok) {
              const apiData = await apiRes.json()
              let synced = 0
              for (const m of (apiData.matches || [])) {
                let ls = 'agendado'
                if (m.status === 'FINISHED' || m.status === 'AWARDED') ls = 'finalizado'
                else if (['POSTPONED','CANCELLED','SUSPENDED'].includes(m.status)) ls = 'adiado'
                if (ls !== 'agendado') {
                  const { error } = await sb.from('partidas').update({
                    gols_casa: m.score?.fullTime?.home ?? null,
                    gols_fora: m.score?.fullTime?.away ?? null,
                    status: ls,
                  }).eq('api_match_id', m.id).eq('rodada_id', rd.id).eq('status', 'agendado')
                  if (!error) synced++
                }
              }
              log(`[${c.api_competition_code}] Rd ${rd.numero_rodada}: ${synced} sincronizadas.`)
            } else {
              log(`[${c.api_competition_code}] ERRO API rd ${rd.numero_rodada}: HTTP ${apiRes.status}`)
            }
          }
        }

        // == ETAPA 2: Auto-Close Rounds ==
        log(`[${c.api_competition_code}] ETAPA 2: Fechando rodadas...`)
        const { data: oRds } = await sb.from('rodadas')
          .select('id, numero_rodada, status')
          .eq('campeonato_id', c.id)
          .in('status', ['aberta', 'fechada'])

        if (oRds) {
          for (const rd of oRds) {
            const { data: pts } = await sb.from('partidas')
              .select('status').eq('rodada_id', rd.id)
              .or('is_mandatory.eq.true,is_extra.eq.true')
            if (pts && pts.length > 0) {
              if (pts.every((p: any) => p.status === 'finalizado' || p.status === 'adiado')) {
                await sb.from('rodadas').update({ status: 'finalizada' }).eq('id', rd.id)
                log(`[${c.api_competition_code}] Rd ${rd.numero_rodada} FINALIZADA!`)
              }
            }
          }
        }

        // == ETAPA 2.5: Auto-Sync Calendário / Mudanças de Data ==
        log(`[${c.api_competition_code}] ETAPA 2.5: Auto-Sync Calendário...`)
        const { data: activeRds } = await sb.from('rodadas')
          .select('id, numero_rodada, status, betting_deadline, organizer_deadline')
          .eq('campeonato_id', c.id)
          .in('status', ['aguardando_escolha', 'aberta'])

        if (activeRds && activeRds.length > 0) {
          for (const rd of activeRds) {
            log(`[${c.api_competition_code}] Rd ${rd.numero_rodada}: verificando alterações de calendário...`)
            
            // Pequeno delay para evitar rate limits
            await new Promise(resolve => setTimeout(resolve, 2000))
            
            const apiRes = await fetch(
              `https://api.football-data.org/v4/competitions/${c.api_competition_code}/matches?matchday=${rd.numero_rodada}&season=${c.season}`,
              { headers: { 'X-Auth-Token': fdKey } }
            )
            if (apiRes.ok) {
              const apiData = await apiRes.json()
              const apiMatches = apiData.matches || []
              
              const { data: dbMatches } = await sb.from('partidas')
                .select('id, api_match_id, data_partida')
                .eq('rodada_id', rd.id)
              
              if (dbMatches && dbMatches.length > 0 && apiMatches.length > 0) {
                let calendarioMudou = false
                
                for (const m of apiMatches) {
                  const dbM = dbMatches.find((x: any) => x.api_match_id === m.id)
                  if (dbM) {
                    const apiDateStr = new Date(m.utcDate).toISOString()
                    const dbDateStr = new Date(dbM.data_partida).toISOString()
                    
                    if (apiDateStr !== dbDateStr) {
                      log(`[${c.api_competition_code}] Mudança detectada: Jogo ${m.homeTeam.shortName || m.homeTeam.name} x ${m.awayTeam.shortName || m.awayTeam.name} (${dbDateStr} -> ${apiDateStr})`)
                      await sb.from('partidas').update({ data_partida: apiDateStr }).eq('id', dbM.id)
                      calendarioMudou = true
                    }
                  }
                }
                
                if (calendarioMudou) {
                  const { data: newDbMatches } = await sb.from('partidas')
                    .select('data_partida, status')
                    .eq('rodada_id', rd.id)
                  
                  if (newDbMatches && newDbMatches.length > 0) {
                    const scheduledMatches = newDbMatches.filter((x: any) => x.status !== 'adiado' && x.status !== 'finalizado')
                    const activeMatches = newDbMatches.filter((x: any) => x.status !== 'adiado')
                    const targetMatches = scheduledMatches.length > 0 ? scheduledMatches : (activeMatches.length > 0 ? activeMatches : newDbMatches)
                    const sorted = [...targetMatches].sort((a: any, b: any) => new Date(a.data_partida).getTime() - new Date(b.data_partida).getTime())
                    const fmd = new Date(sorted[0].data_partida)
                    
                    const isCopaMataMata = c.formato === 'copa' && rd.numero_rodada > 3
                    const deadlineHours = isCopaMataMata ? 2 : 1
                    
                    const bd = new Date(fmd.getTime() - deadlineHours * 3600000).toISOString()
                    const od = new Date(fmd.getTime() - deadlineHours * 3600000).toISOString()
                    
                    await sb.from('rodadas').update({
                      betting_deadline: bd,
                      organizer_deadline: od,
                      calendario_alterado: true
                    }).eq('id', rd.id)

                    // Regra: Atualiza a data_partida dos jogos adiados para o 1º jogo ativo da rodada
                    await sb.from('partidas').update({
                      data_partida: fmd.toISOString()
                    }).eq('rodada_id', rd.id).eq('status', 'adiado')
                    
                    log(`[${c.api_competition_code}] Prazos da Rd ${rd.numero_rodada} recalculados e Alerta ativado! Novo fechamento: ${bd}`)
                  }
                }
              }
            } else {
              log(`[${c.api_competition_code}] ERRO API rd ${rd.numero_rodada} no sync calendário: HTTP ${apiRes.status}`)
            }
          }
        }

        // == ETAPA 3: Transicoes de status ==
        // Regra: se o organizador não escolheu os extras até o deadline, o sistema auto-seleciona
        log(`[${c.api_competition_code}] ETAPA 3: Transicoes...`)
        const now = new Date().toISOString()
        const { data: trRds } = await sb.from('rodadas')
          .select('id, numero_rodada, status, organizer_deadline, betting_deadline, required_extra_games')
          .eq('campeonato_id', c.id)
          .in('status', ['aguardando_escolha', 'aberta'])

        if (trRds) {
          for (const r of trRds) {
            if (r.status === 'aberta' && now >= r.betting_deadline) {
              await sb.from('rodadas').update({ status: 'fechada' }).eq('id', r.id)
              log(`[${c.api_competition_code}] Palpites encerrados rd ${r.numero_rodada}.`)
            }
            // Fallback: organizador não escolheu a tempo → sistema auto-seleciona extras
            if (c.formato !== 'copa' && r.status === 'aguardando_escolha' && now >= r.organizer_deadline) {
              log(`[${c.api_competition_code}] ⚡ Organizador não escolheu rd ${r.numero_rodada}. Auto-seleção (fallback)...`)
              const utids = await getChampionshipTeamIds(sb, c.id)
              const { data: roundMatches } = await sb
                .from('partidas')
                .select('id, api_team_home_id, api_team_away_id, status, is_mandatory, is_extra')
                .eq('rodada_id', r.id)

              let confrontations = 0
              const normalizedMatches = (roundMatches || []).map((p: any) => ({ ...p }))
              for (const p of normalizedMatches) {
                const shouldBeMandatory = r.numero_rodada === c.max_rodadas || utids.has(p.api_team_home_id) || utids.has(p.api_team_away_id)
                if (utids.has(p.api_team_home_id) && utids.has(p.api_team_away_id)) {
                  confrontations++
                }
                const nextExtra = shouldBeMandatory ? false : p.is_extra
                if (p.is_mandatory !== shouldBeMandatory || p.is_extra !== nextExtra) {
                  await sb.from('partidas').update({
                    is_mandatory: shouldBeMandatory,
                    is_extra: nextExtra
                  }).eq('id', p.id)
                  p.is_mandatory = shouldBeMandatory
                  p.is_extra = nextExtra
                }
              }

              const requiredExtras = r.numero_rodada === c.max_rodadas ? 0 : 1 + confrontations
              const currentExtras = normalizedMatches.filter((p: any) => p.is_extra && !p.is_mandatory)
              const falta = Math.max(0, requiredExtras - currentExtras.length)

              if (falta > 0) {
                const available = normalizedMatches.filter((p: any) => !p.is_mandatory && !p.is_extra)
                const scheduled = available.filter((p: any) => p.status === 'agendado').sort(() => 0.5 - Math.random())
                const others = available.filter((p: any) => p.status !== 'agendado').sort(() => 0.5 - Math.random())
                const sel = [...scheduled, ...others].slice(0, falta)
                for (const x of sel) {
                  await sb.from('partidas').update({ is_extra: true }).eq('id', x.id)
                }
                log(`[${c.api_competition_code}] ${sel.length} jogos extras selecionados aleatoriamente (meta=${requiredExtras}).`)
              } else {
                log(`[${c.api_competition_code}] Extras já escolhidos (${currentExtras.length}/${requiredExtras}).`)
              }

              await sb.from('rodadas').update({ 
                status: 'aberta',
                required_extra_games: requiredExtras,
                extras_escolhidos_tipo: 'sistema',
                extras_escolhidos_em: new Date().toISOString()
              }).eq('id', r.id)
              log(`[${c.api_competition_code}] Rd ${r.numero_rodada} ABERTA (fallback auto-seleção sistema).`)
            }
          }
        }

        // == ETAPA 4: Import Next Round ==
        log(`[${c.api_competition_code}] ETAPA 4: Proxima rodada...`)
        const { data: maxR } = await sb.from('rodadas')
          .select('numero_rodada, status')
          .eq('campeonato_id', c.id)
          .order('numero_rodada', { ascending: false }).limit(1)

        if (maxR && maxR.length > 0 && (maxR[0].status === 'finalizada' || maxR[0].status === 'fechada')) {
          const next = maxR[0].numero_rodada + 1
          const isPrevClosed = maxR[0].status === 'fechada'
          if (next <= c.max_rodadas) {
            log(`[${c.api_competition_code}] Verificando importação da rd ${next} (rd anterior: ${maxR[0].status})...`)
            const res = await fetch(
              `https://api.football-data.org/v4/competitions/${c.api_competition_code}/matches?matchday=${next}&season=${c.season}`,
              { headers: { 'X-Auth-Token': fdKey } }
            )
            if (res.ok) {
              const d = await res.json()
              if (d.matches && d.matches.length > 0) {
                const utids = await getChampionshipTeamIds(sb, c.id)
                let mc = 0
                let confrontations = 0
                const mp = d.matches.map((m: any) => {
                  let im = c.formato === 'copa' || next === c.max_rodadas || utids.has(m.homeTeam.id) || utids.has(m.awayTeam.id)
                  if (im) mc++
                  if (utids.has(m.homeTeam.id) && utids.has(m.awayTeam.id)) {
                    confrontations++
                  }
                  return { ...m, is_mandatory: im }
                })
                const re = (c.formato === 'copa' || next === c.max_rodadas) ? 0 : 1 + confrontations

                // Ignora jogos adiados e já finalizados no cálculo do prazo de fechamento
                const scheduledMatches = mp.filter((m: any) => !['POSTPONED', 'CANCELLED', 'SUSPENDED', 'FINISHED', 'AWARDED'].includes(m.status))
                const nonPostponedMatches = mp.filter((m: any) => !['POSTPONED', 'CANCELLED', 'SUSPENDED'].includes(m.status))
                const validMatchesForDeadline = scheduledMatches.length > 0
                  ? scheduledMatches
                  : (nonPostponedMatches.length > 0 ? nonPostponedMatches : mp)
                const sm = [...validMatchesForDeadline].sort((a: any, b: any) => new Date(a.utcDate).getTime() - new Date(b.utcDate).getTime())
                const fmd = new Date(sm[0].utcDate)

                // Se a rodada anterior ainda está 'fechada' (jogos rolando), só antecipa a próxima se o 1º jogo estiver a <= 72h
                const hoursUntilNext = (fmd.getTime() - Date.now()) / 3600000
                if (isPrevClosed && hoursUntilNext > 72) {
                  log(`[${c.api_competition_code}] Rd ${next} ainda distante (${hoursUntilNext.toFixed(1)}h > 72h) enquanto Rd ${maxR[0].numero_rodada} segue fechada. Aguardando.`)
                  continue
                }

                // Copa Deadline: 2h mata-mata (rd > 3), 1h groups
                const isCopaMataMata = c.formato === 'copa' && next > 3
                const deadlineHours = isCopaMataMata ? 2 : 1
                const bd = new Date(fmd.getTime() - deadlineHours * 3600000).toISOString()
                // Prazo organizador: 1h antes do 1º jogo (se não escolher, sistema auto-seleciona)
                const od = new Date(fmd.getTime() - deadlineHours * 3600000).toISOString()
                
                const { data: oid } = await sb.rpc('get_organizer_for_round', { p_numero_rodada: next, p_campeonato_id: c.id })
                if (oid) {
                  // Phase/Multiplier logic (static for simplified sync)
                  let fase = 'grupos'
                  let mult = 1.0
                  if (c.formato === 'copa') {
                    if (next === 4) { fase = 'oitavas'; mult = 1.0 }
                    else if (next === 5) { fase = 'quartas'; mult = 1.5 }
                    else if (next === 6) { fase = 'semifinal'; mult = 2.0 }
                    else if (next === 7) { fase = 'final'; mult = 3.0 }
                  }

                  const { data: nr } = await sb.from('rodadas').insert({
                    numero_rodada: next, campeonato_id: c.id,
                    status: (c.formato === 'copa' || next === c.max_rodadas) ? 'aberta' : 'aguardando_escolha',
                    organizer_id: oid, organizer_deadline: od,
                    betting_deadline: bd, required_extra_games: re,
                    fase, multiplicador: mult,
                  }).select('id').single()
                  if (nr) {
                    let ins = 0
                    for (const m of mp) {
                      let ls = 'agendado'
                      if (m.status === 'FINISHED' || m.status === 'AWARDED') ls = 'finalizado'
                      else if (m.status === 'POSTPONED' || m.status === 'CANCELLED') ls = 'adiado'
                      const matchDateToSave = (ls === 'adiado') ? fmd.toISOString() : m.utcDate
                      const { error } = await sb.from('partidas').upsert({
                        api_match_id: m.id, rodada_id: nr.id,
                        time_casa: m.homeTeam.shortName || m.homeTeam.name,
                        time_fora: m.awayTeam.shortName || m.awayTeam.name,
                        api_team_home_id: m.homeTeam.id, api_team_away_id: m.awayTeam.id,
                        gols_casa: m.score?.fullTime?.home ?? null,
                        gols_fora: m.score?.fullTime?.away ?? null,
                        status: ls, data_partida: matchDateToSave, is_mandatory: m.is_mandatory,
                      }, { onConflict: 'api_match_id,rodada_id' })
                      if (!error) ins++
                    }
                    log(`[${c.api_competition_code}] Rd ${next} CRIADA com ${ins} partidas.`)
                  }
                } else { log(`[${c.api_competition_code}] ERRO: sem organizador rd ${next}.`) }
              } else { log(`[${c.api_competition_code}] API: 0 partidas para rd ${next}.`) }
            } else { log(`[${c.api_competition_code}] ERRO API rd ${next}: HTTP ${res.status}`) }
          } else if (maxR[0].numero_rodada >= c.max_rodadas && maxR[0].status === 'finalizada') {
            if (c.formato === 'copa') {
              log(`[${c.api_competition_code}] Todas as rodadas da Copa concluídas. Aguardando finalização manual do Admin após apuração dos Palpites Especiais.`)
            } else {
              const { data: openEarlierRounds } = await sb.from('rodadas')
                .select('id, numero_rodada, status')
                .eq('campeonato_id', c.id)
                .in('status', ['aguardando_escolha', 'aberta', 'fechada'])

              if (!openEarlierRounds || openEarlierRounds.length === 0) {
                await sb.from('campeonatos')
                  .update({ status: 'finalizado', updated_at: new Date().toISOString() })
                  .eq('id', c.id)
                log(`[${c.api_competition_code}] 🏆 CAMPEONATO FINALIZADO AUTOMATICAMENTE! Todas as ${c.max_rodadas} rodadas concluídas.`)
              } else {
                const pendList = openEarlierRounds.map((r: any) => `R${r.numero_rodada}(${r.status})`).join(', ')
                log(`[${c.api_competition_code}] Max rodadas atingido, mas há rodadas anteriores pendentes: ${pendList}.`)
              }
            }
          } else {
            log(`[${c.api_competition_code}] Max rodadas atingido (Rd ${maxR[0].numero_rodada}: ${maxR[0].status}).`)
          }
        } else if (maxR && maxR.length > 0) {
          log(`[${c.api_competition_code}] Rd ${maxR[0].numero_rodada} status '${maxR[0].status}'. Aguardando.`)
        }
      }
    }

    // Dispara processamento de notificações push no backend Nuxt/Vercel
    try {
      const webhookToken = Deno.env.get('PUSH_WEBHOOK_TOKEN') || Deno.env.get('CRON_SECRET') || key
      const pushRes = await fetch('https://mais-bet.vercel.app/api/push/process-cycle', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${webhookToken}`,
        },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(8000),
      })
      if (pushRes.ok) {
        const pushJson = await pushRes.json()
        log(`[PUSH] Ciclo processado: ${pushJson.notificationsSent || 0} notificação(ões) enviada(s).`)
      } else {
        log(`[PUSH] Aviso HTTP ${pushRes.status} ao acionar process-cycle.`)
      }
    } catch (pushErr: any) {
      log(`[PUSH] Falha não-bloqueante ao acionar process-cycle: ${pushErr?.message || pushErr}`)
    }

    log('--- CICLO CONCLUIDO ---')
    await sb.from('cron_logs').insert({ content: logs.join('\n') })
    return new Response(JSON.stringify({ success: true, logs }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    })
  } catch (error: any) {
    const em = error.message || 'Erro interno.'
    console.error(error)
    logs.push(`[ERRO CRITICO] ${em}`)
    try {
      const sb2 = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
      await sb2.from('cron_logs').insert({ content: logs.join('\n') })
    } catch (_) {}
    return new Response(JSON.stringify({ error: em, logs }), {
      headers: { ...cors, 'Content-Type': 'application/json' }, status: 400,
    })
  }
})
