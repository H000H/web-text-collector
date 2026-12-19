/**
 * 在目标网页的上下文中执行：按标签名 + Class 关键词（模糊匹配）筛选元素，
 * 并按 DOM 顺序提取每个命中元素的可见文本。
 *
 * 注意：此函数会被序列化后注入网页，必须完全自包含，不能引用外部变量或函数。
 *
 * @param {string} tag 小写 HTML 标签名，例如 "p"、"article"。
 * @param {string} classQuery Class 关键词，多个关键词以空白分隔（全部命中才算匹配）。
 * @returns {{
 *   ok: boolean,
 *   error?: string,
 *   tag?: string,
 *   matchedCount: number,
 *   texts: string[],
 *   pageTitle: string,
 *   pageUrl: string
 * }}
 */
function collectFromPage(tag, classQuery) {
  var normalizedTag = String(tag == null ? '' : tag).trim().toLowerCase();
  var pageTitle = typeof document.title === 'string' ? document.title : '';
  var pageUrl = typeof location !== 'undefined' && location.href ? location.href : '';

  if (!/^[a-z][a-z0-9-]*$/.test(normalizedTag)) {
    return {
      ok: false,
      error: 'INVALID_TAG',
      matchedCount: 0,
      texts: [],
      pageTitle: pageTitle,
      pageUrl: pageUrl
    };
  }

  // Class 模糊查询：不区分大小写；输入多个关键词时，每个关键词都要在某个 class 片段中出现。
  var terms = String(classQuery == null ? '' : classQuery)
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(function (term) {
      return term.length > 0;
    });

  function classMatches(element) {
    if (terms.length === 0) {
      return true;
    }
    var rawClass = element.getAttribute('class');
    if (!rawClass) {
      return false;
    }
    var tokens = rawClass.toLowerCase().split(/\s+/).filter(function (token) {
      return token.length > 0;
    });
    return terms.every(function (term) {
      return tokens.some(function (token) {
        return token.indexOf(term) !== -1;
      });
    });
  }

  function readElementText(element) {
    var tagName = element.tagName ? element.tagName.toUpperCase() : '';

    if (tagName === 'INPUT') {
      var inputType = String(element.getAttribute('type') || 'text').toLowerCase();
      // 不采集密码框内容。
      return inputType === 'password' ? '' : String(element.value == null ? '' : element.value);
    }
    if (tagName === 'TEXTAREA') {
      return String(element.value == null ? '' : element.value);
    }
    if (tagName === 'SELECT') {
      var options = element.selectedOptions ? Array.prototype.slice.call(element.selectedOptions) : [];
      return options
        .map(function (option) {
          return option.textContent || '';
        })
        .join('\n');
    }

    if (typeof element.innerText === 'string') {
      return element.innerText;
    }
    return element.textContent || '';
  }

  var nodes = Array.prototype.slice.call(document.getElementsByTagName(normalizedTag));
  var matches = nodes.filter(classMatches);
  var texts = [];

  for (var i = 0; i < matches.length; i += 1) {
    var rawText = readElementText(matches[i]);
    var cleaned = String(rawText)
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (cleaned.length > 0) {
      texts.push(cleaned);
    }
  }

  return {
    ok: true,
    tag: normalizedTag,
    matchedCount: matches.length,
    texts: texts,
    pageTitle: pageTitle,
    pageUrl: pageUrl
  };
}
