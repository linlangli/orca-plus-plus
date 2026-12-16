#!/bin/zsh
set -eu
setopt pipefail
here=${0:A:h}
app=${1:A}
design=${2:A}
out=${3:A}
mkdir -p "$out"
metadata="$app/Contents/Resources/orca-local-build.json"
arch=$(plutil -extract architecture raw "$metadata")
version=$(plutil -extract version raw "$metadata")
[[ "$arch" =~ '^(arm64|x64)$' && "$version" =~ '^[A-Za-z0-9.-]+$' ]] || exit 1
name="Orca-Personal-Stable-$version-installer4-$arch.dmg"
stage=$(mktemp -d "$out/.dmg.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
image="$stage/image"
mkdir "$image"
ditto "$app" "$image/Orca Personal Stable.app"
ditto "$design" "$image/Design"
plutil -replace contributes.mcpServers.0.args -json '["mcp.cjs"]' "$image/Design/orca-plugin.json"
plutil -convert json "$image/Design/orca-plugin.json"
ln -s /Applications "$image/Applications"
cp "$here/stable-app.zsh" "$image/stable-app.zsh"
cp "$here/install-bundle.zsh" "$image/安装 Orca.command"
chmod 755 "$image/安装 Orca.command"
cat > "$image/安装说明.txt" <<'TXT'
Orca Personal Stable · macOS 13.5+
镜像仅比较随附版本，已安装同版或更新版本时跳过。需要更新时请先退出 Personal Stable。

双击「安装 Orca.command」安装主程序和 Orca Design。首次启用插件时请查看权限，信任后按 y。
使用 Codex 时建议运行安装脚本，它会检查本机 Codex 能否启动。拖入 Applications 会跳过检查。
安装脚本会备份并修复已知不兼容的 Codex RTK v3 钩子。
安装脚本会备份 hooks.json 并移除已知会在自动压缩时返回无效 JSON 的旧版 PreCompact 指令。
安装脚本会备份并迁移 Codex 的旧版 multi_agent 设置，保留已有的 agents.enabled。
如已拖入应用，仍可在终端执行卷内的「安装 Orca.command」并加 --design-only 补装插件。
Design 使用应用自带的 Node.js。请勿单独加载镜像中的 Design 目录。
安装后可以推出镜像，聊天账号需在新设备自行登录。

这是自用构建，未经过 Apple 公证。请核对来源和 SHA-256 以后再决定是否打开。
TXT
"$image/安装 Orca.command" --verify-bundle
hdiutil create -quiet -fs HFS+ -format UDZO -volname 'Orca Personal Stable' -srcfolder "$image" "$stage/$name"
hdiutil verify -quiet "$stage/$name"
mv -f "$stage/$name" "$out/$name"
cd "$out"
shasum -a 256 "$name" > "$name.sha256"
print -r -- "$name" > "$stage/current"
mv -f "$stage/current" "$out/latest-$arch.txt"
print "已创建：$out/$name"
