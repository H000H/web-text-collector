/**
 * 后台脚本：负责把弹窗传来的文本保存为 UTF-8 编码的 .txt 文件。
 *
 * Firefox 扩展不能绕过浏览器的安全限制直接写入任意目录，因此这里使用
 * downloads.download({ saveAs: true }) 打开系统「另存为」窗口，由用户选择
 * 「文档」等目标位置。Blob URL 由后台页面持有，避免弹窗关闭后下载失效。
 */
'use strict';

(function () {
  const api = globalThis.browser || globalThis.chrome;
  if (!api || !api.downloads || !api.runtime) {
    return;
  }

  const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
  const activeDownloads = new Map();

  /**
   * 清理文件名中的非法字符，并确保以 .txt 结尾。
   * @param {unknown} input
   * @returns {string}
   */
  function sanitizeFilename(input) {
    let name = String(input == null ? '' : input)
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^\.+/, '')
      .replace(/[. ]+$/g, '');

    if (!name) {
      name = '网页文本';
    }
    if (!/\.txt$/i.test(name)) {
      name += '.txt';
    }
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])\.txt$/i.test(name)) {
      name = '_' + name;
    }

    const base = name.slice(0, -4);
    if (base.length > 100) {
      name = base.slice(0, 100) + '.txt';
    }
    return name;
  }

  function getErrorMessage(error) {
    if (!error) {
      return '';
    }
    return String(error.message || error);
  }

  function isCancelError(error) {
    return /cancel|abort|USER_CANCELED|USER_SHUTDOWN/i.test(getErrorMessage(error));
  }

  function isCancelCode(code) {
    return /USER_CANCELED|USER_SHUTDOWN/i.test(String(code || ''));
  }

  function handleDownloadChanged(delta) {
    if (!delta || !delta.state) {
      return;
    }
    const record = activeDownloads.get(delta.id);
    if (!record) {
      return;
    }
    const state = delta.state.current;
    if (state === 'complete') {
      record.finish({ state: 'complete', error: '' });
    } else if (state === 'interrupted') {
      const error = delta.error && delta.error.current ? delta.error.current : 'UNKNOWN';
      record.finish({ state: 'interrupted', error: error });
    }
  }

  /**
   * 等待下载完成或被中断。保存窗口打开期间会一直等待用户做出选择。
   * @param {number} downloadId
   * @param {string} blobUrl
   * @returns {Promise<{state: string, error: string}>}
   */
  function waitForDownload(downloadId, blobUrl) {
    return new Promise(function (resolve) {
      let settled = false;
      let timer = null;

      function finish(outcome) {
        if (settled) {
          return;
        }
        settled = true;
        if (timer !== null) {
          clearTimeout(timer);
        }
        activeDownloads.delete(downloadId);
        URL.revokeObjectURL(blobUrl);
        resolve(outcome);
      }

      activeDownloads.set(downloadId, { finish: finish });
      timer = setTimeout(function () {
        finish({ state: 'timeout', error: 'DOWNLOAD_TIMEOUT' });
      }, DOWNLOAD_TIMEOUT_MS);

      // 防止下载在监听登记之前就已经完成或中断，导致 Promise 永远不返回。
      api.downloads
        .search({ id: downloadId })
        .then(function (items) {
          const item = items && items[0];
          if (!item) {
            return;
          }
          if (item.state === 'complete') {
            finish({ state: 'complete', error: '' });
          } else if (item.state === 'interrupted') {
            finish({ state: 'interrupted', error: item.error || 'UNKNOWN' });
          }
        })
        .catch(function () {
          // 查询失败时继续依赖 downloads.onChanged 事件。
        });
    });
  }

  /**
   * @param {{text?: unknown, filename?: unknown}} message
   * @returns {Promise<{ok: boolean, canceled?: boolean, state: string, error: string}>}
   */
  async function handleExport(message) {
    if (!message || typeof message.text !== 'string') {
      return { ok: false, canceled: false, state: 'error', error: '没有可导出的文本' };
    }

    const filename = sanitizeFilename(message.filename);
    // 添加 UTF-8 BOM，确保 Windows 记事本等旧式编辑器也能正确识别中文。
    const blob = new Blob(['\uFEFF', message.text], { type: 'text/plain;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);

    let downloadId;
    try {
      downloadId = await api.downloads.download({
        url: blobUrl,
        filename: filename,
        saveAs: true,
        conflictAction: 'uniquify'
      });
    } catch (error) {
      URL.revokeObjectURL(blobUrl);
      return {
        ok: false,
        canceled: isCancelError(error),
        state: 'error',
        error: getErrorMessage(error)
      };
    }

    if (typeof downloadId !== 'number') {
      URL.revokeObjectURL(blobUrl);
      return { ok: false, canceled: false, state: 'error', error: '浏览器未能创建下载任务' };
    }

    const outcome = await waitForDownload(downloadId, blobUrl);
    if (outcome.state === 'complete') {
      return { ok: true, canceled: false, state: 'complete', error: '' };
    }
    return {
      ok: false,
      canceled: outcome.state === 'interrupted' && isCancelCode(outcome.error),
      state: outcome.state,
      error: outcome.error || ''
    };
  }

  api.downloads.onChanged.addListener(handleDownloadChanged);

  api.runtime.onMessage.addListener(function (message) {
    if (!message || message.type !== 'EXPORT_TXT') {
      return undefined;
    }
    return handleExport(message);
  });
})();
