name='Orca Personal Stable.app'
profile="$HOME/Library/Application Support/orca-dev-local/stable"
dest="/Applications/$name"
if [[ ! -e "$dest" && ( -d "$HOME/Applications/$name" || ! -w /Applications ) ]]; then
  dest="$HOME/Applications/$name"
fi
verify_app(){
  local bundle="$1" version="$2" plist="$1/Contents/Info.plist"
  [[ -f "$bundle/Contents/Resources/orca-personal-stable" ]] || die '缺少 Personal Stable 标记。'
  [[ $(plutil -extract CFBundleIdentifier raw "$plist") == com.stablyai.orca.dev.personal-stable ]] || die '应用 ID 不匹配。'
  [[ $(plutil -extract CFBundleVersion raw "$plist") == "$version" ]] || die '版本不匹配。'
  codesign --verify --deep --strict "$bundle" || die '签名验证失败。'
}
probe_version(){
  "$runtime" - "$1" <<'JS'
const {spawnSync} = require('node:child_process')
const result = spawnSync(process.argv[2], ['--version'], {
  encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'pipe']
})
if (result.status !== 0) {
  console.error(result.error?.message || result.stderr || result.signal || '启动失败')
  process.exit(1)
}
console.log(result.stdout.trim())
JS
}
check_codex_rtk(){
  local hook="$1/hooks/rtk-rewrite.sh"
  [[ -f "$hook" && ! -L "$hook" && ! "$hook" -ef "$HOME/.claude/hooks/rtk-rewrite.sh" ]] || return 0
  "$runtime" - "$hook" "$mode" <<'JS'
const fs = require('node:fs')
const { createHash } = require('node:crypto')
const [file, mode] = process.argv.slice(2)
const original = fs.readFileSync(file, 'utf8')
// Only patch the stock RTK v3 hook that sends updatedInput without allow on ask.
if (createHash('sha256').update(original).digest('hex') !==
    'ef0d630994fd7ef5f2b84fb66cd6249c493bb8736bcacd4734d7c798125018fb') process.exit(0)
if (mode === '--check') {
  console.warn('发现不兼容的 Codex RTK 钩子，运行安装脚本时会自动备份并修复：', file)
  process.exit(0)
}
const fixed = original.replace(/  # Ask: rewrite.*?\nelse\n/s, '  exit 0\nelse\n')
if (fixed === original) throw Error('未找到 RTK 的确认分支，取消替换')
const dir = fs.mkdtempSync(file + '.backup-')
const backup = dir + '/original'
const temp = dir + '/patched'
fs.copyFileSync(file, backup)
fs.writeFileSync(temp, fixed, { flag: 'wx', mode: fs.statSync(backup).mode & 0o777 })
require('node:child_process').execFileSync('/bin/bash', ['-n', temp])
if (fs.readFileSync(file, 'utf8') !== original) throw Error('RTK 钩子已改变，取消替换')
fs.renameSync(temp, file)
console.log('已修复 Codex RTK 钩子，原文件备份：', backup)
JS
}
check_codex(){
  local runtime="$1/Contents/Helpers/Orca Agents.app/Contents/MacOS/Orca Agents"
  local -x PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin"
  local cli node_bin detail node_error brew_bin library
  check_codex_rtk "$HOME/.codex" || print -u2 '无法检查或修复默认 Codex RTK 钩子。'
  if [[ -n "${CODEX_HOME:-}" && "$CODEX_HOME" == /* && ! "$CODEX_HOME" -ef "$HOME/.codex" ]]; then
    check_codex_rtk "$CODEX_HOME" || print -u2 '无法检查或修复自定义 Codex RTK 钩子。'
  fi
  cli=$(whence -p codex) || {
    print '未找到外部 Codex CLI。需要 Codex 时可在 Orca 内安装，或安装后重新运行 --check。'
    return 0
  }
  if [[ -x "${cli:h}/node" ]]; then
    PATH="${cli:h}:$PATH"
  fi
  if detail=$(probe_version "$cli" 2>&1); then
    print -r -- "Codex 检查通过：$detail ($cli)"
    return 0
  fi
  print -ru2 -- "Codex 无法启动：$cli"
  print -ru2 -- "$detail"
  node_bin=$(whence -p node) || return 1
  [[ "$detail" == *'Library not loaded:'* ]] || return 1
  if node_error=$(probe_version "$node_bin" 2>&1); then return 1; fi
  library=${node_error#*Library not loaded: }
  library=${library%%$'\n'*}
  [[ "$library" == /* && "$detail" == *"Library not loaded: $library"* ]] || return 1
  brew_bin="${node_bin:h}/brew"
  [[ "$node_bin" == /opt/homebrew/bin/node || "$node_bin" == /usr/local/bin/node ]] || return 1
  [[ -x "$brew_bin" && "${node_bin:A}" == "${node_bin:h:h}"/Cellar/node/*/bin/node ]] || return 1
  print -ru2 -- "Homebrew Node.js 缺少动态库。修复命令：$brew_bin reinstall node"
  [[ "$mode" != --check && -t 0 ]] || return 1
  if ! read -q 'answer?联网重装 Homebrew Node.js？可能改变全局 Node.js 版本，影响其他项目。[y/N] '; then
    print
    return 1
  fi
  print
  "$brew_bin" reinstall node || return 1
  probe_version "$node_bin" || return 1
  probe_version "$cli" || return 1
  print 'Node.js 和 Codex 复检通过。'
}
