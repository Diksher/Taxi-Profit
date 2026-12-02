export interface CropRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

const STORAGE_KEY = "taxi-profit-yandex-crop-v1";

function loadSavedCrop(): CropRegion | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (!value) return null;
    const crop = JSON.parse(value) as CropRegion;
    if ([crop.x, crop.y, crop.width, crop.height].every(Number.isFinite)
      && crop.x >= 0 && crop.y >= 0 && crop.width > 0 && crop.height > 0
      && crop.x + crop.width <= 1 && crop.y + crop.height <= 1) return crop;
  } catch { /* ignore invalid local preference */ }
  return null;
}

export function chooseCrop(file: File, target: HTMLElement): Promise<CropRegion | null> {
  return new Promise((resolve) => {
    const saved = loadSavedCrop();
    const url = URL.createObjectURL(file);
    target.innerHTML = `
      <p class="eyebrow">НАСТРОЙКА РАСПОЗНАВАНИЯ</p><h1>Выдели нужную область</h1>
      <section class="settings-card crop-card">
        <p>Обведи пальцем участок скриншота, где находятся показатели. OCR будет читать только его.</p>
        <div class="crop-stage"><img class="crop-image" alt="Скриншот для выделения области"><div class="crop-selection" hidden></div></div>
        <p class="dialog-hint crop-hint">${saved ? "Показана сохранённая область. Её можно изменить." : "Проведи пальцем по изображению, чтобы выделить область."}</p>
        <label class="crop-save"><input type="checkbox" checked> Запомнить эту область для следующих скриншотов</label>
        <div class="crop-actions">
          <button type="button" class="secondary-button" data-full>Весь скриншот</button>
          <button type="button" class="primary-button" data-use>Распознать область</button>
        </div>
        <button type="button" class="text-button" data-cancel>Отмена</button>
      </section>`;
    const image = target.querySelector<HTMLImageElement>(".crop-image")!;
    const stage = target.querySelector<HTMLElement>(".crop-stage")!;
    const selection = target.querySelector<HTMLElement>(".crop-selection")!;
    const hint = target.querySelector<HTMLElement>(".crop-hint")!;
    const remember = target.querySelector<HTMLInputElement>(".crop-save input")!;
    let crop: CropRegion | null = saved;
    let start: { x: number; y: number } | null = null;

    const draw = () => {
      if (!crop) { selection.hidden = true; return; }
      selection.hidden = false;
      selection.style.left = `${crop.x * 100}%`;
      selection.style.top = `${crop.y * 100}%`;
      selection.style.width = `${crop.width * 100}%`;
      selection.style.height = `${crop.height * 100}%`;
    };
    image.onload = draw;
    image.src = url;

    stage.addEventListener("pointerdown", (event) => {
      const rect = stage.getBoundingClientRect();
      start = {
        x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
      };
      crop = { x: start.x, y: start.y, width: 0, height: 0 };
      stage.setPointerCapture(event.pointerId);
      draw();
    });
    stage.addEventListener("pointermove", (event) => {
      if (!start) return;
      const rect = stage.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      crop = { x: Math.min(start.x, x), y: Math.min(start.y, y), width: Math.abs(x - start.x), height: Math.abs(y - start.y) };
      draw();
    });
    const finish = () => { start = null; };
    stage.addEventListener("pointerup", finish);
    stage.addEventListener("pointercancel", finish);

    target.querySelector("[data-full]")?.addEventListener("click", () => {
      crop = { x: 0, y: 0, width: 1, height: 1 };
      draw();
      hint.textContent = "Будет распознан весь скриншот.";
    });
    target.querySelector("[data-use]")?.addEventListener("click", () => {
      if (!crop || crop.width < 0.03 || crop.height < 0.03) {
        hint.textContent = "Сначала выдели область побольше или выбери весь скриншот.";
        return;
      }
      if (remember.checked) localStorage.setItem(STORAGE_KEY, JSON.stringify(crop));
      else localStorage.removeItem(STORAGE_KEY);
      URL.revokeObjectURL(url);
      resolve(crop);
    });
    target.querySelector("[data-cancel]")?.addEventListener("click", () => {
      URL.revokeObjectURL(url);
      resolve(null);
    });
  });
}
