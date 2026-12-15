import { Fragment, h } from '../bootstrap.js'
import { CLASSES } from '../styles/classes.js'
import { SessionToolsIcon } from './icon.js'

export function SessionToolsTabTitle({ useTabInfo }) {
  const { tab } = useTabInfo()
  return h(Fragment, null,
    h(SessionToolsIcon, { size: 16, className: CLASSES.tabIcon }),
    tab.title)
}
