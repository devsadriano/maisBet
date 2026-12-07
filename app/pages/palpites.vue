<template>
  <div class="flex flex-col relative w-full space-y-8">
      
      <!-- Back Link + Rodada anterior em andamento -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <NuxtLink to="/ranking" class="text-xs font-black uppercase tracking-[0.2em] text-gray-400 hover:text-white flex items-center gap-2 transition-all group">
          <div class="w-7 h-7 rounded-lg bg-white/5 flex items-center justify-center group-hover:bg-brand-500/20 group-hover:text-brand-400 transition-all border border-white/10 group-hover:border-brand-500/30">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15 19l-7-7 7-7" /></svg>
          </div>
          Voltar ao Ranking
        </NuxtLink>

        <NuxtLink
          v-if="rodada && inProgressClosedRound"
          to="/ranking?tab=rodada"
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 hover:bg-emerald-500/20 text-emerald-300 text-[11px] font-bold transition-all"
        >
          <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          <span>⚽ {{ inProgressClosedRound.numero_rodada }}ª Rodada em andamento →</span>
        </NuxtLink>
      </div>

      <!-- No Bolao State -->
      <div v-if="!campeonatoAtivo" class="animate-fade-in-up">
        <BaseCard title="⚠️ Nenhum Bolão Selecionado" class="text-center">
            <div class="py-10">
                <span class="text-6xl mb-6 block drop-shadow-lg">🏟️</span>
                <h2 class="text-3xl font-bebas text-white mb-3 tracking-widest uppercase">Você está fora de campo</h2>
                <p class="text-gray-400 text-sm max-w-md mx-auto leading-relaxed">Você precisa escolher um campeonato no Lobby antes de poder jogar ou ver o ranking.</p>
            </div>
            <template #footer>
                <div class="flex justify-center">
                    <BaseButton variant="brand" @click="$router.push('/')">Ir para o Lobby de Campeonatos</BaseButton>
                </div>
            </template>
        </BaseCard>
      </div>

      <!-- Loading State -->
      <div v-else-if="loading" class="flex flex-col items-center justify-center py-32 animate-fade-in">
        <div class="w-14 h-14 border-4 border-brand-500/20 border-t-brand-500 rounded-full animate-spin mb-6 shadow-[0_0_20px_rgba(14,165,233,0.3)]"></div>
        <p class="text-brand-400 font-bebas text-2xl tracking-[0.2em] animate-pulse">Sincronizando Jogos...</p>
      </div>

      <!-- Campeonato Finalizado State -->
      <div v-else-if="isFinalizado" class="space-y-8 animate-fade-in-up">
        <BaseCard class="text-center border-yellow-500/25">
          <div class="py-10 space-y-4">
            <span class="text-6xl block drop-shadow-lg">🏆</span>
            <span class="inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest bg-yellow-500/15 text-yellow-400 border border-yellow-500/30">
              🏁 Campeonato Encerrado
            </span>
            <h2 class="text-3xl font-bebas text-white tracking-widest uppercase">
              {{ campeonatoAtivo.nome }}{{ campeonatoAtivo.apelido_grupo ? ` (${campeonatoAtivo.apelido_grupo})` : '' }}
            </h2>
            <p class="text-gray-400 text-sm max-w-md mx-auto leading-relaxed">
              Todas as rodadas deste bolão já foram concluídas! Confira o grande campeão e a classificação definitiva no painel ou no ranking.
            </p>
            <div class="flex flex-wrap justify-center gap-3 pt-2">
              <BaseButton variant="brand" @click="$router.push('/ranking')">Ver Classificação Final</BaseButton>
              <NuxtLink to="/" class="px-6 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 font-bold text-xs uppercase tracking-widest transition-all">
                Voltar ao Painel
              </NuxtLink>
            </div>
          </div>
        </BaseCard>

        <!-- Palpites Especiais Revelados (Copa Finalizada) -->
        <div v-if="isCopa" class="space-y-4">
          <div class="flex items-center gap-3 px-1">
            <div class="h-px flex-1 bg-white/5"></div>
            <div class="flex items-center gap-2 px-3 py-1.5 bg-yellow-500/10 border border-yellow-500/25 rounded-full">
              <span class="text-[10px] font-black uppercase tracking-widest text-yellow-400">🏆 Palpites Especiais Revelados</span>
            </div>
            <div class="h-px flex-1 bg-white/5"></div>
          </div>

          <div v-if="loadingRevealedSpecials" class="py-10 text-center text-xs text-gray-400 uppercase font-bold tracking-widest">
            Carregando palpites especiais...
          </div>
          <div v-else-if="revealedSpecialsByUser.length === 0" class="py-8 text-center text-xs text-gray-500 bg-white/[0.02] border border-white/5 rounded-2xl">
            Nenhum palpite especial registrado neste campeonato.
          </div>
          <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div
              v-for="item in revealedSpecialsByUser"
              :key="item.usuario_id"
              class="p-5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3"
            >
              <div class="flex items-center justify-between gap-2 border-b border-white/5 pb-2.5">
                <span class="text-sm font-bold text-white truncate">{{ item.nome }}</span>
                <span class="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-yellow-500/15 text-yellow-400 border border-yellow-500/25 shrink-0">
                  +{{ item.totalPontos }} pts
                </span>
              </div>
              <div class="space-y-1.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-gray-500 uppercase text-[10px] font-bold">Campeão:</span>
                  <span class="text-gray-200 font-semibold truncate">{{ item.campeao || '-' }} <span v-if="item.campeaoPts" class="text-emerald-400">(+{{ item.campeaoPts }})</span></span>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="text-gray-500 uppercase text-[10px] font-bold">Artilheiro:</span>
                  <span class="text-gray-200 font-semibold truncate">{{ item.artilheiro || '-' }} <span v-if="item.artilheiroPts" class="text-emerald-400">(+{{ item.artilheiroPts }})</span></span>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="text-gray-500 uppercase text-[10px] font-bold">Melhor Grupo:</span>
                  <span class="text-gray-200 font-semibold truncate">{{ item.melhor_grupo || '-' }} <span v-if="item.melhorGrupoPts" class="text-emerald-400">(+{{ item.melhorGrupoPts }})</span></span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Últimos Palpites (Read-Only) -->
        <div v-if="lastClosedRound && Object.keys(lastRoundBets).length > 0" class="space-y-4">
          <div class="flex items-center gap-3 px-1">
            <div class="h-px flex-1 bg-white/5"></div>
            <div class="flex items-center gap-2 px-3 py-1.5 bg-white/5 border border-white/10 rounded-full">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
              <span class="text-[10px] font-black uppercase tracking-widest text-gray-400">Seus palpites — Rodada {{ lastClosedRound.numero_rodada }}</span>
            </div>
            <div class="h-px flex-1 bg-white/5"></div>
          </div>

          <div class="opacity-60 bg-white/[0.02] border border-white/5 rounded-3xl overflow-hidden">
            <div class="divide-y divide-white/5">
              <div
                v-for="jogo in [...lastClosedRound.partidas].sort((a: any, b: any) => new Date(a.data_partida).getTime() - new Date(b.data_partida).getTime())"
                :key="jogo.id"
                class="pointer-events-none"
              >
                <BetMatchCard
                  :match="jogo"
                  :model-value="lastRoundBets[jogo.id] || { id: null, gols_casa_bet: 0, gols_fora_bet: 0 }"
                  @update:model-value="() => {}"
                  :shield-home="(jogo as any).api_team_home_id != null ? escudosMap[(jogo as any).api_team_home_id] : undefined"
                  :shield-away="(jogo as any).api_team_away_id != null ? escudosMap[(jogo as any).api_team_away_id] : undefined"
                  :is-locked="true"
                />
              </div>
            </div>
          </div>

          <p class="text-center text-[10px] text-gray-500 font-bold uppercase tracking-widest pt-1">
            👁 Somente visualização — campeonato encerrado
          </p>
        </div>
      </div>

      <!-- Empty/Closed State -->
      <div v-else-if="!rodada || (rodada.status !== 'aberta' && rodada.status !== 'aguardando_escolha')" class="space-y-8 animate-fade-in-up">
        <!-- Locked Card -->
        <BaseCard class="text-center">
            <div class="py-10">
                <span class="text-6xl mb-6 block drop-shadow-lg">🔒</span>
                <h2 class="text-3xl font-bebas text-white mb-3 tracking-widest uppercase">Palpites Encerrados</h2>
                <p class="text-gray-400 text-sm max-w-md mx-auto leading-relaxed mb-6">Não há rodadas abertas para novos palpites no momento. Acompanhe os resultados no Ranking!</p>
                <div class="flex justify-center">
                    <BaseButton variant="brand" @click="$router.push('/ranking')">Ver Classificação</BaseButton>
                </div>
            </div>
        </BaseCard>

        <!-- Últimos Palpites (Read-Only) -->
        <div v-if="lastClosedRound && Object.keys(lastRoundBets).length > 0" class="space-y-4">
          <!-- Section Header -->
          <div class="flex items-center gap-3 px-1">
            <div class="h-px flex-1 bg-white/5"></div>
            <div class="flex items-center gap-2 px-3 py-1.5 bg-white/5 border border-white/10 rounded-full">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
              <span class="text-[10px] font-black uppercase tracking-widest text-gray-400">Seus palpites — Rodada {{ lastClosedRound.numero_rodada }}</span>
            </div>
            <div class="h-px flex-1 bg-white/5"></div>
          </div>

          <!-- Match Cards (locked/dimmed) -->
          <div class="opacity-60 bg-white/[0.02] border border-white/5 rounded-3xl overflow-hidden">
            <div class="divide-y divide-white/5">
              <div
                v-for="jogo in [...lastClosedRound.partidas].sort((a: any, b: any) => new Date(a.data_partida).getTime() - new Date(b.data_partida).getTime())"
                :key="jogo.id"
                class="pointer-events-none"
              >
                <BetMatchCard
                  :match="jogo"
                  :model-value="lastRoundBets[jogo.id] || { id: null, gols_casa_bet: 0, gols_fora_bet: 0 }"
                  @update:model-value="() => {}"
                  :shield-home="(jogo as any).api_team_home_id != null ? escudosMap[(jogo as any).api_team_home_id] : undefined"
                  :shield-away="(jogo as any).api_team_away_id != null ? escudosMap[(jogo as any).api_team_away_id] : undefined"
                  :is-locked="true"
                />
              </div>
            </div>
          </div>

          <!-- Hint -->
          <p class="text-center text-[10px] text-gray-500 font-bold uppercase tracking-widest pt-1">
            👁 Somente visualização — palpites bloqueados
          </p>
        </div>
      </div>

      <!-- Aguardando Escolha State (LIGA ONLY) -->
      <div v-else-if="rodada && rodada.status === 'aguardando_escolha' && !isCopa" class="animate-fade-in-up">
        <BaseCard class="text-center">
            <div class="py-10">
                <!-- Organizer View -->
                <template v-if="profile?.id === rodada.organizer_id">
                  <span class="text-6xl mb-6 block drop-shadow-lg">⚙️</span>
                  <h2 class="text-3xl font-bebas text-white mb-3 tracking-widest uppercase">
                    Você é o Organizador!
                  </h2>
                  <p class="text-gray-400 text-sm max-w-md mx-auto leading-relaxed mb-2">
                    Você foi sorteado para escolher os {{ rodada.required_extra_games }} jogos extras da Rodada {{ rodada.numero_rodada }}.
                  </p>
                  <div v-if="rodada.organizer_deadline" class="flex items-center justify-center text-center gap-2.5 px-4 py-3 bg-orange-500/10 border border-orange-500/20 rounded-2xl mb-6 max-w-md mx-auto">
                    <span class="w-2 h-2 rounded-full bg-orange-500 animate-pulse shrink-0"></span>
                    <span class="text-xs font-mono text-orange-400 leading-relaxed text-center">Se não escolher até {{ formatAutoSelectTime(rodada.organizer_deadline) }}, o sistema escolherá automaticamente</span>
                  </div>
                  <div class="flex justify-center">
                      <BaseButton variant="brand" @click="isOrganizerModalOpen = true">Organizar Partidas Extras</BaseButton>
                  </div>
                </template>

                <!-- Non-Organizer View -->
                <template v-else>
                  <span class="text-6xl mb-6 block drop-shadow-lg">⏳</span>
                  <h2 class="text-3xl font-bebas text-white mb-4 tracking-widest uppercase">
                    Aguardando Organizador
                  </h2>

                  <div class="space-y-4 my-6">
                    <p class="text-gray-400 text-sm max-w-md mx-auto leading-relaxed">
                      A Rodada <strong class="text-white font-bold">{{ rodada.numero_rodada }}</strong> está aguardando o organizador escolher as partidas extras:
                    </p>
                    
                    <!-- Highlighted Organizer Badge on its own line -->
                    <div class="flex justify-center">
                      <div class="inline-flex items-center gap-3 px-6 py-3.5 bg-gradient-to-r from-amber-500/20 via-amber-500/10 to-amber-500/20 border border-amber-500/40 rounded-2xl shadow-[0_0_25px_rgba(245,158,11,0.25)] hover:scale-105 transition-all">
                        <span class="text-2xl drop-shadow-md">👑</span>
                        <span class="text-xl font-black text-amber-300 tracking-wide drop-shadow">{{ rodada.organizador?.nome || 'Não definido' }}</span>
                      </div>
                    </div>

                    <p class="text-gray-400 text-xs max-w-md mx-auto leading-relaxed">
                      Volte mais tarde para registrar seus palpites!
                    </p>
                  </div>

                  <div v-if="rodada.organizer_deadline" class="flex items-center justify-center text-center gap-2.5 px-4 py-3 bg-brand-500/10 border border-brand-500/20 rounded-2xl max-w-md mx-auto">
                    <span class="w-2 h-2 rounded-full bg-brand-500 animate-pulse shrink-0"></span>
                    <span class="text-xs font-mono text-brand-400 leading-relaxed text-center">Se não escolher a tempo, o sistema seleciona automaticamente no {{ formatAutoSelectTime(rodada.organizer_deadline) }}</span>
                  </div>
                </template>
            </div>
        </BaseCard>
        
        <ModalOrganizer 
            :open="isOrganizerModalOpen"
            @close="isOrganizerModalOpen = false"
            @saved="fetchInitialData"
            :rodada="rodada"
            :organizer-id="profile?.id || ''"
        />
      </div>

      <!-- Active Round UI -->
      <div v-else class="space-y-10">
        
        <!-- Header Component -->
        <BetHeader 
            :round-number="rodada.numero_rodada"
            :time-remaining="timeRemaining"
            :is-locked="locked"
        >
          <template #extra v-if="rodada.fase && rodada.fase !== 'grupos'">
            <div class="flex items-center gap-2 px-4 py-1.5 bg-brand-500/10 border border-brand-500/20 rounded-full">
              <span class="text-[10px] font-black uppercase tracking-widest text-brand-400">{{ rodada.fase }}</span>
            </div>
          </template>
        </BetHeader>

        <!-- Special Bets (Copa Only) -->
        <div v-if="isCopa" class="animate-fade-in-up">
          <SpecialBetsCard :campeonato-id="campeonatoAtivo.id" :is-locked="locked" />
        </div>

        <!-- Banner de Transparência da Origem dos Jogos Extras -->
        <div v-if="(rodada as any).extras_escolhidos_tipo" class="animate-fade-in">
          <div v-if="(rodada as any).extras_escolhidos_tipo === 'admin'" class="bg-gradient-to-r from-purple-500/15 via-purple-500/10 to-transparent border border-purple-500/30 rounded-2xl p-4 flex items-center gap-3 shadow-lg shadow-purple-500/5">
            <span class="text-2xl shrink-0">👑</span>
            <div class="text-xs">
              <span class="font-black uppercase tracking-wider text-purple-300 block mb-0.5 text-[10px]">Transparência da Rodada</span>
              <span class="text-gray-300">
                Os jogos extras desta rodada foram definidos pelo <strong>Administrador</strong> no lugar de 
                <strong class="text-white">{{ (rodada as any).organizador?.nome || 'Organizador da Rodada' }}</strong>.
              </span>
            </div>
          </div>

          <div v-else-if="(rodada as any).extras_escolhidos_tipo === 'sistema'" class="bg-gradient-to-r from-blue-500/15 via-blue-500/10 to-transparent border border-blue-500/30 rounded-2xl p-4 flex items-center gap-3 shadow-lg shadow-blue-500/5">
            <span class="text-2xl shrink-0">🤖</span>
            <div class="text-xs">
              <span class="font-black uppercase tracking-wider text-blue-300 block mb-0.5 text-[10px]">Escolha Automática</span>
              <span class="text-gray-300">
                O prazo do organizador expirou. Os jogos extras foram definidos <strong>automaticamente pelo sistema</strong>.
              </span>
            </div>
          </div>
        </div>

        <!-- Info Banner (Integrated) -->
        <div class="bg-brand-500/5 border border-brand-500/20 rounded-3xl p-6 flex flex-col md:flex-row gap-4 items-center animate-fade-in shadow-inner overflow-hidden relative">
            <div class="absolute top-0 right-0 w-32 h-32 bg-brand-500/10 blur-[100px] rounded-full -mr-16 -mt-16" />
            <div class="flex-shrink-0 w-12 h-12 bg-brand-500/10 rounded-2xl flex items-center justify-center text-brand-400 text-2xl drop-shadow-glow">💡</div>
            <div class="flex-grow">
              <p class="text-gray-700 dark:text-gray-300 text-sm leading-relaxed relative z-10 text-center md:text-left">
                  Os jogos estão prontos! O <strong class="text-gray-900 dark:text-white">Placar Exato</strong> vale <strong class="text-brand-600 dark:text-brand-400">3 pontos</strong> e 
                  acertar o <strong class="text-gray-900 dark:text-white">vencedor/empate</strong> vale <strong class="text-emerald-600 dark:text-emerald-400">1 ponto</strong>.<br/>
                  <span v-if="rodada.multiplicador && rodada.multiplicador > 1" class="text-brand-400 font-bold text-xs uppercase tracking-wider mt-1 block">
                    🔥 RODADA COM PESO {{ rodada.multiplicador }}x! Todos os pontos desta rodada serão multiplicados.
                  </span>
                  <span class="text-orange-400 font-bold text-[11px] uppercase tracking-wider mt-2 block">
                    Cuidado: Os palpites encerram exatamente <strong>1 hora</strong> antes do primeiro jogo. Jogue agora!
                  </span>
              </p>
            </div>
        </div>

        <!-- Matches Grid -->
        <div class="space-y-10 pb-20 animate-fade-in-up">
          <div v-for="(matchesNoGrupo, nomeGrupo) in groupedMatches" :key="nomeGrupo" class="bg-white/[0.04] border border-white/10 rounded-3xl overflow-hidden shadow-2xl">
            
            <!-- Group Header (only shown if copa and we have actual groups) -->
            <div v-if="isCopa && nomeGrupo !== 'Mata-Mata'" class="bg-white/5 py-4 px-6 text-center border-b border-white/10 relative overflow-hidden">
              <div class="absolute inset-0 bg-gradient-to-r from-brand-600/20 to-transparent mix-blend-overlay"></div>
              <h3 class="text-sm font-black uppercase tracking-[0.2em] text-white relative z-10">{{ nomeGrupo }}</h3>
            </div>

            <div class="divide-y divide-white/5">
              <BetMatchCard 
                v-for="jogo in matchesNoGrupo" 
                :key="jogo.id"
                :match="jogo"
                :model-value="bets[jogo.id] || { id: null, gols_casa_bet: 0, gols_fora_bet: 0 }"
                @update:model-value="val => bets[jogo.id] = val"
                :shield-home="jogo.api_team_home_id != null ? escudosMap[jogo.api_team_home_id] : undefined"
                :shield-away="jogo.api_team_away_id != null ? escudosMap[jogo.api_team_away_id] : undefined"
                :is-locked="locked"
              />
            </div>
          </div>
        </div>
      </div>

    <!-- Floating Save Bar -->
    <BetSaveBar 
        v-if="rodada && rodada.status === 'aberta'"
        :is-saving="salvando"
        :is-locked="locked"
        @save="handleSave"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, watch, computed } from 'vue'
