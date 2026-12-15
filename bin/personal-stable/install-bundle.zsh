#!/bin/zsh
set -eu
setopt pipefail
die(){ print -u2 -- "$*"; exit 1; }
[[ $(uname -s) == Darwin ]] || die '仅支持 macOS。'
source "${0:A:h}/stable-app.zsh"
base=${2:-${0:A:h}}
source_app="$base/$name"
mode=${1:-install}
case "$mode" in
  --verify-bundle|--check|--design-only|install|--app-only) ;;
  *) die '未知安装选项' ;;
esac
check_closed(){
  local exe
  for exe in "$dest/Contents/MacOS/Orca Personal Stable" "$dest/Contents/MacOS/Orca Dev"; do
    if ps -ax -o comm= | grep -Fx "$exe" >/dev/null; then
      die '请用 ⌘Q 退出 Orca Personal Stable 后重试。'
    fi
  done
}
version=$(plutil -extract CFBundleVersion raw "$source_app/Contents/Info.plist")
arch=$(plutil -extract architecture raw "$source_app/Contents/Resources/orca-local-build.json")
[[ "$arch" == "$(uname -m)" || ( "$arch" == x64 && "$(uname -m)" == x86_64 ) ]] || die "该安装包的架构为 $arch，与本机不符。"
autoload -Uz is-at-least
is-at-least 13.5 "$(sw_vers -productVersion)" || die '请使用 macOS 13.5 或更高版本。'
verify_app "$source_app" "$version"
print "Orca Personal Stable $version ($arch)"
print "目标位置：$dest"
[[ -f "$base/Design/orca-plugin.json" && -s "$base/Design/mcp.cjs" ]] || die '缺少 Design 资源。'
[[ "$mode" != --verify-bundle ]] || exit 0
if [[ "$mode" != --design-only ]] && ! check_codex "$source_app"; then
  print -u2 'Codex 账户、模型和登录可能不可用。请修复上述 CLI 后重新运行 --check。'
  [[ "$mode" != --check ]] || exit 1
  print -u2 '继续安装 Orca。'
fi
if [[ "$mode" == --check ]]; then
  print '安装包检查通过。'
  exit 0
fi
[[ ! -L "$dest" ]] || die "目标是符号链接，请先检查 $dest"
if [[ "$mode" != --design-only && -e "$dest" ]]; then
  plist="$dest/Contents/Info.plist"
  [[ $(plutil -extract CFBundleIdentifier raw "$plist") == com.stablyai.orca.dev.personal-stable ]] || die '同名目标不是 Personal Stable，已停止。'
  installed=$(plutil -extract CFBundleVersion raw "$plist")
  if [[ "$installed" == "$version" ]]; then
    verify_app "$dest" "$version"
    print "已安装最新版（与当前安装包一致）：$version"
    exit 0
  fi
  build_time(){
    [[ "$1" =~ '^[0-9.]+-local\.([0-9]+)\.[0-9a-f]+$' ]] || die "无法判断构建时间：$1"
    print "$match[1]"
  }
  old_time=$(build_time "$installed")
  new_time=$(build_time "$version")
  if (( old_time >= new_time )); then
    print "本机版本 $installed 不早于安装包，已跳过安装。"
    exit 0
  fi
  print "发现更新：$installed → $version"
