/**
 * WhiteCat · 网页文本采集器 — 弹窗交互逻辑
 */
(function () {
  'use strict';

  const api = globalThis.browser || globalThis.chrome || null;
  const CUSTOM_VALUE = '__custom__';
  const DEFAULT_QUERY = {
    tag: 'p',
    classQuery: '',
    customTag: '',
    lastPresetTag: 'p'
  };

  const els = {};

  const state = {
    loading: false,
    copying: false,
    exporting: false,
    requestSeq: 0,
    customMode: false,
    lastPresetTag: 'p',
    queryDirty: false,
    resultMeta: null,
    toastTimer: null,
    copyDoneTimer: null,
    exportDoneTimer: null
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  function init() {
    cacheElements();
    bindEvents();
    refreshActionState();
    updateStats();

    restoreQuery().finally(function () {
      if (!state.queryDirty) {
        focusInitialField();
      }
    });

    els.classInput.focus({ preventScroll: true });
  }

  function cacheElements() {
    els.app = document.getElementById('app');
    els.form = document.getElementById('collect-form');
    els.tagSelect = document.getElementById('tag-select');
    els.classInput = document.getElementById('class-input');
    els.customRow = document.getElementById('custom-tag-row');
    els.customTagInput = document.getElementById('custom-tag-input');
    els.customBackBtn = document.getElementById('custom-back-btn');
    els.collectBtn = document.getElementById('collect-btn');
    els.collectLabel = document.getElementById('collect-label');
    els.resultText = document.getElementById('result-text');
    els.resultMeta = document.getElementById('result-meta');
    els.charCount = document.getElementById('char-count');
    els.copyBtn = document.getElementById('copy-btn');
    els.copyLabel = document.getElementById('copy-label');
    els.exportBtn = document.getElementById('export-btn');
    els.exportLabel = document.getElementById('export-label');
    els.toast = document.getElementById('toast');
    els.toastText = document.getElementById('toast-text');
  }

  function bindEvents() {
    els.form.addEventListener('submit', handleCollect);
    els.tagSelect.addEventListener('change', handleTagChange);
    els.classInput.addEventListener('input', handleQueryEdited);
    els.customTagInput.addEventListener('input', handleQueryEdited);
    els.customBackBtn.addEventListener('click', handleBackToList);
    els.resultText.addEventListener('input', handleResultEdited);
    els.copyBtn.addEventListener('click', handleCopy);
    els.exportBtn.addEventListener('click', handleExport);
  }

  /* ---------- 查询条件 ---------- */

  function tagOptionExists(value) {
    return Array.from(els.tagSelect.options).some(function (option) {
      return option.value === value;
    });
  }

  function applyCustomMode(enabled, options) {
    state.customMode = enabled;
    els.customRow.hidden = !enabled;
    els.app.classList.toggle('is-custom', enabled);

    if (enabled && options && options.focus) {
      els.customTagInput.focus({ preventScroll: true });
      els.customTagInput.select();
    }
  }

  function focusInitialField() {
    if (state.customMode) {
      els.customTagInput.focus({ preventScroll: true });
    } else {
      els.classInput.focus({ preventScroll: true });
    }
  }

  function handleTagChange() {
    const value = els.tagSelect.value;
    state.queryDirty = true;

    if (value === CUSTOM_VALUE) {
      applyCustomMode(true, { focus: true });
    } else {
      state.lastPresetTag = value;
      clearInvalid(els.customTagInput);
      applyCustomMode(false);
    }
  }

  function handleQueryEdited(event) {
    state.queryDirty = true;
    if (event.target === els.customTagInput) {
      clearInvalid(els.customTagInput);
    }
  }

  function handleBackToList() {
    if (state.loading) {
      return;
    }
    els.tagSelect.value = state.lastPresetTag;
    clearInvalid(els.customTagInput);
    applyCustomMode(false);
    els.tagSelect.focus({ preventScroll: true });
  }

  function clearInvalid(input) {
    input.classList.remove('is-invalid');
    input.removeAttribute('aria-invalid');
  }

  function markInvalid(input) {
    input.classList.add('is-invalid');
    input.setAttribute('aria-invalid', 'true');
    input.focus({ preventScroll: true });
  }

  async function restoreQuery() {
    if (!api || !api.storage || !api.storage.local) {
      return;
    }
    try {
      const saved = await api.storage.local.get(DEFAULT_QUERY);
      if (state.queryDirty || !saved) {
        return;
      }

      const tag = typeof saved.tag === 'string' && tagOptionExists(saved.tag) ? saved.tag : 'p';
      els.tagSelect.value = tag;
      els.classInput.value = typeof saved.classQuery === 'string' ? saved.classQuery.slice(0, 200) : '';
      els.customTagInput.value = typeof saved.customTag === 'string' ? saved.customTag.slice(0, 40) : '';

      const preset = saved.lastPresetTag;
      state.lastPresetTag =
        typeof preset === 'string' && preset !== CUSTOM_VALUE && tagOptionExists(preset) ? preset : 'p';

      applyCustomMode(tag === CUSTOM_VALUE, { focus: false });
    } catch (error) {
      // 读取历史条件失败不影响使用，保持默认值即可。
    }
  }

  function persistQuery(query) {
    if (!api || !api.storage || !api.storage.local) {
      return;
    }
    try {
      const result = api.storage.local.set({
        tag: els.tagSelect.value,
        classQuery: query.classQuery,
        customTag: els.customTagInput.value.trim().toLowerCase(),
        lastPresetTag: state.lastPresetTag
      });
      if (result && typeof result.catch === 'function') {
        result.catch(function () {});
      }
    } catch (error) {
      // 保存失败不影响本次采集。
    }
  }

  /**
   * 读取并校验查询条件；校验失败时抛出带 field 标记的 Error。
   */
  function readQuery() {
    let tag = els.tagSelect.value;

    if (tag === CUSTOM_VALUE) {
      tag = els.customTagInput.value.trim().toLowerCase();
      if (!tag) {
        const emptyError = new Error('请输入自定义标签名，例如 article 或 blockquote。');
        emptyError.field = 'custom';
        throw emptyError;
      }
      if (!/^[a-z][a-z0-9-]*$/.test(tag)) {
        const invalidError = new Error('标签名只能使用英文字母、数字和短横线，且需以字母开头。');
        invalidError.field = 'custom';
        throw invalidError;
      }
    }

    return {
      tag: tag,
      classQuery: els.classInput.value.trim()
    };
  }

  /* ---------- 采集 ---------- */

  async function handleCollect(event) {
    if (event) {
      event.preventDefault();
    }
    if (state.loading || state.exporting) {
      return;
    }

    let query;
    try {
      query = readQuery();
    } catch (error) {
      markInvalid(els.customTagInput);
      showToast(error.message, 'error', 3600);
      return;
    }

    if (!api || !api.scripting || !api.tabs) {
      showToast('当前页面不在扩展环境中，请在 Firefox 中加载本扩展后使用。', 'error', 3800);
      return;
    }

    persistQuery(query);
    clearDoneStates();

    const seq = (state.requestSeq += 1);
    setLoading(true);
    resetResultForSearch();

    let tab = null;
    try {
      tab = await getActiveTab();
      if (!tab || typeof tab.id !== 'number') {
        const noTabError = new Error('没有找到当前标签页');
        noTabError.code = 'NO_TAB';
        throw noTabError;
      }
      if (tab.url && !/^(https?|file):/i.test(tab.url)) {
        const restrictedError = new Error('当前页面不支持注入脚本');
        restrictedError.code = 'RESTRICTED';
        throw restrictedError;
      }

      const injectionResults = await api.scripting.executeScript({
        target: { tabId: tab.id },
        func: globalThis.collectFromPage,
        args: [query.tag, query.classQuery]
      });

      if (seq !== state.requestSeq) {
        return;
      }

      const result =
        Array.isArray(injectionResults) && injectionResults[0] ? injectionResults[0].result : null;
      if (!result || result.ok !== true) {
        const extractError = new Error('页面内容解析失败');
        extractError.code = 'EXTRACT_FAILED';
        throw extractError;
      }

      applyResult(result, query);
    } catch (error) {
      if (seq !== state.requestSeq) {
        return;
      }
      showToast(describeError(error, tab && tab.url), 'error', 4600);
    } finally {
      if (seq === state.requestSeq) {
        setLoading(false);
      }
    }
  }

  async function getActiveTab() {
    const tabs = await api.tabs.query({ active: true, currentWindow: true });
    return Array.isArray(tabs) && tabs.length > 0 ? tabs[0] : null;
  }

  function setLoading(loading) {
    state.loading = loading;
    els.collectBtn.classList.toggle('is-loading', loading);
    els.collectBtn.setAttribute('aria-busy', loading ? 'true' : 'false');
    els.collectLabel.textContent = loading ? '正在筛选页面…' : '筛选并采集';

    els.tagSelect.disabled = loading;
    els.classInput.disabled = loading;
    els.customTagInput.disabled = loading;
    els.customBackBtn.disabled = loading;
    els.resultText.readOnly = loading;

    refreshActionState();
  }

  function resetResultForSearch() {
    state.resultMeta = null;
    els.resultText.value = '';
    updateStats();
    refreshActionState();
  }

  function applyResult(result, query) {
    const texts = Array.isArray(result.texts)
      ? result.texts.filter(function (item) {
          return typeof item === 'string';
        })
      : [];
    const matched = Number.isFinite(result.matchedCount) ? result.matchedCount : 0;

    state.resultMeta = {
      matched: matched,
      extracted: texts.length,
      tag: query.tag,
      classQuery: query.classQuery,
      pageTitle: typeof result.pageTitle === 'string' ? result.pageTitle : '',
      pageUrl: typeof result.pageUrl === 'string' ? result.pageUrl : ''
    };

    els.resultText.value = texts.join('\n\n');
    els.resultText.scrollTop = 0;
    els.resultText.scrollLeft = 0;
    updateStats();

    if (texts.length === 0) {
      if (matched === 0) {
        const message = query.classQuery
          ? '未找到匹配的 <' + query.tag + '> 元素，请更换标签或缩短 Class 关键词。'
          : '页面中没有找到 <' + query.tag + '> 元素，请更换标签后重试。';
        showToast(message, 'error', 4200);
      } else {
        showToast('匹配到 ' + matched + ' 个元素，但其中没有可读取的文本。', 'info', 3800);
      }
      return;
    }

    showToast('采集完成：命中 ' + matched + ' 个元素，提取 ' + texts.length + ' 段文本。', 'success', 2400);
  }

  function describeError(error, tabUrl) {
    const code = error && error.code;
    const raw = String((error && error.message) || error || '');

    if (code === 'NO_TAB') {
      return '没有找到当前标签页，请重新打开页面后再试。';
    }
    if (code === 'RESTRICTED') {
      return '当前页面是浏览器内置页面，无法采集。请切换到普通网页（http / https）后重试。';
    }
    if (code === 'EXTRACT_FAILED') {
      return '页面内容解析失败，请刷新网页后重试。';
    }
    if (tabUrl && /^file:/i.test(tabUrl) && /permission|access|denied|not allowed|host|security/i.test(raw)) {
      return '无法访问本地文件页面：请在扩展管理中为本扩展开启「访问本地文件」权限后重试。';
    }
    if (/No tab with id|tab.*(closed|not found)|Invalid tab/i.test(raw)) {
      return '当前标签页已关闭，请重新打开页面后再试。';
    }
    if (/Missing host permission|cannot access|not allowed|permission|restricted|cannot be scripted|blocked/i.test(raw)) {
      return '无法访问当前页面（可能是浏览器内置页、扩展商店或 PDF 阅读器），请切换到普通网页后重试。';
    }

    const detail = raw.length > 90 ? raw.slice(0, 90) + '…' : raw;
    return '采集失败：' + (detail || '未知错误');
  }

  /* ---------- 结果展示与状态 ---------- */

  function formatNumber(value) {
    return Number(value).toLocaleString('zh-CN');
  }

  function updateStats() {
    const text = els.resultText.value;
    const charCount = Array.from(text).length;
    els.charCount.textContent = formatNumber(charCount) + ' 字符';

    const meta = state.resultMeta;
    if (!meta) {
      els.resultMeta.hidden = true;
      els.resultMeta.textContent = '';
      els.resultMeta.classList.remove('is-empty');
      els.resultMeta.removeAttribute('title');
      return;
    }

    let label = '';
    let empty = false;

    if (meta.matched === 0) {
      label = '未匹配到元素';
      empty = true;
    } else if (meta.extracted === 0) {
      label = '匹配 ' + formatNumber(meta.matched) + ' 个 · 无可读文本';
      empty = true;
    } else if (text.trim().length > 0) {
      label = '匹配 ' + formatNumber(meta.matched) + ' 个 · 提取 ' + formatNumber(meta.extracted) + ' 段';
    }

    if (!label) {
      els.resultMeta.hidden = true;
      els.resultMeta.textContent = '';
      els.resultMeta.classList.remove('is-empty');
      els.resultMeta.removeAttribute('title');
      return;
    }

    els.resultMeta.textContent = label;
    els.resultMeta.classList.toggle('is-empty', empty);
    els.resultMeta.hidden = false;
    els.resultMeta.title =
      '标签 <' +
      meta.tag +
      '>' +
      (meta.classQuery ? '，Class 包含“' + meta.classQuery + '”' : '，Class 不限') +
      '；复制与导出以文本框当前内容为准。';
  }

  function refreshActionState() {
    const hasText = els.resultText.value.trim().length > 0;
    const blocked = state.loading;

    els.collectBtn.disabled = state.loading || state.exporting;
    els.copyBtn.disabled = !hasText || blocked || state.copying;
    els.exportBtn.disabled = !hasText || blocked || state.exporting;
  }

  function handleResultEdited() {
    clearDoneStates();
    updateStats();
    refreshActionState();
  }

  function setDone(button, labelEl, doneText, resetText, duration, timerKey) {
    if (state[timerKey]) {
      clearTimeout(state[timerKey]);
    }
    button.classList.add('is-done');
    labelEl.textContent = doneText;
    state[timerKey] = setTimeout(function () {
      button.classList.remove('is-done');
      if (!state.copying && !state.exporting) {
        labelEl.textContent = resetText;
      }
      state[timerKey] = null;
    }, duration);
  }

  function clearDoneStates() {
    if (state.copyDoneTimer) {
      clearTimeout(state.copyDoneTimer);
      state.copyDoneTimer = null;
    }
    if (state.exportDoneTimer) {
      clearTimeout(state.exportDoneTimer);
      state.exportDoneTimer = null;
    }
    els.copyBtn.classList.remove('is-done');
    els.exportBtn.classList.remove('is-done');
    if (!state.copying) {
      els.copyLabel.textContent = '复制文本';
    }
    if (!state.exporting) {
      els.exportLabel.textContent = '导出 TXT';
    }
  }

  /* ---------- 复制 ---------- */

  async function handleCopy() {
    const text = els.resultText.value;
    if (!text.trim() || state.copying) {
      return;
    }

    clearDoneStates();
    state.copying = true;
    els.copyLabel.textContent = '正在复制…';
    refreshActionState();

    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch (error) {
      copied = false;
    }

    if (!copied) {
      copied = legacyCopy();
    }

    state.copying = false;

    if (copied) {
      setDone(els.copyBtn, els.copyLabel, '已复制', '复制文本', 2000, 'copyDoneTimer');
      showToast('已复制全部文本到剪贴板。', 'success', 2200);
    } else {
      els.copyLabel.textContent = '复制文本';
      showToast('复制失败，请点击文本框后按 Ctrl+A、Ctrl+C 手动复制。', 'error', 4200);
    }

    refreshActionState();
  }

  function legacyCopy() {
    const textarea = els.resultText;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const scrollTop = textarea.scrollTop;
    let copied = false;

    try {
      textarea.focus({ preventScroll: true });
      textarea.select();
      copied = document.execCommand('copy');
    } catch (error) {
      copied = false;
    }

    try {
      textarea.setSelectionRange(start, end);
      textarea.scrollTop = scrollTop;
    } catch (error) {
      // 忽略恢复选区失败。
    }

    return copied;
  }

  /* ---------- 导出 TXT ---------- */

  function buildFilename(meta) {
    const rawTag = meta && typeof meta.tag === 'string' ? meta.tag : 'text';
    const safeTag = rawTag.replace(/[^a-z0-9-]/gi, '').slice(0, 20) || 'text';
    const now = new Date();
    const pad = function (value) {
      return String(value).padStart(2, '0');
    };
    const stamp =
      now.getFullYear() +
      pad(now.getMonth() + 1) +
      pad(now.getDate()) +
      '_' +
      pad(now.getHours()) +
      pad(now.getMinutes()) +
      pad(now.getSeconds());
    return '网页文本_' + safeTag + '_' + stamp + '.txt';
  }

  function truncate(text, maxLength) {
    const value = String(text == null ? '' : text);
    return value.length > maxLength ? value.slice(0, maxLength) + '…' : value;
  }

  async function handleExport() {
    const text = els.resultText.value;
    if (!text.trim() || state.exporting) {
      return;
    }

    if (!api || !api.runtime || typeof api.runtime.sendMessage !== 'function') {
      showToast('当前环境不支持导出，请在 Firefox 扩展中使用。', 'error', 3600);
      return;
    }

    clearDoneStates();
    state.exporting = true;
    els.exportLabel.textContent = '正在导出…';
    refreshActionState();

    try {
      const response = await api.runtime.sendMessage({
        type: 'EXPORT_TXT',
        text: text,
        filename: buildFilename(state.resultMeta)
      });

      if (response && response.ok) {
        setDone(els.exportBtn, els.exportLabel, '已导出', '导出 TXT', 2200, 'exportDoneTimer');
        showToast('已导出 TXT 文件。', 'success', 2600);
      } else if (response && response.canceled) {
        els.exportLabel.textContent = '导出 TXT';
        showToast('已取消导出，未保存文件。', 'info', 2600);
      } else if (!response) {
        els.exportLabel.textContent = '导出 TXT';
        showToast('导出服务未响应，请重新打开扩展后再试。', 'error', 3800);
      } else if (response.state === 'timeout') {
        els.exportLabel.textContent = '导出 TXT';
        showToast('等待保存超时，请重新点击导出。', 'error', 3800);
      } else {
        els.exportLabel.textContent = '导出 TXT';
        const code = response.error ? truncate(response.error, 80) : '';
        showToast('导出失败' + (code ? '（' + code + '）' : '') + '，请更换保存位置后重试。', 'error', 4400);
      }
    } catch (error) {
      els.exportLabel.textContent = '导出 TXT';
      const raw = String((error && error.message) || error || '');
      if (/Receiving end does not exist|Could not establish connection|message port closed|message channel closed/i.test(raw)) {
        showToast('导出服务未响应，请重新打开扩展后再试。', 'error', 3800);
      } else {
        showToast('导出失败：' + (truncate(raw, 80) || '未知错误'), 'error', 4200);
      }
    } finally {
      state.exporting = false;
      refreshActionState();
    }
  }

  /* ---------- 轻提示 ---------- */

  function showToast(message, tone, duration) {
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }

    els.toast.dataset.tone = tone || 'info';
    els.toastText.textContent = message;
    els.toast.classList.add('is-visible');

    const ms = typeof duration === 'number' ? duration : 2600;
    state.toastTimer = setTimeout(function () {
      els.toast.classList.remove('is-visible');
      state.toastTimer = null;
    }, ms);
  }
})();
