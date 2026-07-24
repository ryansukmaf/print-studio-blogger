(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const uid = () => Math.random().toString(36).slice(2, 9);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const numberOr = (value, fallback) => { const numeric = Number(value); return Number.isFinite(numeric) ? numeric : fallback; };

  const PAPER = {
    a4: [210, 297],
    f4: [210, 330],
    '4r': [102, 152],
    letter: [216, 279]
  };

  const state = {
    route: 'home',
    photoItems: [],
    photoZoom: 0.72,
    photoEditorItemId: null,
    photoEditorSnapshot: null,
    bgItemId: null,
    bgOriginalImageData: null,
    bgSourceSize: null,
    bgWorkingCanvas: null,
    bgAnalysis: null,
    bgMaskCache: null,
    bgJobToken: 0,
    bgPreviewTimer: null,
    ktp: {
      front: '',
      back: '',
      mode: 'single',
      previewTab: 'front',
      crop: null,
      offsetX: Number(localStorage.getItem('ps_ktp_offset_x') || 0),
      offsetY: Number(localStorage.getItem('ps_ktp_offset_y') || 0)
    }
  };

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Gambar tidak dapat dibuka.'));
      img.src = src;
    });
  }

  function getPaper(key, orientation) {
    const base = PAPER[key] || PAPER.a4;
    return orientation === 'landscape' ? [base[1], base[0]] : [...base];
  }

  function responsivePreviewScale(widthMm, preferredScale = 0.72) {
    if (window.innerWidth > 900) return preferredScale;
    const cssPxPerMm = 96 / 25.4;
    const availableWidth = Math.max(260, window.innerWidth - 28);
    return clamp(availableWidth / (widthMm * cssPxPerMm), 0.28, 0.58);
  }

  function setSheetSize(sheet, widthMm, heightMm, preferredScale = 0.72) {
    const previewScale = responsivePreviewScale(widthMm, preferredScale);
    sheet.style.width = `${widthMm}mm`;
    sheet.style.height = `${heightMm}mm`;
    sheet.dataset.widthMm = String(widthMm);
    sheet.dataset.heightMm = String(heightMm);
    sheet.dataset.previewScale = String(previewScale);

    if (window.CSS?.supports?.('zoom', '1')) {
      sheet.style.zoom = String(previewScale);
      sheet.style.transform = 'none';
    } else {
      sheet.style.zoom = '1';
      sheet.style.transform = `scale(${previewScale})`;
    }
  }

  function routeTo(route) {
    state.route = route;
    $$('.view').forEach(view => view.classList.remove('active'));
    $(`#view-${route}`)?.classList.add('active');
    location.hash = route === 'home' ? '' : route;
    if (route === 'photo') renderPhotoSheet();
    if (route === 'ktp') renderKtpSheets();
  }

  function initRouting() {
    document.addEventListener('click', event => {
      const button = event.target.closest('[data-route]');
      if (!button) return;
      routeTo(button.dataset.route);
    });
    const initial = location.hash.replace('#', '');
    routeTo(['photo', 'ktp'].includes(initial) ? initial : 'home');
  }

  function uniqueCoordinates(values, precision = 3) {
    const factor = 10 ** precision;
    return [...new Set(values.map(value => Math.round(value * factor) / factor))].sort((a, b) => a - b);
  }

  function addSheetCutGuides(sheet, placements, gap, style, paperW, paperH, geometry = null) {
    $$('.cut-guide-layer', sheet).forEach(layer => layer.remove());
    if (style === 'none' || !placements.length) return;

    const halfGap = Math.max(0, gap) / 2;
    const minX = geometry?.minX ?? Math.max(0, Math.min(...placements.map(item => item.x - halfGap)));
    const maxX = geometry?.maxX ?? Math.min(paperW, Math.max(...placements.map(item => item.x + item.w + halfGap)));
    const minY = geometry?.minY ?? Math.max(0, Math.min(...placements.map(item => item.y - halfGap)));
    const maxY = geometry?.maxY ?? Math.min(paperH, Math.max(...placements.map(item => item.y + item.h + halfGap)));
    const xCuts = geometry?.xCuts ?? uniqueCoordinates(placements.flatMap(item => [
      Math.max(0, item.x - halfGap),
      Math.min(paperW, item.x + item.w + halfGap)
    ]));
    const yCuts = geometry?.yCuts ?? uniqueCoordinates(placements.flatMap(item => [
      Math.max(0, item.y - halfGap),
      Math.min(paperH, item.y + item.h + halfGap)
    ]));

    const layer = document.createElement('div');
    layer.className = `cut-guide-layer cut-guide-${style}`;
    const lineLength = 5.5;
    const lineOffset = 1.2;

    if (style === 'lines') {
      xCuts.forEach(x => {
        const top = document.createElement('i');
        top.className = 'sheet-cut-line vertical';
        top.style.left = `${x}mm`;
        top.style.top = `${Math.max(0, minY - lineLength - lineOffset)}mm`;
        top.style.height = `${Math.min(lineLength, Math.max(0, minY - lineOffset))}mm`;
        layer.append(top);

        const bottom = document.createElement('i');
        bottom.className = 'sheet-cut-line vertical';
        bottom.style.left = `${x}mm`;
        bottom.style.top = `${Math.min(paperH, maxY + lineOffset)}mm`;
        bottom.style.height = `${Math.min(lineLength, Math.max(0, paperH - maxY - lineOffset))}mm`;
        layer.append(bottom);
      });

      yCuts.forEach(y => {
        const left = document.createElement('i');
        left.className = 'sheet-cut-line horizontal';
        left.style.top = `${y}mm`;
        left.style.left = `${Math.max(0, minX - lineLength - lineOffset)}mm`;
        left.style.width = `${Math.min(lineLength, Math.max(0, minX - lineOffset))}mm`;
        layer.append(left);

        const right = document.createElement('i');
        right.className = 'sheet-cut-line horizontal';
        right.style.top = `${y}mm`;
        right.style.left = `${Math.min(paperW, maxX + lineOffset)}mm`;
        right.style.width = `${Math.min(lineLength, Math.max(0, paperW - maxX - lineOffset))}mm`;
        layer.append(right);
      });
    }

    if (style === 'dots') {
      xCuts.forEach(x => {
        [minY, maxY].forEach(y => {
          const dot = document.createElement('i');
          dot.className = 'sheet-cut-dot';
          dot.style.left = `${x}mm`;
          dot.style.top = `${y}mm`;
          layer.append(dot);
        });
      });
      yCuts.forEach(y => {
        [minX, maxX].forEach(x => {
          const dot = document.createElement('i');
          dot.className = 'sheet-cut-dot';
          dot.style.left = `${x}mm`;
          dot.style.top = `${y}mm`;
          layer.append(dot);
        });
      });
    }

    sheet.append(layer);
  }

  function packRects(rectangles, paperW, paperH, margin, gap) {
    const placed = [];
    let x = margin;
    let y = margin;
    let rowHeight = 0;
    let overflow = 0;

    for (const rect of rectangles) {
      if (x + rect.w > paperW - margin + 0.001) {
        x = margin;
        y += rowHeight + gap;
        rowHeight = 0;
      }
      if (y + rect.h > paperH - margin + 0.001) {
        overflow += 1;
        continue;
      }
      placed.push({ ...rect, x, y });
      x += rect.w + gap;
      rowHeight = Math.max(rowHeight, rect.h);
    }
    return { placed, overflow };
  }


  function packPhotoBands(rectangles, paperW, paperH, margin, bandGap) {
    const placed = [];
    const rows = [];
    let overflow = 0;
    let x = margin;
    let y = margin;
    let rowHeight = 0;
    let rowPlacements = [];
    let rowKeys = new Set();
    let previousKey = null;

    const finishRow = () => {
      if (!rowPlacements.length) return;
      rows.push({
        y,
        h: rowHeight,
        placements: rowPlacements,
        keys: new Set(rowKeys)
      });
      rowPlacements = [];
      rowKeys = new Set();
      rowHeight = 0;
      x = margin;
    };

    rectangles.forEach(rect => {
      const horizontalGap = rowPlacements.length && previousKey !== rect.sizeKey ? bandGap : 0;
      const candidateX = x + horizontalGap;

      if (rowPlacements.length && candidateX + rect.w > paperW - margin + 0.001) {
        const previousRow = {
          keys: new Set(rowKeys),
          lastKey: previousKey
        };
        finishRow();
        const sameBandContinues = previousRow.keys.size === 1 && previousRow.lastKey === rect.sizeKey;
        y += rows.at(-1).h + (sameBandContinues ? 0 : bandGap);
        previousKey = null;
      }

      if (y + rect.h > paperH - margin + 0.001 || rect.w > paperW - (2 * margin) + 0.001) {
        overflow += 1;
        return;
      }

      const gapBefore = rowPlacements.length && previousKey !== rect.sizeKey ? bandGap : 0;
      x += gapBefore;
      const placement = { ...rect, x, y };
      placed.push(placement);
      rowPlacements.push(placement);
      rowKeys.add(rect.sizeKey);
      rowHeight = Math.max(rowHeight, rect.h);
      x += rect.w;
      previousKey = rect.sizeKey;
    });
    finishRow();

    const xCuts = [];
    rows.forEach(row => {
      const items = [...row.placements].sort((a, b) => a.x - b.x);
      if (!items.length) return;
      xCuts.push(items[0].x);
      for (let index = 0; index < items.length - 1; index += 1) {
        const current = items[index];
        const next = items[index + 1];
        const currentRight = current.x + current.w;
        xCuts.push(next.x > currentRight + 0.001 ? (currentRight + next.x) / 2 : currentRight);
      }
      xCuts.push(items.at(-1).x + items.at(-1).w);
    });

    const yCuts = [];
    if (rows.length) {
      yCuts.push(rows[0].y);
      for (let index = 0; index < rows.length - 1; index += 1) {
        const currentBottom = rows[index].y + rows[index].h;
        const nextTop = rows[index + 1].y;
        yCuts.push(nextTop > currentBottom + 0.001 ? (currentBottom + nextTop) / 2 : currentBottom);
      }
      yCuts.push(rows.at(-1).y + rows.at(-1).h);
    }

    const geometry = placed.length ? {
      minX: Math.min(...placed.map(item => item.x)),
      maxX: Math.max(...placed.map(item => item.x + item.w)),
      minY: Math.min(...placed.map(item => item.y)),
      maxY: Math.max(...placed.map(item => item.y + item.h)),
      xCuts: uniqueCoordinates(xCuts),
      yCuts: uniqueCoordinates(yCuts)
    } : null;

    return { placed, overflow, rows, geometry };
  }

  function updatePrintPageStyle(widthMm, heightMm) {
    $('#dynamicPrintStyle').textContent = `@media print { @page { size: ${widthMm}mm ${heightMm}mm; margin: 0; } }`;
  }

  function waitForImages(root) {
    const images = $$('img', root);
    return Promise.all(images.map(image => {
      if (image.complete && image.naturalWidth > 0) return Promise.resolve();
      return new Promise(resolve => {
        image.addEventListener('load', resolve, { once: true });
        image.addEventListener('error', resolve, { once: true });
      });
    }));
  }

  async function printTarget(className, sheet) {
    if (!sheet || sheet.classList.contains('empty-sheet')) return;
    const width = Number(sheet.dataset.widthMm || 210);
    const height = Number(sheet.dataset.heightMm || 297);
    updatePrintPageStyle(width, height);

    const printRoot = $('#printRoot');
    printRoot.innerHTML = '';
    const clone = sheet.cloneNode(true);
    clone.classList.remove('hidden', 'empty-sheet');
    clone.removeAttribute('id');
    clone.style.display = 'block';
    clone.style.transform = 'none';
    clone.style.zoom = '1';
    clone.style.margin = '0';
    clone.style.boxShadow = 'none';
    $$('.sheet-cut-line.vertical', clone).forEach(line => {
      line.style.background = 'transparent';
      line.style.width = '0';
      line.style.borderLeft = '.24mm solid #000';
      line.style.display = 'block';
      line.style.opacity = '1';
    });
    $$('.sheet-cut-line.horizontal', clone).forEach(line => {
      line.style.background = 'transparent';
      line.style.height = '0';
      line.style.borderTop = '.24mm solid #000';
      line.style.display = 'block';
      line.style.opacity = '1';
    });
    $$('.sheet-cut-dot', clone).forEach(dot => {
      dot.style.background = 'transparent';
      dot.style.border = '.28mm solid #000';
      dot.style.display = 'block';
      dot.style.opacity = '1';
    });
    printRoot.append(clone);

    document.body.classList.add('printing', className);
    const cleanup = () => {
      document.body.classList.remove('printing', className);
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    await waitForImages(clone);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.print();
    setTimeout(() => document.body.classList.remove('printing', className), 60000);
  }

  // --------------------------- PASFOTO ---------------------------

  async function addPhotoFiles(files) {
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      const src = await readFileAsDataURL(file);
      state.photoItems.push({
        id: uid(),
        name: file.name,
        originalSrc: src,
        src,
        preset: '30x40',
        width: 30,
        height: 40,
        qty: 4,
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
        rotate: 0,
        brightness: 100,
        contrast: 100,
        orientation: 'portrait',
        editorOpen: false,
        frameOpen: false,
        frameEnabled: false,
        frameMode: 'outset',
        frameSame: true,
        frameColor: '#ffffff',
        frameTop: 2,
        frameRight: 2,
        frameBottom: 2,
        frameLeft: 2
      });
    }
    renderPhotoItems();
    renderPhotoSheet();
  }

  function photoPresetValue(item) {
    if (['20x30', '30x40', '40x60', '35x45', 'custom'].includes(item.preset)) return item.preset;
    const key = `${item.width}x${item.height}`;
    return ['20x30', '30x40', '40x60', '35x45'].includes(key) ? key : 'custom';
  }

  function frameValues(item) {
    const top = clamp(Number(item.frameTop) || 0, 0, 20);
    const right = clamp(Number(item.frameRight) || 0, 0, 20);
    const bottom = clamp(Number(item.frameBottom) || 0, 0, 20);
    const left = clamp(Number(item.frameLeft) || 0, 0, 20);
    return { top, right, bottom, left };
  }

  function getPhotoPortraitDimensions(item) {
    const width = Math.max(1, Number(item.width) || 1);
    const height = Math.max(1, Number(item.height) || 1);
    return { w: Math.min(width, height), h: Math.max(width, height) };
  }

  function getPhotoDimensions(item) {
    const portrait = getPhotoPortraitDimensions(item);
    return item.orientation === 'landscape'
      ? { w: portrait.h, h: portrait.w }
      : { ...portrait };
  }

  function getPhotoSurfaceBox(item) {
    const base = getPhotoPortraitDimensions(item);
    const frame = item.frameEnabled ? frameValues(item) : { top: 0, right: 0, bottom: 0, left: 0 };
    const surfaceOuter = item.frameEnabled && item.frameMode === 'outset'
      ? { w: base.w + frame.left + frame.right, h: base.h + frame.top + frame.bottom }
      : { w: base.w, h: base.h };
    const photoArea = item.frameEnabled && item.frameMode === 'inset'
      ? { x: frame.left, y: frame.top, w: Math.max(1, base.w - frame.left - frame.right), h: Math.max(1, base.h - frame.top - frame.bottom) }
      : { x: frame.left, y: frame.top, w: base.w, h: base.h };
    const frameArea = item.frameEnabled
      ? { x: 0, y: 0, w: surfaceOuter.w, h: surfaceOuter.h }
      : null;
    return { base, frame, surfaceOuter, photoArea, frameArea };
  }

  function getPhotoLayoutBox(item) {
    const surface = getPhotoSurfaceBox(item);
    const outer = item.orientation === 'landscape'
      ? { w: surface.surfaceOuter.h, h: surface.surfaceOuter.w }
      : { ...surface.surfaceOuter };
    return { ...surface, outer };
  }

  function normalizeAngle(value) {
    let angle = Number(value) || 0;
    while (angle > 180) angle -= 360;
    while (angle < -180) angle += 360;
    return angle;
  }

  function getPhotoImageStyle(item, includeGlobalMode = true) {
    const grayscale = includeGlobalMode && $('#photoColorMode')?.value === 'bw' ? ' grayscale(100%)' : '';
    return {
      left: `${50 + (Number(item.offsetX) || 0)}%`,
      top: `${50 + (Number(item.offsetY) || 0)}%`,
      width: '100%',
      height: '100%',
      transform: `translate(-50%, -50%) scale(${Number(item.zoom) || 1}) rotate(${normalizeAngle(item.rotate)}deg)`,
      filter: `brightness(${clamp(numberOr(item.brightness, 100), 0, 200)}%) contrast(${clamp(numberOr(item.contrast, 100), 0, 200)}%)${grayscale}`
    };
  }

  function getLockedSurfaceStyle(item) {
    const portrait = getPhotoPortraitDimensions(item);
    const oriented = getPhotoDimensions(item);
    const landscape = item.orientation === 'landscape';
    return {
      width: landscape ? `${(portrait.w / oriented.w) * 100}%` : '100%',
      height: landscape ? `${(portrait.h / oriented.h) * 100}%` : '100%',
      transform: `translate(-50%, -50%) rotate(${landscape ? 90 : 0}deg)`
    };
  }

  function styleToAttribute(style) {
    return Object.entries(style).map(([key, value]) => `${key.replace(/[A-Z]/g, match => `-${match.toLowerCase()}`)}:${value}`).join(';');
  }

  function photoStyleAttribute(item) {
    return styleToAttribute(getPhotoImageStyle(item));
  }

  function lockedSurfaceStyleAttribute(item) {
    return styleToAttribute(getLockedSurfaceStyle(item));
  }

  function renderPhotoItems() {
    const container = $('#photoItems');
    if (!state.photoItems.length) {
      container.innerHTML = '';
      return;
    }
    container.innerHTML = state.photoItems.map(item => {
      const preset = photoPresetValue(item);
      const isCustom = preset === 'custom';
      const dimensions = getPhotoDimensions(item);
      const frame = frameValues(item);
      const summary = isCustom ? `${dimensions.w} × ${dimensions.h} mm · ${item.qty} lembar` : `${item.qty} lembar`;
      const orientationLabel = item.orientation === 'landscape' ? 'Lanskap' : 'Potret';
      const orientationTarget = item.orientation === 'landscape' ? 'Potret' : 'Lanskap';
      const sameFrame = item.frameSame !== false;
      const frameSummary = item.frameEnabled
        ? `${item.frameMode === 'outset' ? 'Outset' : 'Inset'} · ${sameFrame ? `${frame.top} mm` : `${frame.top}/${frame.right}/${frame.bottom}/${frame.left} mm`}`
        : 'Belum aktif';
      return `
      <article class="photo-item" data-id="${item.id}">
        <div class="photo-item-head">
          <button class="photo-thumb-wrap ${item.orientation === 'landscape' ? 'landscape' : 'portrait'}" data-action="open-photo-adjust" title="Atur foto">
            <span class="photo-lock-surface" style="${lockedSurfaceStyleAttribute(item)}"><img src="${item.src}" alt="${escapeHtml(item.name)}" style="${photoStyleAttribute(item)}" /></span>
          </button>
          <div class="photo-item-title">
            <strong>${escapeHtml(item.name)}</strong>
            <small>${summary} · ${orientationLabel}</small>
            <button class="btn btn-secondary btn-small full" data-action="open-photo-adjust">Atur Foto</button>
          </div>
          <div class="photo-head-actions">
            <button class="btn btn-light" data-action="toggle-orientation" title="Ubah ke ${orientationTarget}" aria-label="Ubah ke ${orientationTarget}">↔</button>
            <button class="btn btn-light" data-action="duplicate-photo" title="Salin foto" aria-label="Salin foto">⧉</button>
            <button class="btn btn-light delete-head-action" data-action="delete-photo" title="Hapus" aria-label="Hapus">×</button>
          </div>
        </div>
        <div class="photo-item-body">
          <div class="form-grid two">
            <label>Ukuran
              <select data-field="preset">
                <option value="20x30" ${preset === '20x30' ? 'selected' : ''}>2 × 3 cm</option>
                <option value="30x40" ${preset === '30x40' ? 'selected' : ''}>3 × 4 cm</option>
                <option value="40x60" ${preset === '40x60' ? 'selected' : ''}>4 × 6 cm</option>
                <option value="35x45" ${preset === '35x45' ? 'selected' : ''}>35 × 45 mm</option>
                <option value="custom" ${isCustom ? 'selected' : ''}>Khusus</option>
              </select>
            </label>
            <label>Jumlah<input data-field="qty" type="number" min="1" max="100" value="${item.qty}" /></label>
          </div>
          <div class="form-grid two custom-size-grid ${isCustom ? '' : 'hidden'}">
            <label>Lebar dasar (mm)<input data-field="width" type="number" min="10" max="200" step="0.5" value="${item.width}" /></label>
            <label>Tinggi dasar (mm)<input data-field="height" type="number" min="10" max="250" step="0.5" value="${item.height}" /></label>
          </div>
          <div class="photo-primary-actions">
            <button class="btn btn-light btn-small" data-action="toggle-orientation">↔ Ubah ke ${orientationTarget}</button>
            <button class="btn btn-light btn-small" data-action="duplicate-photo">⧉ Salin</button>
          </div>
          <div class="photo-toggle-stack">
            <button class="btn btn-secondary btn-small photo-frame-toggle ${item.frameOpen ? 'active' : ''}" data-action="toggle-frame" aria-expanded="${item.frameOpen ? 'true' : 'false'}">
              Frame <span>${item.frameOpen ? '▴' : '▾'}</span>
            </button>
            <div class="photo-frame-panel ${item.frameOpen ? '' : 'hidden'}">
              <label class="check-row"><input data-field="frameEnabled" type="checkbox" ${item.frameEnabled ? 'checked' : ''} /> Aktifkan frame</label>
              <div class="frame-segment">
                <button type="button" class="${item.frameMode === 'outset' ? 'active' : ''}" data-action="frame-mode" data-value="outset">Outset</button>
                <button type="button" class="${item.frameMode === 'inset' ? 'active' : ''}" data-action="frame-mode" data-value="inset">Inset</button>
              </div>
              <label class="check-row"><input data-field="frameSame" type="checkbox" ${sameFrame ? 'checked' : ''} /> Same on all sides</label>
              <div class="form-grid two ${sameFrame ? '' : 'hidden'}">
                <label>Frame size (mm)<input data-field="frameTop" type="number" min="0" max="20" step="0.5" value="${frame.top}" /></label>
                <label>Warna frame<input data-field="frameColor" type="color" value="${item.frameColor || '#ffffff'}" /></label>
              </div>
              <div class="form-grid two ${sameFrame ? 'hidden' : ''}">
                <label>Atas (mm)<input data-field="frameTop" type="number" min="0" max="20" step="0.5" value="${frame.top}" /></label>
                <label>Kanan (mm)<input data-field="frameRight" type="number" min="0" max="20" step="0.5" value="${frame.right}" /></label>
                <label>Bawah (mm)<input data-field="frameBottom" type="number" min="0" max="20" step="0.5" value="${frame.bottom}" /></label>
                <label>Kiri (mm)<input data-field="frameLeft" type="number" min="0" max="20" step="0.5" value="${frame.left}" /></label>
                <label>Warna frame<input data-field="frameColor" type="color" value="${item.frameColor || '#ffffff'}" /></label>
              </div>
              <div class="frame-preview-note">${frameSummary}. Outset menambah bingkai ke luar ukuran foto, sedangkan Inset membuat bingkai ke dalam area foto.</div>
            </div>
          </div>
          <div class="photo-item-actions">
            <button class="btn btn-light btn-small" data-action="reset-photo">Pulihkan Foto</button>
            <button class="btn btn-secondary btn-small" data-action="remove-bg">Hapus Background</button>
          </div>
        </div>
      </article>`;
    }).join('');
  }

  function updatePhotoItemFromControl(control) {
    const article = control.closest('.photo-item');
    const item = state.photoItems.find(entry => entry.id === article?.dataset.id);
    if (!item) return;
    const field = control.dataset.field;
    if (field === 'preset') {
      item.preset = control.value;
      if (control.value !== 'custom') {
        const [w, h] = control.value.split('x').map(Number);
        item.width = w;
        item.height = h;
      }
      renderPhotoItems();
    } else if (field) {
      let value;
      if (control.type === 'checkbox') value = control.checked;
      else if (control.type === 'color') value = control.value;
      else {
        const numericValue = Number(control.value);
        value = control.dataset.scale ? numericValue / Number(control.dataset.scale) : numericValue;
      }
      item[field] = value;
      if (field === 'frameSame' && value) {
        item.frameRight = item.frameTop;
        item.frameBottom = item.frameTop;
        item.frameLeft = item.frameTop;
      }
      if (item.frameSame && ['frameTop','frameRight','frameBottom','frameLeft'].includes(field)) {
        item.frameTop = item.frameRight = item.frameBottom = item.frameLeft = Number(item[field]) || 0;
      }
      if (['frameEnabled','frameSame','frameTop','frameRight','frameBottom','frameLeft','frameColor'].includes(field)) renderPhotoItems();
    }
    renderPhotoSheet();
  }

  function makePhotoSlot(item, placement, cutStyle) {
    const box = getPhotoLayoutBox(item);
    const slot = document.createElement('div');
    slot.className = 'print-item';
    slot.style.left = `${placement.x}mm`;
    slot.style.top = `${placement.y}mm`;
    slot.style.width = `${placement.w}mm`;
    slot.style.height = `${placement.h}mm`;

    const surface = document.createElement('div');
    surface.className = 'photo-composite-surface';
    surface.style.width = `${box.surfaceOuter.w}mm`;
    surface.style.height = `${box.surfaceOuter.h}mm`;
    surface.style.transform = `translate(-50%, -50%) rotate(${item.orientation === 'landscape' ? 90 : 0}deg)`;

    if (box.frameArea && item.frameEnabled) {
      const frameLayer = document.createElement('div');
      frameLayer.className = 'image-frame';
      frameLayer.style.left = `${box.frameArea.x}mm`;
      frameLayer.style.top = `${box.frameArea.y}mm`;
      frameLayer.style.width = `${box.frameArea.w}mm`;
      frameLayer.style.height = `${box.frameArea.h}mm`;
      frameLayer.style.background = item.frameColor || '#ffffff';
      surface.append(frameLayer);
    }

    const photoWrap = document.createElement('div');
    photoWrap.className = 'image-frame';
    photoWrap.style.left = `${box.photoArea.x}mm`;
    photoWrap.style.top = `${box.photoArea.y}mm`;
    photoWrap.style.width = `${box.photoArea.w}mm`;
    photoWrap.style.height = `${box.photoArea.h}mm`;
    photoWrap.style.background = '#ffffff';

    const img = document.createElement('img');
    img.src = item.src;
    img.alt = '';
    img.style.position = 'absolute';
    img.style.objectFit = 'cover';
    Object.assign(img.style, getPhotoImageStyle(item));
    photoWrap.append(img);
    surface.append(photoWrap);
    slot.append(surface);
    return slot;
  }

  function renderPhotoSheet() {
    const sheet = $('#photoPrintSheet');
    const [paperW, paperH] = getPaper($('#photoPaper').value, $('#photoOrientation').value);
    const margin = clamp(Number($('#photoMargin').value) || 0, 0, 50);
    const gap = clamp(Number($('#photoGap').value) || 0, 0, 30);
    const cutStyle = $('#photoCutGuides').value;
    setSheetSize(sheet, paperW, paperH, state.photoZoom);
    sheet.innerHTML = '';

    if (!state.photoItems.length) {
      sheet.classList.add('empty-sheet');
      sheet.innerHTML = '<div class="empty-message">Tambahkan foto untuk mulai menyusun layout.</div>';
      $('#photoLayoutInfo').textContent = 'Belum ada foto';
      return;
    }

    const rectangles = [];
    state.photoItems.forEach((item, itemOrder) => {
      const layout = getPhotoLayoutBox(item);
      const base = getPhotoDimensions(item);
      for (let index = 0; index < item.qty; index += 1) {
        rectangles.push({
          w: layout.outer.w,
          h: layout.outer.h,
          itemId: item.id,
          itemOrder,
          sizeKey: `${base.w.toFixed(3)}x${base.h.toFixed(3)}`
        });
      }
    });
    rectangles.sort((a, b) => b.h - a.h || b.w - a.w || a.itemOrder - b.itemOrder);
    const result = packPhotoBands(rectangles, paperW, paperH, margin, gap);
    result.placed.forEach(placement => {
      const item = state.photoItems.find(entry => entry.id === placement.itemId);
      sheet.append(makePhotoSlot(item, placement, cutStyle));
    });
    addSheetCutGuides(sheet, result.placed, gap, cutStyle, paperW, paperH, result.geometry);
    sheet.classList.remove('empty-sheet');
    $('#photoLayoutInfo').textContent = `${result.placed.length} foto tersusun${result.overflow ? ` · ${result.overflow} tidak muat` : ''}`;
  }

  function setBackgroundStatus(message, busy = false) {
    const status = $('#bgStatus');
    if (status) status.textContent = message;
    const previewButton = $('#previewBgRemovalBtn');
    const applyButton = $('#applyBgRemovalBtn');
    if (previewButton) previewButton.disabled = busy;
    if (applyButton) applyButton.disabled = busy;
  }

  function cancelBackgroundJob() {
    state.bgJobToken += 1;
    if (state.bgPreviewTimer) clearTimeout(state.bgPreviewTimer);
    state.bgPreviewTimer = null;
  }

  function yieldToBrowser() {
    return new Promise(resolve => setTimeout(resolve, 0));
  }

  async function openBackgroundEditor(itemId) {
    const item = state.photoItems.find(entry => entry.id === itemId);
    if (!item) return;
    cancelBackgroundJob();
    state.bgItemId = itemId;
    state.bgAnalysis = null;
    state.bgMaskCache = null;
    setBackgroundStatus('Menyiapkan foto…', true);

    try {
      const img = await loadImage(item.src);
      const memory = Number(navigator.deviceMemory) || 8;
      const maxWorkingSide = (window.innerWidth <= 900 || memory <= 4) ? 1800 : 2400;
      const scale = Math.min(1, maxWorkingSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = $('#bgCanvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      state.bgOriginalImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      state.bgSourceSize = [canvas.width, canvas.height];
      state.bgWorkingCanvas = document.createElement('canvas');
      state.bgWorkingCanvas.width = canvas.width;
      state.bgWorkingCanvas.height = canvas.height;
      state.bgWorkingCanvas.getContext('2d').putImageData(state.bgOriginalImageData, 0, 0);
      $('#bgModal').classList.remove('hidden');
      setBackgroundStatus(`Foto kerja ${canvas.width}×${canvas.height}px. Menganalisis tepi gambar…`, true);
      await previewBackgroundRemoval({ rebuildMask: true });
    } catch (error) {
      setBackgroundStatus(error.message || 'Gagal membuka foto.', false);
      alert(error.message || 'Gagal membuka foto.');
    }
  }

  function rgbToHsvBytes(r, g, b) {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    let hue = 0;
    if (delta) {
      if (max === r) hue = ((g - b) / delta) % 6;
      else if (max === g) hue = ((b - r) / delta) + 2;
      else hue = ((r - g) / delta) + 4;
      hue *= 42.5;
      if (hue < 0) hue += 255;
    }
    const saturation = max ? (delta / max) * 255 : 0;
    return [Math.round(hue), Math.round(saturation), max];
  }

  function hsvDistance(h1, s1, v1, h2, s2, v2) {
    const rawHue = Math.abs(h1 - h2);
    const circularHue = Math.min(rawHue, 255 - rawHue);
    const hueReliability = Math.min(s1, s2) / 255;
    const dh = circularHue * 0.72 * hueReliability;
    const ds = (s1 - s2) * 0.48;
    const dv = (v1 - v2) * 0.88;
    return Math.sqrt((dh * dh) + (ds * ds) + (dv * dv));
  }

  function buildEdgePalette(analysis) {
    const { width, height, rgba, h, s, v } = analysis;
    const bins = new Map();
    const step = Math.max(1, Math.floor((width + height) / 1800));

    const addSample = (index, weight = 1) => {
      const saturation = s[index];
      const hueBin = saturation < 24 ? 0 : 1 + Math.floor(h[index] / 16);
      const saturationBin = Math.floor(saturation / 32);
      const valueBin = Math.floor(v[index] / 32);
      const key = `${hueBin}:${saturationBin}:${valueBin}`;
      const offset = index * 4;
      const bucket = bins.get(key) || { count: 0, r: 0, g: 0, b: 0 };
      bucket.count += weight;
      bucket.r += rgba[offset] * weight;
      bucket.g += rgba[offset + 1] * weight;
      bucket.b += rgba[offset + 2] * weight;
      bins.set(key, bucket);
    };

    for (let x = 0; x < width; x += step) {
      addSample(x);
      addSample((height - 1) * width + x);
    }
    for (let y = step; y < height - step; y += step) {
      addSample(y * width);
      addSample(y * width + width - 1);
    }

    const cornerRadius = Math.max(2, Math.round(Math.min(width, height) * 0.025));
    const corners = [
      [0, 0],
      [Math.max(0, width - cornerRadius), 0],
      [0, Math.max(0, height - cornerRadius)],
      [Math.max(0, width - cornerRadius), Math.max(0, height - cornerRadius)]
    ];
    corners.forEach(([sx, sy]) => {
      for (let y = sy; y < Math.min(height, sy + cornerRadius); y += step) {
        for (let x = sx; x < Math.min(width, sx + cornerRadius); x += step) addSample(y * width + x, 2.5);
      }
    });

    const sorted = [...bins.values()].sort((a, b) => b.count - a.count);
    const palette = [];
    const maxCount = sorted[0]?.count || 1;
    for (const bucket of sorted) {
      if (palette.length >= 5 || bucket.count < maxCount * 0.055) break;
      const rgb = [bucket.r / bucket.count, bucket.g / bucket.count, bucket.b / bucket.count];
      const hsv = rgbToHsvBytes(rgb[0], rgb[1], rgb[2]);
      const duplicate = palette.some(entry => hsvDistance(hsv[0], hsv[1], hsv[2], entry.h, entry.s, entry.v) < 10);
      if (!duplicate) palette.push({ h: hsv[0], s: hsv[1], v: hsv[2] });
    }
    if (!palette.length) palette.push({ h: h[0], s: s[0], v: v[0] });
    return palette;
  }

  async function prepareBackgroundAnalysis(token) {
    if (state.bgAnalysis) return state.bgAnalysis;
    if (!state.bgWorkingCanvas || !state.bgOriginalImageData) throw new Error('Foto sumber belum tersedia.');

    const memory = Number(navigator.deviceMemory) || 8;
    const maxAnalysisSide = (window.innerWidth <= 900 || memory <= 4) ? 720 : 900;
    const source = state.bgWorkingCanvas;
    const scale = Math.min(1, maxAnalysisSide / Math.max(source.width, source.height));
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    const rgba = imageData.data;
    const count = width * height;
    const h = new Uint8Array(count);
    const s = new Uint8Array(count);
    const v = new Uint8Array(count);

    for (let index = 0; index < count; index += 1) {
      if (token !== state.bgJobToken) throw new Error('Proses dibatalkan.');
      const offset = index * 4;
      const hsv = rgbToHsvBytes(rgba[offset], rgba[offset + 1], rgba[offset + 2]);
      h[index] = hsv[0];
      s[index] = hsv[1];
      v[index] = hsv[2];
      if (index && index % 180000 === 0) {
        setBackgroundStatus(`Menganalisis warna ${Math.round((index / count) * 100)}%…`, true);
        await yieldToBrowser();
      }
    }

    const analysis = { width, height, rgba, h, s, v, palette: null };
    analysis.palette = buildEdgePalette(analysis);
    state.bgAnalysis = analysis;
    return analysis;
  }

  function distanceToPalette(index, analysis) {
    let best = Infinity;
    const h = analysis.h[index];
    const s = analysis.s[index];
    const v = analysis.v[index];
    for (const color of analysis.palette) {
      const distance = hsvDistance(h, s, v, color.h, color.s, color.v);
      if (distance < best) best = distance;
    }
    return best;
  }

  function morph3x3(mask, width, height, mode) {
    const output = new Uint8Array(mask.length);
    const dilate = mode === 'dilate';
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let value = dilate ? 0 : 1;
        outer: for (let dy = -1; dy <= 1; dy += 1) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const neighbor = mask[ny * width + nx];
            if (dilate && neighbor) { value = 1; break outer; }
            if (!dilate && !neighbor) { value = 0; break outer; }
          }
        }
        output[y * width + x] = value;
      }
    }
    return output;
  }

  function boxBlurMask(mask, width, height, radius) {
    const horizontal = new Float32Array(mask.length);
    const output = new Uint8Array(mask.length);
    for (let y = 0; y < height; y += 1) {
      let sum = 0;
      let count = 0;
      for (let x = 0; x <= Math.min(width - 1, radius); x += 1) { sum += mask[y * width + x] * 255; count += 1; }
      for (let x = 0; x < width; x += 1) {
        horizontal[y * width + x] = sum / count;
        const removeX = x - radius;
        const addX = x + radius + 1;
        if (removeX >= 0) { sum -= mask[y * width + removeX] * 255; count -= 1; }
        if (addX < width) { sum += mask[y * width + addX] * 255; count += 1; }
      }
    }
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let y = 0; y <= Math.min(height - 1, radius); y += 1) { sum += horizontal[y * width + x]; count += 1; }
      for (let y = 0; y < height; y += 1) {
        const value = clamp(sum / count / 255, 0, 1);
        const smooth = value * value * (3 - (2 * value));
        output[y * width + x] = Math.round(smooth * 255);
        const removeY = y - radius;
        const addY = y + radius + 1;
        if (removeY >= 0) { sum -= horizontal[removeY * width + x]; count -= 1; }
        if (addY < height) { sum += horizontal[addY * width + x]; count += 1; }
      }
    }
    return output;
  }

  async function buildBackgroundMask(sensitivity, token) {
    const analysis = await prepareBackgroundAnalysis(token);
    const { width, height } = analysis;
    const total = width * height;
    const threshold = clamp(Number(sensitivity) || 68, 5, 180);
    const mask = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const enqueue = (index, fromIndex = -1, seed = false) => {
      if (mask[index]) return;
      const globalDistance = distanceToPalette(index, analysis);
      let accepted = globalDistance <= threshold;
      if (!accepted && !seed && fromIndex >= 0 && globalDistance <= threshold * 1.45) {
        const localDistance = hsvDistance(
          analysis.h[index], analysis.s[index], analysis.v[index],
          analysis.h[fromIndex], analysis.s[fromIndex], analysis.v[fromIndex]
        );
        accepted = localDistance <= Math.max(7, threshold * 0.28);
      }
      if (!accepted) return;
      mask[index] = 1;
      queue[tail++] = index;
    };

    for (let x = 0; x < width; x += 1) {
      enqueue(x, -1, true);
      enqueue((height - 1) * width + x, -1, true);
    }
    for (let y = 1; y < height - 1; y += 1) {
      enqueue(y * width, -1, true);
      enqueue(y * width + width - 1, -1, true);
    }

    while (head < tail) {
      if (token !== state.bgJobToken) throw new Error('Proses dibatalkan.');
      const index = queue[head++];
      const x = index % width;
      const y = Math.floor(index / width);
      if (x > 0) enqueue(index - 1, index);
      if (x < width - 1) enqueue(index + 1, index);
      if (y > 0) enqueue(index - width, index);
      if (y < height - 1) enqueue(index + width, index);
      if (head % 70000 === 0) {
        setBackgroundStatus(`Region-growing ${Math.min(99, Math.round((head / Math.max(tail, 1)) * 100))}%…`, true);
        await yieldToBrowser();
      }
    }

    setBackgroundStatus('Membersihkan bintik dan lubang kecil…', true);
    await yieldToBrowser();
    const opened = morph3x3(morph3x3(mask, width, height, 'erode'), width, height, 'dilate');
    await yieldToBrowser();
    const cleaned = morph3x3(morph3x3(opened, width, height, 'dilate'), width, height, 'erode');
    await yieldToBrowser();
    const workingRatio = Math.max(
      state.bgOriginalImageData.width / width,
      state.bgOriginalImageData.height / height
    );
    const featherRadius = clamp(Math.round(3 / Math.max(1, workingRatio)), 1, 3);
    const feathered = boxBlurMask(cleaned, width, height, featherRadius);
    const cache = { width, height, data: feathered, sensitivity: threshold, upscaled: null };
    state.bgMaskCache = cache;
    return cache;
  }

  async function upscaleBackgroundMask(cache, token) {
    if (cache.upscaled) return cache.upscaled;
    const sourceMaskCanvas = document.createElement('canvas');
    sourceMaskCanvas.width = cache.width;
    sourceMaskCanvas.height = cache.height;
    const sourceCtx = sourceMaskCanvas.getContext('2d');
    const maskImage = sourceCtx.createImageData(cache.width, cache.height);
    for (let index = 0; index < cache.data.length; index += 1) {
      const value = cache.data[index];
      const offset = index * 4;
      maskImage.data[offset] = value;
      maskImage.data[offset + 1] = value;
      maskImage.data[offset + 2] = value;
      maskImage.data[offset + 3] = 255;
    }
    sourceCtx.putImageData(maskImage, 0, 0);

    const width = state.bgOriginalImageData.width;
    const height = state.bgOriginalImageData.height;
    const targetCanvas = document.createElement('canvas');
    targetCanvas.width = width;
    targetCanvas.height = height;
    const targetCtx = targetCanvas.getContext('2d', { willReadFrequently: true });
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.imageSmoothingQuality = 'high';
    targetCtx.drawImage(sourceMaskCanvas, 0, 0, width, height);
    const pixels = targetCtx.getImageData(0, 0, width, height).data;
    const weights = new Uint8Array(width * height);
    for (let index = 0; index < weights.length; index += 1) {
      if (token !== state.bgJobToken) throw new Error('Proses dibatalkan.');
      weights[index] = pixels[index * 4];
      if (index && index % 500000 === 0) await yieldToBrowser();
    }
    cache.upscaled = weights;
    return weights;
  }

  function hexToRgb(hex) {
    const value = String(hex || '#ffffff').replace('#', '');
    return [
      parseInt(value.slice(0, 2), 16) || 0,
      parseInt(value.slice(2, 4), 16) || 0,
      parseInt(value.slice(4, 6), 16) || 0
    ];
  }

  async function composeBackgroundResult(cache, token) {
    const source = state.bgOriginalImageData;
    const output = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
    const weights = await upscaleBackgroundMask(cache, token);
    const replacement = hexToRgb($('#bgReplacement').value);
    const transparent = $('#bgTransparent').checked;
    const data = output.data;

    for (let index = 0; index < weights.length; index += 1) {
      if (token !== state.bgJobToken) throw new Error('Proses dibatalkan.');
      const weight = weights[index] / 255;
      const offset = index * 4;
      if (transparent) {
        data[offset + 3] = Math.round(source.data[offset + 3] * (1 - weight));
      } else {
        data[offset] = Math.round((source.data[offset] * (1 - weight)) + (replacement[0] * weight));
        data[offset + 1] = Math.round((source.data[offset + 1] * (1 - weight)) + (replacement[1] * weight));
        data[offset + 2] = Math.round((source.data[offset + 2] * (1 - weight)) + (replacement[2] * weight));
        data[offset + 3] = 255;
      }
      if (index && index % 550000 === 0) {
        setBackgroundStatus(`Menyusun hasil ${Math.round((index / weights.length) * 100)}%…`, true);
        await yieldToBrowser();
      }
    }
    return output;
  }

  async function previewBackgroundRemoval(options = {}) {
    if (!state.bgOriginalImageData) return null;
    const rebuildMask = options.rebuildMask === true;
    const sensitivity = clamp(Number($('#bgSensitivity').value) || 68, 5, 180);
    const token = ++state.bgJobToken;
    setBackgroundStatus('Mendeteksi background dari tepi gambar…', true);

    try {
      let cache = state.bgMaskCache;
      if (rebuildMask || !cache || cache.sensitivity !== sensitivity) cache = await buildBackgroundMask(sensitivity, token);
      if (token !== state.bgJobToken) return null;
      setBackgroundStatus('Membuat transisi tepi halus…', true);
      const output = await composeBackgroundResult(cache, token);
      if (token !== state.bgJobToken) return null;
      $('#bgCanvas').getContext('2d').putImageData(output, 0, 0);
      setBackgroundStatus(`Pratinjau siap · mask ${cache.width}×${cache.height}px · feather aktif.`, false);
      return output;
    } catch (error) {
      if (error.message !== 'Proses dibatalkan.') setBackgroundStatus(error.message || 'Gagal memproses background.', false);
      return null;
    }
  }

  function scheduleBackgroundPreview(rebuildMask) {
    if (state.bgPreviewTimer) clearTimeout(state.bgPreviewTimer);
    setBackgroundStatus(rebuildMask ? 'Menunggu perubahan sensitivitas…' : 'Memperbarui warna hasil…', false);
    state.bgPreviewTimer = setTimeout(() => {
      state.bgPreviewTimer = null;
      previewBackgroundRemoval({ rebuildMask }).catch(() => {});
    }, rebuildMask ? 260 : 80);
  }

  async function applyBackgroundRemoval() {
    const output = await previewBackgroundRemoval({ rebuildMask: false });
    if (!output) return;
    const item = state.photoItems.find(entry => entry.id === state.bgItemId);
    if (!item) return;
    item.src = $('#bgCanvas').toDataURL('image/png');
    $('#bgModal').classList.add('hidden');
    cancelBackgroundJob();
    renderPhotoItems();
    renderPhotoSheet();
  }

  function activePhotoEditorItem() {
    return state.photoItems.find(item => item.id === state.photoEditorItemId) || null;
  }

  function updatePhotoCardPreview(item) {
    const article = $(`.photo-item[data-id="${item.id}"]`);
    if (!article) return;
    const wrap = $('.photo-thumb-wrap', article);
    const surface = $('.photo-lock-surface', article);
    const img = $('.photo-lock-surface img', article);
    if (!wrap || !surface || !img) return;
    wrap.classList.toggle('landscape', item.orientation === 'landscape');
    wrap.classList.toggle('portrait', item.orientation !== 'landscape');
    Object.assign(surface.style, getLockedSurfaceStyle(item));
    Object.assign(img.style, getPhotoImageStyle(item));
  }

  function updatePhotoAdjustPreview() {
    const item = activePhotoEditorItem();
    if (!item) return;
    const preview = $('#photoAdjustPreview');
    const surface = $('#photoAdjustSurface');
    const img = $('#photoAdjustPreviewImage');
    const dimensions = getPhotoDimensions(item);
    preview.classList.toggle('landscape', item.orientation === 'landscape');
    preview.classList.toggle('portrait', item.orientation !== 'landscape');
    preview.style.aspectRatio = `${dimensions.w} / ${dimensions.h}`;
    img.src = item.src;
    Object.assign(surface.style, getLockedSurfaceStyle(item));
    Object.assign(img.style, getPhotoImageStyle(item));
    updatePhotoCardPreview(item);
  }

  function setPhotoAdjustValue(field, displayValue) {
    const item = activePhotoEditorItem();
    if (!item) return;
    let value = Number(displayValue);
    if (!Number.isFinite(value)) return;
    if (field === 'zoom') item.zoom = clamp(value, 50, 300) / 100;
    if (field === 'rotate') item.rotate = normalizeAngle(clamp(value, -180, 180));
    if (field === 'offsetX') item.offsetX = clamp(value, -100, 100);
    if (field === 'offsetY') item.offsetY = clamp(value, -100, 100);
    if (field === 'brightness') item.brightness = clamp(value, 0, 200);
    if (field === 'contrast') item.contrast = clamp(value, 0, 200);
    updatePhotoAdjustPreview();
    renderPhotoSheet();
  }

  function syncPhotoAdjustControls(item) {
    const values = {
      zoom: Math.round((Number(item.zoom) || 1) * 100),
      rotate: normalizeAngle(item.rotate),
      offsetX: Number(item.offsetX) || 0,
      offsetY: Number(item.offsetY) || 0,
      brightness: clamp(numberOr(item.brightness, 100), 0, 200),
      contrast: clamp(numberOr(item.contrast, 100), 0, 200)
    };
    $('#photoZoomRange').value = $('#photoZoomNumber').value = values.zoom;
    $('#photoRotateNumber').value = values.rotate;
    $('#photoOffsetXRange').value = $('#photoOffsetXNumber').value = values.offsetX;
    $('#photoOffsetYRange').value = $('#photoOffsetYNumber').value = values.offsetY;
    $('#photoBrightnessRange').value = $('#photoBrightnessNumber').value = values.brightness;
    $('#photoContrastRange').value = $('#photoContrastNumber').value = values.contrast;
  }

  function openPhotoAdjustEditor(itemId) {
    const item = state.photoItems.find(entry => entry.id === itemId);
    if (!item) return;
    state.photoEditorItemId = itemId;
    state.photoEditorSnapshot = {
      zoom: item.zoom,
      rotate: item.rotate,
      offsetX: item.offsetX,
      offsetY: item.offsetY,
      brightness: item.brightness,
      contrast: item.contrast
    };
    $('#photoAdjustTitle').textContent = `Atur Foto — ${item.name}`;
    syncPhotoAdjustControls(item);
    $('#photoAdjustModal').classList.remove('hidden');
    requestAnimationFrame(updatePhotoAdjustPreview);
  }

  function closePhotoAdjustEditor(applyChanges = true) {
    const item = activePhotoEditorItem();
    if (!applyChanges && item && state.photoEditorSnapshot) Object.assign(item, state.photoEditorSnapshot);
    $('#photoAdjustModal').classList.add('hidden');
    state.photoEditorItemId = null;
    state.photoEditorSnapshot = null;
    renderPhotoItems();
    renderPhotoSheet();
  }

  function resetPhotoAdjustEditor() {
    const item = activePhotoEditorItem();
    if (!item) return;
    Object.assign(item, { zoom: 1, rotate: 0, offsetX: 0, offsetY: 0, brightness: 100, contrast: 100 });
    syncPhotoAdjustControls(item);
    updatePhotoAdjustPreview();
    renderPhotoSheet();
  }

  function bindPhotoAdjustPair(rangeId, numberId, field) {
    const range = $(rangeId);
    const number = $(numberId);
    range.addEventListener('input', () => {
      number.value = range.value;
      setPhotoAdjustValue(field, range.value);
    });
    number.addEventListener('input', () => {
      range.value = number.value;
      setPhotoAdjustValue(field, number.value);
    });
  }

  function initPhotoModule() {
    $('#photoUpload').addEventListener('change', event => {
      addPhotoFiles([...event.target.files]).catch(error => alert(error.message));
      event.target.value = '';
    });
    $('#photoItems').addEventListener('input', event => {
      if (event.target.matches('[data-field]')) updatePhotoItemFromControl(event.target);
    });
    $('#photoItems').addEventListener('change', event => {
      if (event.target.matches('[data-field]')) updatePhotoItemFromControl(event.target);
    });
    $('#photoItems').addEventListener('click', event => {
      const actionButton = event.target.closest('[data-action]');
      if (!actionButton) return;
      const article = actionButton.closest('.photo-item');
      const item = state.photoItems.find(entry => entry.id === article?.dataset.id);
      if (!item) return;
      if (actionButton.dataset.action === 'open-photo-adjust') return openPhotoAdjustEditor(item.id);
      if (actionButton.dataset.action === 'delete-photo') state.photoItems = state.photoItems.filter(entry => entry.id !== item.id);
      if (actionButton.dataset.action === 'reset-photo') Object.assign(item, { src: item.originalSrc, zoom: 1, offsetX: 0, offsetY: 0, rotate: 0, brightness: 100, contrast: 100 });
      if (actionButton.dataset.action === 'toggle-frame') item.frameOpen = !item.frameOpen;
      if (actionButton.dataset.action === 'frame-mode') item.frameMode = actionButton.dataset.value;
      if (actionButton.dataset.action === 'toggle-orientation') item.orientation = item.orientation === 'landscape' ? 'portrait' : 'landscape';
      if (actionButton.dataset.action === 'duplicate-photo') {
        const index = state.photoItems.findIndex(entry => entry.id === item.id);
        const copy = { ...item, id: uid(), name: `${item.name} — salinan`, editorOpen: false, frameOpen: false };
        state.photoItems.splice(index + 1, 0, copy);
      }
      if (actionButton.dataset.action === 'remove-bg') return openBackgroundEditor(item.id);
      renderPhotoItems();
      renderPhotoSheet();
    });
    ['photoPaper', 'photoOrientation', 'photoMargin', 'photoGap', 'photoCutGuides', 'photoColorMode'].forEach(id => {
      $(`#${id}`).addEventListener('input', renderPhotoSheet);
      $(`#${id}`).addEventListener('change', renderPhotoSheet);
    });
    $('#photoFitBtn').addEventListener('click', renderPhotoSheet);
    $('#photoPrintBtn').addEventListener('click', () => printTarget('print-photo', $('#photoPrintSheet')));
    $$('.zoom-controls button').forEach(button => button.addEventListener('click', () => {
      state.photoZoom = clamp(state.photoZoom + (button.dataset.zoom === 'in' ? 0.08 : -0.08), 0.3, 1.25);
      $('#photoPreviewZoomLabel').textContent = `${Math.round(state.photoZoom * 100)}%`;
      renderPhotoSheet();
    }));
    bindPhotoAdjustPair('#photoZoomRange', '#photoZoomNumber', 'zoom');
    bindPhotoAdjustPair('#photoOffsetXRange', '#photoOffsetXNumber', 'offsetX');
    bindPhotoAdjustPair('#photoOffsetYRange', '#photoOffsetYNumber', 'offsetY');
    bindPhotoAdjustPair('#photoBrightnessRange', '#photoBrightnessNumber', 'brightness');
    bindPhotoAdjustPair('#photoContrastRange', '#photoContrastNumber', 'contrast');
    $('#photoRotateNumber').addEventListener('input', event => setPhotoAdjustValue('rotate', event.target.value));
    $('#photoRotateLeft').addEventListener('click', () => {
      const item = activePhotoEditorItem();
      if (!item) return;
      const value = normalizeAngle((Number(item.rotate) || 0) - 90);
      $('#photoRotateNumber').value = value;
      setPhotoAdjustValue('rotate', value);
    });
    $('#photoRotateRight').addEventListener('click', () => {
      const item = activePhotoEditorItem();
      if (!item) return;
      const value = normalizeAngle((Number(item.rotate) || 0) + 90);
      $('#photoRotateNumber').value = value;
      setPhotoAdjustValue('rotate', value);
    });
    $('#resetPhotoAdjust').addEventListener('click', resetPhotoAdjustEditor);
    $('#applyPhotoAdjust').addEventListener('click', () => closePhotoAdjustEditor(true));
    $('#cancelPhotoAdjust').addEventListener('click', () => closePhotoAdjustEditor(false));
    $('#closePhotoAdjustModal').addEventListener('click', () => closePhotoAdjustEditor(false));
    $('#closeBgModal').addEventListener('click', () => {
      cancelBackgroundJob();
      $('#bgModal').classList.add('hidden');
    });
    $('#previewBgRemovalBtn').addEventListener('click', () => previewBackgroundRemoval({ rebuildMask: true }));
    $('#applyBgRemovalBtn').addEventListener('click', applyBackgroundRemoval);
    $('#bgSensitivity').addEventListener('input', () => scheduleBackgroundPreview(true));
    $('#bgReplacement').addEventListener('input', () => scheduleBackgroundPreview(false));
    $('#bgTransparent').addEventListener('change', () => scheduleBackgroundPreview(false));
  }

  // ----------------------------- KTP ------------------------------

  async function setKtpImage(side, file) {
    if (!file || !file.type.startsWith('image/')) return;
    const src = await readFileAsDataURL(file);
    state.ktp[side] = src;
    updateKtpThumb(side);
    openKtpCrop(side);
  }

  function updateKtpThumb(side) {
    const src = state.ktp[side];
    const thumb = $(`#ktp${capitalize(side)}Thumb`);
    const card = thumb.closest('.ktp-upload-card');
    thumb.src = src || '';
    card.classList.toggle('has-image', Boolean(src));
    $(`#editKtp${capitalize(side)}Btn`).disabled = !src;
    renderKtpSheets();
  }

  function capitalize(value) { return value.charAt(0).toUpperCase() + value.slice(1); }

  async function openKtpCrop(side) {
    const src = state.ktp[side];
    if (!src) return;
    const img = await loadImage(src);
    const canvas = $('#cropCanvas');
    const maxW = 900, maxH = 600;
    const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1);
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const insetX = canvas.width * 0.06;
    const insetY = canvas.height * 0.08;
    state.ktp.crop = {
      side,
      img,
      points: [
        { x: insetX, y: insetY },
        { x: canvas.width - insetX, y: insetY },
        { x: canvas.width - insetX, y: canvas.height - insetY },
        { x: insetX, y: canvas.height - insetY }
      ],
      dragging: -1
    };
    drawCropCanvas();
    $('#cropModalTitle').textContent = `Rapikan KTP — Sisi ${side === 'front' ? 'Depan' : 'Belakang'}`;
    $('#perspectiveStatus').textContent = 'Koreksi cepat diproses langsung di perangkat tanpa memuat OpenCV.';
    $('#cropModal').classList.remove('hidden');
  }

  function drawCropCanvas() {
    const crop = state.ktp.crop;
    if (!crop) return;
    const canvas = $('#cropCanvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(crop.img, 0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.fillStyle = 'rgba(15,23,42,.48)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    crop.points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = Math.max(2, canvas.width / 350);
    ctx.beginPath();
    crop.points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.closePath();
    ctx.stroke();
    crop.points.forEach((point, index) => {
      ctx.beginPath();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 3;
      ctx.arc(point.x, point.y, Math.max(7, canvas.width / 90), 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#0f766e';
      ctx.font = `bold ${Math.max(11, canvas.width / 65)}px sans-serif`;
      ctx.fillText(String(index + 1), point.x + 11, point.y - 10);
    });
  }

  function cropPointerPosition(event) {
    const canvas = $('#cropCanvas');
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height
    };
  }

  function resetCropPoints() {
    const crop = state.ktp.crop;
    if (!crop) return;
    const canvas = $('#cropCanvas');
    const insetX = canvas.width * 0.06;
    const insetY = canvas.height * 0.08;
    crop.points = [
      { x: insetX, y: insetY },
      { x: canvas.width - insetX, y: insetY },
      { x: canvas.width - insetX, y: canvas.height - insetY },
      { x: insetX, y: canvas.height - insetY }
    ];
    drawCropCanvas();
  }

  function lerpPoint(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function drawImageTriangle(ctx, image, source, destination) {
    const [s0, s1, s2] = source;
    const [d0, d1, d2] = destination;
    const determinant = s0.x * (s1.y - s2.y) + s1.x * (s2.y - s0.y) + s2.x * (s0.y - s1.y);
    if (Math.abs(determinant) < 0.00001) return;

    const a = (d0.x * (s1.y - s2.y) + d1.x * (s2.y - s0.y) + d2.x * (s0.y - s1.y)) / determinant;
    const c = (d0.x * (s2.x - s1.x) + d1.x * (s0.x - s2.x) + d2.x * (s1.x - s0.x)) / determinant;
    const e = (d0.x * (s1.x * s2.y - s2.x * s1.y) + d1.x * (s2.x * s0.y - s0.x * s2.y) + d2.x * (s0.x * s1.y - s1.x * s0.y)) / determinant;
    const b = (d0.y * (s1.y - s2.y) + d1.y * (s2.y - s0.y) + d2.y * (s0.y - s1.y)) / determinant;
    const d = (d0.y * (s2.x - s1.x) + d1.y * (s0.x - s2.x) + d2.y * (s1.x - s0.x)) / determinant;
    const f = (d0.y * (s1.x * s2.y - s2.x * s1.y) + d1.y * (s2.x * s0.y - s0.x * s2.y) + d2.y * (s0.x * s1.y - s1.x * s0.y)) / determinant;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(d0.x, d0.y);
    ctx.lineTo(d1.x, d1.y);
    ctx.lineTo(d2.x, d2.y);
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(a, b, c, d, e, f);
    ctx.drawImage(image, 0, 0);
    ctx.restore();
  }

  function canvasToDataURL(canvas, type = 'image/jpeg', quality = 0.94) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (!blob) return reject(new Error('Gagal membuat hasil gambar.'));
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Gagal membaca hasil gambar.'));
        reader.readAsDataURL(blob);
      }, type, quality);
    });
  }

  async function applyPerspectiveCorrection() {
    const crop = state.ktp.crop;
    if (!crop) return;
    const button = $('#applyPerspectiveBtn');
    const status = $('#perspectiveStatus');
    button.disabled = true;
    button.textContent = 'Memproses…';
    status.textContent = 'Menyiapkan koreksi cepat…';

    try {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const previewCanvas = $('#cropCanvas');
      const scaleX = crop.img.naturalWidth / previewCanvas.width;
      const scaleY = crop.img.naturalHeight / previewCanvas.height;
      const points = crop.points.map(point => ({ x: point.x * scaleX, y: point.y * scaleY }));
      const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const estimatedW = Math.max(distance(points[0], points[1]), distance(points[3], points[2]));
      const estimatedH = Math.max(distance(points[0], points[3]), distance(points[1], points[2]));
      if (estimatedW < 40 || estimatedH < 25) throw new Error('Area KTP terlalu kecil. Atur kembali empat titik sudut.');

      const outW = Math.round(clamp(estimatedW, 900, 1200));
      const outH = Math.round(outW * 53.98 / 85.6);
      const outputCanvas = document.createElement('canvas');
      outputCanvas.width = outW;
      outputCanvas.height = outH;
      const ctx = outputCanvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const slices = window.innerWidth <= 900 ? 32 : 48;
      for (let index = 0; index < slices; index += 1) {
        const t0 = index / slices;
        const t1 = (index + 1) / slices;
        const sourceTopLeft = lerpPoint(points[0], points[1], t0);
        const sourceTopRight = lerpPoint(points[0], points[1], t1);
        const sourceBottomLeft = lerpPoint(points[3], points[2], t0);
        const sourceBottomRight = lerpPoint(points[3], points[2], t1);
        const x0 = t0 * outW;
        const x1 = t1 * outW;
        const destinationTopLeft = { x: x0, y: 0 };
        const destinationTopRight = { x: x1, y: 0 };
        const destinationBottomLeft = { x: x0, y: outH };
        const destinationBottomRight = { x: x1, y: outH };

        drawImageTriangle(ctx, crop.img,
          [sourceTopLeft, sourceTopRight, sourceBottomRight],
          [destinationTopLeft, destinationTopRight, destinationBottomRight]);
        drawImageTriangle(ctx, crop.img,
          [sourceTopLeft, sourceBottomRight, sourceBottomLeft],
          [destinationTopLeft, destinationBottomRight, destinationBottomLeft]);

        if (index > 0 && index % 12 === 0) {
          status.textContent = `Memproses ${Math.round((index / slices) * 100)}%…`;
          await new Promise(resolve => requestAnimationFrame(resolve));
        }
      }

      status.textContent = 'Menyimpan hasil…';
      state.ktp[crop.side] = await canvasToDataURL(outputCanvas);
      updateKtpThumb(crop.side);
      $('#cropModal').classList.add('hidden');
      status.textContent = 'Koreksi selesai.';
    } catch (error) {
      status.textContent = `${error.message} Menggunakan potongan persegi sebagai cadangan.`;
      applyBoundingBoxCrop();
    } finally {
      button.disabled = false;
      button.textContent = 'Terapkan Koreksi Perspektif';
    }
  }

  function applyBoundingBoxCrop() {
    const crop = state.ktp.crop;
    if (!crop) return;
    const previewCanvas = $('#cropCanvas');
    const scaleX = crop.img.naturalWidth / previewCanvas.width;
    const scaleY = crop.img.naturalHeight / previewCanvas.height;
    const xs = crop.points.map(point => point.x * scaleX);
    const ys = crop.points.map(point => point.y * scaleY);
    const sx = Math.max(0, Math.min(...xs));
    const sy = Math.max(0, Math.min(...ys));
    const sw = Math.min(crop.img.naturalWidth - sx, Math.max(...xs) - sx);
    const sh = Math.min(crop.img.naturalHeight - sy, Math.max(...ys) - sy);
    const output = document.createElement('canvas');
    output.width = 1200;
    output.height = Math.round(1200 * 53.98 / 85.6);
    output.getContext('2d').drawImage(crop.img, sx, sy, sw, sh, 0, 0, output.width, output.height);
    state.ktp[crop.side] = output.toDataURL('image/jpeg', 0.94);
    updateKtpThumb(crop.side);
    $('#cropModal').classList.add('hidden');
  }

  function makeKtpSlot(src, placement, cutStyle, rotate = 0, opacity = 1) {
    const slot = document.createElement('div');
    slot.className = 'print-item';
    slot.style.left = `${placement.x}mm`;
    slot.style.top = `${placement.y}mm`;
    slot.style.width = `${placement.w}mm`;
    slot.style.height = `${placement.h}mm`;
    slot.style.opacity = String(opacity);
    const frame = document.createElement('div');
    frame.className = 'image-frame';
    if (src) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = '';
      img.style.transform = `rotate(${rotate}deg)`;
      if ($('#ktpColorMode').value === 'bw') img.style.filter = 'grayscale(100%)';
      frame.append(img);
    } else {
      frame.innerHTML = '<div class="empty-message">Gambar belum tersedia</div>';
    }
    slot.append(frame);
    return slot;
  }

  function clearAndSizeKtpSheets(paperW, paperH) {
    ['ktpFrontSheet', 'ktpBackSheet', 'ktpOverlaySheet'].forEach(id => {
      const sheet = $(`#${id}`);
      setSheetSize(sheet, paperW, paperH, 0.72);
      sheet.innerHTML = '';
      sheet.classList.remove('empty-sheet');
    });
  }

  function renderKtpSheets() {
    const mode = state.ktp.mode;
    const [paperW, paperH] = getPaper($('#ktpPaper').value, $('#ktpOrientation').value);
    const copies = clamp(Math.round(Number($('#ktpCopies').value) || 1), 1, 20);
    const scale = Number($('#ktpScale').value) || 1;
    const cardW = 85.6 * scale;
    const cardH = 53.98 * scale;
    const margin = clamp(Number($('#ktpMargin').value) || 0, 0, 50);
    const gap = clamp(Number($('#ktpGap').value) || 0, 0, 40);
    const cutStyle = $('#ktpCutGuides').value;
    clearAndSizeKtpSheets(paperW, paperH);

    const frontSheet = $('#ktpFrontSheet');
    const backSheet = $('#ktpBackSheet');
    const overlaySheet = $('#ktpOverlaySheet');

    if (!state.ktp.front && !state.ktp.back) {
      frontSheet.classList.add('empty-sheet');
      frontSheet.innerHTML = '<div class="empty-message">Masukkan foto atau hasil scan KTP.</div>';
      backSheet.classList.add('empty-sheet');
      overlaySheet.classList.add('empty-sheet');
      $('#ktpLayoutInfo').textContent = 'Masukkan gambar KTP';
      return;
    }

    if (mode === 'single') {
      const content = $('#ktpSingleContent').value;
      const rectangles = [];
      for (let i = 0; i < copies; i += 1) {
        if (content === 'pair') {
          rectangles.push({ w: cardW, h: cardH, side: 'front' }, { w: cardW, h: cardH, side: 'back' });
        } else rectangles.push({ w: cardW, h: cardH, side: content });
      }
      const result = packRects(rectangles, paperW, paperH, margin, gap);
      result.placed.forEach(placement => frontSheet.append(makeKtpSlot(state.ktp[placement.side], placement, cutStyle)));
      addSheetCutGuides(frontSheet, result.placed, gap, cutStyle, paperW, paperH);
      $('#ktpLayoutInfo').textContent = `${result.placed.length} gambar tersusun${result.overflow ? ` · ${result.overflow} tidak muat` : ''}`;
      return;
    }

    const rectangles = Array.from({ length: copies }, () => ({ w: cardW, h: cardH }));
    const result = packRects(rectangles, paperW, paperH, margin, gap);
    const flipMode = $('#ktpFlipMode').value;
    const offsetX = Number($('#ktpOffsetX').value) || 0;
    const offsetY = Number($('#ktpOffsetY').value) || 0;
    const rotateBack = $('#ktpRotateBack').checked ? 180 : 0;

    const backPlacements = [];
    result.placed.forEach(placement => {
      const backPlacement = {
        ...placement,
        x: flipMode === 'horizontal' ? paperW - placement.x - placement.w + offsetX : placement.x + offsetX,
        y: flipMode === 'vertical' ? paperH - placement.y - placement.h + offsetY : placement.y + offsetY
      };
      backPlacements.push(backPlacement);
      frontSheet.append(makeKtpSlot(state.ktp.front, placement, cutStyle));
      backSheet.append(makeKtpSlot(state.ktp.back, backPlacement, cutStyle, rotateBack));
      overlaySheet.append(makeKtpSlot(state.ktp.front, placement, 'none', 0, 0.42));
      overlaySheet.append(makeKtpSlot(state.ktp.back, backPlacement, 'none', rotateBack, 0.42));
    });
    addSheetCutGuides(frontSheet, result.placed, gap, cutStyle, paperW, paperH);
    addSheetCutGuides(backSheet, backPlacements, gap, cutStyle, paperW, paperH);
    $('#ktpLayoutInfo').textContent = `${result.placed.length} KTP dua sisi${result.overflow ? ` · ${result.overflow} tidak muat` : ''}`;
  }

  function setKtpMode(mode) {
    state.ktp.mode = mode;
    $$('#ktpModeSegment button').forEach(button => button.classList.toggle('active', button.dataset.value === mode));
    $('#singleSideOptions').classList.toggle('hidden', mode !== 'single');
    $('#duplexOptions').classList.toggle('hidden', mode !== 'duplex');
    $('#calibrationPanel').classList.toggle('hidden', mode !== 'duplex');
    $('#ktpPrintSingleBtn').classList.toggle('hidden', mode !== 'single');
    $('#ktpPrintFrontBtn').classList.toggle('hidden', mode !== 'duplex');
    $('#ktpPrintBackBtn').classList.toggle('hidden', mode !== 'duplex');
    $('#ktpPreviewTabs').classList.toggle('hidden', mode !== 'duplex');
    showKtpPreviewTab(mode === 'single' ? 'front' : state.ktp.previewTab);
    renderKtpSheets();
  }

  function showKtpPreviewTab(tab) {
    state.ktp.previewTab = tab;
    const mapping = { front: 'ktpFrontSheet', back: 'ktpBackSheet', overlay: 'ktpOverlaySheet' };
    Object.values(mapping).forEach(id => $(`#${id}`).classList.add('hidden'));
    $(`#${mapping[tab]}`).classList.remove('hidden');
    $$('#ktpPreviewTabs button').forEach(button => button.classList.toggle('active', button.dataset.tab === tab));
  }

  function showPrintHelp() {
    const mode = $('#ktpFlipMode').value;
    const rotate = $('#ktpRotateBack').checked;
    $('#printHelpText').innerHTML = mode === 'horizontal'
      ? `<strong>Balik sisi panjang:</strong><br>1. Ambil kertas hasil cetak sisi depan.<br>2. Pertahankan arah atas-bawah.<br>3. Balik kertas dari kiri ke kanan seperti membuka buku.<br>4. Masukkan kembali ke baki Epson L3250.${rotate ? '<br>5. Program sudah memutar gambar belakang 180°.' : ''}`
      : `<strong>Balik sisi pendek:</strong><br>1. Ambil kertas hasil cetak sisi depan.<br>2. Pertahankan arah kiri-kanan.<br>3. Balik kertas dari atas ke bawah seperti kalender.<br>4. Masukkan kembali ke baki Epson L3250.${rotate ? '<br>5. Program sudah memutar gambar belakang 180°.' : ''}`;
    $('#printHelpModal').classList.remove('hidden');
  }

  function initKtpModule() {
    $('#ktpOffsetX').value = state.ktp.offsetX;
    $('#ktpOffsetY').value = state.ktp.offsetY;
    $('#ktpFrontUpload').addEventListener('change', event => {
      setKtpImage('front', event.target.files[0]).catch(error => alert(error.message));
      event.target.value = '';
    });
    $('#ktpBackUpload').addEventListener('change', event => {
      setKtpImage('back', event.target.files[0]).catch(error => alert(error.message));
      event.target.value = '';
    });
    $('#editKtpFrontBtn').addEventListener('click', () => openKtpCrop('front'));
    $('#editKtpBackBtn').addEventListener('click', () => openKtpCrop('back'));
    $$('#ktpModeSegment button').forEach(button => button.addEventListener('click', () => setKtpMode(button.dataset.value)));
    $$('#ktpPreviewTabs button').forEach(button => button.addEventListener('click', () => showKtpPreviewTab(button.dataset.tab)));
    ['ktpSingleContent', 'ktpFlipMode', 'ktpRotateBack', 'ktpCopies', 'ktpScale', 'ktpPaper', 'ktpOrientation', 'ktpMargin', 'ktpGap', 'ktpCutGuides', 'ktpColorMode', 'ktpOffsetX', 'ktpOffsetY'].forEach(id => {
      $(`#${id}`).addEventListener('input', () => {
        if (id === 'ktpOffsetX') localStorage.setItem('ps_ktp_offset_x', $('#ktpOffsetX').value);
        if (id === 'ktpOffsetY') localStorage.setItem('ps_ktp_offset_y', $('#ktpOffsetY').value);
        renderKtpSheets();
      });
      $(`#${id}`).addEventListener('change', renderKtpSheets);
    });
    $('#ktpPrintSingleBtn').addEventListener('click', () => printTarget('print-ktp-single', $('#ktpFrontSheet')));
    $('#ktpPrintFrontBtn').addEventListener('click', async () => {
      await printTarget('print-ktp-front', $('#ktpFrontSheet'));
      setTimeout(showPrintHelp, 120);
    });
    $('#ktpPrintBackBtn').addEventListener('click', () => printTarget('print-ktp-back', $('#ktpBackSheet')));
    $('#continueBackPrint').addEventListener('click', () => {
      $('#printHelpModal').classList.add('hidden');
      printTarget('print-ktp-back', $('#ktpBackSheet'));
    });
    $('#closePrintHelp').addEventListener('click', () => $('#printHelpModal').classList.add('hidden'));
    $('#closeCropModal').addEventListener('click', () => $('#cropModal').classList.add('hidden'));
    $('#resetCropPoints').addEventListener('click', resetCropPoints);
    $('#applyPerspectiveBtn').addEventListener('click', applyPerspectiveCorrection);

    const canvas = $('#cropCanvas');
    canvas.addEventListener('pointerdown', event => {
      const crop = state.ktp.crop;
      if (!crop) return;
      const point = cropPointerPosition(event);
      let nearest = -1, distance = Infinity;
      crop.points.forEach((candidate, index) => {
        const current = Math.hypot(candidate.x - point.x, candidate.y - point.y);
        if (current < distance) { nearest = index; distance = current; }
      });
      if (distance < Math.max(28, canvas.width / 18)) {
        crop.dragging = nearest;
        canvas.setPointerCapture(event.pointerId);
      }
    });
    canvas.addEventListener('pointermove', event => {
      const crop = state.ktp.crop;
      if (!crop || crop.dragging < 0) return;
      const point = cropPointerPosition(event);
      crop.points[crop.dragging] = { x: clamp(point.x, 0, canvas.width), y: clamp(point.y, 0, canvas.height) };
      drawCropCanvas();
    });
    const endDrag = () => { if (state.ktp.crop) state.ktp.crop.dragging = -1; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    setKtpMode('single');
  }

  function resetCustomerData() {
    if (!confirm('Hapus seluruh foto dan KTP pelanggan dari aplikasi?')) return;
    state.photoItems = [];
    state.photoEditorItemId = null;
    state.photoEditorSnapshot = null;
    $('#photoAdjustModal').classList.add('hidden');
    cancelBackgroundJob();
    state.bgItemId = null;
    state.bgOriginalImageData = null;
    state.bgWorkingCanvas = null;
    state.bgAnalysis = null;
    state.bgMaskCache = null;
    $('#bgModal').classList.add('hidden');
    state.ktp.front = '';
    state.ktp.back = '';
    renderPhotoItems();
    renderPhotoSheet();
    updateKtpThumb('front');
    updateKtpThumb('back');
    $('#photoUpload').value = '';
    $('#ktpFrontUpload').value = '';
    $('#ktpBackUpload').value = '';
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
  }

  function init() {
    initRouting();
    initPhotoModule();
    initKtpModule();
    $('#resetCustomerBtn').addEventListener('click', resetCustomerData);
    $('#photoPreviewZoomLabel').textContent = `${Math.round(state.photoZoom * 100)}%`;
    renderPhotoSheet();
    renderKtpSheets();
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (state.route === 'photo') renderPhotoSheet();
        if (state.route === 'ktp') renderKtpSheets();
      }, 120);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
