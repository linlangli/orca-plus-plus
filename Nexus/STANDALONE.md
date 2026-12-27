# Nexus 独立项目

进入本目录，使用 Node.js 24 和 pnpm 12.18.0。桌面端需要系统图形环境。实际对话和本地冒烟验证需要在 PATH 中安装 Codex CLI。

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run build
pnpm run package:host
pnpm run smoke
pnpm start
```

可以将本目录单独复制到空目录或新仓库。复制源文件、资源、许可证、补丁和 pnpm 配置，排除 node_modules、out 和 native 下的 build 目录。请勿携带个人账户、代理、配对或会话数据。Windows 编译原生模块还需要 Python、Visual Studio C++ 构建工具和 Windows SDK。

运行 package:host 时优先校验已有的 out/runtime、NEXUS_NODE_BINARY 指定的可执行文件或当前 Node。没有匹配版本时按 scripts/node-runtime-pin.ts 的平台清单下载，分别校验压缩包和可执行文件。Windows 需支持解压 zip 的系统 tar。开发版本可以用 pnpm start 提供的 Node，分发版本应包含打包后的运行时。

## 代码来源与取舍

从 Orca 提交 fae918f4d 迁入代码，保留原 MIT 许可。core 中的模块由 Nexus 独立维护。Orca 后续改动不会自动同步。ORCA-REUSE.md 和早期架构文档记录最初评估，文中的外部源码路径只用于追溯。

| 评估对象       | 发现                                                                   | Nexus 的处理                                                                                                     |
| -------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 项目会话和模型 | 原模型目录还负责启动配置、服务层级与整个会话选项系统                   | 提取分页读取、流式解析、上下文统计与权限策略。保留 Nexus 的模型路由、审批和撤销流程                              |
| 临时聊天       | Orca 通过已完成回复创建旁聊，依赖原生聊天记录结构                      | 用本地事件确定最近完成的回复，复用 Nexus 分支预览。新会话有独立目录，只带确认过的对话文字，不自动发送            |
| Bot            | 名称匹配只需要标识和名称，原类型还引入云端共享、导入和自动化配置       | 保留群组提及、歧义识别和头像回退，使用本机角色与记忆。临时聊天不自动继承 Bot 角色                                |
| 输入和显示     | 原编辑器依赖工作台状态、翻译和语法高亮目录                             | 提取输入法按键处理、选中文字后粘贴链接和常用代码语言名。使用本地主题、字体与基础控件，模型输出继续按安全文本渲染 |
| 进程和存储     | 主机需要可靠的进程退出、单实例与 SQLite 读写，桌面监控器只服务于原应用 | 保留进程树管理、数据库整数读取和大参数处理，去掉主线程监控依赖                                                   |
| 远程访问       | 安全协议需要保持设备兼容与明确的用户确认                               | 本地维护原有传输和设备凭据模块，保留 Tailscale 配对、身份校验及本机操作限制                                      |

## 发布检查

在仓库外安装并验证。smoke 在临时目录运行本机回环服务，覆盖工作树、独立会话、设备批准与撤销、队列、停止和重启恢复。不要用真实凭据代替测试配置。单独在各目标系统检查终端、原生插件与桌面交互。可选的「从 Orca 导入」只在主动操作时读取本机 Orca 的账户资料。

## 中转站与执行器

在账户管理中添加「中转站」，填写服务根地址或以 /v1 结尾的地址和密钥。检测后可调整模型列表。也可以使用「从 Orca 导入」。导入会校验来源账户标识与端点，系统无法解锁原密钥时可用「补全」重新填写。已存在的同名同地址账户不会被覆盖。

- Claude 默认使用 Claude Code 和 Messages 接口。Gemini 使用 Gemini CLI 和 Gemini 原生接口，暂限文字对话。安装 Gemini CLI 可使用 `npm install --prefix ~/.nexus/gemini-cli @google/gemini-cli@0.74.1`，也可使用 PATH 中的 gemini。
- 其他模型默认使用 Codex。GPT、o 系列和 Codex 模型优先使用 Responses，其他模型优先使用 Chat Completions。仅在同一站点明确拒绝协议时尝试另一种协议。鉴权、限流、超时或已开始输出时不跨协议重试。Claude 或 Gemini 模型仅提供 OpenAI 兼容接口时，可在模型菜单手动选择 Codex。
- 切换执行器保留当前会话，主机按账户和执行器保存原生线程与同步位置。Codex 通过 `thread/inject_items` 按角色补齐消息。Claude Code、Gemini CLI 通过 `--resume` 恢复，Antigravity 按 ACP 能力选择加载或新建会话，补充历史以只读资料随下一条消息发送。
- `core/shared/native-chat/transcript/agent-session-handoff-context.ts` 从 Orca 迁移了首尾摘录、工具独立额度和消息排序规则。Nexus 按本地事件保留原始需求与未完成步骤，限制历史片段总量，并使用现有的敏感信息过滤逻辑。历史和集成共用本地 o200k_base 估算器。SQLite v7 在每个原生线程上保存最近的模型和用量，旧记录等执行器再次回报后显示。
- host/adapters/relay 中的请求、流式响应和长度限制代码迁自 Orca Personal 的 chat-bridge 与 bounded-response-text，遵循原 MIT 许可。Nexus 主机按轮次在本机回环地址创建临时接口，限制访问令牌、路径与模型，结束时关闭。
