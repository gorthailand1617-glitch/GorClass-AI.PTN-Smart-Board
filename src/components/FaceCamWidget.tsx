import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Circle,
  FlipHorizontal2,
  RefreshCw,
  RotateCcw,
  ScanFace,
  SlidersHorizontal,
  Square,
  SwitchCamera,
  VideoOff,
  X,
} from 'lucide-react';
import type { FaceCamBorderColor, FaceCamData } from '../types';

interface FaceCamWidgetProps {
  data: FaceCamData;
  interactive: boolean;
  onChange?: (next: FaceCamData) => void;
}

// Singleton active stream so switching pages or creating a new FaceCam never locks Windows camera drivers
let activeGlobalFaceCamStream: MediaStream | null = null;

function stopGlobalFaceCamStream() {
  if (activeGlobalFaceCamStream) {
    activeGlobalFaceCamStream.getTracks().forEach((t) => t.stop());
    activeGlobalFaceCamStream = null;
  }
}

const BORDER_STYLE_OPTIONS: Array<{
  id: FaceCamBorderColor;
  label: string;
  swatchClass: string;
  frameClass: string;
}> = [
  { id: 'cyan', label: 'ฟ้า', swatchClass: 'bg-cyan-400', frameClass: 'border-2 border-cyan-400/80' },
  {
    id: 'emerald',
    label: 'เขียว',
    swatchClass: 'bg-emerald-400',
    frameClass: 'border-2 border-emerald-400/80',
  },
  { id: 'amber', label: 'เหลือง', swatchClass: 'bg-amber-400', frameClass: 'border-2 border-amber-400/80' },
  { id: 'rose', label: 'ชมพู', swatchClass: 'bg-rose-400', frameClass: 'border-2 border-rose-400/80' },
  { id: 'white', label: 'ขาว', swatchClass: 'bg-white', frameClass: 'border-2 border-white/85' },
  { id: 'none', label: 'ไม่มีขอบ', swatchClass: 'bg-slate-700', frameClass: 'border border-slate-700/40' },
];

function playScanTone(kind: 'tick' | 'win') {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (kind === 'tick') {
      osc.type = 'sine';
      osc.frequency.value = 620 + Math.random() * 260;
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
      osc.start();
      osc.stop(ctx.currentTime + 0.09);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1);
      osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.start();
      osc.stop(ctx.currentTime + 0.46);
    }
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore Web Audio errors when autoplay is blocked
  }
}

function formatCameraError(error: unknown): string {
  const errObj = error as { name?: string; message?: string } | null;
  const name = errObj?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'เบราว์เซอร์บล็อกสิทธิ์กล้อง (กดไอคอนกล้อง/กุญแจข้าง URL แล้วเลือก อนุญาต)';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'ไม่พบอุปกรณ์กล้องบนเครื่องนี้ (ลองเสียบกล้องแล้วกดเชื่อมต่อใหม่)';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'กล้องกำลังถูกใช้งานโดยโปรแกรมอื่น (เช่น Zoom/Meet/OBS)';
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'ความละเอียดหรือกล้องที่เลือกไม่รองรับ กำลังสลับกล้องให้อัตโนมัติ';
  }
  return name
    ? `ไม่สามารถเปิดกล้องหน้าได้ (${name})`
    : 'ไม่สามารถเปิดกล้องหน้าได้ (โปรดอนุญาตสิทธิ์กล้องหรือเลือกกล้องอื่น)';
}

