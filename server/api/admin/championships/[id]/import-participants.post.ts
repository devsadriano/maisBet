import { serverSupabaseServiceRole } from '#supabase/server'
import { requireAdmin } from '../../../../utils/requireAdmin'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const supabase = await serverSupabaseServiceRole<any>(event)
  const targetId = getRouterParam(event, 'id')
  const body = await readBody(event).catch(() => ({}))
  const sourceCampeonatoId = body?.source_campeonato_id

  if (!targetId || !sourceCampeonatoId) {
    throw createError({ statusCode: 400, message: 'ID de destino e source_campeonato_id são obrigatórios.' })
  }

  if (targetId === sourceCampeonatoId) {
    throw createError({ statusCode: 400, message: 'O campeonato de origem deve ser diferente do destino.' })
  }

  const [{ data: sourceAcessos, error: srcErr }, { data: targetAcessos, error: tgtErr }] = await Promise.all([
    supabase
      .from('campeonato_acessos')
      .select('email')
      .eq('campeonato_id', sourceCampeonatoId),
    supabase
      .from('campeonato_acessos')
      .select('email')
      .eq('campeonato_id', targetId),
  ])

  if (srcErr) throw createError({ statusCode: 500, message: srcErr.message })
  if (tgtErr) throw createError({ statusCode: 500, message: tgtErr.message })

  const sourceEmails = [...new Set((sourceAcessos || []).map((a: any) => a.email?.trim()).filter(Boolean))]
  const targetEmailSet = new Set((targetAcessos || []).map((a: any) => a.email?.trim().toLowerCase()).filter(Boolean))

  const missingEmails = sourceEmails.filter((email) => !targetEmailSet.has(email.toLowerCase()))
  const alreadyExistingCount = sourceEmails.length - missingEmails.length

  if (missingEmails.length > 0) {
    const payload = missingEmails.map((email) => ({
      campeonato_id: targetId,
      email,
      time_id: null,
    }))

    const { error: upsertErr } = await supabase
      .from('campeonato_acessos')
      .upsert(payload, { onConflict: 'campeonato_id,email', ignoreDuplicates: true })

    if (upsertErr) {
      throw createError({ statusCode: 500, message: upsertErr.message })
    }
  }

  return {
    success: true,
    importedCount: missingEmails.length,
    alreadyExistingCount,
    totalSource: sourceEmails.length,
  }
})

