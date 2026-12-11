# Folio Desk for Cindy

[简体中文](README.zh-CN.md)

A desktop Cindy workspace for GitHub Issues and offline EPUB reading.

## Install and use

Download the `.cindy` package from the [latest release](https://github.com/wztlink1013/cindy-folio-desk/releases/latest) and import it into Cindy 0.1.148 or later. Open **Folio Desk** from the left navigation. The **Overview** provides access to **Issues**, the **Bookshelf**, and your last read book.

Folio Desk was previously called GitHub Issues. To move an existing local installation to the renamed repository, download the new package and import it as an update to the existing instance. This keeps your repository settings, bookshelf, and reading progress and switches future update checks to the new address.

Use the sidebar button to collapse or expand the navigation. Drag its right edge to resize, or double-click the edge to reset its width. Folio Desk remembers your layout on this device. A narrow window moves navigation across the top.

## GitHub Issues

1. Install GitHub CLI and run `gh auth login --hostname github.com` if you are signed out. Restart Cindy if you installed `gh` while Cindy was running.
2. Open **Issues** and choose **选择仓库** (Choose repositories). Search for a repository or select multiple owners to follow. Save to make the owner filter the default for your GitHub account. **查看全部** (Show all) temporarily shows every owner. Review, remove, or set a default repository in **已选仓库** (Selected repositories).
3. Filter by repository, state, or label. Searches by title and issue number cover loaded items. Use **加载更多 Issues** to fetch the next page. The list and details sit side by side in wide windows.
4. Open an issue to read its body and comments in Markdown, post a comment, edit labels and assignees, or close and reopen it. Use **新建 Issue** to create an issue.
5. Choose **交给 Cindy** (Hand off to Cindy) and confirm to dispatch a read-only analysis task. Select **复制分析草稿** (Copy analysis draft) to copy the link and prompt into a conversation for manual editing and sending. If clipboard access is unavailable, copy from the dialog.

Your repository selection and default are stored in Cindy per GitHub user ID on this device. Run `gh auth switch --hostname github.com` to switch accounts and use **重新检测** to refresh immediately. GitHub enforces repository permissions and organization SSO. Archived repositories are read-only. Long comments can be read in full on GitHub.

## EPUB reader

Open **Bookshelf** and choose **Import EPUB**, or drop a file onto the shelf. Jump to a chapter from **Contents** or adjust the font size in the footer. Use **Reading font** in the toolbar to switch between the system default, serif, and Kai-style fonts. Your choice is saved on this device. The reader follows Cindy’s light and dark themes. Choose **Continue reading** from the Overview or Bookshelf to pick up at your saved position. Press Esc to close the contents, then press it again to return to the bookshelf.

Reading works without a GitHub login. Books and progress stay in the plugin’s local data on this device. Removing a book from the bookshelf deletes only the plugin’s copy. The reader supports reflowable, DRM-free EPUBs up to 50 MiB, with consistent typography, common image formats, and internal links.

## Local access

Cindy runs the bundled Node worker on demand. The worker calls the installed `gh` executable, which authenticates its own GitHub API requests. The plugin does not retrieve or store tokens. The install prompt shows native Node execution access. Review the [source](node/github.cjs) for the commands and endpoints used.

## GitHub API quota

The Issues footer shows the current account's REST API quota, remaining requests, and reset time. Regular requests update the display. Select **刷新额度** to refresh it manually. Other tools using the same GitHub account can also draw from this quota.

The workspace reuses a fully loaded repository list for five minutes. The repository picker offers a manual refresh. Creating or editing an issue updates that issue in the workspace. If GitHub rate-limits the workspace, requests pause until the retry time shown.

## Development

For fast UI iteration, run `npm run dev`. Open the local URL printed by Vite to preview simulated issues, comments, and repository settings. Changes made in the preview last until the dev server restarts. To try real GitHub data, build and update the installed plugin in Cindy.

Use Node.js 22.12 or newer. Run `npm ci`, `npm test`, and `npm run build`. The build creates both plugin pages in `dist/`. Package the built project with Cindy Forge. The UI uses Vite, React, TypeScript, official shadcn/ui components, and an adapted shadcn/studio theme.

Licensed under [Apache 2.0](LICENSE). This is an independent project.
