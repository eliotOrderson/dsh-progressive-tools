import { PACKAGE } from '../bootstrap.js'
import { SessionToolsIcon } from './icon.js'

export const SESSION_TOOL_SELECTION_KIND = 'dsh-progressive-tools/tool-selection'

export function toolSelectionDefinition(t) {
  return {
    id: PACKAGE,
    kind: SESSION_TOOL_SELECTION_KIND,
    priority: 'extension',
    title: () => t('sessionTabTitle'),
    guide: [{
      id: 'tool-selection',
      order: 30,
      title: () => t('sessionTabTitle'),
      description: () => t('sessionGuideDescription'),
      icon: SessionToolsIcon,
    }],
  }
}
