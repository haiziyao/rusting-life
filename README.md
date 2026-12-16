# rusting-life

Ghostty + Starship + Yazi 终端风个人博客（纯 Zola 驱动，零 `node_modules`）。

- 线上地址：`https://haiziyao.github.io/rusting-life/`
- 风格特性：
  - **Ghostty 窗口 + Catppuccin Mocha / Latte 双主题**（代码块高亮同步切换，支持语言标记与一键复制）
  - **Starship `catppuccin-powerline` 底部命令行**：固定高度可滚动视窗、切页彻底清空，支持 `grep` / `ls` / `cd` / `y` / `swap` / `theme` / `help` / `clear` + `Tab` 补全
  - **Ghostty 分屏裂变 + Yazi 目录大纲**：按 `y` 或点击 `[y:split]` 裂变双分屏，文章页自动呈现多级 Markdown 结构目录（Scroll-Spy 高亮）+ 文件树，支持鼠标拖动调宽与 `⇄` / `swap` 左右互换

## 本地预览

```bash
zola serve
```

## 写一篇新文章

在 `content/blogs/` 下新建 `.md` 文件：

```markdown
+++
title = "文章标题"
date = 2026-12-20
description = "文章摘要"
[taxonomies]
tags = ["rust"]
+++

正文内容……
```

提交并推送到 `main` 分支后，GitHub Actions 会自动构建并部署到 GitHub Pages。