import { useBets } from '~/composables/useBets'
import { useToast } from '~/composables/useToast'
import { useCampeonato } from '~/composables/useCampeonato'

// Standard UI Components
import BaseButton from '~/components/ui/BaseButton.vue'
import BaseCard from '~/components/ui/BaseCard.vue'

// Local Betting Components
import BetHeader from '~/components/bet/BetHeader.vue'
import BetMatchCard from '~/components/bet/BetMatchCard.vue'
import BetSaveBar from '~/components/bet/BetSaveBar.vue'
import SpecialBetsCard from '~/components/bet/SpecialBetsCard.vue'
import ModalOrganizer from '~/components/ModalOrganizer.vue'


const { 
  rodada, 
  loading, 
  salvando, 
  locked, 
  bets, 
  escudosMap, 
  timeRemaining, 
  fetchInitialData, 
  saveAllBets, 
  sortedMatches,
  lastClosedRound,
  lastRoundBets,
  inProgressClosedRound
} = useBets()

const { profile } = useAuth()
const supabase = useSupabaseClient<any>()
const { campeonatoAtivo, isCopaAtivo, isFinalizadoAtivo, fusoHorarioAtivo } = useCampeonato()
const isCopa = isCopaAtivo
const isFinalizado = isFinalizadoAtivo

