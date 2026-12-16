+++
title = "Hello, rusting-life：用 Ghostty + Starship + Yazi 的方式打开个人博客"
date = 2026-12-15
description = "为什么用纯 Zola 复刻本机的 Ghostty + Starship + Yazi 工作台：Catppuccin 双主题、可滚动命令行、终端分屏裂变以及日常写文章工作流。"
[taxonomies]
tags = ["rust", "zola", "ghostty", "terminal"]
+++

`rusting-life` 正式上线了。

与其套一个千篇一律的博客模板，不如直接把自己每天盯得最久的终端搬到浏览器里：**Ghostty 窗口 + Catppuccin 配色 + Starship `catppuccin-powerline` 彩虹条 + Yazi 分屏目录树**。

## 为什么做成这样？

设计这个站点时定下了几条很明确的克制原则：

1. **阅读还是像正经博客一样点击阅读**：文章由 Zola 把标准 Markdown 编译成静态 HTML，配好排版、表格、引用块、锚点与语法高亮，不需要用户敲 `cat` 才能看字。
2. **零 `node_modules`、零框架负担**：整站纯 Zola + Sass + 一小段原生 JS，构建时间几十毫秒，部署在 GitHub Pages 上秒开。
3. **还原真实的 Ghostty + Starship 手感**：
   - 配色取自本机真实的 **Catppuccin Mocha** 与 **Catppuccin Latte** 调色板，代码块高亮也同步切换；
   - 字体优先 `"Maple Mono NF"` + `"LXGW WenKai Mono"`（霞鹜文楷等距版），访客端自动优雅回退；
   - 分屏线使用 Ghostty 同款 `#585b70`，支持鼠标拖动改宽，非聚焦分屏模拟 `unfocused-split-opacity = 0.85` 的主次层次。

## 两个顺手的小机关

### 1. 底部 Starship 命令行（可滚动视窗 + 切页清空）

页面最底部保留了一条完整的两行式 Starship 彩虹条。你可以随时按 `/` 聚焦输入框，执行这些命令：

| 命令 | 说明 | 示例 |
| :--- | :--- | :--- |
| `grep [-i] <词>` | 全站搜索标题、标签与正文，高亮命中片段，点击直达 | `grep nutype` |
| `ls [blogs\|tags]` | 列出文章或标签列表 | `ls tags` |
| `cd <目标>` | 直接跳转页面，支持 `~`、`blogs`、`tags`、`..` 或文章 slug | `cd handling` |
| `y` / `yazi` | 裂变 / 合拢 Yazi 分屏面板 | `y` |
| `swap` | 左右互换主阅读区与 Yazi 面板位置 | `swap` |
| `theme [mocha\|latte]` | 切换深浅 Catppuccin 调色板 | `theme latte` |
| `help` / `clear` | 查看帮助或清空当前输出 | `clear` |

> 命令行输出区固定在独立的可滚动视窗内，连续敲多少条命令都不会把页面无限撑长；而且每次切换页面都会彻底清空历史，干干净净。

同时支持 `↑` / `↓` 翻找本次历史、`Tab` 自动补全命令与文章 slug，以及 `Ctrl + L` 一键清屏。

### 2. Ghostty 终端裂变与 Yazi 目录大纲

平时在终端里敲 `y` 打开 Yazi 浏览目录很顺手。在博客里，按键盘 `y`（非输入状态）、点右上角 `[y: split]` 或在命令行输入 `y`，整个窗口就会像 Ghostty 一样**裂变成两个分屏**：

- **在文章详情页**：上半区展示当前 Markdown 的多级**结构目录（Outline / TOC）**，随着阅读进度自动高亮当前章节；下半区是 **Yazi 文件目录树**，方便随时切到其他文章；
- **自由拖动与左右互换**：拖动中间分隔线可以调整分屏宽度，点 `⇄` 或敲 `swap` 可以瞬间在「左正文右目录」和「左目录右正文」之间切换，偏好会自动记住。

## 以后如何发布新文章？

整个写作与发布流程非常简单，不需要任何前端构建工具：

```bash
# 1. 在 content/blogs/ 下新建一篇 Markdown 文件
cat << 'EOF' > content/blogs/my-new-post.md
+++
title = "你的文章标题"
date = 2026-12-20
description = "一句话摘要，也会用于首页列表和 grep 搜索展示。"
[taxonomies]
tags = ["rust", "notes"]
+++

正文从这里开始写……
EOF

# 2. 本地实时预览（自动热重载）
zola serve

# 3. 推送到 main 分支，GitHub Actions 自动构建并上线
git add content/blogs/my-new-post.md
git commit -m "post: add my-new-post"
git push origin main
```

全站搜索索引 `search-index.json`、RSS (`rss.xml`)、Atom (`atom.xml`) 和文章目录大纲全部在 `zola build` 期间自动生成，只需要专注写字就好。
