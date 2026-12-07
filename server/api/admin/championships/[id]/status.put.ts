import { serverSupabaseServiceRole } from '#supabase/server'
import { requireAdmin } from '../../../../utils/requireAdmin'
import { sendChampionshipFinishedNotifications } from '../../../../utils/pushService'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const supabase = await serverSupabaseServiceRole<any>(event)
  const id = getRouterParam(event, 'id')
  const body = await readBody(event)
  const newStatus = body?.status

  if (!id || !newStatus) {
    throw createError({ statusCode: 400, message: 'ID e status são obrigatórios.' })
  }

  const validStatuses = ['ativo', 'finalizado', 'arquivado']
  if (!validStatuses.includes(newStatus)) {
    throw createError({ statusCode: 400, message: 'Status inválido. Permitidos: ativo, finalizado, arquivado.' })
  }

  const { data: camp, error: campErr } = await supabase
    .from('campeonatos')
    .select('id, nome, apelido_grupo, status, formato, scoring_systems(regras)')
    .eq('id', id)
    .maybeSingle()

  if (campErr) {
    throw createError({ statusCode: 500, message: campErr.message })
  }

  if (!camp) {
    throw createError({ statusCode: 404, message: 'Campeonato não encontrado.' })
  }

  const { error: updateErr } = await supabase
    .from('campeonatos')
    .update({
      status: newStatus,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)

  if (updateErr) {
    throw createError({ statusCode: 500, message: updateErr.message })
  }

  let notificationsSent = 0
  if (newStatus === 'finalizado') {
    try {
      const pushRes = await sendChampionshipFinishedNotifications(supabase, camp)
      notificationsSent = pushRes.sent || 0
    } catch (pushErr) {
      console.warn('[championships/status.put] Falha não-bloqueante ao enviar push de encerramento:', pushErr)
    }
  }

  return {
    success: true,
    status: newStatus,
    notificationsSent,
  }
})

