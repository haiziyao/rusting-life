(function () {
  'use strict';

  const root = document.documentElement;
  const win = document.getElementById('ghostty-win');
  const paneMain = document.getElementById('pane-main');
  const paneScroll = document.getElementById('pane-scroll');
  const paneYazi = document.getElementById('pane-yazi');
  const yaziBody = paneYazi ? paneYazi.querySelector('.yazi-body') : null;
  const divider = document.getElementById('ghostty-divider');
  const backdrop = document.getElementById('yazi-backdrop');

  const paletteBtn = document.getElementById('palette-btn');
  const splitToggleBtn = document.getElementById('split-toggle-btn');
  const swapSideBtn = document.getElementById('swap-side-btn');
  const yaziSwapBtn = document.getElementById('yazi-swap-btn');
  const yaziCloseBtn = document.getElementById('yazi-close-btn');

  const syntaxMocha = document.getElementById('syntax-mocha');
  const syntaxLatte = document.getElementById('syntax-latte');

  const paneCliDock = document.getElementById('pane-cli-dock');
  const cliResizeHandle = document.getElementById('cli-resize-handle');
  const cliDrawer = document.getElementById('cli-drawer');
  const cliHistory = document.getElementById('cli-history');
  const cliDockControls = document.getElementById('cli-dock-controls');
  const cliCollapseBtn = document.getElementById('cli-collapse-btn');
  const cliClearBtn = document.getElementById('cli-clear-btn');
  const cliReopenBadge = document.getElementById('cli-reopen-badge');
  const cliReopenLabel = document.getElementById('cli-reopen-label');
  const cliInput = document.getElementById('cli-input');
  const cliSuggest = document.getElementById('cli-suggest');
  const spInputRow = document.getElementById('sp-input-row');
  const spChar = document.getElementById('sp-char');
  const spDur = document.getElementById('sp-dur');
  const spTime = document.getElementById('sp-time');
  const spDir = document.getElementById('sp-dir');

  const HOME_URL = root.dataset.homeUrl || '/';
  const BLOGS_URL = root.dataset.blogsUrl || '/blogs/';
  const TAGS_URL = root.dataset.tagsUrl || '/tags/';
  const PARENT_URL = root.dataset.parentUrl || HOME_URL;
  const SEARCH_INDEX_URL = root.dataset.searchIndexUrl || '/search-index.json';

  const STORAGE_KEYS = {
    palette: 'rusting-life:palette',
    splitOpen: 'rusting-life:split-open',
    splitSide: 'rusting-life:split-side',
    splitWidth: 'rusting-life:split-width',
  };

  let searchIndexPromise = null;
  let searchIndexData = null;
  let cmdHistory = [];
  let histIdx = -1;
  let cliState = 'empty'; // 'empty' | 'expanded' | 'collapsed'
  let cliOutputCount = 0;

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function safeStorageSet(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (_) {}
  }

  function isTypingTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
  }

  function hasTextSelection() {
    const sel = window.getSelection();
    return Boolean(sel && sel.toString().length > 0);
  }

  function isInteractiveFocus(el) {
    if (!el || el === document.body || el === document.documentElement) return false;
    if (el === paneMain || el === paneScroll || el === paneYazi) return false;
    if (isTypingTarget(el)) return true;
    const tag = el.tagName;
    if (tag === 'A' || tag === 'BUTTON' || tag === 'SELECT' || tag === 'SUMMARY') return true;
    const role = el.getAttribute && el.getAttribute('role');
    return role === 'button' || role === 'link' || role === 'menuitem';
  }

  function focusCli() {
    if (!cliInput) return;
    try {
      cliInput.focus({ preventScroll: true });
    } catch (_) {
      cliInput.focus();
    }
    if (spInputRow) spInputRow.classList.add('is-focused');
    if (win) win.dataset.focus = 'main';
  }

  function keepInScrollView(container, el) {
    if (!container || !el) return;
    const cRect = container.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    if (eRect.top < cRect.top + 8) {
      container.scrollTop += eRect.top - cRect.top - 8;
    } else if (eRect.bottom > cRect.bottom - 8) {
      container.scrollTop += eRect.bottom - cRect.bottom + 8;
    }
  }

  /* ========================================================================
     1. Catppuccin Palette (Mocha / Latte) + Dual Syntax Highlight Sync
     ======================================================================== */

  function applyPalette(mode, persist = true) {
    const next = mode === 'latte' ? 'latte' : 'mocha';
    root.dataset.palette = next;
    if (paletteBtn) paletteBtn.textContent = next;
    if (syntaxMocha && syntaxLatte) {
      syntaxMocha.disabled = next === 'latte';
      syntaxLatte.disabled = next !== 'latte';
    }
    if (persist) {
      safeStorageSet(STORAGE_KEYS.palette, next);
    }
    return next;
  }

  applyPalette(root.dataset.palette === 'latte' ? 'latte' : 'mocha', false);

  if (paletteBtn) {
    paletteBtn.addEventListener('click', () => {
      applyPalette(root.dataset.palette === 'mocha' ? 'latte' : 'mocha', true);
    });
  }

  /* ========================================================================
     2. Ghostty Split Pane + Yazi Sidebar + Swap Left/Right + Drag Resize
     ======================================================================== */

  function syncSplitUI() {
    const isOpen = root.dataset.split === 'open';
    if (splitToggleBtn) {
      splitToggleBtn.setAttribute('aria-pressed', String(isOpen));
    }
    if (!isOpen && win) {
      win.dataset.focus = 'main';
    }
  }

  function setSplit(open, persist = true) {
    const next = open ? 'open' : 'closed';
    root.dataset.split = next;
    if (persist && window.innerWidth >= 1024) {
      safeStorageSet(STORAGE_KEYS.splitOpen, next);
    }
    syncSplitUI();
    return open;
  }

  function toggleSplit(forceState) {
    const isOpen = root.dataset.split === 'open';
    const next = typeof forceState === 'boolean' ? forceState : !isOpen;
    return setSplit(next, true);
  }

  function swapSide(openIfClosed = true) {
    if (openIfClosed && root.dataset.split !== 'open') {
      setSplit(true, true);
    }
    const next = root.dataset.side === 'left' ? 'right' : 'left';
    root.dataset.side = next;
    safeStorageSet(STORAGE_KEYS.splitSide, next);
    return next;
  }

  syncSplitUI();

  if (splitToggleBtn) {
    splitToggleBtn.addEventListener('click', () => toggleSplit());
  }
  if (swapSideBtn) {
    swapSideBtn.addEventListener('click', () => swapSide(true));
  }
  if (yaziSwapBtn) {
    yaziSwapBtn.addEventListener('click', () => swapSide(true));
  }
  if (yaziCloseBtn) {
    yaziCloseBtn.addEventListener('click', () => setSplit(false, true));
  }
  if (backdrop) {
    backdrop.addEventListener('click', () => setSplit(false, false));
  }

  // Ghostty unfocused-split-opacity focus tracking
  if (paneMain && paneYazi && win) {
    paneMain.addEventListener('mousedown', () => {
      win.dataset.focus = 'main';
    });
    paneYazi.addEventListener('mousedown', () => {
      win.dataset.focus = 'yazi';
    });
    paneMain.addEventListener('focusin', () => {
      win.dataset.focus = 'main';
    });
    paneYazi.addEventListener('focusin', () => {
      win.dataset.focus = 'yazi';
    });
  }

  // Draggable Ghostty split divider (#585b70)
  if (divider && win) {
    let dragging = false;
    let startX = 0;
    let startWidth = 316;

    divider.addEventListener('mousedown', (e) => {
      if (window.innerWidth < 1024 || root.dataset.split !== 'open') return;
      dragging = true;
      startX = e.clientX;
      startWidth = paneYazi ? paneYazi.getBoundingClientRect().width : 316;
      divider.classList.add('is-dragging');
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const side = root.dataset.side === 'left' ? 'left' : 'right';
      const rawWidth = side === 'right' ? startWidth - dx : startWidth + dx;
      const clamped = Math.max(220, Math.min(480, Math.round(rawWidth)));
      root.style.setProperty('--yazi-width', clamped + 'px');
      safeStorageSet(STORAGE_KEYS.splitWidth, String(clamped));
    });

    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      divider.classList.remove('is-dragging');
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    });

    divider.addEventListener('dblclick', () => {
      root.style.setProperty('--yazi-width', '316px');
      safeStorageSet(STORAGE_KEYS.splitWidth, '316');
    });
  }

  // Collapsible Yazi folders
  document.querySelectorAll('.yazi-folder-head').forEach((btn) => {
    btn.addEventListener('click', () => {
      const folder = btn.closest('.yazi-folder');
      if (!folder) return;
      const open = folder.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', String(open));
    });
  });

  /* ========================================================================
     3. Markdown TOC Scroll-Spy & Reading Progress (Independent Main Scroller)
     ======================================================================== */

  function initTocScrollSpy() {
    const tocNav = document.getElementById('toc-nav');
    const postContent = document.getElementById('post-content');
    const progressEl = document.getElementById('toc-progress');
    const progressFill = document.getElementById('toc-progress-fill');
    if (!tocNav || !postContent || !paneScroll) return;

    const links = Array.from(tocNav.querySelectorAll('.toc-link[data-toc-id]'));
    const headings = links
      .map((link) => ({
        id: link.dataset.tocId,
        link,
        el: document.getElementById(link.dataset.tocId),
      }))
      .filter((item) => item.el);

    if (!headings.length) return;

    function scrollToHeading(target, behavior = 'smooth') {
      if (!target || !paneScroll) return;
      const containerRect = paneScroll.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const top = Math.max(0, paneScroll.scrollTop + (targetRect.top - containerRect.top) - 20);
      paneScroll.scrollTo({ top, behavior });
    }

    function setActive(id) {
      links.forEach((l) => {
        const active = l.dataset.tocId === id;
        l.classList.toggle('is-active', active);
        if (active) {
          keepInScrollView(yaziBody, l);
        }
      });
    }

    function updateOnScroll() {
      const scrollTop = paneScroll.scrollTop;
      const scrollable = paneScroll.scrollHeight - paneScroll.clientHeight;
      const pct =
        scrollable <= 2
          ? 100
          : Math.max(0, Math.min(100, Math.round((scrollTop / scrollable) * 100)));

      if (progressEl) progressEl.textContent = pct + '%';
      if (progressFill) progressFill.style.width = pct + '%';

      const containerRect = paneScroll.getBoundingClientRect();
      const threshold = containerRect.top + 72;
      let activeId = headings[0].id;
      for (const h of headings) {
        if (h.el.getBoundingClientRect().top <= threshold) {
          activeId = h.id;
        } else {
          break;
        }
      }
      if (scrollable > 2 && scrollTop >= scrollable - 4) {
        const last = headings[headings.length - 1];
        if (last && last.el.getBoundingClientRect().top < containerRect.bottom) {
          activeId = last.id;
        }
      }
      setActive(activeId);
    }

    links.forEach((link) => {
      link.addEventListener('click', (e) => {
        const target = document.getElementById(link.dataset.tocId);
        if (!target) return;
        e.preventDefault();
        scrollToHeading(target, 'smooth');
        if (history.replaceState) {
          history.replaceState(null, '', '#' + link.dataset.tocId);
        }
        setActive(link.dataset.tocId);
        if (window.innerWidth < 1024) {
          setSplit(false, false);
        }
        if (e.detail > 0) {
          focusCli();
        }
      });
    });

    let ticking = false;
    const scheduleUpdate = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        updateOnScroll();
        ticking = false;
      });
    };

    paneScroll.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(scheduleUpdate);
      ro.observe(paneScroll);
      ro.observe(postContent);
    }

    if (window.location.hash) {
      const initialId = decodeURIComponent(window.location.hash.slice(1));
      const initialTarget = document.getElementById(initialId);
      if (initialTarget) {
        requestAnimationFrame(() => {
          scrollToHeading(initialTarget, 'auto');
          updateOnScroll();
        });
      }
    }

    updateOnScroll();
  }

  initTocScrollSpy();

  /* ========================================================================
     4. Code Block Language Badge & One-Click Copy Button
     ======================================================================== */

  function enhanceCodeBlocks() {
    document.querySelectorAll('.post-content pre').forEach((pre) => {
      if (pre.parentElement && pre.parentElement.classList.contains('code-block-wrap')) return;
      const code = pre.querySelector('code');
      const lang = (code && (code.dataset.lang || code.getAttribute('data-lang'))) || 'text';

      const wrap = document.createElement('div');
      wrap.className = 'code-block-wrap';

      const bar = document.createElement('div');
      bar.className = 'code-block-bar';

      const langTag = document.createElement('span');
      langTag.className = 'code-lang-tag';
      langTag.textContent = lang;

      const copyBtn = document.createElement('button');
      copyBtn.className = 'code-copy-btn';
      copyBtn.type = 'button';
      copyBtn.textContent = 'copy';

      copyBtn.addEventListener('click', async () => {
        const text = code ? code.innerText : pre.innerText;
        try {
          await navigator.clipboard.writeText(text);
          copyBtn.textContent = 'copied ✓';
          copyBtn.classList.add('is-copied');
        } catch (_) {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          copyBtn.textContent = 'copied ✓';
          copyBtn.classList.add('is-copied');
        }
        setTimeout(() => {
          copyBtn.textContent = 'copy';
          copyBtn.classList.remove('is-copied');
        }, 1600);
      });

      bar.appendChild(langTag);
      bar.appendChild(copyBtn);
      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(bar);
      wrap.appendChild(pre);
    });
  }

  enhanceCodeBlocks();

  /* ========================================================================
     5. Bottom Starship CLI (Collapsible & Resizable Drawer + Clean Per-Page Reset)
     ======================================================================== */

  function updateClock() {
    if (!spTime) return;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    spTime.textContent = `${hh}:${mm}`;
  }

  updateClock();
  setInterval(updateClock, 30000);

  function resetCliCustomHeight() {
    if (!paneCliDock) return;
    paneCliDock.classList.remove('has-custom-height');
    paneCliDock.style.removeProperty('--cli-history-height');
  }

  function syncCliDrawerUI() {
    if (cliOutputCount <= 0) {
      cliState = 'empty';
    }
    const isExpanded = cliState === 'expanded' && cliOutputCount > 0;
    const isCollapsed = cliState === 'collapsed' && cliOutputCount > 0;

    if (paneCliDock) {
      paneCliDock.dataset.cliState = cliState;
    }
    if (cliDrawer) {
      cliDrawer.setAttribute('aria-hidden', String(!isExpanded));
      if ('inert' in cliDrawer) {
        cliDrawer.inert = !isExpanded;
      }
    }
    if (cliDockControls) {
      cliDockControls.hidden = !isExpanded;
    }
    if (cliReopenBadge) {
      cliReopenBadge.hidden = !isCollapsed;
      cliReopenBadge.setAttribute('aria-expanded', String(isExpanded));
    }
    if (cliReopenLabel) {
      cliReopenLabel.textContent = `${cliOutputCount} 条输出`;
    }
  }

  function expandCliOutput(scrollToBottom = true) {
    if (cliOutputCount <= 0) return;
    cliState = 'expanded';
    syncCliDrawerUI();
    if (scrollToBottom && cliHistory) {
      cliHistory.scrollTop = cliHistory.scrollHeight;
      requestAnimationFrame(() => {
        if (cliHistory) cliHistory.scrollTop = cliHistory.scrollHeight;
      });
    }
  }

  function collapseCliOutput(keepFocus = false) {
    if (cliState !== 'expanded') return false;
    cliState = 'collapsed';
    syncCliDrawerUI();
    if (keepFocus) {
      focusCli();
    }
    return true;
  }

  function resetCli() {
    if (cliHistory) cliHistory.innerHTML = '';
    cliOutputCount = 0;
    cliState = 'empty';
    resetCliCustomHeight();
    syncCliDrawerUI();
    if (cliInput) cliInput.value = '';
    if (cliSuggest) cliSuggest.innerHTML = '';
    if (spDur) spDur.textContent = '';
    if (spChar) spChar.classList.remove('is-err');
    focusCli();
  }

  function ensureInitialFocus() {
    if (!hasTextSelection() && !isInteractiveFocus(document.activeElement)) {
      focusCli();
    }
  }

  // Always reset cleanly AND auto-focus CLI on page load & bfcache restore (no leftover output, no prefilled cd)
  resetCli();
  requestAnimationFrame(ensureInitialFocus);
  window.addEventListener('pageshow', () => {
    resetCli();
    requestAnimationFrame(ensureInitialFocus);
  });

  if (cliCollapseBtn) {
    cliCollapseBtn.addEventListener('click', () => collapseCliOutput(true));
  }
  if (cliClearBtn) {
    cliClearBtn.addEventListener('click', () => resetCli());
  }
  if (cliReopenBadge) {
    cliReopenBadge.addEventListener('click', () => {
      expandCliOutput(true);
      focusCli();
    });
  }

  // Ghostty-style horizontal drag handle above expanded CLI output
  if (cliResizeHandle && paneCliDock && cliHistory) {
    let resizing = false;
    let startY = 0;
    let startHeight = 160;

    function beginResize(clientY) {
      if (cliState !== 'expanded') return;
      resizing = true;
      startY = clientY;
      startHeight = Math.round(cliHistory.getBoundingClientRect().height) || 120;
      cliResizeHandle.classList.add('is-dragging');
      paneCliDock.classList.add('is-resizing');
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'row-resize';
    }

    function updateResize(clientY) {
      if (!resizing) return;
      const dy = startY - clientY;
      const maxH = Math.max(
        180,
        Math.round((paneMain ? paneMain.clientHeight : window.innerHeight) * 0.65)
      );
      const nextH = Math.max(72, Math.min(maxH, Math.round(startHeight + dy)));
      paneCliDock.classList.add('has-custom-height');
      paneCliDock.style.setProperty('--cli-history-height', nextH + 'px');
    }

    function endResize() {
      if (!resizing) return;
      resizing = false;
      cliResizeHandle.classList.remove('is-dragging');
      paneCliDock.classList.remove('is-resizing');
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    }

    cliResizeHandle.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      beginResize(e.clientY);
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!resizing) return;
      updateResize(e.clientY);
    });

    window.addEventListener('mouseup', () => {
      endResize();
    });

    cliResizeHandle.addEventListener(
      'touchstart',
      (e) => {
        if (!e.touches || !e.touches.length) return;
        beginResize(e.touches[0].clientY);
        e.preventDefault();
      },
      { passive: false }
    );

    window.addEventListener(
      'touchmove',
      (e) => {
        if (!resizing || !e.touches || !e.touches.length) return;
        updateResize(e.touches[0].clientY);
        e.preventDefault();
      },
      { passive: false }
    );

    window.addEventListener('touchend', () => endResize());
    window.addEventListener('touchcancel', () => endResize());

    cliResizeHandle.addEventListener('dblclick', () => {
      resetCliCustomHeight();
    });
  }

  // Click in reading area auto-collapses expanded CLI output without disrupting text selection or links
  if (paneScroll) {
    let scrollDownMeta = null;

    paneScroll.addEventListener('mousedown', (e) => {
      if (e.button !== 0) {
        scrollDownMeta = null;
        return;
      }
      scrollDownMeta = {
        x: e.clientX,
        y: e.clientY,
        hadSelection: hasTextSelection(),
      };
    });

    paneScroll.addEventListener('click', (e) => {
      const meta = scrollDownMeta;
      scrollDownMeta = null;

      if (cliState !== 'expanded') return;
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (e.detail > 1) return;
      if (hasTextSelection()) return;

      if (meta) {
        const dx = Math.abs(e.clientX - meta.x);
        const dy = Math.abs(e.clientY - meta.y);
        if (dx > 5 || dy > 5 || meta.hadSelection) return;
      }

      const interactive =
        e.target && e.target.closest
          ? e.target.closest(
              'a, button, input, textarea, select, summary, label, [role="button"], [role="link"]'
            )
          : null;
      if (interactive) return;

      collapseCliOutput(false);
    });
  }

  function loadSearchIndex() {
    if (searchIndexData) return Promise.resolve(searchIndexData);
    if (!searchIndexPromise) {
      searchIndexPromise = fetch(SEARCH_INDEX_URL)
        .then((res) => {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then((data) => {
          const decode = (s) =>
            String(s || '')
              .replace(/&lt;/g, '<')
              .replace(/&gt;/g, '>')
              .replace(/&quot;/g, '"')
              .replace(/&#39;/g, "'")
              .replace(/&amp;/g, '&')
              .replace(/\s+/g, ' ')
              .trim();
          if (Array.isArray(data.posts)) {
            data.posts = data.posts.map((p) => ({
              ...p,
              content: decode(p.content),
            }));
          }
          searchIndexData = data;
          return data;
        })
        .catch(() => ({ posts: [], tags: [] }));
    }
    return searchIndexPromise;
  }

  function appendOutput(cmd, bodyHtml, isErr, elapsedMs) {
    if (!cliHistory) return;
    const item = document.createElement('div');
    item.className = 'cli-entry';
    item.innerHTML = `
      <div class="cli-echo-line">
        <span class="cli-echo-sym ${isErr ? 'is-err' : ''}">❯</span>
        <span>${esc(cmd)}</span>
        <span class="cli-echo-dur">${elapsedMs}ms</span>
      </div>
      <div class="cli-out-body">${bodyHtml}</div>
    `;
    cliHistory.appendChild(item);
    cliOutputCount = cliHistory.children.length;
    // Automatically expand drawer on new output and keep scrolled to latest entry
    expandCliOutput(true);
    if (spChar) spChar.classList.toggle('is-err', Boolean(isErr));
    if (spDur) spDur.textContent = `in ${elapsedMs}ms`;
  }

  function buildSnippet(text, keyword) {
    if (!text) return '';
    const lower = text.toLowerCase();
    const idx = lower.indexOf(keyword.toLowerCase());
    if (idx === -1) return text.slice(0, 110) + (text.length > 110 ? '…' : '');
    const start = Math.max(0, idx - 32);
    const end = Math.min(text.length, idx + keyword.length + 68);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < text.length ? '…' : '';
    return prefix + text.slice(start, end) + suffix;
  }

  function highlightMatches(text, regex) {
    return esc(text).replace(regex, (m) => `<span class="hl">${m}</span>`);
  }

  async function runCommand(raw) {
    const t0 = performance.now();
    const trimmed = raw.trim();
    if (!trimmed) return;

    if (cliSuggest) cliSuggest.innerHTML = '';
    cmdHistory.push(trimmed);
    histIdx = cmdHistory.length;

    const tokens = trimmed.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
    const cmd = (tokens[0] || '').toLowerCase();
    const args = tokens.slice(1).map((t) => t.replace(/^["']|["']$/g, ''));
    const dur = () => Math.max(1, Math.round(performance.now() - t0));

    if (cmd === 'clear') {
      resetCli();
      return;
    }

    if (cmd === 'help') {
      appendOutput(
        trimmed,
        `
        <div class="cli-muted">• <span class="cli-cmd-name">grep [-i] &lt;关键词&gt;</span> — 全站搜索标题/标签/正文，高亮命中词，点击直达</div>
        <div class="cli-muted">• <span class="cli-cmd-name">ls [blogs|tags]</span> — 列出文章或标签（点击直达）</div>
        <div class="cli-muted">• <span class="cli-cmd-name">cd [~|blogs|tags|..|slug]</span> — 跳转真实页面（切页自动清空命令行）</div>
        <div class="cli-muted">• <span class="cli-cmd-name">y</span> / <span class="cli-cmd-name">yazi</span> — 裂变 / 收起 Yazi 目录与结构大纲分屏</div>
        <div class="cli-muted">• <span class="cli-cmd-name">swap</span> — 左右互换分屏位置（左目录右正文 ↔ 左正文右目录）</div>
        <div class="cli-muted">• <span class="cli-cmd-name">theme [mocha|latte]</span> — 切换 Catppuccin Mocha / Latte 调色板</div>
        <div class="cli-muted">• <span class="cli-cmd-name">clear</span> — 清空输出（Ctrl+L 清空 · Esc 收起抽屉 · 顶部手柄可拖拽调高 · Tab 补全）</div>
        `,
        false,
        dur()
      );
      return;
    }

    if (cmd === 'pwd') {
      const dir = spDir ? spDir.textContent : '~';
      appendOutput(trimmed, `<div class="cli-muted">${esc(dir)}</div>`, false, dur());
      return;
    }

    if (cmd === 'whoami') {
      appendOutput(trimmed, `<div class="cli-muted">hzy · rusting-life</div>`, false, dur());
      return;
    }

    if (cmd === 'y' || cmd === 'yazi') {
      const sub = (args[0] || '').toLowerCase();
      let opened;
      if (sub === 'open' || sub === 'on') opened = toggleSplit(true);
      else if (sub === 'close' || sub === 'off') opened = toggleSplit(false);
      else opened = toggleSplit();
      const sideLabel = root.dataset.side === 'left' ? '左侧' : '右侧';
      appendOutput(
        trimmed,
        `<div class="cli-muted">yazi split <span class="cli-ok">${opened ? 'opened' : 'closed'}</span>${opened ? `（当前在${sideLabel}，敲 <span class="cli-cmd-name">swap</span> 可左右互换）` : ''}</div>`,
        false,
        dur()
      );
      return;
    }

    if (cmd === 'swap') {
      const side = swapSide(true);
      const desc = side === 'left' ? '左目录 · 右正文' : '左正文 · 右目录';
      appendOutput(
        trimmed,
        `<div class="cli-muted">split panes swapped → <span class="cli-ok">${desc}</span></div>`,
        false,
        dur()
      );
      return;
    }

    if (cmd === 'theme') {
      const a = (args[0] || '').toLowerCase();
      const mapped =
        a === 'light' || a === 'latte'
          ? 'latte'
          : a === 'dark' || a === 'mocha'
            ? 'mocha'
            : root.dataset.palette === 'mocha'
              ? 'latte'
              : 'mocha';
      const next = applyPalette(mapped, true);
      appendOutput(
        trimmed,
        `<div class="cli-muted">palette switched to <strong style="color:var(--ctp-lavender)">catppuccin_${next}</strong></div>`,
        false,
        dur()
      );
      return;
    }

    if (cmd === 'ls') {
      const data = await loadSearchIndex();
      const target = args.find((a) => !a.startsWith('-')) || 'blogs';
      if (target === 'tags' || target === 'tags/') {
        if (!data.tags.length) {
          appendOutput(trimmed, `<div class="cli-muted">0 tags</div>`, false, dur());
          return;
        }
        const html = data.tags
          .map(
            (t) =>
              `<a class="tag-pill" href="${esc(t.url)}" style="margin-right:10px;display:inline-block;">#${esc(t.name)} (${t.count})</a>`
          )
          .join('');
        appendOutput(trimmed, `<div>${html}</div>`, false, dur());
        return;
      }

      if (target === 'blogs' || target === 'blogs/' || target === '.' || target === '~') {
        const html = data.posts
          .map(
            (p) =>
              `<div class="cli-result-item"><span class="cli-muted">${esc(p.date)}</span> <a class="post-link" href="${esc(p.url)}">${esc(p.title)}</a></div>`
          )
          .join('');
        appendOutput(
          trimmed,
          html || `<div class="cli-muted">0 posts</div>`,
          false,
          dur()
        );
        return;
      }

      appendOutput(
        trimmed,
        `<div class="cli-err">ls: cannot access '${esc(target)}': No such directory (try: ls blogs | ls tags)</div>`,
        true,
        dur()
      );
      return;
    }

    if (cmd === 'cd') {
      const rawTarget = (args[0] || '~').replace(/\/+$/, '');
      const target = rawTarget.toLowerCase();
      if (!target || target === '~' || target === '/' || target === 'home') {
        window.location.href = HOME_URL;
        return;
      }
      if (target === 'blogs' || target === 'blog' || target === '~/blogs') {
        window.location.href = BLOGS_URL;
        return;
      }
      if (target === 'tags' || target === 'tag' || target === '~/tags') {
        window.location.href = TAGS_URL;
        return;
      }
      if (target === '..') {
        window.location.href = PARENT_URL;
        return;
      }

      const data = await loadSearchIndex();
      const cleaned = target.replace(/^blogs\//, '').replace(/\.md$/, '');
      const postMatch = data.posts.find(
        (p) =>
          p.slug.toLowerCase() === cleaned ||
          p.slug.toLowerCase().includes(cleaned) ||
          p.title.toLowerCase().includes(cleaned)
      );
      if (postMatch) {
        window.location.href = postMatch.url;
        return;
      }

      const tagClean = target.replace(/^tags\//, '').replace(/^#/, '');
      const tagMatch = data.tags.find(
        (t) => t.slug.toLowerCase() === tagClean || t.name.toLowerCase() === tagClean
      );
      if (tagMatch) {
        window.location.href = tagMatch.url;
        return;
      }

      appendOutput(
        trimmed,
        `<div class="cli-err">cd: no such directory or post: ${esc(rawTarget)}</div>`,
        true,
        dur()
      );
      return;
    }

    if (cmd === 'grep') {
      const kwParts = args.filter((a) => !a.startsWith('-'));
      const kw = kwParts.join(' ').trim();
      if (!kw) {
        appendOutput(trimmed, `<div class="cli-err">usage: grep [-i] &lt;关键词&gt;</div>`, true, dur());
        return;
      }

      const data = await loadSearchIndex();
      const escapedKw = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(escapedKw, 'gi');
      const matches = data.posts.filter((p) => {
        const haystack = [p.title, p.description, (p.tags || []).join(' '), p.content].join(' ');
        re.lastIndex = 0;
        return re.test(haystack);
      });

      if (!matches.length) {
        appendOutput(trimmed, `<div class="cli-muted">0 matches for "${esc(kw)}"</div>`, false, dur());
        return;
      }

      const html =
        `<div class="cli-muted" style="margin-bottom:4px;">matched ${matches.length} post(s) for "${esc(kw)}":</div>` +
        matches
          .map((p) => {
            re.lastIndex = 0;
            const hlTitle = highlightMatches(p.title, re);
            const snippetSource =
              p.description && p.description.toLowerCase().includes(kw.toLowerCase())
                ? p.description
                : buildSnippet(p.content || p.description, kw);
            re.lastIndex = 0;
            const hlSnippet = highlightMatches(snippetSource, re);
            return `
              <div class="cli-result-item">
                <div><span class="cli-muted">${esc(p.date)}</span> <a class="post-link" href="${esc(p.url)}">${hlTitle}</a></div>
                <div class="cli-result-snippet">${hlSnippet}</div>
              </div>
            `;
          })
          .join('');
      appendOutput(trimmed, html, false, dur());
      return;
    }

    appendOutput(
      trimmed,
      `<div class="cli-err">zsh: command not found: ${esc(cmd)} (输入 <span class="cli-cmd-name">help</span> 查看可用命令)</div>`,
      true,
      dur()
    );
  }

  // Tab auto-completion for commands, paths & article slugs
  const COMMANDS = ['grep', 'ls', 'cd', 'y', 'yazi', 'swap', 'theme', 'help', 'clear', 'pwd', 'whoami'];

  async function handleTabComplete() {
    if (!cliInput) return;
    const val = cliInput.value;
    const parts = val.split(/\s+/);

    if (parts.length <= 1) {
      const prefix = (parts[0] || '').toLowerCase();
      const hits = COMMANDS.filter((c) => c.startsWith(prefix));
      if (hits.length === 1) {
        cliInput.value = hits[0] + ' ';
        if (cliSuggest) cliSuggest.innerHTML = '';
      } else if (hits.length > 1 && cliSuggest) {
        cliSuggest.innerHTML = hits.map((h) => `<span>${esc(h)}</span>`).join('');
      }
      return;
    }

    const cmd = parts[0].toLowerCase();
    const argPrefix = parts[parts.length - 1].toLowerCase();
    let candidates = [];

    if (cmd === 'cd') {
      const data = await loadSearchIndex();
      candidates = ['~', '..', 'blogs', 'tags', ...data.posts.map((p) => p.slug)];
    } else if (cmd === 'ls') {
      candidates = ['blogs', 'tags'];
    } else if (cmd === 'theme') {
      candidates = ['mocha', 'latte'];
    } else if (cmd === 'y' || cmd === 'yazi') {
      candidates = ['open', 'close'];
    }

    const hits = candidates.filter((c) => c.toLowerCase().startsWith(argPrefix));
    if (hits.length === 1) {
      parts[parts.length - 1] = hits[0];
      cliInput.value = parts.join(' ');
      if (cliSuggest) cliSuggest.innerHTML = '';
    } else if (hits.length > 1 && cliSuggest) {
      cliSuggest.innerHTML = hits.slice(0, 8).map((h) => `<span>${esc(h)}</span>`).join('');
    }
  }

  if (spInputRow && cliInput) {
    spInputRow.addEventListener('click', () => focusCli());
    cliInput.addEventListener('focus', () => {
      spInputRow.classList.add('is-focused');
      if (win) win.dataset.focus = 'main';
      loadSearchIndex();
    });
    cliInput.addEventListener('blur', () => {
      if (!cliInput.value) spInputRow.classList.remove('is-focused');
    });

    cliInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const val = cliInput.value;
        cliInput.value = '';
        runCommand(val);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        handleTabComplete();
      } else if (e.key === 'PageUp' && paneScroll) {
        e.preventDefault();
        paneScroll.scrollBy({
          top: -Math.max(160, Math.round(paneScroll.clientHeight * 0.82)),
          behavior: 'smooth',
        });
      } else if (e.key === 'PageDown' && paneScroll) {
        e.preventDefault();
        paneScroll.scrollBy({
          top: Math.max(160, Math.round(paneScroll.clientHeight * 0.82)),
          behavior: 'smooth',
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (histIdx > 0) {
          histIdx--;
          cliInput.value = cmdHistory[histIdx] || '';
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (histIdx < cmdHistory.length - 1) {
          histIdx++;
          cliInput.value = cmdHistory[histIdx] || '';
        } else {
          histIdx = cmdHistory.length;
          cliInput.value = '';
        }
      } else if (e.key === 'Escape') {
        if (cliState === 'expanded') {
          e.preventDefault();
          if (cliSuggest) cliSuggest.innerHTML = '';
          collapseCliOutput(true);
        } else if (cliSuggest && cliSuggest.innerHTML) {
          e.preventDefault();
          cliSuggest.innerHTML = '';
        }
      } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        resetCli();
      } else {
        if (cliSuggest) cliSuggest.innerHTML = '';
      }
    });
  }

  /* ========================================================================
     6. Global Terminal Typing & Shortcuts (Seamless CLI Focus Without Breaking Selection)
     ======================================================================== */

  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.keyCode === 229) return;

    if (e.key === 'Escape') {
      if (window.innerWidth < 1024 && root.dataset.split === 'open') {
        setSplit(false, false);
        return;
      }
      if (cliState === 'expanded') {
        e.preventDefault();
        if (cliSuggest) cliSuggest.innerHTML = '';
        collapseCliOutput(true);
        return;
      }
    }

    const active = document.activeElement;
    if (isTypingTarget(active)) return;

    // Never steal focus when text is selected so copying (Cmd/Ctrl+C) works cleanly
    if (hasTextSelection()) return;

    // Preserve '/' quick-focus when CLI is not focused
    if (e.key === '/' && cliInput) {
      e.preventDefault();
      focusCli();
      return;
    }

    // Do not hijack keys when focus is on a link or button
    if (isInteractiveFocus(active)) return;

    // Typing any printable character anywhere in the terminal viewport focuses CLI & receives it
    if (e.key.length === 1 && e.key !== ' ' && cliInput) {
      e.preventDefault();
      focusCli();
      const start = cliInput.selectionStart ?? cliInput.value.length;
      const end = cliInput.selectionEnd ?? cliInput.value.length;
      cliInput.value = cliInput.value.slice(0, start) + e.key + cliInput.value.slice(end);
      const nextPos = start + e.key.length;
      try {
        cliInput.setSelectionRange(nextPos, nextPos);
      } catch (_) {}
      if (cliSuggest) cliSuggest.innerHTML = '';
    }
  });
})();
