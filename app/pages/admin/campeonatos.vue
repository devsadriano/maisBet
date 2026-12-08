<template>
  <div class="space-y-8 pb-10">
    <!-- Header -->
    <header class="flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div>
        <NuxtLink to="/admin" class="text-[var(--brand)] hover:underline text-sm mb-2 inline-block">&larr; Voltar ao Painel</NuxtLink>
        <h1 class="text-3xl font-bebas tracking-wider text-white">Gestão de Campeonatos</h1>
        <p class="text-sm text-gray-400">Crie novos torneios, vincule Regras e importe rodadas da API.</p>
      </div>
      <button @click="openCreateModal" class="px-6 py-2 bg-[var(--brand)] text-white font-bold rounded-xl transition-transform hover:-translate-y-0.5 shadow-lg">
        + Novo Campeonato
      </button>
    </header>

    <!-- Content -->
    <div v-if="loading" class="py-10 text-center">
      <div class="w-8 h-8 border-4 border-t-[var(--brand)] border-[var(--brand-dim)] rounded-full animate-spin mx-auto mb-4"></div>
      <p class="text-gray-400">Carregando campeonatos...</p>
    </div>
    <div v-else class="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
      <div v-for="camp in campeonatos" :key="camp.id" class="bg-white/5 border border-white/10 rounded-2xl p-6 relative flex flex-col justify-between">
        <div class="mb-6">
          <div class="flex items-center justify-between mb-4">
            <span
              class="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded"
              :class="camp.status === 'ativo'
                ? 'bg-emerald-500/20 text-emerald-400'
                : camp.status === 'finalizado'
                  ? 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30'
                  : camp.status === 'arquivado'
                    ? 'bg-gray-500/20 text-gray-400'
                    : 'bg-amber-500/20 text-amber-500'"
            >
              {{ camp.status === 'finalizado' ? '🏆 Finalizado' : camp.status }}
            </span>
            <div class="flex items-center gap-2">
              <button
                v-if="camp.status === 'rascunho' || camp.status === 'ativo'"
                @click="openEditModal(camp)"
                class="px-2.5 py-1 bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white border border-white/10 hover:border-white/20 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors"
                title="Editar configurações do campeonato"
              >
                ✏️ Editar
              </button>
              <span class="text-xs text-gray-500 font-mono">{{ camp.api_competition_code }}</span>
            </div>
          </div>
          <h2 class="text-2xl font-bebas tracking-wide text-white mb-1">{{ camp.nome }}</h2>
          <p v-if="camp.apelido_grupo" class="text-xs text-amber-400 font-bold mb-1">📎 {{ camp.apelido_grupo }}</p>
          <p class="text-sm text-gray-400 mb-1">Temporada: {{ camp.season }} &bull; Max Rodadas: {{ camp.max_rodadas }}</p>
          <p class="text-[11px] text-cyan-400/80 mb-1">🕒 {{ formatTimezoneShort(camp.fuso_horario) }}</p>
          <p class="text-xs text-gray-500">
            Criado em: {{ new Date(camp.created_at).toLocaleString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }}
          </p>
          <div class="mt-4 p-3 bg-black/20 rounded-lg text-xs text-gray-300 flex items-center justify-between gap-2">
            <span>Regras de Box: <span class="font-bold text-[var(--brand)]">{{ camp.scoring_systems?.nome || 'Padrão' }}</span></span>

            <!-- Formato BLOQUEADO (campeonato já iniciado/arquivado) -->
            <span
              v-if="camp.status !== 'rascunho'"
              :title="'Formato ' + (camp.formato === 'copa' ? 'Copa' : 'Liga') + ' — não pode ser alterado após o campeonato ser iniciado'"
              class="flex items-center gap-1 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider rounded border cursor-not-allowed select-none opacity-70"
              :class="camp.formato === 'copa'
                ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                : 'bg-blue-500/10 text-blue-400 border-blue-500/20'"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              {{ camp.formato === 'copa' ? '🌍 Copa' : '🏟️ Liga' }}
            </span>

            <!-- Formato EDITÁVEL (apenas rascunhos) -->
            <button
              v-else
              @click="toggleFormato(camp)"
              :title="'Formato atual: ' + (camp.formato || 'liga') + ' — clique para alternar (apenas disponível em rascunhos)'"
              class="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider rounded border transition-colors shrink-0"
              :class="camp.formato === 'copa'
                ? 'bg-amber-500/20 text-amber-400 border-amber-500/30 hover:bg-amber-500/30'
                : 'bg-blue-500/20 text-blue-400 border-blue-500/30 hover:bg-blue-500/30'"
            >
              {{ camp.formato === 'copa' ? '🌍 Copa' : '🏟️ Liga' }}
            </button>
          </div>
        </div>
        
        <div class="flex flex-wrap gap-2">
          <button 
             v-if="camp.status === 'rascunho'" 
             @click="iniciarBolao(camp.id)" 
             class="flex-1 py-3 px-4 bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 rounded-xl font-bold uppercase tracking-widest text-xs transition-colors shadow-[0_0_15px_rgba(16,185,129,0.1)] hover:shadow-[0_0_20px_rgba(16,185,129,0.2)] disabled:opacity-50 disabled:cursor-not-allowed"
             :disabled="isStarting === camp.id"
          >
            {{ isStarting === camp.id ? 'Baixando...' : '▶ IMPORTAR & INICIAR' }}
          </button>

          <template v-if="camp.status === 'ativo'">
            <button
              @click="finalizarBolao(camp)"
              :disabled="updatingStatusId === camp.id"
              class="flex-1 py-2 px-3 bg-yellow-500/15 hover:bg-yellow-500/25 text-yellow-400 border border-yellow-500/30 hover:border-yellow-500/50 rounded-xl font-bold uppercase tracking-wider text-xs transition-colors active:scale-95 disabled:opacity-50"
            >
              {{ updatingStatusId === camp.id ? 'Salvando...' : '🏆 Finalizar' }}
            </button>
            <button
              @click="arquivarBolao(camp.id)"
              :disabled="updatingStatusId === camp.id"
              class="flex-1 py-2 px-3 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20 hover:border-amber-500/40 rounded-xl font-bold uppercase tracking-wider text-xs transition-colors active:scale-95 disabled:opacity-50"
            >
              Arquivar
            </button>
          </template>

          <template v-if="camp.status === 'finalizado'">
            <button
              @click="reabrirBolao(camp)"
              :disabled="updatingStatusId === camp.id"
              class="flex-1 py-2 px-3 bg-brand-500/10 hover:bg-brand-500/20 text-brand-400 border border-brand-500/20 hover:border-brand-500/40 rounded-xl font-bold uppercase tracking-wider text-xs transition-colors active:scale-95 disabled:opacity-50"
            >
              {{ updatingStatusId === camp.id ? 'Salvando...' : 'Reabrir' }}
            </button>
            <button
              @click="arquivarBolao(camp.id)"
              :disabled="updatingStatusId === camp.id"
              class="flex-1 py-2 px-3 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20 hover:border-amber-500/40 rounded-xl font-bold uppercase tracking-wider text-xs transition-colors active:scale-95 disabled:opacity-50"
            >
              Arquivar
            </button>
          </template>

          <template v-if="camp.status === 'arquivado'">
            <button
              @click="reativarBolao(camp.id)"
              :disabled="updatingStatusId === camp.id"
              class="py-2 px-3 bg-brand-500/10 hover:bg-brand-500/20 text-brand-400 border border-brand-500/20 hover:border-brand-500/40 rounded-xl font-bold uppercase tracking-wider text-xs transition-colors active:scale-95 disabled:opacity-50"
            >
              Reativar
            </button>
            <button
              @click="marcarComoFinalizadoSemConfirm(camp.id)"
              :disabled="updatingStatusId === camp.id"
              class="flex-1 py-2 px-3 bg-yellow-500/10 hover:bg-yellow-500/20 text-yellow-400 border border-yellow-500/20 hover:border-yellow-500/40 rounded-xl font-bold uppercase tracking-wider text-xs transition-colors active:scale-95 disabled:opacity-50"
            >
              Voltar p/ Finalizado
            </button>
          </template>
          
          <button v-if="camp.status !== 'ativo' && camp.status !== 'finalizado'" @click="deletarBolao(camp.id)" class="py-2 px-3 bg-red-500/10 text-red-500 hover:bg-red-500/20 rounded-xl transition-colors border border-red-500/20" title="Excluir Definitivamente">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
          </button>

          <button
            v-if="(camp.status === 'rascunho' || camp.status === 'ativo') && campeonatos.length > 1"
            @click="openImportParticipantsModal(camp)"
            class="w-full py-2 px-3 bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10 hover:border-white/20 rounded-xl font-bold uppercase tracking-wider text-[10px] transition-colors active:scale-95"
          >
            👥 Importar Participantes
          </button>
        </div>
      </div>
      
      <div v-if="campeonatos.length === 0" class="col-span-full py-16 text-center border border-dashed border-white/10 rounded-2xl bg-white/5">
        <p class="text-gray-400 mb-4 font-bold tracking-widest text-sm uppercase">Nenhum campeonato encontrado.</p>
        <button @click="openCreateModal" class="px-6 py-2 bg-brand-500/10 hover:bg-brand-500/20 text-brand-400 border border-brand-500/20 hover:border-brand-500/40 rounded-xl transition-all text-sm font-bold uppercase tracking-wider active:scale-95">Criar Primeiro Campeonato</button>
      </div>
    </div>

    <!-- Modal Wizard Novo Campeonato -->
    <div v-if="showModal" class="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4 pb-20 sm:pb-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <WizardCampeonato 
        @close="showModal = false" 
        @created="onCampeonatoCriado" 
        :sistemas="sistemas" 
      />
    </div>

    <!-- Modal Importar Participantes -->
    <div v-if="importTargetCamp" class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in" @click.self="closeImportModal">
      <div class="bg-[#111111] border border-white/10 rounded-2xl w-full max-w-md p-6 space-y-5 shadow-2xl">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="text-xl font-bebas tracking-wider text-white">👥 Importar Participantes</h3>
            <p class="text-xs text-gray-400 mt-0.5">
              Destino: <strong class="text-white">{{ importTargetCamp.nome }} ({{ importTargetCamp.season }})</strong>
            </p>
          </div>
          <button @click="closeImportModal" class="text-gray-400 hover:text-white text-xl leading-none">✕</button>
        </div>

        <div class="space-y-2">
          <label class="block text-[10px] font-black uppercase tracking-widest text-gray-400">Copiar participantes do bolão:</label>
          <select
            v-model="importSourceCampId"
            class="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-brand-500"
          >
            <option value="" disabled class="bg-gray-900">Selecione o campeonato de origem...</option>
            <option
              v-for="src in campeonatos.filter(c => c.id !== importTargetCamp.id)"
              :key="src.id"
              :value="src.id"
              class="bg-gray-900"
            >
              {{ src.nome }} ({{ src.season }}){{ src.apelido_grupo ? ` — ${src.apelido_grupo}` : '' }} [{{ src.status }}]
            </option>
          </select>
          <p class="text-[11px] text-gray-500 leading-relaxed">
            Copia apenas os e-mails autorizados (sem time selecionado). Cada jogador escolherá seu novo time do coração ao entrar neste bolão.
          </p>
        </div>

        <div class="flex gap-3 pt-2">
          <button @click="closeImportModal" class="flex-1 px-4 py-2.5 border border-white/10 text-gray-300 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-white/5 transition">
            Cancelar
          </button>
          <button
            @click="confirmImportParticipants"
            :disabled="!importSourceCampId || importingParticipants"
            class="flex-1 px-4 py-2.5 bg-brand-500 hover:bg-brand-600 text-white font-bold rounded-xl text-xs uppercase tracking-wider transition disabled:opacity-50"
          >
            {{ importingParticipants ? 'Importando...' : 'Importar Turma' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Modal Editar Campeonato -->
    <div v-if="editingCamp" class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in" @click.self="closeEditModal">
      <div class="bg-[#111111] border border-white/10 rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div class="p-6 border-b border-white/5 bg-white/[0.02] flex items-center justify-between shrink-0">
          <div>
            <h3 class="text-2xl font-bebas tracking-wider text-white">✏️ Editar Campeonato</h3>
            <p class="text-xs text-gray-400 mt-0.5">
              {{ editingCamp.api_competition_code }} &bull; Status: <strong class="text-white uppercase">{{ editingCamp.status }}</strong>
            </p>
          </div>
          <button @click="closeEditModal" class="text-gray-400 hover:text-white text-xl leading-none">✕</button>
        </div>

        <form @submit.prevent="saveEditModal" class="flex-1 overflow-y-auto p-6 space-y-4">
          <div>
            <label class="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">Nome do Bolão/Liga</label>
            <input
              v-model="editForm.nome"
              type="text"
              required
              class="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm font-bold focus:outline-none focus:border-brand-500"
            />
          </div>

          <div>
            <label class="block text-[10px] font-black uppercase tracking-widest text-amber-400 mb-1.5">📎 Apelido do Grupo</label>
            <input
              v-model="editForm.apelido_grupo"
              type="text"
              required
              class="w-full bg-black/40 border border-amber-500/30 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-amber-500"
            />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                Temporada (Ano)
                <span v-if="editingCamp.status !== 'rascunho'" class="text-[9px] text-gray-500 normal-case ml-1">(bloqueado)</span>
              </label>
              <input
                v-model.number="editForm.season"
                type="number"
                min="2020"
                max="2100"
                required
                :disabled="editingCamp.status !== 'rascunho'"
                class="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm font-mono focus:outline-none focus:border-brand-500 disabled:opacity-50 disabled:cursor-not-allowed"
              />
            </div>

            <div>
              <label class="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">Rodadas Totais 🔢</label>
              <input
                v-model.number="editForm.max_rodadas"
                type="number"
                min="1"
                max="100"
                required
                class="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm font-mono focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>

          <div>
            <label class="block text-[10px] font-black uppercase tracking-widest text-emerald-500 mb-1.5">
              Motor de Pontuação
              <span v-if="editingCamp.status !== 'rascunho'" class="text-[9px] text-gray-500 normal-case ml-1">(bloqueado após iniciar)</span>
            </label>
            <BaseSelect
              v-model="editForm.scoring_system_id"
              :options="sistemas.map(sys => ({ value: sys.id, label: `${sys.nome} - ${sys.descricao}` }))"
              :disabled="editingCamp.status !== 'rascunho'"
              variant="brand"
            />
          </div>

          <div>
            <label class="block text-[10px] font-black uppercase tracking-widest text-cyan-400 mb-1.5">🕒 Fuso Horário do Bolão</label>
            <BaseSelect
              v-model="editForm.fuso_horario"
              :options="timezoneOptions"
              variant="brand"
            />
          </div>

          <div>
            <label class="block text-[10px] font-black uppercase tracking-widest text-amber-500 mb-1.5">Regras de Premiação / Castigo</label>
            <textarea
              v-model="editForm.detalhes_premiacao"
              rows="3"
              placeholder="Ex: 1º Lugar leva R$200 e o último paga a conta... (Opcional)"
              class="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-brand-500"
            ></textarea>
          </div>

          <div class="p-3.5 border border-white/5 bg-white/[0.02] rounded-xl space-y-2.5">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">Início (Opcional)</label>
                <input
                  v-model="editForm.start_date"
                  type="date"
                  class="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-gray-300 text-xs focus:outline-none focus:border-brand-500"
                />
              </div>
              <div>
                <label class="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">Fim (Opcional)</label>
                <input
                  v-model="editForm.end_date"
                  type="date"
                  class="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-gray-300 text-xs focus:outline-none focus:border-brand-500"
                />
              </div>
            </div>
            <p class="text-[10px] text-gray-500 leading-relaxed">
              Preenchidas automaticamente pela API ao iniciar o campeonato. Use apenas se quiser ajustar manualmente para relatórios.
            </p>
          </div>

          <div v-if="editError" class="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-red-400 text-xs">
            ⚠️ {{ editError }}
          </div>

          <div class="flex gap-3 pt-2">
            <button
              type="button"
              @click="closeEditModal"
              class="flex-1 px-4 py-2.5 border border-white/10 text-gray-300 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-white/5 transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="savingEdit"
              class="flex-1 px-4 py-2.5 bg-brand-500 hover:bg-brand-600 text-white font-bold rounded-xl text-xs uppercase tracking-wider transition disabled:opacity-50"
            >
              {{ savingEdit ? 'Salvando...' : 'Salvar Alterações' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <BaseToast ref="toastRef" />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import BaseToast from '~/components/ui/BaseToast.vue'
import BaseSelect from '~/components/ui/BaseSelect.vue'
import WizardCampeonato from '~/components/admin/WizardCampeonato.vue'
import { useToast } from '~/composables/useToast'
import { useCampeonato } from '~/composables/useCampeonato'

definePageMeta({ middleware: 'is-admin', layout: 'admin' })

const supabase = useSupabaseClient()
const { fetchCampeonatos: refreshGlobalCampeonatos } = useCampeonato()
const campeonatos = ref<any[]>([])
const sistemas = ref<any[]>([])
const loading = ref(true)
const isStarting = ref<string | null>(null)
const updatingStatusId = ref<string | null>(null)
const showModal = ref(false)
const importTargetCamp = ref<any | null>(null)
const importSourceCampId = ref('')
const importingParticipants = ref(false)
const editingCamp = ref<any | null>(null)
const savingEdit = ref(false)
const editError = ref('')
const editForm = ref({
  id: '',
  nome: '',
  apelido_grupo: '',
  season: new Date().getFullYear(),
  max_rodadas: 38,
  scoring_system_id: '',
  fuso_horario: 'America/Sao_Paulo',
  detalhes_premiacao: '',
  start_date: '',
  end_date: ''
})

const timezoneOptions = [
  { value: 'America/Sao_Paulo', label: '🟢 Horário de Brasília (DF, SP, RJ, MG, Sul, NE, GO) [UTC-3]' },
  { value: 'America/Campo_Grande', label: '🟡 Horário de Campo Grande / Pantanal (MS, MT) [UTC-4]' },
  { value: 'America/Manaus', label: '🟡 Horário da Amazônia (AM, RO, RR) [UTC-4]' },
  { value: 'America/Rio_Branco', label: '🔴 Horário do Acre (AC) [UTC-5]' },
  { value: 'America/Noronha', label: '🔵 Horário de Fernando de Noronha (FN) [UTC-2]' }
]

const timezoneShortLabels: Record<string, string> = {
  'America/Sao_Paulo': 'Brasília [UTC-3]',
  'America/Campo_Grande': 'Campo Grande [UTC-4]',
  'America/Manaus': 'Manaus [UTC-4]',
  'America/Rio_Branco': 'Rio Branco [UTC-5]',
  'America/Noronha': 'Noronha [UTC-2]'
}

const formatTimezoneShort = (tz?: string) => {
  const key = tz || 'America/Sao_Paulo'
  return timezoneShortLabels[key] || key
}

const toast = useToast()

const fetchDados = async () => {
   loading.value = true
   const { data: c } = await supabase.from('campeonatos').select('*, scoring_systems(*)').order('created_at', { ascending: false })
   const { data: s } = await supabase.from('scoring_systems').select('*').order('nome')
   campeonatos.value = c || []
   sistemas.value = s || []
   
   loading.value = false
}

onMounted(() => {
   fetchDados()
})

const openCreateModal = () => {
   showModal.value = true
}

const onCampeonatoCriado = async (newCamp?: any) => {
   showModal.value = false
   toast.success('Campeonato cadastrado com sucesso!')
   
   // Wait a slight delay to let user read modal success, then fetch all fresh
   await fetchDados()
}

// Apenas disponível para rascunhos (a UI bloqueia o botão para ativo/arquivado)
const toggleFormato = async (camp: any) => {
  const novoFormato = camp.formato === 'copa' ? 'liga' : 'copa'
  const { error } = await supabase
    .from('campeonatos')
    .update({ formato: novoFormato })
    .eq('id', camp.id)
  if (!error) {
    camp.formato = novoFormato
    toast.success(`Formato de "${camp.nome}" alterado para ${novoFormato === 'copa' ? '🌍 Copa' : '🏟️ Liga'}`)
  } else {
    toast.error('Erro ao atualizar formato: ' + error.message)
  }
}

const updateCampStatus = async (id: string, status: 'ativo' | 'finalizado' | 'arquivado') => {
  updatingStatusId.value = id
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) throw new Error('Sessão expirada. Faça login novamente.')

    const res: any = await $fetch(`/api/admin/championships/${id}/status`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${session.access_token}`
      },
      body: { status }
    })

    await Promise.all([fetchDados(), refreshGlobalCampeonatos(true)])
    return res
  } catch (err: any) {
    toast.error('Erro ao atualizar status: ' + (err?.data?.message || err?.message || err))
    return null
  } finally {
    updatingStatusId.value = null
  }
}

const finalizarBolao = async (camp: any) => {
  const copaAviso = camp.formato === 'copa'
    ? '\n\n⚠️ ATENÇÃO (Copa): Verifique se você já lançou a pontuação dos Palpites Especiais (Campeão, Artilheiro e Melhor do Grupo) antes de finalizar!'
    : ''
  if (!confirm(`Finalizar "${camp.nome}"?\n\nO bolão passará a exibir o Campeão Oficial e a colocação final no painel dos jogadores e disparará a notificação de encerramento.${copaAviso}`)) return

  const res = await updateCampStatus(camp.id, 'finalizado')
  if (res) {
    toast.success(`🏆 Campeonato finalizado!${res.notificationsSent ? ` (${res.notificationsSent} notificação(ões) enviada(s))` : ''}`)
  }
}

const reabrirBolao = async (camp: any) => {
  if (!confirm(`Reabrir "${camp.nome}" para o status ATIVO?`)) return
  const res = await updateCampStatus(camp.id, 'ativo')
  if (res) toast.success('Campeonato reaberto como ativo!')
}

const marcarComoFinalizadoSemConfirm = async (id: string) => {
  const res = await updateCampStatus(id, 'finalizado')
  if (res) toast.success('Campeonato restaurado para Finalizado!')
}

const arquivarBolao = async (id: string) => {
  if (!confirm('Tem certeza que deseja ARQUIVAR este campeonato? Ele ficará oculto da tela dos jogadores (mas preservado nos relatórios).')) return
  const res = await updateCampStatus(id, 'arquivado')
  if (res) toast.success('Campeonato arquivado!')
}

const reativarBolao = async (id: string) => {
  const res = await updateCampStatus(id, 'ativo')
  if (res) toast.success('Campeonato reativado!')
}

const deletarBolao = async (id: string) => {
  if (!confirm('Excluir Campeonato? Irreversível.')) return

  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) throw new Error('Sessão expirada. Faça login novamente.')

    const response = await fetch('/api/admin/delete-championship', {
      method: 'POST',
      headers: { 
         'Authorization': `Bearer ${session.access_token}`,
         'Content-Type': 'application/json'
      },
      body: JSON.stringify({ campeonato_id: id })
    })

    const result = await response.json()

    if (response.ok && result.success) {
      toast.success('Campeonato excluído com sucesso!')
      await fetchDados()
    } else {
      throw new Error(result.message || 'Erro ao deletar o campeonato.')
    }
  } catch (error: any) {
    console.error('Erro ao deletar campeonato:', error)
    toast.error('Erro ao deletar: ' + (error.message || error))
  }
}


const openImportParticipantsModal = (camp: any) => {
  importTargetCamp.value = camp
  const firstOther = campeonatos.value.find(c => c.id !== camp.id)
  importSourceCampId.value = firstOther?.id || ''
}

const closeImportModal = () => {
  importTargetCamp.value = null
  importSourceCampId.value = ''
}

const confirmImportParticipants = async () => {
  if (!importTargetCamp.value || !importSourceCampId.value) return
  importingParticipants.value = true
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) throw new Error('Sessão expirada. Faça login novamente.')

    const res: any = await $fetch(`/api/admin/championships/${importTargetCamp.value.id}/import-participants`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${session.access_token}`
      },
      body: { source_campeonato_id: importSourceCampId.value }
    })

    toast.success(`👥 ${res.importedCount} participante(s) importado(s)! (${res.alreadyExistingCount} já estavam vinculados)`)
    closeImportModal()
  } catch (err: any) {
    toast.error('Erro ao importar participantes: ' + (err?.data?.message || err?.message || err))
  } finally {
    importingParticipants.value = false
  }
}

