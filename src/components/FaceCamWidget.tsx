import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Circle,
  FlipHorizontal2,
  RotateCcw,
  SlidersHorizontal,
  Square,
  VideoOff,
  X,
} from 'lucide-react';
import type { FaceCamBorderColor, FaceCamData } from '../types';

interface FaceCamWidgetProps {
  data: FaceCamData;
  interactive: boolean;
  onChange?: (next: FaceCamData) => void;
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

export function FaceCamWidget({ data, interactive, onChange }: FaceCamWidgetProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [active, setActive] = useState(interactive);
  const [err, setErr] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

  const resolution = data.resolution ?? 'sd';
  const brightness = data.brightness ?? 100;
  const contrast = data.contrast ?? 100;
  const zoom = data.zoom ?? 1;
  const borderColor = data.borderColor ?? 'cyan';

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list.filter((d) => d.kind === 'videoinput'));
    } catch {
      // Ignore device enumeration errors
    }
  }, []);

  useEffect(() => {
    if (!interactive || !active) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const startCam = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setErr('เบราว์เซอร์ไม่รองรับกล้องหน้า');
        return;
      }
      try {
        const videoConstraints: MediaTrackConstraints = {
          width: { ideal: resolution === 'hd' ? 1280 : 640 },
          height: { ideal: resolution === 'hd' ? 720 : 480 },
          ...(data.deviceId
            ? { deviceId: { exact: data.deviceId } }
            : { facingMode: 'user' }),
        };
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        setErr(null);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        void refreshDevices();
      } catch {
        setErr('ไม่สามารถเปิดกล้องหน้าได้ (โปรดอนุญาตสิทธิ์กล้องหรือเลือกกล้องอื่น)');
      }
    };

    void startCam();
    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [interactive, active, data.deviceId, resolution, refreshDevices]);

  useEffect(() => {
    if (showSettings) {
      void refreshDevices();
    }
  }, [showSettings, refreshDevices]);

  const shapeCls = data.shape === 'circle' ? 'rounded-full' : 'rounded-2xl';
  const borderCls =
    BORDER_STYLE_OPTIONS.find((b) => b.id === borderColor)?.frameClass ??
    'border-2 border-cyan-400/80';

  const videoTransform = `${data.mirrored ? 'scaleX(-1) ' : ''}scale(${zoom})`;
  const videoFilter = `brightness(${brightness}%) contrast(${contrast}%)`;

  return (
    <div className="relative flex h-full w-full items-center justify-center p-1.5 pt-7 select-none">
      <div
        className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-slate-950 shadow-2xl ${borderCls} ${shapeCls}`}
      >
        {interactive ? (
          active && !err ? (
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              style={{ transform: videoTransform, filter: videoFilter }}
              className="h-full w-full object-cover transition-transform duration-150"
            />
          ) : (
            <div className="flex flex-col items-center gap-1.5 p-3 text-center text-xs text-slate-400">
              <Camera className="h-6 w-6 text-cyan-300" />
              <span>{err ?? 'ปิดกล้องหน้าอยู่'}</span>
            </div>
          )
        ) : (
          <div className="flex flex-col items-center gap-1 p-2 text-center text-xs font-semibold text-cyan-200">
            <Camera className="h-6 w-6 text-cyan-300" />
            <span>{data.label?.trim() || 'กล้องหน้าคุณครู'}</span>
          </div>
        )}

        {data.label?.trim() && interactive && (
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
            className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-slate-700 bg-slate-950/90 px-2 py-0.5 text-[10px] text-slate-200 shadow-lg"
          >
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
              onClick={() => setActive((v) => !v)}
              title={active ? 'ปิดกล้องชั่วคราว' : 'เปิดกล้องหน้า'}
              className={`rounded p-1 hover:bg-slate-800 ${active ? 'text-emerald-300' : 'text-rose-300'}`}
            >
              {active ? <Camera className="h-3 w-3" /> : <VideoOff className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              title="เมนูตั้งค่ากล้องหน้า"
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
              className="absolute bottom-11 left-1/2 z-30 w-64 -translate-x-1/2 rounded-2xl border border-slate-700 bg-slate-900/95 p-3 text-xs text-slate-200 shadow-2xl backdrop-blur-md"
            >
              <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="font-bold text-white">ตั้งค่ากล้องหน้า</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        shape: 'circle',
                        mirrored: true,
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
                    เลือกอุปกรณ์กล้อง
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
                    <option value="">กล้องหน้าอัตโนมัติ (Default)</option>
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
                    placeholder="เช่น ครูผู้สอน / ติวเข้ม"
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
