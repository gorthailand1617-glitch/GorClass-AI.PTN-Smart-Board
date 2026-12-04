import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface RenderedPdfSlide {
  index: number;
  dataUrl: string;
}

/**
 * Renders an uploaded PDF (e.g. PowerPoint exported as PDF) into compressed JPEG slide images
 * so both Teacher Tablet and TV Stage can render slides reliably without needing PowerPoint installed.
 */
export async function renderPdfToSlides(
  file: File,
  maxPages = 30,
  onProgress?: (current: number, total: number) => void,
): Promise<RenderedPdfSlide[]> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const totalPages = Math.min(pdf.numPages, maxPages);
  const slides: RenderedPdfSlide[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetScale = Math.min(2, Math.max(0.5, 1280 / Math.max(baseViewport.width, 1)));
    const viewport = page.getViewport({ scale: targetScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('ไม่สามารถสร้าง Canvas สำหรับแปลงสไลด์ PDF ได้');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    slides.push({
      index: pageNum - 1,
      dataUrl: canvas.toDataURL('image/jpeg', 0.78),
    });
    onProgress?.(pageNum, totalPages);
    page.cleanup();
  }

  await loadingTask.destroy();
  return slides;
}
