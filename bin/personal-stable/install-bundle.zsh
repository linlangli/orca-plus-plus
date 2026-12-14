#!/bin/zsh
set -eu
setopt pipefail
die(){ print -u2 -- "$*"; exit 1; }
[[ $(uname -s) == Darwin ]] || die '仅支持 macOS。'
name='Orca Personal Stable.app'
base=${0:A:h}
source_app="$base/$name"
profile="$HOME/Library/Application Support/orca-dev-local/stable"
dest="/Applications/$name"
if [[ ! -e "$dest" && ( -d "$HOME/Applications/$name" || ! -w /Applications ) ]]; then
  dest="$HOME/Applications/$name"
fi
mode=${1:-install}
case "$mode" in
  --check|--design-only|install|--app-only) ;;
  *) die '未知安装选项' ;;
esac
verify_app(){
  local bundle="$1" plist="$1/Contents/Info.plist"
  [[ -f "$bundle/Contents/Resources/orca-personal-stable" ]] || die '缺少 Personal Stable 标记。'
  [[ $(plutil -extract CFBundleIdentifier raw "$plist") == com.stablyai.orca.dev.personal-stable ]] || die '应用 ID 不匹配。'
  [[ $(plutil -extract CFBundleVersion raw "$plist") == "$version" ]] || die '版本不匹配。'
  codesign --verify --deep --strict "$bundle" || die '签名验证失败。'
}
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
verify_app "$source_app"
print "Orca Personal Stable $version ($arch)"
print "目标位置：$dest"
[[ -f "$base/Design/orca-plugin.json" && -s "$base/Design/mcp.cjs" ]] || die '缺少 Design 资源。'
if [[ "$mode" == --check ]]; then
  print '安装包检查通过。'
  exit 0
fi
[[ ! -L "$dest" ]] || die "目标是符号链接，请先检查 $dest"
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
  if [[ -e "$dest" ]]; then
    [[ $(plutil -extract CFBundleIdentifier raw "$dest/Contents/Info.plist") == com.stablyai.orca.dev.personal-stable ]] || die '同名目标不是 Personal Stable，已停止。'
  fi
  stage=$(mktemp -d "${dest:h}/.orca-stable.XXXXXXXX")
  ditto "$source_app" "$stage/$name"
  verify_app "$stage/$name"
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
verify_app "$dest"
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
if print -r -- "$listing" | "$node" -e 'process.exit(JSON.parse(require("fs").readFileSync(0)).result.plugins.some(p=>p.pluginKey==="local.design-studio")?0:1)'; then
  print '已检测到 Orca Design，保留现有插件和授权。'
  exit 0
fi
mkdir -p "$profile"
design=$(mktemp -d "$profile/design-local.XXXXXXXX")
ditto "$base/Design" "$design/plugin"
manifest="$design/plugin/orca-plugin.json"
"$node" - "$manifest" "$node" "$design/plugin/mcp.cjs" <<'JS'
const fs=require('node:fs')
const [file,command,mcp]=process.argv.slice(2)
const data=JSON.parse(fs.readFileSync(file))
if(data.id!=='design-studio'||data.main!=='worker.mjs')throw Error('Unexpected plugin')
data.contributes.mcpServers=[{name:'orca_design',command,args:[mcp]}]
fs.writeFileSync(file,JSON.stringify(data,null,2))
JS
"$cli" plugin check "$design/plugin" --json > "$design/check.json"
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