const isOrganizerModalOpen = ref(false)
const loadingRevealedSpecials = ref(false)
const revealedSpecials = ref<any[]>([])

const fetchRevealedSpecials = async () => {
  if (!campeonatoAtivo.value || !isCopa.value || !isFinalizado.value) {
    revealedSpecials.value = []
    return
  }
  loadingRevealedSpecials.value = true
  try {
    const { data } = await supabase
      .from('palpites_especiais')
      .select('usuario_id, tipo, valor, pontos, usuarios:usuarios!usuario_id(nome)')
      .eq('campeonato_id', campeonatoAtivo.value.id)
    revealedSpecials.value = data || []
  } catch (e) {
    console.error('Erro ao buscar palpites especiais revelados:', e)
  } finally {
    loadingRevealedSpecials.value = false
  }
}

const revealedSpecialsByUser = computed(() => {
  const map = new Map<string, any>()
  for (const row of revealedSpecials.value) {
    const uid = row.usuario_id
    if (!map.has(uid)) {
      map.set(uid, {
        usuario_id: uid,
        nome: row.usuarios?.nome || 'Competidor',
        campeao: '',
        campeaoPts: 0,
        artilheiro: '',
        artilheiroPts: 0,
        melhor_grupo: '',
        melhorGrupoPts: 0,
        totalPontos: 0,
      })
    }
    const item = map.get(uid)
    const pts = Number(row.pontos || 0)
    item.totalPontos += pts
    if (row.tipo === 'campeao') {
      item.campeao = row.valor
      item.campeaoPts = pts
    } else if (row.tipo === 'artilheiro') {
      item.artilheiro = row.valor
      item.artilheiroPts = pts
    } else if (row.tipo === 'melhor_grupo') {
      item.melhor_grupo = row.valor
      item.melhorGrupoPts = pts
    }
  }
  return Array.from(map.values()).sort((a, b) => b.totalPontos - a.totalPontos || a.nome.localeCompare(b.nome))
})

