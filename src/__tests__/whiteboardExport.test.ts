import { describe, expect, it, vi } from 'vitest';
import {
  renderBoardPageForExport,
  renderWhiteboardCanvas,
} from '../lib/whiteboardEngine';
import type { CanvasItem, CanvasPage, WhiteboardStroke } from '../types';

interface RecordedCanvas {
  width: number;
  height: number;
  ctx: ReturnType<typeof createMockCtx>;
  canvas: HTMLCanvasElement;
}

function createMockCtx() {
  const lineWidths: number[] = [];
  const drawImageCalls: Array<{
    image: unknown;
    args: number[];
  }> = [];
  const fillRectCalls: Array<{ fillStyle: unknown; args: number[] }> = [];
  const strokeRectCalls: Array<{ strokeStyle: unknown; args: number[] }> = [];
  const strokeCalls: number[] = [];

  const ctxObj = {
    fillStyle: '' as unknown,
    strokeStyle: '' as unknown,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: '',
    shadowBlur: 0,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    clearRect: vi.fn(),
    fillRect: vi.fn((...args: number[]) => {
      fillRectCalls.push({ fillStyle: ctxObj.fillStyle, args });
    }),
    strokeRect: vi.fn((...args: number[]) => {
      strokeRectCalls.push({ strokeStyle: ctxObj.strokeStyle, args });
    }),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    rect: vi.fn(),
    roundRect: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(() => {
      lineWidths.push(ctxObj.lineWidth);
      strokeCalls.push(ctxObj.lineWidth);
    }),
    setLineDash: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn(() => ({ width: 40 })),
    drawImage: vi.fn((image: unknown, ...args: number[]) => {
      drawImageCalls.push({ image, args });
    }),
  };

  return {
    ctx: ctxObj as unknown as CanvasRenderingContext2D,
    raw: ctxObj,
    lineWidths,
    drawImageCalls,
    fillRectCalls,
    strokeRectCalls,
    strokeCalls,
  };
}

function createCanvasFactory() {
  const created: RecordedCanvas[] = [];
  const createCanvas = vi.fn((width: number, height: number) => {
    const mockCtx = createMockCtx();
    const canvas = {
      width,
      height,
      getContext: vi.fn((type: string) => (type === '2d' ? mockCtx.ctx : null)),
    } as unknown as HTMLCanvasElement;
    created.push({ width, height, ctx: mockCtx, canvas });
    return canvas;
  });
  return { createCanvas, created };
}

function makeStroke(id: string, width = 4): WhiteboardStroke {
  return {
    id,
    tool: 'pen',
    color: '#22d3ee',
    width,
    points: [
      [0.1, 0.2],
      [0.5, 0.6],
      [0.8, 0.7],
    ],
  };
}

function makeBasePage(items: CanvasItem[], strokes: WhiteboardStroke[] = []): CanvasPage {
  return {
    id: 'page-1',
    title: 'Test Page',
    background: 'dark',
    items,
    strokes,
    shade: { enabled: false, heightRatio: 0.5 },
  };
}

