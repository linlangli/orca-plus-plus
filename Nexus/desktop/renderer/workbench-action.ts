import type { WorkAction } from '../../protocol/workbench'
export function workbenchAction(
  mode: WorkAction['kind'],
  path: string,
  name: string,
  stamp: string,
  value: string,
  original?: string
): WorkAction {
  switch (mode) {
    case 'create':
      return { kind: mode, path: name, text: value }
    case 'edit':
      return {
        kind: mode,
        path,
        stamp,
        text:
          original?.includes('\r\n') && !/(?<!\r)\n/.test(original)
            ? value.replace(/\r?\n/g, '\r\n')
            : value
      }
    case 'rename':
      return { kind: mode, path, stamp, to: name }
    case 'find':
      return { kind: mode, query: value }
    case 'commit':
      return { kind: mode, stamp, message: value }
    case 'status':
      return { kind: mode }
    case 'branch':
    case 'switch':
    case 'removeBranch':
      return { kind: mode, name, stamp }
    case 'stage':
    case 'unstage':
    case 'delete':
    case 'discard':
      return { kind: mode, path, stamp }
  }
}
