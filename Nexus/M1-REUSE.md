# M1 工作台 · 开发前复用评估

[需求](PRD.md#workspace) · [全部候选](ORCA-REUSE.md) · [运行说明](README.md)

评估时点为 M0 本地提交 `3238b96a26`。选择顺序是行为和权限是否匹配、能否独立运行、能否保留上游测试、依赖和运行成本。2026-12-24 在当前仓库用 Node 24 与 esbuild 0.28.2 逐入口执行 `bundle + format=esm + packages=external + write=false`。下列数字来自 `metafile.inputs`，不代表包体或启动速度。TSX 用浏览器目标，图片按文件处理，忽略 CSS 内容。其他入口用 Node 目标。

| 候选与构建输入数                                                                                                                                                                                                                                                                          | 可借用的能力                              | M1 决策与理由                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [目录实例创建](../src/main/runtime/workspaces/creation/runtime-folder-worktree-create.ts) 328，[Git 工作树创建](../src/main/runtime/workspaces/creation/runtime-local-git-worktree-create.ts) 1,311，[创建去重](../src/main/runtime/workspaces/creation/worktree-create-idempotency.ts) 2 | 目录和 Git 两条路径、请求去重、创建后核对 | 先允许把已有普通目录或 Git worktree 归入项目。按主机真实目录去重，项目只负责组织。拒绝把多个同路径实例标为隔离。创建分支或磁盘目录要有显式预览，跳过自动开终端及钩子 |
| [标签状态](../src/renderer/src/store/slices/tabs/tab-group-state.ts) 7                                                                                                                                                                                                                    | 实体 ID 与展示位置分离                    | 依赖轻，但数据类型绑定 Orca 布局与分组。Nexus 把可见标签、排序、草稿留在控制端，宿主保存会话。关闭视图不删除历史或停止执行                                           |
| [单源分叉](../src/main/native-chat/agent-session-journal/journal-fork-preparation.ts) 385                                                                                                                                                                                                 | 固定来源与历史截点                        | 新建多来源会话，按同主机同工作树核对，冻结历史供后续请求参考。禁止共享原生线程或重放命令及审批。保留来源、合并预览、超限说明                                         |
| [快速打开解析](../src/shared/quick-open/quick-open-query-target.ts) 11，[历史检索](../src/main/ai-vault-search/query/session-search-engine.ts) 41，[主机文件搜索](../src/main/runtime/files/search/file-search.ts) 902                                                                    | 路径、行列解析与匹配排序                  | 优先使用纯解析器。历史检索虽小却依赖 AI Vault 的索引代际、来源及表结构。首轮只查询已授权的当前 Nexus 主机数据，按结果限量返回。后续根据真实数据量再调整索引          |
| [原生变更提取](../src/main/codex/structured/items/codex-file-change-patch.ts) 235，[差异组件](../src/renderer/src/components/native-chat/tools/diffs/NativeChatTurnDiffRollup.tsx) 3,330，[磁盘前置校验](../src/shared/file-write/file-write-disk-precondition.ts) 3                      | 路径安全、版本核对、按文件看差异          | 先交付只读预览，工作区 Git 差异可能含用户修改。等能取得每轮写前、写后和当前版本，且能证明归属时才提供单轮撤销。保留原生校验约束，排除目录回滚                        |

**M0 自身要改的地方**　每次轮询都将累计事件复制到渲染器，即使仅有一个会话处于前台。完整工作台继续放大这个成本。将不变历史留在控制端，增量同步，主机切换或撤权时隔离视图。项目外 Chats 必须拥有独立范围，不能把上一次的工作目录当作默认值。扩展数据库前保留 M0 数据与原生线程映射，验证旧库升级和跨重启恢复。

**本轮验收**　同一目录不同标签，关掉再恢复。两个独立目录归入一个项目。Chats 与项目会话互不继承上下文。合并后可核对来源并保留原会话。搜索定位，右栏不重启任务。A 切换 B 后的迟到消息不污染当前视图，撤销设备权限后无法继续读写。

## 实现与验证

- [搜索](desktop/renderer/search-snapshot.ts) 与 [只读文件服务](host/domains/files.ts) 复用 Orca 路径解析、Quick Open 排序、目录排序、移动端路径检查、二进制识别与敏感信息遮盖。搜索走随包的当前平台 ripgrep，Git 只取状态和原始 blob，差异在进程内计算。积累大仓库查询数据后再判断是否需要持久索引。
- [合并](host/storage/merge.ts) 在单个事务中校验来源并持久化。预览和主机使用[同一历史整理逻辑](protocol/merge-history.ts)，传给 Codex 的材料与首轮用户正文分开保存。只取各来源已经结束的轮次，嵌套合并去重。摘要为可预览的首末请求、最后回复尾段和结束状态。
- [快照](host/storage/journal.ts) 使用主机实例、SQLite 写入计数与最后事件序号判断变化。无变化返回空结果，有变化时按页发送新增事件，来源批量查询。仅重命名也会更新视图。主机切换时卸载旧视图，撤权后清空远端快照。初次连接仍需分页装入该主机全部历史，长期数据量和内存峰值须继续测量。
- 在相同 electron-vite 生产构建下，将搜索和合并按需加载，并把预览算法与 Zod 校验模块分开后，初始 JS 从约 1,116 kB 降至约 894 kB。此处是同一阶段优化前后的未压缩文件大小，不能推算启动速度。
- 以 M0 代码生成含 WAL 的真实旧库，升级后 5 个线程和 164 条历史事件保留，三个中断任务各追加一次终态。重复启动、迁移失败回滚、拒绝更新版本均通过。另用真实 Codex CLI 与回环测试服务验证合并输入，使用隐藏 Electron 渲染器检查 1280 × 800 和 830 × 660 下的操作。跨机部分为两个独立本地进程，尚待异机实测。

## M1 后续开发

- [本机账户](host/domains/account.ts) 复用 Orca 的登录页白名单、授权超时常量及已有 Codex stdio 适配器。设备码留在执行主机，按登录 ID 核对完成通知并重新查询账户。单账户场景省去跨端分发登录状态与账户池调度。
- [工作树创建](host/domains/worktree.ts) 复用 Orca 的 `isSafeGitRefName`、进程封装及 Nexus 已有 Git 查询。创建前固定仓库身份与 HEAD，确认后独占创建目录并核对 Git 结果。禁用钩子，跳过终端初始化与自动清理分支，保留异常现场。
- Codex CLI 0.177.4 的原生文件审批请求没有可靠的完整写入前后文本。Git 差异又可能混入其他会话及用户操作。[项目工具](host/domains/project-tools.ts) 只在本机新建项目线程时注册，保留原生只读沙箱。[文件写入](host/domains/guarded-text.ts) 复用 Orca 的磁盘签名与 `compareDiskWritePrecondition`，并校验路径、实际内容和文件身份。
- [变更记录](host/storage/change-log.ts) 按执行 ID 保存写前和写后文本，确认写入后才发布事件。撤销与重新应用都经过[同一预览和确认流程](host/domains/edit-review.ts)，不重置工作目录。使用临时仓库、真实 Codex CLI 与本机模拟响应验证并发提议、陈旧预览、跨重启撤销和手工修改保留。

## 文件生命周期与跨设备审批

- [工作树归档](host/storage/workspace-archive.ts) 复用原工作树 ID、会话与主机事件。以归档标记控制可见性和可执行性，保留本地草稿、磁盘文件及 Git 分支。归档不调用 Orca 的目录清理逻辑。
- [写入保护](host/domains/guarded-text.ts) 沿用 Orca 路径、二进制、敏感内容与磁盘前置检查。v4 变更记录区分空文件、路径不存在和旧版纯文本修改。只允许在已有目录独占新增。删除前核对读取时的版本，恢复时不覆盖同名文件。
- [远端审批](host/domains/runs.ts) 沿用现有配对、端到端加密传输和主机上的审批队列。相同文件提议可以在两端审阅，确认时重新核对执行 ID、审批 ID、发起预览的设备、授权和磁盘版本。执行主机串行保存。历史回退只在本机开放。
- [真实账户验证](scripts/live-smoke.mjs) 通过现有本机 CLI 使用独立 Chat，取当前事件序号作为起点，检查新建和续接两轮回复。与离线验证分开，需主动确认额度消耗。

## 把日常操作留在会话里

- [消息流](host/adapters/orca/codex-stdio.ts) 沿用 Orca 的 `createCodexRecordReader` 合并同批增量。活跃输出期间加快增量同步，静默时回落。沿用仓库已有的 `marked` 分词器，以 React 节点展示常用 Markdown。原始 HTML 和内嵌媒体以文本显示，超过 128 × 1024 个 UTF-16 单元或解析失败时直接显示纯文本。[工具详情](desktop/renderer/timeline.tsx) 保留原始事件顺序，复用 Orca 字段读取器和脱敏规则。
- [即时补充](host/adapters/orca/codex-steer.ts) 采用 Orca 结构化轮次补充的核对方式，绑定 `expectedTurnId`，核对 Codex 回执。独立处理补充超时和迟到回执，不中断整个会话。没有移植完整的终端调度和多供应商回退逻辑。
- [发送队列](host/storage/message-queue.ts) 与会话共用执行主机 SQLite。每次写入核对队列版本，取出队首和创建下一轮在同一事务完成。补充回执、移除对应排队消息和追加记录在同一事务完成。发送前重新核对来源设备与专用账户文件的元数据。所有会话待发文本与引用描述合计最多 1 MiB。程序异常退出后需要用户核对，不能把跨进程回执和磁盘事务当作一次原子操作。
- [引用](host/domains/citations.ts) 复用已有文件和差异读取边界。草稿与队列只存路径、版本、范围和归属。发送、补充、排队出队时，从原工作树读取并匹配摘要，失效时保留消息。
- [主机待办](host/storage/attention.ts) 复用已有配对连接和主机选择器。非当前主机只取摘要，离线时清空该主机待办并降低重试频率。只有进入具体会话后才可审批。