describe('whiteboardExport (Phase 3.4)', () => {
  it('supports optional strokeScaleFactor override in renderWhiteboardCanvas while preserving default', () => {
    const stroke = makeStroke('s1', 4);
    const defaultMock = createMockCtx();
    renderWhiteboardCanvas(defaultMock.ctx, 320, 180, [stroke], 'dark', true);
    // Default scaleFactor for width=320 is Math.max(0.6, 320/960) = 0.6 -> lineWidth = 4 * 0.6 = 2.4
    expect(defaultMock.strokeCalls[0]).toBeCloseTo(2.4, 5);

    const overrideMock = createMockCtx();
    const pageScale = 1600 / 960;
    renderWhiteboardCanvas(
      overrideMock.ctx,
      320,
      180,
      [stroke],
      'dark',
      true,
      undefined,
      undefined,
      pageScale,
    );
    expect(overrideMock.strokeCalls[0]).toBeCloseTo(4 * pageScale, 5);
  });

  it('renders drawing items onto an offscreen canvas with pageScaleFactor and draws onto main ctx without placeholder fallback', async () => {
    const main = createMockCtx();
    const { createCanvas, created } = createCanvasFactory();
    const loadImage = vi.fn();

    const drawingItem: CanvasItem = {
      id: 'draw-1',
      type: 'drawing',
      x: 0.1,
      y: 0.2,
      w: 0.25,
      h: 0.3,
      zIndex: 1,
      data: {
        kind: 'drawing',
        data: {
          strokes: [makeStroke('ds-1', 5)],
        },
      },
    };

    const page = makeBasePage([drawingItem], [makeStroke('page-stroke', 3)]);
    await renderBoardPageForExport(main.ctx, page, 1600, 900, {
      createCanvas,
      loadImage,
    });

    // Two offscreen canvases created: 1 for drawing item (400x270), 1 for top-level inkCanvas (1600x900)
    expect(created).toHaveLength(2);
    expect(created[0].width).toBe(400);
    expect(created[0].height).toBe(270);
    expect(created[1].width).toBe(1600);
    expect(created[1].height).toBe(900);

    // Drawing item stroke used pageScaleFactor (1600 / 960), not 400 / 960
    const expectedPageScale = 1600 / 960;
    expect(created[0].ctx.strokeCalls[0]).toBeCloseTo(5 * expectedPageScale, 5);

    // Offscreen drawing canvas was drawn onto main ctx at (160, 180, 400, 270)
    expect(main.drawImageCalls).toHaveLength(2);
    expect(main.drawImageCalls[0].image).toBe(created[0].canvas);
    expect(main.drawImageCalls[0].args).toEqual([160, 180, 400, 270]);
    expect(main.drawImageCalls[1].image).toBe(created[1].canvas);
    expect(main.drawImageCalls[1].args).toEqual([0, 0]);

    // Placeholder fallback must NOT be triggered (only background fillRect at 0,0,1600,900)
    expect(main.fillRectCalls).toHaveLength(1);
    expect(main.fillRectCalls[0].args).toEqual([0, 0, 1600, 900]);
    expect(main.strokeRectCalls).toHaveLength(0);
  });

  it('skips offscreen canvas and placeholder fallback for drawing items with empty strokes', async () => {
    const main = createMockCtx();
    const { createCanvas, created } = createCanvasFactory();

    const emptyDrawingItem: CanvasItem = {
      id: 'draw-empty',
      type: 'drawing',
      x: 0.1,
      y: 0.1,
      w: 0.2,
      h: 0.2,
      zIndex: 1,
      data: {
        kind: 'drawing',
        data: { strokes: [] },
      },
    };

    await renderBoardPageForExport(main.ctx, makeBasePage([emptyDrawingItem]), 1600, 900, {
      createCanvas,
    });

    // Only top-level inkCanvas created
    expect(created).toHaveLength(1);
    expect(main.fillRectCalls).toHaveLength(1);
    expect(main.strokeRectCalls).toHaveLength(0);
  });

  it('renders image and pdf_slide annotations onto offscreen canvases after base image and draws onto main ctx', async () => {
    const main = createMockCtx();
    const { createCanvas, created } = createCanvasFactory();
    const fakeImgA = { width: 800, height: 600 } as unknown as CanvasImageSource;
    const fakeImgB = { width: 1024, height: 768 } as unknown as CanvasImageSource;
    const loadImage = vi
      .fn<(src: string) => Promise<CanvasImageSource>>()
      .mockResolvedValueOnce(fakeImgA)
      .mockResolvedValueOnce(fakeImgB);

    const imageItem: CanvasItem = {
      id: 'img-1',
      type: 'image',
      x: 0.05,
      y: 0.1,
      w: 0.3,
      h: 0.4,
      zIndex: 1,
      data: {
        kind: 'image',
        mediaType: 'image',
        title: 'Photo',
        url: 'data:image/png;base64,AAAA',
        annotations: [makeStroke('ann-img', 4)],
      },
    };

    const pdfItem: CanvasItem = {
      id: 'pdf-1',
      type: 'pdf_slide',
      x: 0.5,
      y: 0.1,
      w: 0.4,
      h: 0.5,
      zIndex: 2,
      data: {
        kind: 'pdf_slide',
        mediaType: 'pdf_slide',
        title: 'Slide 1',
        url: 'data:image/png;base64,BBBB',
        slideIndex: 0,
        slideCount: 3,
        annotations: [makeStroke('ann-pdf', 6)],
      },
    };

    await renderBoardPageForExport(main.ctx, makeBasePage([imageItem, pdfItem]), 1600, 900, {
      createCanvas,
      loadImage,
    });

    expect(loadImage).toHaveBeenCalledTimes(2);
    // 2 annotation offscreen canvases + 1 inkCanvas
    expect(created).toHaveLength(3);
    expect(created[0].width).toBe(480);
    expect(created[0].height).toBe(360);
    expect(created[1].width).toBe(640);
    expect(created[1].height).toBe(450);

    const pageScale = 1600 / 960;
    expect(created[0].ctx.strokeCalls[0]).toBeCloseTo(4 * pageScale, 5);
    expect(created[1].ctx.strokeCalls[0]).toBeCloseTo(6 * pageScale, 5);

    // Draw order: imgA -> annA -> imgB -> annB -> inkCanvas
    expect(main.drawImageCalls).toHaveLength(5);
    expect(main.drawImageCalls[0]).toEqual({ image: fakeImgA, args: [80, 90, 480, 360] });
    expect(main.drawImageCalls[1]).toEqual({ image: created[0].canvas, args: [80, 90, 480, 360] });
    expect(main.drawImageCalls[2]).toEqual({ image: fakeImgB, args: [800, 90, 640, 450] });
    expect(main.drawImageCalls[3]).toEqual({ image: created[1].canvas, args: [800, 90, 640, 450] });
    expect(main.drawImageCalls[4]).toEqual({ image: created[2].canvas, args: [0, 0] });
    expect(main.strokeRectCalls).toHaveLength(0);
  });

  it('still renders media annotations on top of fallback rect when loadImage fails', async () => {
    const main = createMockCtx();
    const { createCanvas, created } = createCanvasFactory();
    const loadImage = vi.fn().mockRejectedValue(new Error('network error'));

    const pdfItem: CanvasItem = {
      id: 'pdf-fail',
      type: 'pdf_slide',
      x: 0.2,
      y: 0.2,
      w: 0.25,
      h: 0.25,
      zIndex: 1,
      data: {
        kind: 'pdf_slide',
        mediaType: 'pdf_slide',
        title: 'Broken Slide',
        url: 'data:image/png;base64,CCCC',
        annotations: [makeStroke('ann-fallback', 4)],
      },
    };

    await renderBoardPageForExport(main.ctx, makeBasePage([pdfItem]), 1600, 900, {
      createCanvas,
      loadImage,
    });

    // Background fillRect + fallback item fillRect
    expect(main.fillRectCalls).toHaveLength(2);
    expect(main.fillRectCalls[1].args).toEqual([320, 180, 400, 225]);
    // Annotations still rendered to offscreen canvas and drawn onto main ctx
    expect(created).toHaveLength(2);
    expect(main.drawImageCalls[0]).toEqual({ image: created[0].canvas, args: [320, 180, 400, 225] });
    // Generic placeholder strokeRect is NOT called
    expect(main.strokeRectCalls).toHaveLength(0);
  });
});