// Carregamento assíncrono não-bloqueante para navegação instantânea
useLazyAsyncData('init-palpites', async () => {
    if (profile.value?.is_admin === true) {
      if (process.server) {
        return navigateTo('/admin')
      } else {
        navigateTo('/admin')
        return true
      }
    }
    await fetchInitialData()
    await fetchRevealedSpecials()
    return true
})

const groupedMatches = computed(() => {
  if (!sortedMatches.value) return {}
  
  if (isCopa.value) {
    const groups: Record<string, typeof sortedMatches.value> = {}
    sortedMatches.value.forEach(match => {
      const g = match.grupo || 'Mata-Mata'
      if (!groups[g]) groups[g] = []
      groups[g].push(match)
    })
    return groups
  }
  
  return { 'Partidas': sortedMatches.value }
})

watch([campeonatoAtivo, isFinalizado], async () => {
    await fetchInitialData()
    await fetchRevealedSpecials()
})

const { success: toastSuccess, error: toastError } = useToast()

const handleSave = async () => {
    const result = await saveAllBets()
    if (result && result.success) {
        toastSuccess('🎯 Palpites salvos com sucesso! Boa sorte!')
    } else if (result) {
        let msg = result.message || ''
        if (msg.includes('row-level security') || msg.includes('policy')) {
          msg = 'Aguarde a escolha do organizador! A rodada ainda não está aberta para palpitar.'
        }
        toastError('Erro ao salvar: ' + msg)
    }
}

// Helper: formata o horário da seleção automática (ex: "Sábado, 22/08 às 14:00")
const formatAutoSelectTime = (iso: string) => {
  if (!iso) return '-'
  const date = new Date(iso)
  const tz = fusoHorarioAtivo.value || 'America/Sao_Paulo'
  const weekday = date.toLocaleString('pt-BR', { timeZone: tz, weekday: 'long' })
  const dayMonth = date.toLocaleString('pt-BR', { timeZone: tz, day: '2-digit', month: '2-digit' })
  const time = date.toLocaleString('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit' })
  const capitalizedWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1)
  return `${capitalizedWeekday}, ${dayMonth} às ${time}`
}

// SEO
useHead({
  title: 'Meus Palpites | +BET',
  meta: [
    { name: 'description', content: 'Deixe seus palpites para a rodada atual do campeonato.' }
  ]
})
</script>

<style scoped>
.drop-shadow-glow {
  filter: drop-shadow(0 0 8px rgba(14, 165, 233, 0.4));
}
</style>
