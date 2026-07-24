(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const uid = () => Math.random().toString(36).slice(2, 9);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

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
    bgItemId: null,
    bgOriginalImageData: null,
    bgSourceSize: null,
    ktp: {
      front: '',
      back: '',
      mode: 'single',
      previewTab: 'front',
      crop: null,
      offsetX: Number(localStorage.getItem('ps_ktp_offset_x') || 0),
      offsetY: Number(localStorage.getItem('ps_ktp_offset_y') || 0)
    },
    opencvPromise: null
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

  function setSheetSize(sheet, widthMm, heightMm, previewScale = 0.72) {
    sheet.style.width = `${widthMm}mm`;
    sheet.style.height = `${heightMm}mm`;
    sheet.style.transform = `scale(${previewScale})`;
    sheet.dataset.widthMm = String(widthMm);
    sheet.dataset.heightMm = String(heightMm);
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

  function createCutCorners() {
    return '<i class="cut-corner tl"></i><i class="cut-corner tr"></i><i class="cut-corner bl"></i><i class="cut-corner br"></i>';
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

  function updatePrintPageStyle(widthMm, heightMm) {
    $('#dynamicPrintStyle').textContent = `@media print { @page { size: ${widthMm}mm ${heightMm}mm; margin: 0; } }`;
  }

  function printTarget(className, sheet) {
    if (!sheet || sheet.classList.contains('empty-sheet')) return;
    const width = Number(sheet.dataset.widthMm || 210);
    const height = Number(sheet.dataset.heightMm || 297);
    updatePrintPageStyle(width, height);
    document.body.classList.add(className);
    const cleanup = () => {
      document.body.classList.remove(className);
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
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
        width: 30,
        height: 40,
        qty: 4,
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
        rotate: 0
      });
    }
    renderPhotoItems();
    renderPhotoSheet();
  }

  function photoPresetValue(item) {
    const key = `${item.width}x${item.height}`;
    return ['20x30', '30x40', '40x60', '35x45'].includes(key) ? key : 'custom';
  }

  function renderPhotoItems() {
    const container = $('#photoItems');
    if (!state.photoItems.length) {
      container.innerHTML = '';
      return;
    }
    container.innerHTML = state.photoItems.map(item => `
      <article class="photo-item" data-id="${item.id}">
        <div class="photo-item-head">
          <img class="photo-thumb" src="${item.src}" alt="${escapeHtml(item.name)}" />
          <div class="photo-item-title"><strong>${escapeHtml(item.name)}</strong><small>${item.width} × ${item.height} mm · ${item.qty} lembar</small></div>
          <button class="icon-btn" data-action="delete-photo" title="Hapus">×</button>
        </div>
        <div class="photo-item-body">
          <div class="form-grid two">
            <label>Ukuran
              <select data-field="preset">
                <option value="20x30" ${photoPresetValue(item) === '20x30' ? 'selected' : ''}>2 × 3 cm</option>
                <option value="30x40" ${photoPresetValue(item) === '30x40' ? 'selected' : ''}>3 × 4 cm</option>
                <option value="40x60" ${photoPresetValue(item) === '40x60' ? 'selected' : ''}>4 × 6 cm</option>
                <option value="35x45" ${photoPresetValue(item) === '35x45' ? 'selected' : ''}>35 × 45 mm</option>
                <option value="custom" ${photoPresetValue(item) === 'custom' ? 'selected' : ''}>Khusus</option>
              </select>
            </label>
            <label>Jumlah<input data-field="qty" type="number" min="1" max="100" value="${item.qty}" /></label>
            <label>Lebar (mm)<input data-field="width" type="number" min="10" max="200" step="0.5" value="${item.width}" /></label>
            <label>Tinggi (mm)<input data-field="height" type="number" min="10" max="250" step="0.5" value="${item.height}" /></label>
            <label>Zoom<input data-field="zoom" type="range" min="1" max="2.5" step="0.02" value="${item.zoom}" /></label>
            <label>Rotasi<input data-field="rotate" type="range" min="-180" max="180" step="1" value="${item.rotate}" /></label>
            <label>Geser X<input data-field="offsetX" type="range" min="-50" max="50" step="1" value="${item.offsetX}" /></label>
            <label>Geser Y<input data-field="offsetY" type="range" min="-50" max="50" step="1" value="${item.offsetY}" /></label>
          </div>
          <div class="photo-item-actions">
            <button class="btn btn-light btn-small" data-action="reset-photo">Reset Edit</button>
            <button class="btn btn-secondary btn-small" data-action="remove-bg">Hapus Background</button>
          </div>
        </div>
      </article>
    `).join('');
  }

  function updatePhotoItemFromControl(control) {
    const article = control.closest('.photo-item');
    const item = state.photoItems.find(entry => entry.id === article?.dataset.id);
    if (!item) return;
    const field = control.dataset.field;
    if (field === 'preset' && control.value !== 'custom') {
      const [w, h] = control.value.split('x').map(Number);
      item.width = w;
      item.height = h;
      renderPhotoItems();
    } else if (field) {
      item[field] = Number(control.value);
    }
    renderPhotoSheet();
  }

  function makePhotoSlot(item, placement, cutGuides) {
    const slot = document.createElement('div');
    slot.className = `print-item ${cutGuides ? 'cut-guides' : ''}`;
    slot.style.left = `${placement.x}mm`;
    slot.style.top = `${placement.y}mm`;
    slot.style.width = `${placement.w}mm`;
    slot.style.height = `${placement.h}mm`;
    const img = document.createElement('img');
    img.src = item.src;
    img.alt = '';
    img.style.transform = `translate(${item.offsetX}%, ${item.offsetY}%) scale(${item.zoom}) rotate(${item.rotate}deg)`;
    slot.append(img);
    if (cutGuides) slot.insertAdjacentHTML('beforeend', createCutCorners());
    return slot;
  }

  function renderPhotoSheet() {
    const sheet = $('#photoPrintSheet');
    const [paperW, paperH] = getPaper($('#photoPaper').value, $('#photoOrientation').value);
    const margin = clamp(Number($('#photoMargin').value) || 0, 0, 50);
    const gap = clamp(Number($('#photoGap').value) || 0, 0, 30);
    const cutGuides = $('#photoCutGuides').checked;
    setSheetSize(sheet, paperW, paperH, state.photoZoom);
    sheet.innerHTML = '';

    if (!state.photoItems.length) {
      sheet.classList.add('empty-sheet');
      sheet.innerHTML = '<div class="empty-message">Tambahkan foto untuk mulai menyusun layout.</div>';
      $('#photoLayoutInfo').textContent = 'Belum ada foto';
      return;
    }

    const rectangles = [];
    for (const item of state.photoItems) {
      for (let index = 0; index < item.qty; index += 1) rectangles.push({ w: item.width, h: item.height, itemId: item.id });
    }
    rectangles.sort((a, b) => b.h - a.h || b.w - a.w);
    const result = packRects(rectangles, paperW, paperH, margin, gap);
    result.placed.forEach(placement => {
      const item = state.photoItems.find(entry => entry.id === placement.itemId);
      sheet.append(makePhotoSlot(item, placement, cutGuides));
    });
    sheet.classList.remove('empty-sheet');
    $('#photoLayoutInfo').textContent = `${result.placed.length} foto tersusun${result.overflow ? ` · ${result.overflow} tidak muat` : ''}`;
  }

  function openBackgroundEditor(itemId) {
    const item = state.photoItems.find(entry => entry.id === itemId);
    if (!item) return;
    state.bgItemId = itemId;
    loadImage(item.src).then(img => {
      const maxSide = 1400;
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = $('#bgCanvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      state.bgOriginalImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      state.bgSourceSize = [canvas.width, canvas.height];
      $('#bgModal').classList.remove('hidden');
    }).catch(error => alert(error.message));
  }

  function averageCornerColor(data, width, height) {
    const patch = Math.max(3, Math.round(Math.min(width, height) * 0.025));
    const points = [[0, 0], [width - patch, 0], [0, height - patch], [width - patch, height - patch]];
    let r = 0, g = 0, b = 0, count = 0;
    for (const [sx, sy] of points) {
      for (let y = sy; y < sy + patch; y += 1) {
        for (let x = sx; x < sx + patch; x += 1) {
          const idx = (y * width + x) * 4;
          r += data[idx]; g += data[idx + 1]; b += data[idx + 2]; count += 1;
        }
      }
    }
    return [r / count, g / count, b / count];
  }

  function hexToRgb(hex) {
    const value = hex.replace('#', '');
    return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
  }

  function calculateRemovedBackground() {
    if (!state.bgOriginalImageData) return null;
    const source = state.bgOriginalImageData;
    const width = source.width;
    const height = source.height;
    const output = new ImageData(new Uint8ClampedArray(source.data), width, height);
    const data = output.data;
    const bg = averageCornerColor(source.data, width, height);
    const threshold = Number($('#bgSensitivity').value);
    const replacement = hexToRgb($('#bgReplacement').value);
    const transparent = $('#bgTransparent').checked;
    const visited = new Uint8Array(width * height);
    const queue = new Int32Array(width * height);
    let head = 0, tail = 0;

    const add = index => {
      if (visited[index]) return;
      visited[index] = 1;
      queue[tail++] = index;
    };
    for (let x = 0; x < width; x += 1) { add(x); add((height - 1) * width + x); }
    for (let y = 1; y < height - 1; y += 1) { add(y * width); add(y * width + width - 1); }

    while (head < tail) {
      const pixel = queue[head++];
      const offset = pixel * 4;
      const dr = source.data[offset] - bg[0];
      const dg = source.data[offset + 1] - bg[1];
      const db = source.data[offset + 2] - bg[2];
      const distance = Math.sqrt(dr * dr + dg * dg + db * db);
      if (distance > threshold) continue;

      if (transparent) data[offset + 3] = 0;
      else {
        data[offset] = replacement[0];
        data[offset + 1] = replacement[1];
        data[offset + 2] = replacement[2];
        data[offset + 3] = 255;
      }

      const x = pixel % width;
      const y = Math.floor(pixel / width);
      if (x > 0) add(pixel - 1);
      if (x < width - 1) add(pixel + 1);
      if (y > 0) add(pixel - width);
      if (y < height - 1) add(pixel + width);
    }
    return output;
  }

  function previewBackgroundRemoval() {
    const output = calculateRemovedBackground();
    if (!output) return;
    $('#bgCanvas').getContext('2d').putImageData(output, 0, 0);
  }

  function applyBackgroundRemoval() {
    previewBackgroundRemoval();
    const item = state.photoItems.find(entry => entry.id === state.bgItemId);
    if (!item) return;
    item.src = $('#bgCanvas').toDataURL('image/png');
    $('#bgModal').classList.add('hidden');
    renderPhotoItems();
    renderPhotoSheet();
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
      if (actionButton.dataset.action === 'delete-photo') state.photoItems = state.photoItems.filter(entry => entry.id !== item.id);
      if (actionButton.dataset.action === 'reset-photo') Object.assign(item, { src: item.originalSrc, zoom: 1, offsetX: 0, offsetY: 0, rotate: 0 });
      if (actionButton.dataset.action === 'remove-bg') return openBackgroundEditor(item.id);
      renderPhotoItems();
      renderPhotoSheet();
    });
    ['photoPaper', 'photoOrientation', 'photoMargin', 'photoGap', 'photoCutGuides'].forEach(id => {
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
    $('#closeBgModal').addEventListener('click', () => $('#bgModal').classList.add('hidden'));
    $('#previewBgRemovalBtn').addEventListener('click', previewBackgroundRemoval);
    $('#applyBgRemovalBtn').addEventListener('click', applyBackgroundRemoval);
    $('#bgSensitivity').addEventListener('input', previewBackgroundRemoval);
    $('#bgReplacement').addEventListener('input', previewBackgroundRemoval);
    $('#bgTransparent').addEventListener('change', previewBackgroundRemoval);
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

  function ensureOpenCV() {
    if (window.cv && window.cv.Mat) return Promise.resolve(window.cv);
    if (state.opencvPromise) return state.opencvPromise;
    $('#opencvStatus').textContent = 'Memuat OpenCV untuk koreksi perspektif…';
    state.opencvPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://docs.opencv.org/4.x/opencv.js';
      script.async = true;
      script.onload = async () => {
        try {
          let cvObject = window.cv;
          if (cvObject && typeof cvObject.then === 'function') cvObject = await cvObject;
          const started = Date.now();
          const timer = setInterval(() => {
            cvObject = window.cv || cvObject;
            if (cvObject?.Mat) {
              clearInterval(timer);
              window.cv = cvObject;
              $('#opencvStatus').textContent = 'OpenCV siap.';
              resolve(cvObject);
            } else if (Date.now() - started > 20000) {
              clearInterval(timer);
              reject(new Error('OpenCV terlalu lama dimuat.'));
            }
          }, 120);
        } catch (error) { reject(error); }
      };
      script.onerror = () => reject(new Error('OpenCV gagal dimuat. Periksa koneksi internet.'));
      document.head.append(script);
    });
    return state.opencvPromise;
  }

  async function applyPerspectiveCorrection() {
    const crop = state.ktp.crop;
    if (!crop) return;
    const button = $('#applyPerspectiveBtn');
    button.disabled = true;
    button.textContent = 'Memproses…';
    try {
      const cv = await ensureOpenCV();
      const previewCanvas = $('#cropCanvas');
      const sourceCanvas = document.createElement('canvas');
      sourceCanvas.width = crop.img.naturalWidth;
      sourceCanvas.height = crop.img.naturalHeight;
      sourceCanvas.getContext('2d').drawImage(crop.img, 0, 0);
      const scaleX = crop.img.naturalWidth / previewCanvas.width;
      const scaleY = crop.img.naturalHeight / previewCanvas.height;
      const points = crop.points.map(point => ({ x: point.x * scaleX, y: point.y * scaleY }));

      const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const estimatedW = Math.max(distance(points[0], points[1]), distance(points[3], points[2]));
      const outW = Math.round(clamp(estimatedW, 900, 1800));
      const outH = Math.round(outW * 53.98 / 85.6);
      const outputCanvas = document.createElement('canvas');
      outputCanvas.width = outW;
      outputCanvas.height = outH;

      const srcMat = cv.imread(sourceCanvas);
      const dstMat = new cv.Mat();
      const srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, points.flatMap(point => [point.x, point.y]));
      const dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, outW - 1, 0, outW - 1, outH - 1, 0, outH - 1]);
      const transform = cv.getPerspectiveTransform(srcTri, dstTri);
      cv.warpPerspective(srcMat, dstMat, transform, new cv.Size(outW, outH), cv.INTER_LINEAR, cv.BORDER_REPLICATE, new cv.Scalar());
      cv.imshow(outputCanvas, dstMat);
      state.ktp[crop.side] = outputCanvas.toDataURL('image/jpeg', 0.94);
      [srcMat, dstMat, srcTri, dstTri, transform].forEach(mat => mat.delete());
      updateKtpThumb(crop.side);
      $('#cropModal').classList.add('hidden');
    } catch (error) {
      $('#opencvStatus').textContent = `${error.message} Menggunakan crop kotak sebagai cadangan.`;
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

  function makeKtpSlot(src, placement, cutGuides, rotate = 0, opacity = 1) {
    const slot = document.createElement('div');
    slot.className = `print-item ${cutGuides ? 'cut-guides' : ''}`;
    slot.style.left = `${placement.x}mm`;
    slot.style.top = `${placement.y}mm`;
    slot.style.width = `${placement.w}mm`;
    slot.style.height = `${placement.h}mm`;
    slot.style.opacity = String(opacity);
    if (src) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = '';
      img.style.transform = `rotate(${rotate}deg)`;
      slot.append(img);
    } else {
      slot.innerHTML = '<div class="empty-message">Gambar belum tersedia</div>';
    }
    if (cutGuides) slot.insertAdjacentHTML('beforeend', createCutCorners());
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
    const cutGuides = $('#ktpCutGuides').checked;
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
      result.placed.forEach(placement => frontSheet.append(makeKtpSlot(state.ktp[placement.side], placement, cutGuides)));
      $('#ktpLayoutInfo').textContent = `${result.placed.length} gambar tersusun${result.overflow ? ` · ${result.overflow} tidak muat` : ''}`;
      return;
    }

    const rectangles = Array.from({ length: copies }, () => ({ w: cardW, h: cardH }));
    const result = packRects(rectangles, paperW, paperH, margin, gap);
    const flipMode = $('#ktpFlipMode').value;
    const offsetX = Number($('#ktpOffsetX').value) || 0;
    const offsetY = Number($('#ktpOffsetY').value) || 0;
    const rotateBack = $('#ktpRotateBack').checked ? 180 : 0;

    result.placed.forEach(placement => {
      const backPlacement = {
        ...placement,
        x: flipMode === 'horizontal' ? paperW - placement.x - placement.w + offsetX : placement.x + offsetX,
        y: flipMode === 'vertical' ? paperH - placement.y - placement.h + offsetY : placement.y + offsetY
      };
      frontSheet.append(makeKtpSlot(state.ktp.front, placement, cutGuides));
      backSheet.append(makeKtpSlot(state.ktp.back, backPlacement, cutGuides, rotateBack));
      overlaySheet.append(makeKtpSlot(state.ktp.front, placement, false, 0, 0.42));
      overlaySheet.append(makeKtpSlot(state.ktp.back, backPlacement, false, rotateBack, 0.42));
    });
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
    ['ktpSingleContent', 'ktpFlipMode', 'ktpRotateBack', 'ktpCopies', 'ktpScale', 'ktpPaper', 'ktpOrientation', 'ktpMargin', 'ktpGap', 'ktpCutGuides', 'ktpOffsetX', 'ktpOffsetY'].forEach(id => {
      $(`#${id}`).addEventListener('input', () => {
        if (id === 'ktpOffsetX') localStorage.setItem('ps_ktp_offset_x', $('#ktpOffsetX').value);
        if (id === 'ktpOffsetY') localStorage.setItem('ps_ktp_offset_y', $('#ktpOffsetY').value);
        renderKtpSheets();
      });
      $(`#${id}`).addEventListener('change', renderKtpSheets);
    });
    $('#ktpPrintSingleBtn').addEventListener('click', () => printTarget('print-ktp-single', $('#ktpFrontSheet')));
    $('#ktpPrintFrontBtn').addEventListener('click', () => {
      printTarget('print-ktp-front', $('#ktpFrontSheet'));
      setTimeout(showPrintHelp, 400);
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
  }

  document.addEventListener('DOMContentLoaded', init);
})();
