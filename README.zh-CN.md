# Cindy GitHub Issues 工作台

在一个页面查看和处理个人、组织仓库的 Issues，直接使用本机 GitHub CLI 的登录状态。

## 安装和使用

1. 安装 GitHub CLI。首次使用可运行 `gh auth login --hostname github.com`。如果 Cindy 已打开，请在装好 `gh` 后重启 Cindy。
2. 从 [GitHub Release](https://github.com/wztlink1013/cindy-github-issues/releases/latest) 下载最新的 `.cindy` 安装包，导入 Cindy 0.1.148 或更新版本。
3. 从左侧导航打开 **GitHub Issues**，点击 **选择仓库**，勾选仓库，选一个 **设为默认** 后保存。工作台打开时会显示默认仓库，选择按 GitHub 用户 ID 保存。
4. 按仓库、状态或标签筛选。标签下拉展开时会读取所选仓库的标签。标题和编号只搜索已加载的 Issue，可点击列表底部的 **加载更多 Issues** 继续加载。
5. 打开 Issue 后，可以阅读 Markdown 正文和评论、增删标签和指派人、关闭或重开，也可在工作台新建 Issue。归档仓库可只读查看，长评论可打开 GitHub 查看全文。
6. 点击 **交给 Cindy** 并确认，即可派发分析任务，在 Cindy 任务列表中查看。也可以点击旁边的 **复制分析草稿**，把 Issue 链接和只读分析提示粘贴到你选的对话，编辑后手动发送。无法自动复制时，可以从弹窗手动复制。

## EPUB 阅读

从工作台顶部打开 **阅读**，选择 **导入 EPUB** 或把文件拖进阅读页。阅读页提供章节目录、字号调节和深浅主题。再次打开会恢复上次阅读的书和位置。按 Esc 可以收起打开的目录，再按一次回到 Issues。

阅读无需 GitHub 登录。书架与进度保存在当前设备的插件数据中。从书架移除只删除插件内的副本。支持 50 MiB 以内的无 DRM、可重排 EPUB。正文采用统一排版，保留常见图片和书内链接。

## 账号与访问权限

插件通过本机 `gh` 执行 GitHub API 请求，令牌由 GitHub CLI 保管。安装时，Cindy 会说明插件的本机 Node 后台权限。切换账号可在终端运行 `gh auth switch --hostname github.com`，再在工作台点击 **重新检测**。写入权限由 GitHub 决定，组织仓库可能还需要完成 SSO 授权。

## GitHub API 额度

工作台顶部显示当前账号的 REST API 剩余次数、额度上限和重置时间。普通请求会顺带更新数字，也可点击「刷新额度」。同账号的其他工具也可能消耗这份额度。

在同一工作台中，已完整加载的仓库列表会复用 5 分钟，可在选择器中手动刷新。创建或修改 Issue 后只更新该条记录。GitHub 限流期间，工作台会停发请求并提示何时可重试。

## 开发

调界面时运行 `npm run dev`，打开终端打印的本地地址。Vite 会热更新，仓库选择、Issue 和评论使用模拟数据，保存在开发服务器内存中，重启后恢复示例。需要验证真实 GitHub 数据时，构建后原位更新本机 Cindy 插件。

使用 Node.js 22.12 或更高版本，依次运行 `npm ci`、`npm test` 和 `npm run build`。主视图和设置页构建到 `dist/` 后，用 Cindy Forge 打包项目。前端使用 Vite、React、TypeScript、官方 shadcn/ui 组件和适配过的 shadcn/studio 主题。

源码采用 [Apache 2.0](LICENSE) 协议。这是独立开发的插件。
