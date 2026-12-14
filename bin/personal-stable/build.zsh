#!/bin/zsh
set -eu
setopt pipefail
root=${0:A:h:h:h}
mode=$1
source_mode=$2
die(){ print -u2 -- "$*"; exit 1; }
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$root"
[[ -e .git ]] || die '请从 Git 克隆 Orca++，保留根目录的 .git。'
xcode-select -p >/dev/null 2>&1 || die '请先运行 xcode-select --install 安装 Apple 编译工具。'
xcrun --find swiftc >/dev/null || die '缺少 Swift 编译器。'
branch=personal/stable
[[ "$(git branch --show-current)" == "$branch" ]] || die "请在 $branch 分支运行安装脚本。"
[[ -z "$(git status --porcelain)" ]] || die '工作树有未提交内容，已停止。'
if [[ "$mode" == --check ]]; then
  print "本地源码：$(git rev-parse --short HEAD)"
  print "工作树：$root"
  print "可用空间：$(df -h "$root" | tail -1 | awk '{print $4}')"
fi
if [[ -x /opt/homebrew/opt/node@24/bin/node ]]; then
  export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
elif [[ -x /usr/local/opt/node@24/bin/node ]]; then
  export PATH="/usr/local/opt/node@24/bin:$PATH"
fi
if ! node -e 'process.exit(process.versions.node.split(".")[0]==="24"?0:1)' 2>/dev/null; then
  command -v brew >/dev/null || die '源码构建需要 Node.js 24，请先安装 Node.js 24 或 Homebrew。'
  if [[ "$mode" == --check ]]; then
    print '将通过 Homebrew 安装 node@24。'
  else
    brew install node@24
    export PATH="$(brew --prefix node@24)/bin:$PATH"
  fi
fi
[[ -f "$root/.tools/package-lock.json" ]] || die '缺少 .tools/package-lock.json，请复制隐藏目录 .tools。'
export PATH="$root/.tools/node_modules/.bin:$PATH"
if [[ "$mode" == --check ]]; then
  print '源码预检完成。首次构建需要联网安装锁定版本的依赖。'
  exit 0
fi
if [[ "$source_mode" == --update ]]; then
  git fetch origin refs/heads/personal/stable
  git merge-base --is-ancestor HEAD FETCH_HEAD || die '本地分支与远端不一致，已停止，未覆盖本地提交。'
  if [[ "$(git rev-parse HEAD)" != "$(git rev-parse FETCH_HEAD)" ]]; then
    git merge --ff-only FETCH_HEAD
    exec "$root/bin/personal-stable/build.zsh" "$mode" --build
  fi
fi
if [[ ! -x "$root/.tools/node_modules/.bin/pnpm" || ! -x "$root/.tools/node_modules/.bin/bun" ]] ||
   [[ "$(pnpm --version 2>/dev/null)" != 12.18.0 || "$(bun --version 2>/dev/null)" != 1.4.4 ]]; then
  npm ci --prefix "$root/.tools" --no-audit --no-fund
fi
export ORCA_BUILD_PERSONAL_STABLE=1 ORCA_COMPUTER_MACOS_SIGN_IDENTITY=- CSC_NAME=- CSC_IDENTITY_AUTO_DISCOVERY=false
export ORCA_BUILD_COMMIT=$(git rev-parse --short=12 HEAD)
export ORCA_LOCAL_BUILD_VERSION="$(node -p 'require("./package.json").version')-local.$(node -p 'Date.now()').$ORCA_BUILD_COMMIT"
export ORCA_ELECTRON_PACKAGE_CACHE_ROOT="$HOME/Library/Caches/electron"
stage=$(mktemp -d "${TMPDIR:-/tmp}/orca-build.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
pnpm install --frozen-lockfile
(cd mobile && pnpm install --frozen-lockfile)
pnpm run build:release
pnpm run ensure:electron-runtime
cat > "$stage/package.cjs" <<'JS'
const config=require(process.cwd()+'/config/electron-builder.config.cjs')
config.directories.output=__dirname+'/build'
module.exports=config
JS
pnpm exec electron-builder --config "$stage/package.cjs" --mac --dir --publish never -c.mac.identity=-
apps=("$stage"/build/mac*/"Orca Personal Stable.app"(N))
(( ${#apps} == 1 )) || die '没有找到唯一的 Orca Personal Stable.app。'
mkdir "$stage/design"
cp plugins/design/{package.json,bun.lock} "$stage/design/"
(cd "$stage/design" && bun install --frozen-lockfile --ignore-scripts)
node --import tsx plugins/design/build.mjs "$stage/design"
"$root/bin/personal-stable/make-dmg.zsh" "$apps[1]" "$stage/design/dist" "$root/releases"
