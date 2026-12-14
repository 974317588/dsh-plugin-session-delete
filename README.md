# DSH 会话删除插件（带回滚站）

给 DeepSeek Harness（DSH）Web GUI 加一套「删除会话」能力：右键菜单里删掉一个会话，它先进回收站，30 天内随时可以恢复，到期自动清除。

- 插件包名：`dsh-plugin-session-trash`（仓库名 `dsh-plugin-session-delete`）
- Cordis 条目 id：`session-delete`（安装后的 entryId 为 `include:session-delete`）
- 适用：DSH 0.3.x，`platform: web` 客户端

## 功能

| 能力 | 入口 |
| --- | --- |
| 删除会话（移入回收站） | 会话行右键菜单 → **删除会话…** → **移入回收站** |
| 查看回收站 | 侧边栏底部 **回收站** 按钮（带数量角标） |
| 恢复会话 | 回收站面板 → **恢复** |
| 彻底删除 / 清空 | 回收站面板 → **彻底删除** / **清空回收站**（均需二次点击确认） |

细节：

- 保留期 30 天，过期条目在插件启动时以及每次打开、操作回收站时清理。
- 删除与恢复都是整目录搬移，恢复后日志字节不变。
- 仍在运行的会话无法在运行中卸载：会被排队，等它 `session/disposed` 后 1.5 秒自动移入回收站。
- 界面文案中英双语，跟随 DSH 语言设置。

## 安装

### 方式一：plugin_manager（推荐）

```
plugin_manager install_bundle target="E:\path\to\dsh-plugin-session-delete"
```

装好后 `list_bundles` 会显示 `source: link:E:\path\to\dsh-plugin-session-delete`，`list_plugins` 能看到
`{ entryId: 'include:session-delete', moduleName: 'dsh-plugin-session-trash', enabled: true, fiberPhase: 'active' }`。

### 方式二：手工注册

把整个 `dsh-plugin-session-delete/` 目录放到 profile 可解析的位置，并在 `cordis.patch.yml`（或 profile 的插件配置）里加入：

```yaml
- insert:
    - id: session-delete
      name: 'dsh-plugin-session-trash'
```

改完代码后需要让 profile 重新组装才会加载新版本；用 `plugin_manager` 把该插件 `enabled` 置 `false` 再置 `true` 是最省事的热重载方式（target 要用 entryId，例如 `include:session-delete`）。

## 目录结构

```
dsh-plugin-session-delete/
├── index.js            # Host 半：两条 HTTP 路由 + 回收站文件系统操作
├── client.js           # Client 半：右键菜单、侧边栏按钮、回收站面板
├── package.json        # exports / dsh.bundle.patch / dsh.client 元数据
├── cordis.patch.yml    # 插件注册补丁
├── locale/
│   ├── zh.json         # 插件市场展示用中文标题与描述
│   └── en.json
├── icon.svg            # 插件图标（≤256 KiB，SVG）
└── README.md           # 插件包级说明（英文）
```

仓库根还有 `smoke-session-delete.mjs`（离线冒烟测试）和一批 `*.cjs`（开发期用于在 `app.asar` 内检索源码的小脚本）。

## 工作原理

DSH 没有公开的「删除会话」API（`SessionStore` 只暴露 `enter()`，卸载由 agent loop 掌握），所以插件直接操作存储层落盘的产物：

```
$DSH_HOME/sessions/<workspace-slug>/session-<id>/session.v4.jsonl.zstd   活跃会话
$DSH_HOME/session-trash/<entryId>/meta.json                            回收站条目
$DSH_HOME/session-trash/<entryId>/data/                                被移走的整个会话目录
```

`session-trash` 故意放在 Sessions 根目录**旁边**而不是内部，这样 `sessionPersistence` 的列举永远不会把回收站里的会话当成现役会话。

`meta.json` 记录恢复所需的一切：

