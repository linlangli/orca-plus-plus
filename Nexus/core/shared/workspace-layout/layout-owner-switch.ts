import { readStartupLayoutOwner } from './layout-owner-startup'

/** Substituted by the dark builds (config/dark-build-switches.cjs); undeclared elsewhere. */
declare const ORCA_LAYOUT_OWNER: 'window' | 'main' | undefined

export const ORCA_LAYOUT_OWNER_IS_MAIN =
  // Read the define here, not through LAYOUT_OWNER_BUILD_ENABLED: the bundler folds only a local constant,
  // so shipped builds drop every branch on this switch.
  // oxlint-disable-next-line unicorn/no-typeof-undefined -- undeclared outside dark builds; a bare read throws.
  typeof ORCA_LAYOUT_OWNER !== 'undefined' &&
  ORCA_LAYOUT_OWNER === 'main' &&
  readStartupLayoutOwner(globalThis, (message) => console.warn(message)) === 'main'
