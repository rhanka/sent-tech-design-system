import { listModelProfilesByProvider } from '@catalog'

// ToolMark order. Profiles, including models hosted by the provider, come
// directly from the catalogue. Default task hints do not restrict access.
const tools = ['anthropic', 'openai', 'muse', 'gemini', 'mistral']

// The catalogue has no release dates. Use the addition order from the
// history of packages/llm-mesh/src/catalog.ts since its initial snapshot.
// Break ties in the original snapshot by version, then catalogue order.
const additions = [
  ['gemini-4-helium'],                                      // 2026-12-19
  ['mistral-5-flash', 'mistral-5-nano'],                    // 2026-12-18
  ['gpt-6.3-astra'],                                        // 2026-12-13
  ['muse-ember-1.1'],                                       // 2026-12-09
  ['zai-glm-5-3-flash', 'deepseek-v4-1-flash-1017'],         // 2026-12-02
  ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'], // 2026-11-22
  ['gpt-6.2-sol'],                                          // 2026-11-20
  ['gpt-6.2-astra', 'gpt-6.1-terra', 'gemini-4-hydrogen', 'gemini-4-neon'], // 2026-11-18
  ['muse-ember-1.0'],                                       // 2026-11-12
  ['gemini-4-carbon', 'claude-fable-5-2'],                  // 2026-11-10
  ['gemini-4-argon', 'muse-wonder-1.0', 'muse-wonder-full-1.0', 'mistral-medium-3.5'], // 2026-10-16
  ['mistral-large-4', 'zai-glm-5-3']                        // 2026-10-07
].flat()
const rank = model => {
  const index = additions.indexOf(model.modelId)
  return index < 0 ? additions.length : index
}
const version = model => model.label.match(/\d+(?:\.\d+)*/)?.[0] ?? ''
const newestFirst = (a,b) => rank(a) - rank(b) || version(b).localeCompare(version(a),'en',{numeric:true})

export const modelsForTool = tools.map(provider_id => listModelProfilesByProvider(provider_id)
  .slice().sort(newestFirst).map(model => ({
    provider_id, model_id: model.modelId,
    label: model.label.replace(/^(Muse|Gemini|Mistral) | \(Mistral\)$/g,'').replace(/^(\d+) (.+)$/,'$2 $1'),
    default_contexts: model.defaultTaskHints,
    levels: model.capabilities.reasoning.supportedEfforts ?? []
  })))

export function composerLabels(t) {
  return {
    'chat.model.selector.label': t('Modèle','Model'),
    'chat.reasoning.selector.label': t('Raisonnement','Reasoning'),
    'chat.reasoning.low': t('Faible','Low'),
    'chat.reasoning.medium': t('Moyen','Medium'),
    'chat.reasoning.high': t('Élevé','High'),
    'chat.reasoning.xhigh': t('Très élevé','Very high'),
    'chat.reasoning.max': t('Maximal','Maximum'),
    'common.copy': t('Copier','Copy'),
    'chat.message.edit': t('Modifier','Edit')
  }
}
