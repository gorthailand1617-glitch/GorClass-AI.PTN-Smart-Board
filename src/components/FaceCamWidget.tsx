import { useEffect, useRef, useState } from 'react';
import { Camera, Circle, FlipHorizontal2, Square, VideoOff } from 'lucide-react';
import type { FaceCamData } from '../types';

interface FaceCamWidgetProps {
  data: FaceCamData;
  interactive: boolean;
  onChange?: (next: FaceCamData) => void;
}

export function FaceCamWidget({ data, interactive, onChange }: FaceCamWidgetProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [active, setActive] = useState(interactive);
  const [err, setErr] = useState<string | null>(null);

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
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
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
      } catch {
        setErr('ไม่สามารถเปิดกล้องหน้าได้ (โปรดอนุญาตสิทธิ์กล้อง)');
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
  }, [interactive, active]);

  const shapeCls = data.shape === 'circle' ? 'rounded-full' : 'rounded-2xl';

  return (
    <div className="relative flex h-full w-full items-center justify-center p-1.5 pt-7 select-none">
      <div
        className={`relative flex h-full w-full items-center justify-center overflow-hidden border-2 border-cyan-400/70 bg-slate-950 shadow-2xl ${shapeCls}`}
      >
        {interactive ? (
          active && !err ? (
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              style={{ transform: data.mirrored ? 'scaleX(-1)' : 'none' }}
              className="h-full w-full object-cover"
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
            <span>กล้องหน้าคุณครู</span>
          </div>
        )}
      </div>

      {interactive && onChange && (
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
        </div>
      )}
    </div>
  );
}
