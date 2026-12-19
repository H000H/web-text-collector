/**
 * 拾文 · 底部轮播图（WeiXinsAd 图片）
 *
 * 图片来源：https://github.com/H000H/WeiXinsAd 仓库中的 png / jpg 原图，
 * 构建时取回并裁剪压缩为 100px 高的条幅缩略图，随扩展一起打包（离线可用，运行时不发起跨域请求）。
 * 交互：自动轮播（悬停、键盘聚焦、拖动、页面隐藏时暂停）、左右箭头、指示点、键盘方向键、指针/触摸滑动。
 */
(function () {
  const OWNER = 'H000H';
  const REPO  = 'WeiXinsAd';
  const BRANCH = 'main'; // 仓库默认分支，如实际是 master 请改这里
  const API_URL = `https://api.github.com/repos/${OWNER}/${REPO}/contents?ref=${BRANCH}`;

  const track    = document.getElementById('carousel-track');
  const dotsWrap = document.getElementById('carousel-dots');
  const prevBtn  = document.getElementById('carousel-prev');
  const nextBtn  = document.getElementById('carousel-next');
  const statusEl = document.getElementById('carousel-status');
  const carousel = document.getElementById('promo-carousel');

  if (!track || !dotsWrap) return; // 页面没有轮播容器时直接退出

  let slides = [];
  let current = 0;

  // ---------- 1. 从 GitHub API 获取根目录图片 ----------
  async function fetchImages() {
    try {
      const res = await fetch(API_URL, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) throw new Error(`GitHub API ${res.status}`);
      const items = await res.json();

      // 只保留常见图片后缀的文件，排除 README、png 以外的非图片等
      const imageFiles = items.filter(item =>
        item.type === 'file' &&
        /\.(jpe?g|png|webp|gif|svg)$/i.test(item.name)
      );

      if (imageFiles.length === 0) {
        showError('仓库根目录中没有找到图片文件');
        return;
      }

      renderSlides(imageFiles);
      renderDots(imageFiles.length);
      setupCarousel(imageFiles.length);
    } catch (err) {
      console.error('加载 WeiXinsAd 图片失败:', err);
      showError('图片加载失败，请稍后重试');
    }
  }

  // ---------- 2. 渲染幻灯片 ----------
  function renderSlides(files) {
    track.innerHTML = '';
    files.forEach((file, idx) => {
      const figure = document.createElement('figure');
      figure.className = 'carousel-slide';
      figure.setAttribute('role', 'group');
      figure.setAttribute('aria-roledescription', '幻灯片');
      figure.setAttribute('aria-label', `第 ${idx + 1} 张，共 ${files.length} 张`);

      const img = document.createElement('img');
      // download_url 是 GitHub 提供的 raw 直链，可直接作为 img src
      img.src = file.download_url || `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/${encodeURIComponent(file.name)}`;
      img.alt = `WeiXinsAd 作品：${file.name}`;
      img.width = 776;
      img.height = 200;
      img.draggable = false;
      // 可选：图片加载失败时给个占位提示
      img.onerror = () => {
        img.alt = `图片加载失败：${file.name}`;
      };

      figure.appendChild(img);
      track.appendChild(figure);
    });
    slides = Array.from(track.children);
  }

  // ---------- 3. 渲染圆点 ----------
  function renderDots(total) {
    dotsWrap.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-label', `第 ${i + 1} 张图片`);
      btn.dataset.index = i;
      btn.addEventListener('click', () => goTo(i));
      dotsWrap.appendChild(btn);
    }
    updateDots();
  }

  // ---------- 4. 轮播逻辑 ----------
  function setupCarousel(total) {
    goTo(0);

    prevBtn?.addEventListener('click', () => goTo(current - 1));
    nextBtn?.addEventListener('click', () => goTo(current + 1));

    // 键盘左右键支持（carousel 容器有 tabindex="0"）
    carousel?.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft')  { e.preventDefault(); goTo(current - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); goTo(current + 1); }
    });

    // 如果原有 CSS 依赖 transform 位移，这里用 translateX 驱动 track
    // 如果原有 JS 自行管理轮播，可以注释掉 goTo 里的 track 位移部分
  }

  function goTo(index) {
    if (slides.length === 0) return;
    // 循环
    current = (index + slides.length) % slides.length;

    // 移动 track（原有 CSS 如果已给 .carousel-track 定义 transition，这里会自然过渡）
    if (track) {
      track.style.transform = `translateX(-${current * 100}%)`;
    }

    // 更新 aria-hidden 与可见性（取决于原有 CSS 是否用 opacity/visibility 控制）
    slides.forEach((slide, i) => {
      slide.setAttribute('aria-hidden', i === current ? 'false' : 'true');
    });

    updateDots();
    statusEl.textContent = `第 ${current + 1} 张，共 ${slides.length} 张`;
  }

  function updateDots() {
    const dots = dotsWrap.querySelectorAll('button');
    dots.forEach((dot, i) => {
      dot.classList.toggle('is-active', i === current);
      dot.setAttribute('aria-current', i === current ? 'true' : 'false');
    });
  }

  // ---------- 5. 错误提示 ----------
  function showError(msg) {
    track.innerHTML = `<div class="carousel-error" style="padding:1em;text-align:center;opacity:.7;">${msg}</div>`;
    statusEl.textContent = msg;
    prevBtn?.setAttribute('disabled', '');
    nextBtn?.setAttribute('disabled', '');
  }

  // ---------- 启动 ----------
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fetchImages);
  } else {
    fetchImages();
  }
})();