```json
{
  "entryId": "tmm5k3x1a9f3c2",
  "sessionId": "a1b2c3d4-...",
  "title": "会话标题（存在时）",
  "cwd": "/path/to/workspace",
  "sessionsRoot": "C:\\Users\\you\\.dsh\\sessions",
  "slug": "workspace-slug",
  "dirName": "session-a1b2c3d4-...",
  "deletedAt": 1734000000000,
  "expiresAt": 1736592000000
}
```

搬移使用 `fs.rename`，跨卷（`EXDEV`）时回退为复制再删除。恢复时重建 `session-<id>` 目录并发出 `api-session/added`，页面上的会话行立即回来；删除时发出 `api-session/removed`，行随之消失。

### Host 路由

两条路由都注册在已认证的连接通道（`ctx.connection.fetch.register`），页面同源 `fetch` 即可，无需额外鉴权：

```
POST /api/session-delete
  { "sessionIds": ["<id>"] }
  → { "results": [{ "id": "<id>", "status": "trashed"|"active"|"missing"|"failed", "entryId": "t..." }] }

POST /api/session-trash
  { "action": "list" }                               → { "entries": [...], "retentionDays": 30 }
  { "action": "restore", "entryId": "t..." }        → { "status": "restored", "sessionId": "<id>" }
  { "action": "purge",   "entryId": "t..." }        → { "status": "purged" }
  { "action": "empty" }                              → { "status": "emptied", "count": N }
```

`status` 含义：`trashed` 已移入回收站；`active` 会话仍在运行，已排队；`missing` 存储里找不到该会话；`failed` 见 `reason`。

### Client 贡献点

| slot | id / key | 用途 |
| --- | --- | --- |
| `contextMenu.icon` | key `session-delete.trash` | 复用页面 sprite 的垃圾桶字形，与内置 `workspace.delete` 一致 |
| `sidebar.footer.action` | id `session-delete.bin` | 侧边栏底部回收站按钮 + 数量角标 |
| `shell.overlay` | id `session-delete.panel` | 居中遮罩面板，`Esc` 或点击遮罩关闭 |

每个 slot 的注册各自 try/catch，单点失败不会拖垮整个插件。

## 开发与测试

离线冒烟测试覆盖 Host 与 Client 两半（在临时 `$DSH_HOME` 上跑真实的搬移/恢复/过期清理）：

```powershell
$env:ELECTRON_RUN_AS_NODE='1'
$env:PLUGIN_DIR='E:\path\to\dsh-plugin-session-delete'
& 'E:\DeepseekHarness\DeepSeek Harness.exe' 'E:\path\to\smoke-session-delete.mjs'
# 期望输出：host ok / client ok
```

注意必须用 DSH 自带的 Node（Electron 的 `ELECTRON_RUN_AS_NODE`）。系统 PATH 里如果是 Node 14 之类的旧版本，`node:assert/strict` 会直接报 `ERR_UNKNOWN_BUILTIN_MODULE`。

## 限制

- 回收站的保留期是硬编码的 30 天（`index.js` 的 `RETENTION_MS`），改常量即可调整。
- 只搬移 Sessions 根目录下的会话目录；工作区归属、projection 缓存、附件等其他数据不在处理范围内。
- 打开着的那个会话无法被插件卸载，只能等它停止后再搬。
- 恢复时发出的事件只保证当前页面立刻出现该行，其他已打开的页面要等下一次会话列表刷新。
- 仓库使用 GitHub 的 **SHA-256** 对象格式（预览特性），旧版 git / 部分工具链可能不兼容。

## 卸载

```
plugin_manager set_plugin target="include:session-delete" enabled=false
```

如需一并清理，删除 `dsh-plugin-session-delete/` 目录与 profile 中的 `cordis.patch.yml` 条目即可；`$DSH_HOME/session-trash/` 里若还有条目，确认后自行删除。

## 许可

未声明许可证，默认保留所有权利；需要开源时补一个 LICENSE 文件。