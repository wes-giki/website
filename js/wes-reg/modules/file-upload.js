/**
 * Receipt upload widget: drag & drop, validation, preview, and in-browser image
 * compression so phone screenshots upload quickly.
 */
import { CONFIG } from '../config.js';
import { esc } from '../core/dom.js';

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

const readAsDataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

async function compressImage(file) {
  if (file.type === 'application/pdf' || !('createImageBitmap' in window)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, CONFIG.IMAGE_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 900 * 1024) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', CONFIG.IMAGE_QUALITY));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

const formatSize = (b) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * @param {HTMLElement} root element containing .dropzone and [data-preview]
 * @param {{maxMb:number, onChange?:Function, onError?:Function}} options
 */
export function createFileUpload(root, { maxMb = 5, onChange, onError } = {}) {
  const zone = root.querySelector('.wes-dropzone');
  const input = zone.querySelector('input[type="file"]');
  const preview = root.querySelector('[data-preview]');
  let current = null; // { name, mimeType, base64, size }

  function reset() {
    current = null;
    input.value = '';
    preview.hidden = true;
    preview.innerHTML = '';
    zone.hidden = false;
    onChange?.(null);
  }

  async function handle(file) {
    if (!file) return;
    if (!TYPES.includes(file.type)) { onError?.('Please upload a JPG, PNG, WEBP or PDF file.'); input.value = ''; return; }
    const processed = await compressImage(file);
    if (processed.size > maxMb * 1024 * 1024) { onError?.(`File is larger than ${maxMb} MB. Please upload a smaller screenshot.`); input.value = ''; return; }
    const dataUrl = await readAsDataUrl(processed);
    current = { name: processed.name, mimeType: processed.type, base64: dataUrl.split(',')[1], size: processed.size };

    const thumb = processed.type.startsWith('image/')
      ? `<img class="wes-file-preview__thumb" src="${dataUrl}" alt="Receipt preview">`
      : '<span class="wes-file-preview__thumb" aria-hidden="true">PDF</span>';
    preview.innerHTML = `<div class="wes-file-preview">${thumb}
      <div class="wes-file-preview__meta"><div class="wes-file-preview__name">${esc(processed.name)}</div>
      <div class="wes-text-xs wes-text-muted">${formatSize(processed.size)} · ready to upload</div></div>
      <button type="button" class="wes-linkbtn" data-remove>Change</button></div>`;
    preview.hidden = false;
    zone.hidden = true;
    preview.querySelector('[data-remove]').addEventListener('click', () => { reset(); input.focus(); });
    onError?.('');
    onChange?.(current);
  }

  input.addEventListener('change', () => handle(input.files[0]));
  ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('is-dragover'); }));
  ['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, () => zone.classList.remove('is-dragover')));
  zone.addEventListener('drop', (e) => { e.preventDefault(); handle(e.dataTransfer.files[0]); });

  return {
    get value() { return current ? { name: current.name, mimeType: current.mimeType, base64: current.base64 } : null; },
    reset
  };
}