export function FaceCamWidget({ data, interactive, onChange }: FaceCamWidgetProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimersRef = useRef<{ interval?: number; done?: number }>({});

  const [active, setActive] = useState(interactive);
  const [err, setErr] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

  // PDPA-safe transient Lucky Scanner state (never persisted or synced)
  const [isScanning, setIsScanning] = useState(false);
  const [scanBox, setScanBox] = useState<{ left: number; top: number }>({ left: 32, top: 28 });
  const [frozenSnapshot, setFrozenSnapshot] = useState<string | null>(null);

  const facingMode = data.facingMode ?? 'user';
  const resolution = data.resolution ?? 'sd';
  const brightness = data.brightness ?? 100;
  const contrast = data.contrast ?? 100;
  const zoom = data.zoom ?? 1;
  const borderColor = data.borderColor ?? 'cyan';

  const clearScanTimers = useCallback(() => {
    if (scanTimersRef.current.interval !== undefined) {
      window.clearInterval(scanTimersRef.current.interval);
      scanTimersRef.current.interval = undefined;
    }
    if (scanTimersRef.current.done !== undefined) {
      window.clearTimeout(scanTimersRef.current.done);
      scanTimersRef.current.done = undefined;
    }
  }, []);

  const refreshDevices = useCallback(async (): Promise<MediaDeviceInfo[]> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = list.filter((d) => d.kind === 'videoinput');
      setDevices(videoInputs);
      return videoInputs;
    } catch {
      return [];
    }
  }, []);

  const acquireBestStream = useCallback(
    async (
      preferredDeviceId: string | undefined,
      preferredFacing: 'user' | 'environment',
      res: 'sd' | 'hd',
    ): Promise<MediaStream> => {
      const idealWidth = res === 'hd' ? 1280 : 640;
      const idealHeight = res === 'hd' ? 720 : 480;

      const attempts: MediaStreamConstraints[] = [];
      if (preferredDeviceId) {
        attempts.push({
          video: { deviceId: { exact: preferredDeviceId }, width: { ideal: idealWidth }, height: { ideal: idealHeight } },
          audio: false,
        });
      }
      attempts.push(
        {
          video: { facingMode: { ideal: preferredFacing }, width: { ideal: idealWidth }, height: { ideal: idealHeight } },
          audio: false,
        },
        {
          video: { width: { ideal: idealWidth }, height: { ideal: idealHeight } },
          audio: false,
        },
        { video: true, audio: false },
      );

      let lastErr: unknown = null;
      for (const constraints of attempts) {
        try {
          return await navigator.mediaDevices.getUserMedia(constraints);
        } catch (errTry) {
          lastErr = errTry;
          const errName = (errTry as { name?: string } | null)?.name;
          if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
            throw errTry;
          }
        }
      }

      const avail = await refreshDevices();
      for (const dev of avail) {
        if (!dev.deviceId || dev.deviceId === preferredDeviceId) continue;
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: { deviceId: { exact: dev.deviceId } },
            audio: false,
          });
        } catch (errDev) {
          lastErr = errDev;
        }
      }
      throw lastErr;
    },
    [refreshDevices],
  );

  useEffect(() => {
    if (!interactive || !active) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        if (activeGlobalFaceCamStream === streamRef.current) {
          activeGlobalFaceCamStream = null;
        }
        streamRef.current = null;
      }
      setConnecting(false);
      return;
    }

    let cancelled = false;
    const startCam = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setErr('เบราว์เซอร์ไม่รองรับกล้อง (ต้องเปิดผ่าน HTTPS หรือ localhost)');
        return;
      }
      setConnecting(true);
      stopGlobalFaceCamStream();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      await new Promise((r) => window.setTimeout(r, 120));
      if (cancelled) return;
      try {
        const stream = await acquireBestStream(data.deviceId, facingMode, resolution);
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        activeGlobalFaceCamStream = stream;
        streamRef.current = stream;
        setErr(null);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        void refreshDevices();
      } catch (camErr) {
        if (!cancelled) {
          setErr(formatCameraError(camErr));
          void refreshDevices();
        }
      } finally {
        if (!cancelled) {
          setConnecting(false);
        }
      }
    };

    void startCam();
    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        if (activeGlobalFaceCamStream === streamRef.current) {
          activeGlobalFaceCamStream = null;
        }
        streamRef.current = null;
      }
    };
  }, [interactive, active, data.deviceId, facingMode, resolution, retryNonce, acquireBestStream, refreshDevices]);

  useEffect(() => {
    if (!interactive || typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) {
      return;
    }
    const handleDeviceChange = () => {
      void refreshDevices();
      if (active && err) {
        setRetryNonce((n) => n + 1);
      }
    };
    navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [interactive, active, err, refreshDevices]);

  useEffect(() => {
    if (showSettings) {
      void refreshDevices();
    }
  }, [showSettings, refreshDevices]);

  useEffect(() => clearScanTimers, [clearScanTimers]);

  const startLuckyScan = () => {
    if (!active || err || !videoRef.current) return;
    clearScanTimers();
    setFrozenSnapshot(null);
    setIsScanning(true);

    scanTimersRef.current.interval = window.setInterval(() => {
      setScanBox({
        left: 16 + Math.round(Math.random() * 44),
        top: 16 + Math.round(Math.random() * 40),
      });
      playScanTone('tick');
    }, 180);

    scanTimersRef.current.done = window.setTimeout(() => {
      clearScanTimers();
      setIsScanning(false);
      const video = videoRef.current;
      if (video && video.videoWidth > 0 && video.videoHeight > 0) {
        const snapCanvas = document.createElement('canvas');
        snapCanvas.width = video.videoWidth;
        snapCanvas.height = video.videoHeight;
        const ctx = snapCanvas.getContext('2d');
        if (ctx) {
          if (data.mirrored) {
            ctx.translate(snapCanvas.width, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(video, 0, 0, snapCanvas.width, snapCanvas.height);
          setFrozenSnapshot(snapCanvas.toDataURL('image/jpeg', 0.85));
          playScanTone('win');
        }
      }
    }, 2200);
  };

  const isCircle = data.shape === 'circle';
  const shapeCls = isCircle ? 'aspect-square max-h-full max-w-full rounded-full' : 'h-full w-full rounded-2xl';
  const borderCls = frozenSnapshot
    ? 'border-4 border-sun ring-4 ring-sun/40'
    : BORDER_STYLE_OPTIONS.find((b) => b.id === borderColor)?.frameClass ??
      'border-2 border-cyan-400/80';

  const videoTransform = `${data.mirrored ? 'scaleX(-1) ' : ''}scale(${zoom})`;
  const videoFilter = `brightness(${brightness}%) contrast(${contrast}%)`;

  return (
    <div className="relative flex h-full w-full items-center justify-center p-1 select-none">
      <div
        className={`relative flex items-center justify-center overflow-hidden bg-slate-950 shadow-2xl ${borderCls} ${shapeCls}`}
      >
        {interactive ? (
          active && !err ? (
            <>
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                style={{ transform: videoTransform, filter: videoFilter }}
                className={`h-full w-full object-cover transition-transform duration-150 ${
                  frozenSnapshot ? 'hidden' : ''
                }`}
              />

              {frozenSnapshot && (
                <div className="relative h-full w-full">
                  <img
                    src={frozenSnapshot}
                    alt="ผู้โชคดี"
                    style={{ filter: videoFilter }}
                    className="h-full w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-x-3 top-3 flex justify-center">
                    <span className="rounded-full bg-sun px-3 py-0.5 text-[11px] font-extrabold text-ink shadow-lg">
                      เจอผู้โชคดีแล้ว!
                    </span>
                  </div>
                </div>
              )}

              {isScanning && (
                <div className="pointer-events-none absolute inset-0 bg-ink/25">
                  <div
                    style={{ left: `${scanBox.left}%`, top: `${scanBox.top}%` }}
                    className="absolute h-20 w-20 rounded-2xl border-2 border-sun bg-sun/15 shadow-[0_0_24px_rgba(255,200,87,0.7)] transition-all duration-150"
                  />
                  <div className="absolute inset-x-0 top-3 flex justify-center">
                    <span className="rounded-full bg-ink/90 px-3 py-0.5 text-[11px] font-bold text-sun">
                      กำลังสแกนหาผู้โชคดี...
                    </span>
                  </div>
                </div>
              )}

              {connecting && !frozenSnapshot && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/60 text-[11px] font-semibold text-cyan-200">
                  กำลังเชื่อมต่อกล้องอัตโนมัติ...
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center gap-1.5 p-3 pb-10 text-center text-[11px] text-slate-200">
              <Camera className="h-6 w-6 text-cyan-300" />
              <span className="max-w-[200px] leading-snug">{err ?? 'ปิดกล้องอยู่'}</span>
              {active && devices.length > 1 && onChange && (
                <select
                  data-no-pan="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  value={data.deviceId ?? ''}
                  onChange={(e) => onChange({ ...data, deviceId: e.target.value || undefined })}
                  className="max-w-[180px] rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-white"
                >
                  <option value="">เลือกกล้องตัวอื่น...</option>
                  {devices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `กล้อง #${idx + 1}`}
                    </option>
                  ))}
                </select>
              )}
              {active && (
                <button
                  type="button"
                  data-no-pan="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setRetryNonce((n) => n + 1)}
                  className="mt-1 inline-flex items-center gap-1 rounded-full bg-cyan-400 px-3 py-1 text-[10px] font-extrabold text-slate-950 shadow hover:bg-cyan-300"
                >
                  <RefreshCw className="h-3 w-3" />
                  เชื่อมต่อกล้องอีกครั้ง
                </button>
              )}
            </div>
          )
        ) : (
          <div className="flex flex-col items-center gap-1 p-2 text-center text-xs font-semibold text-cyan-200">
            <Camera className="h-6 w-6 text-cyan-300" />
            <span>{data.label?.trim() || 'กล้องหน้าคุณครู'}</span>
          </div>
        )}

        {data.label?.trim() && interactive && !isScanning && !frozenSnapshot && (
          <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-full bg-slate-950/75 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
            {data.label.trim()}
          </div>
        )}
      </div>

      {interactive && onChange && (
        <>
          <div
            data-no-pan="true"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-slate-700 bg-slate-950/95 px-2 py-0.5 text-[10px] text-slate-200 shadow-lg"
          >
            {frozenSnapshot ? (
              <>
                <button
                  type="button"
                  onClick={startLuckyScan}
                  className="inline-flex items-center gap-1 rounded-full bg-sun px-2 py-0.5 font-extrabold text-ink hover:bg-sun/90"
                  title="สแกนหาผู้โชคดีคนต่อไป"
                >
                  <ScanFace className="h-3 w-3" />
                  สแกนต่อ
                </button>
                <button
                  type="button"
                  onClick={() => setFrozenSnapshot(null)}
                  className="rounded-full px-2 py-0.5 font-semibold text-slate-200 hover:bg-slate-800"
                  title="กลับสู่กล้องสด (ลบรูปชั่วคราว)"
                >
                  กล้องสด
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!active || Boolean(err) || isScanning}
                onClick={startLuckyScan}
                title="สุ่มสแกนหาผู้โชคดี (PDPA Safe ไม่บันทึกภาพ)"
                className="inline-flex items-center gap-1 rounded-full bg-sun px-2 py-0.5 font-extrabold text-ink hover:bg-sun/90 disabled:opacity-40"
              >
                <ScanFace className="h-3 w-3" />
                {isScanning ? 'กำลังสแกน...' : 'สุ่มสแกน'}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const nextFacing = facingMode === 'user' ? 'environment' : 'user';
                setFrozenSnapshot(null);
                onChange({
                  ...data,
                  facingMode: nextFacing,
                  deviceId: undefined,
                  mirrored: nextFacing === 'user',
                });
              }}
              title={facingMode === 'user' ? 'สลับเป็นกล้องหลัง' : 'สลับเป็นกล้องหน้า'}
              className="rounded p-1 hover:bg-slate-800"
            >
              <SwitchCamera className="h-3 w-3 text-cyan-300" />
            </button>

            <button
              type="button"
              onClick={() =>
                onChange({ ...data, shape: data.shape === 'circle' ? 'rounded' : 'circle' })
              }
              title={data.shape === 'circle' ? 'เปลี่ยนเป็นกรอบสี่เหลี่ยม' : 'เปลี่ยนเป็นวงกลม'}
              className="rounded p-1 hover:bg-slate-800"
            >
              {data.shape === 'circle' ? (
                <Square className="h-3 w-3" />
              ) : (
                <Circle className="h-3 w-3" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...data, mirrored: !data.mirrored })}
              title="กลับซ้าย-ขวา (Mirror)"
              className={`rounded p-1 hover:bg-slate-800 ${data.mirrored ? 'text-cyan-300' : ''}`}
            >
              <FlipHorizontal2 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                setFrozenSnapshot(null);
                setActive((v) => !v);
              }}
              title={active ? 'ปิดกล้องชั่วคราว' : 'เปิดกล้อง'}
              className={`rounded p-1 hover:bg-slate-800 ${active ? 'text-emerald-300' : 'text-rose-300'}`}
            >
              {active ? <Camera className="h-3 w-3" /> : <VideoOff className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              title="เมนูตั้งค่ากล้อง"
              className={`rounded p-1 hover:bg-slate-800 ${showSettings ? 'bg-cyan-500/20 text-cyan-300' : ''}`}
            >
              <SlidersHorizontal className="h-3 w-3" />
            </button>
          </div>

          {showSettings && (
            <div
              data-no-pan="true"
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              className="absolute bottom-11 left-1/2 z-40 w-64 -translate-x-1/2 rounded-2xl border border-slate-700 bg-slate-900/95 p-3 text-xs text-slate-200 shadow-2xl backdrop-blur-md"
            >
              <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="font-bold text-white">ตั้งค่ากล้อง</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setRetryNonce((n) => n + 1)}
                    title="เชื่อมต่อกล้องใหม่"
                    className="rounded p-1 text-cyan-300 hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        shape: 'circle',
                        mirrored: true,
                        facingMode: 'user',
                        resolution: 'sd',
                        brightness: 100,
                        contrast: 100,
                        zoom: 1,
                        borderColor: 'cyan',
                        label: '',
                      })
                    }
                    title="รีเซ็ตค่ากล้องเริ่มต้น"
                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    title="ปิดเมนูตั้งค่า"
                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    เลือกอุปกรณ์กล้อง ({devices.length} ตัว)
                  </label>
                  <select
                    value={data.deviceId ?? ''}
                    onChange={(e) =>
                      onChange({
                        ...data,
                        deviceId: e.target.value || undefined,
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="">กล้องอัตโนมัติ ({facingMode === 'user' ? 'หน้า' : 'หลัง'})</option>
                    {devices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `กล้อง #${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    ความคมชัด
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['sd', 'hd'] as const).map((res) => (
                      <button
                        key={res}
                        type="button"
                        onClick={() => onChange({ ...data, resolution: res })}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                          resolution === res
                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {res === 'hd' ? 'HD 720p' : 'SD 480p'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    สีกรอบกล้อง
                  </label>
                  <div className="flex items-center gap-1.5">
                    {BORDER_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChange({ ...data, borderColor: opt.id })}
                        title={opt.label}
                        className={`h-5 w-5 rounded-full border transition ${opt.swatchClass} ${
                          borderColor === opt.id
                            ? 'ring-2 ring-cyan-300 ring-offset-1 ring-offset-slate-900'
                            : 'border-slate-600 opacity-75 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-0.5 flex justify-between text-[11px]">
                    <span className="text-slate-400">ความสว่าง</span>
                    <span className="font-mono text-cyan-300">{brightness}%</span>
                  </div>
                  <input
                    type="range"
                    min={70}
                    max={150}
                    step={5}
                    value={brightness}
                    onChange={(e) => onChange({ ...data, brightness: Number(e.target.value) })}
                    className="h-1.5 w-full accent-cyan-400"
                  />
                </div>

                <div>
                  <div className="mb-0.5 flex justify-between text-[11px]">
                    <span className="text-slate-400">ความคมชัดแสง (Contrast)</span>
                    <span className="font-mono text-cyan-300">{contrast}%</span>
                  </div>
                  <input
                    type="range"
                    min={70}
                    max={150}
                    step={5}
                    value={contrast}
                    onChange={(e) => onChange({ ...data, contrast: Number(e.target.value) })}
                    className="h-1.5 w-full accent-cyan-400"
                  />
                </div>

                <div>
                  <div className="mb-0.5 flex justify-between text-[11px]">
                    <span className="text-slate-400">ซูมภาพ</span>
                    <span className="font-mono text-cyan-300">{zoom.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={2}
                    step={0.1}
                    value={zoom}
                    onChange={(e) => onChange({ ...data, zoom: Number(e.target.value) })}
                    className="h-1.5 w-full accent-cyan-400"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    ป้ายชื่อมุมกล้อง (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    value={data.label ?? ''}
                    maxLength={40}
                    onChange={(e) => onChange({ ...data, label: e.target.value })}
                    placeholder="เช่น ครูผู้สอน / สุ่มผู้โชคดี"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