fi
stage=''
cleanup(){
  if [[ -n "$stage" && -d "$stage" ]]; then
    if [[ -d "$stage/previous.app" && ! -e "$dest" ]]; then
      mv "$stage/previous.app" "$dest" || return
    fi
    [[ -d "$stage/previous.app" ]] || rm -rf -- "$stage"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
if [[ "$mode" != --design-only ]]; then
  check_closed
  mkdir -p "${dest:h}"
  stage=$(mktemp -d "${dest:h}/.orca-stable.XXXXXXXX")
  ditto "$source_app" "$stage/$name"
  verify_app "$stage/$name" "$version"
  check_closed
  if [[ -e "$dest" ]]; then
    mv "$dest" "$stage/previous.app"
    print "旧版备份：$stage/previous.app"
  fi
  mv "$stage/$name" "$dest"
  print "已安装：$dest"
  shortcut="$HOME/Desktop/$name"
  if [[ -d "$HOME/Desktop" && ! -e "$shortcut" && ! -L "$shortcut" ]]; then
    ln -s "$dest" "$shortcut" || print -u2 '桌面快捷方式创建失败，应用已安装。'
  fi
fi
verify_app "$dest" "$version"
[[ "$mode" != --app-only ]] || exit 0
node="$dest/Contents/Helpers/Orca Agents.app/Contents/MacOS/Orca Agents"
cli="$dest/Contents/Resources/bin/orca"
unset ORCA_CLI_COMMAND ORCA_ENVIRONMENT ORCA_PAIRING_CODE ORCA_REMOTE_PAIRING
export ORCA_USER_DATA_PATH="$profile"
if ! "$cli" status --json | "$node" -e 'process.exit(JSON.parse(require("fs").readFileSync(0)).result?.app.running?0:1)'; then
  open -g "$dest"
fi
ready=0
for attempt in {1..45}; do
  if listing=$("$cli" plugin list --json 2>/dev/null); then ready=1; break; fi
  sleep 1
done
(( ready )) || die '应用已安装。等待首次启动完成后，用 --design-only 重试插件安装。'
existing=$(print -r -- "$listing" | "$node" -e '
const p=JSON.parse(require("fs").readFileSync(0)).result.plugins.find(p=>p.pluginKey==="local.design-studio")
if(p) console.log(p.source?.kind==="local-path" ? p.source.reference : "external")')
if [[ -n "$existing" ]]; then
  if [[ "$existing" != "$profile"/design-local.????????/plugin || "${existing:A}" != "$existing" || ! -f "${existing:h}/install.json" ]]; then
    print '保留自行安装的 Orca Design。'
    exit 0
  fi
  bundled=$(plutil -extract version raw "$base/Design/orca-plugin.json")
  current=$(plutil -extract version raw "$existing/orca-plugin.json")
  if is-at-least "$bundled" "$current"; then
    print "已安装 Orca Design $current，跳过更新。"
    exit 0
  fi
fi
mkdir -p "$profile"
design=$(mktemp -d "$profile/design-local.XXXXXXXX")
ditto "$base/Design" "$design/plugin"
target=${existing:-$design/plugin}
manifest="$design/plugin/orca-plugin.json"
"$node" - "$manifest" "$node" "$target/mcp.cjs" <<'JS'
const fs=require('node:fs')
const [file,command,mcp]=process.argv.slice(2)
const data=JSON.parse(fs.readFileSync(file))
if(data.id!=='design-studio'||data.main!=='worker.mjs')throw Error('Unexpected plugin')
data.contributes.mcpServers=[{name:'orca_design',command,args:[mcp]}]
fs.writeFileSync(file,JSON.stringify(data,null,2))
JS
"$cli" plugin check "$design/plugin" --json > "$design/check.json"
if [[ -n "$existing" ]]; then
  mv "$existing" "$design/previous"
  if mv "$design/plugin" "$existing" && "$cli" plugin update local.design-studio --json > "$design/update.json"; then
    print "Orca Design 已更新至 $bundled，旧版备份：$design/previous"
    exit 0
  fi
  [[ ! -e "$existing" ]] || mv "$existing" "$design/failed"
  mv "$design/previous" "$existing"
  die "Orca Design 更新失败，已恢复原插件目录。请检查 $design/update.json"
fi
if ! "$cli" plugin install "$design/plugin" --json > "$design/approval.json" 2>&1; then
  fingerprint=$("$node" - "$design/approval.json" <<'JS'
const {error}=JSON.parse(require('node:fs').readFileSync(process.argv[2]))
console.error(error?.message)
if(error?.code!=='approval_required'||error.data.pluginKey!=='local.design-studio'||error.data.action!=='install')process.exit(1)
console.log(error.data.approvalFingerprint)
JS
  ) || die "无法安装插件，请检查 $design/approval.json"
  print 'Orca Design 会以当前用户权限运行本地 Node.js 代码并注册 MCP 服务。'
  if [[ ! -t 0 ]] || ! read -q 'answer?信任并安装此本地插件？[y/N] '; then
    print $'\n已保留主程序，跳过插件。'
    exit 0
  fi
  print
  "$cli" plugin install "$design/plugin" --json --approve "$fingerprint" > "$design/install.json"
fi
"$cli" plugin list --json | "$node" -e 'if(!JSON.parse(require("fs").readFileSync(0)).result.plugins.some(p=>p.pluginKey==="local.design-studio"&&p.mcpServers.some(s=>s.name==="orca_design")))process.exit(1)'
print 'Orca Design 已安装。'
