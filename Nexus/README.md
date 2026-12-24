# Nexus · M0

[产品需求](PRD.md) · [架构决策](ARCHITECTURE.md) · [Orca 复用清单](ORCA-REUSE.md) · [工作台设计](DESIGN-INDEX.md)

这里是可独立启动的最小工作台。选择一个普通目录，在同一工作树打开多个独立的 Codex 会话。主机拥有执行进程和记录，退出窗口后，其他获准的控制端仍可查看任务、处理审批或停止执行。每台主机当前只接一个专用 Codex 身份。

## 本地运行

在 Orca 仓库根目录使用 Node.js 24、pnpm 12.18.0 与可通过 PATH 运行的 Codex CLI。首次检出安装依赖并构建仓库内的进程库。

```sh
pnpm install --frozen-lockfile
pnpm run build:packages
pnpm --filter nexus run build
pnpm --filter nexus run package:host
pnpm --filter nexus run smoke
```

`package:host` 复用仓库的下载与校验逻辑，为当前平台准备固定版本 Node。独立主机需要 `Nexus/out/` 中的 `host.mjs`、`cli.mjs`、`modules/` 和 `runtime/`。发布目录不入库。开发阶段没有固定运行时时可使用本机 Node 24。

`smoke` 在临时目录运行真实 Codex CLI，接入只监听本机回环地址的测试 Responses 服务，用合成内容验证协议和状态。不会读取已有 Codex 登录，不需要 API 密钥。不会验证官方模型的联网效果。测试结束后清理临时目录。

### 进入工作台

```sh
pnpm --filter nexus start
```

如果机器上的 pnpm 自动切换版本时报告 `ENOEXEC`，已构建的工作台也可以从仓库根目录执行 `node_modules/.bin/electron Nexus`。这条路径要求已经执行过 `package:host`。

正常启动时工作台会尝试连接本地主机，未启动时自动拉起。关闭工作台不会主动停止任务。自动拉起的本地主机在没有任务和客户端约五分钟后退出。手动启动或启用远程访问的主机保持在线。

第一次发送前需要在执行主机为 Nexus 单独登录。先启动一次工作台以创建私有目录，再在终端运行以下命令。示例适用于 macOS 和 Linux，使用默认数据目录。

```sh
CODEX_HOME="$HOME/.nexus/host-v1/codex" codex -c 'cli_auth_credentials_store="file"' login
```

如果设置了 `NEXUS_HOME`，请将上述 `$HOME/.nexus` 换成对应的绝对路径。保持登录目录的私有权限。不要将 Orca 的配置、凭据或浏览器资料复制到这里。当前默认以只读沙箱启动，超出范围的命令需单独审批。批准可能允许命令在沙箱外执行。请只在受信任的工作目录使用并仔细核对命令。写文件审批及其他尚未实现的授权会被拒绝。

## 两台电脑联调

默认不开网络端口。在电脑 B 关闭本地工作台并确保没有运行中任务。若已有自动拉起的主机，先执行 `node Nexus/out/cli.mjs shutdown`。指定 B 的实际局域网 IPv4 地址和固定端口，主机重启时应继续使用相同地址、端口与数据目录。

```sh
NEXUS_BIND=192.168.1.25 NEXUS_PORT=47821 node Nexus/out/host.mjs
```

1. 在 B 的另一个终端运行 `node Nexus/out/cli.mjs offer`，取得两分钟有效的一次性邀请。邀请包含敏感凭证，只通过私密通道交给自己的控制端。
2. 在 A 运行 `node Nexus/out/cli.mjs pair B`，通过标准输入粘贴邀请，回车后按 Ctrl+D 结束输入。`B` 是本机设备别名。不要将凭证放在命令参数中。
3. 在 B 运行 `node Nexus/out/cli.mjs devices`，与 A 比对设备 ID 和校验码。一致后运行 `node Nexus/out/cli.mjs approve <设备ID>`。配对将授予该主机所有已登记工作树的会话读取、创建、发送、停止和命令审批权限。仅批准自己信任的设备。
4. 在 A 的工作台左上角切换到 B。也可以运行 `NEXUS_PEER=B node Nexus/out/cli.mjs snapshot` 核对目标主机和会话。远端只能操作 B 已登记的目录。目录添加、配对管理和主机关停限 B 本地。
5. 在 B 运行 `node Nexus/out/cli.mjs revoke <设备ID>` 撤销设备。已启动的任务仍归 B 所有。A 的旧凭证失效，重新配对时使用新的别名。

## 命令与数据

在下表各命令前加 `node Nexus/out/cli.mjs`。如要操作另一台电脑，在命令前设置 `NEXUS_PEER`，连接失败不会回落到本机。

| 命令                                              | 用途                                                             |
| ------------------------------------------------- | ---------------------------------------------------------------- |
| `open <目录>`                                     | 本地登记目录，解析符号链接并返回第一个会话 ID                    |
| `snapshot [序号]`                                 | 输出主机、目录、会话和序号之后最多 64 条事件。用末尾序号继续读取 |
| `new <工作树ID> [操作UUID]`                       | 在同一目录中创建独立上下文                                       |
| `send <会话ID> <文本> [操作UUID]`                 | 返回执行 ID。超时先查快照，相同内容重试复用同一个操作 UUID       |
| `decide <审批ID> allow` 或 `decide <审批ID> deny` | 仅第一次生效。请求五分钟无人处理则拒绝                           |
| `stop <执行ID>`                                   | 请求中止，查看快照确认终态                                       |
| `shutdown`                                        | 退出空闲主机，仍有任务时拒绝                                     |

默认数据位于 `~/.nexus`。`host-v1/` 存储会话库、私有 Codex 环境、本机认证和配对状态，`desktop-v1/` 存储本地视图，`peers/` 存放控制端配对凭证。不要共享这些目录。会话正文及输出保存在本机，输入时不要粘贴密钥。主机异常退出后，未完成任务标为中断，不自动重放外部命令。

## 当前边界

**空闲主机基线**　在本机使用固定版 Node 24.22.3、全新数据目录启动五次，从创建主机进程到报告就绪用时 182、100、91、87、92 ms，中位数 92 ms。每次就绪 1.5 秒后用 macOS `ps` 采样，主机 RSS 为 68–69 MiB，CPU 读数均为 0.0%。采样时未启用网络监听、Electron 窗口或 Codex 子进程。数据仅用于同环境复测，不代表整机使用成本或长期 CPU 占用。

本轮用 macOS arm64、Node 24.22.3、Codex CLI 0.177.4 验证了独立主机包、目录别名、跨进程去重、真实 CLI 的会话恢复与中止、双端审批竞争和撤权。桌面用 1280 × 800 隐藏渲染器验证了关闭窗口时主机继续等待审批、重开后的历史回放和跨主机草稿隔离。两台主机用同一台电脑上的独立进程与数据目录模拟，使用回环网络。实际跨机网络、Windows 与 Linux 安装包、官方账户联网对话还需要实机验证。

M0 验证普通文件夹、单一 Codex 身份、执行历史、停止和审批、主机独立生命周期、局域网配对与撤权。工作树和会话仍采用最小数据模型。后续阶段再接入多账户、Bot、MCP、SKILL、文件撤销、移动应用与公网中继。尚无自动安装的系统常驻服务。主机睡眠、关机、进程退出或网络不可达时无法远程执行。