const openEditModal = (camp: any) => {
  editingCamp.value = camp
  editError.value = ''
  editForm.value = {
    id: camp.id,
    nome: camp.nome || '',
    apelido_grupo: camp.apelido_grupo || '',
    season: Number(camp.season) || new Date().getFullYear(),
    max_rodadas: Number(camp.max_rodadas) || 38,
    scoring_system_id: camp.scoring_system_id || '',
    fuso_horario: camp.fuso_horario || 'America/Sao_Paulo',
    detalhes_premiacao: camp.detalhes_premiacao || '',
    start_date: camp.start_date ? String(camp.start_date).slice(0, 10) : '',
    end_date: camp.end_date ? String(camp.end_date).slice(0, 10) : ''
  }
}

const closeEditModal = () => {
  editingCamp.value = null
  editError.value = ''
}

const saveEditModal = async () => {
  if (!editingCamp.value) return
  savingEdit.value = true
  editError.value = ''
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) throw new Error('Sessão expirada. Faça login novamente.')

    const payload: Record<string, any> = {
      nome: editForm.value.nome.trim(),
      apelido_grupo: editForm.value.apelido_grupo.trim(),
      max_rodadas: Number(editForm.value.max_rodadas),
      fuso_horario: editForm.value.fuso_horario,
      detalhes_premiacao: editForm.value.detalhes_premiacao.trim() || null,
      start_date: editForm.value.start_date || null,
      end_date: editForm.value.end_date || null,
    }

    if (editingCamp.value.status === 'rascunho') {
      payload.season = Number(editForm.value.season)
      payload.scoring_system_id = editForm.value.scoring_system_id
    }

    await $fetch(`/api/admin/championships/${editForm.value.id}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${session.access_token}`
      },
      body: payload
    })

    await Promise.all([fetchDados(), refreshGlobalCampeonatos(true)])
    toast.success('Campeonato atualizado com sucesso!')
    closeEditModal()
  } catch (err: any) {
    const msg = err?.data?.message || err?.message || 'Erro ao atualizar campeonato.'
    editError.value = msg
    toast.error(msg)
  } finally {
    savingEdit.value = false
  }
}

const iniciarBolao = async (id: string) => {
  if (!confirm('Iniciar Bolão e importar rodadas da API? Isso pode demorar dependendo de quantas rodadas já começaram.')) return
  
  isStarting.value = id
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) throw new Error('Não autenticado.')

    const response = await fetch('/api/admin/start-championship', {
      method: 'POST',
      headers: { 
         'Authorization': `Bearer ${session.access_token}`,
         'Content-Type': 'application/json'
      },
      body: JSON.stringify({ campeonato_id: id })
    })
    
    const result = await response.json()
    
    if (response.ok && result.success) {
       toast.success(result.message || `Importadas ${result.totalRoundsImported} rodadas com sucesso!`)
       await Promise.all([fetchDados(), refreshGlobalCampeonatos(true)])
    } else if (response.ok && result.totalRoundsImported === 0) {
       toast.error(`Nenhuma rodada foi importada. ${result.totalErrors || 0} erros. Verifique o terminal do servidor.`)
    } else {
       throw new Error(result.message || 'Erro ao inicializar.')
    }
  } catch(e: any) {
    toast.error(e.message)
  } finally {
    isStarting.value = null
  }
}
</script>
