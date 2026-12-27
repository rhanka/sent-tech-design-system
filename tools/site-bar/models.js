import { getModelProfile } from '@catalog'

// Same order as ToolMark. The catalogue supplies both the names and the
// supported effort levels. A reasoning tier alone does not imply a control.
const tools = [
  ['anthropic', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
  ['openai', 'gpt-6.2-sol', 'gpt-6-luna'],
  ['muse', 'muse-ember-1.1', 'muse-spark-1.3', 'muse-wonder-1.0'],
  ['gemini', 'gemini-4-helium', 'gemini-4-argon', 'gemini-4-hydrogen'],
  ['mistral', 'mistral-5-flash', 'mistral-5-nano', 'mistral-large-4']
]

export const modelsForTool = tools.map(([provider_id,...ids]) => ids.map(model_id => {
  const model = getModelProfile(provider_id,model_id)
  return {
    provider_id, model_id,
    label: model.label.replace(/^(Muse|Gemini|Mistral) /,'').replace(/^(\d+) (.+)$/,'$2 $1'),
    default_contexts: model.defaultTaskHints,
    levels: model.capabilities.reasoning.supportedEfforts ?? []
  }
}))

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
