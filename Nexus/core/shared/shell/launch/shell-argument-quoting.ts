// Quoting spellings are byte contracts consumed by parsers/comparisons; keep variants separate.
// PowerShell lives in powershell-native-argument.ts; CommandLineToArgvW in @orca/process-host.

/** POSIX sh single-quoting: each `'` closes the quote, is escaped, and reopens it (`'\''`). */
export function quotePosixShell(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`
}

/** As `quotePosixShell`, but a non-empty word of only `A-Za-z0-9_./@:-` stays bare. */
export function quotePosixShellUnlessPlain(value: string): string {
  return /^[a-zA-Z0-9_./@:-]+$/.test(value) ? value : quotePosixShell(value)
}
