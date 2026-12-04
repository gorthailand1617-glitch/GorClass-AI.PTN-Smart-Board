import { useCallback, useEffect, useRef, useState } from 'react';

export interface LessonRecorderState {
  isRecording: boolean;
  isPaused: boolean;
  elapsedSec: number;
  error: string | null;
}

/**
 * Local Lesson Recorder (MediaRecorder API):
 * Records the teaching board + teacher microphone directly in browser and downloads `.webm` locally.
 */
export function useLessonRecorder() {
  const [state, setState] = useState<LessonRecorderState>({
    isRecording: false,
    isPaused: false,
    elapsedSec: 0,
    error: null,
  });

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamsRef = useRef<MediaStream[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);

  const cleanupStreams = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    for (const stream of streamsRef.current) {
      stream.getTracks().forEach((t) => t.stop());
    }
    streamsRef.current = [];
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      cleanupStreams();
    };
  }, [cleanupStreams]);

  const startRecording = useCallback(
    async (fallbackCanvas?: HTMLCanvasElement | null) => {
      if (typeof MediaRecorder === 'undefined') {
        setState((s) => ({ ...s, error: 'เบราว์เซอร์นี้ไม่รองรับการบันทึกวิดีโอ' }));
        return;
      }

      cleanupStreams();
      chunksRef.current = [];
      setState({ isRecording: false, isPaused: false, elapsedSec: 0, error: null });

      try {
        let videoStream: MediaStream | null = null;

        if (navigator.mediaDevices?.getDisplayMedia) {
          try {
            videoStream = await navigator.mediaDevices.getDisplayMedia({
              video: { frameRate: 24 },
              audio: true,
            });
          } catch {
            // Fall back to canvas capture if user dismissed screen share or on tablet
            videoStream = null;
          }
        }

        if (unmountedRef.current) {
          if (videoStream) {
            videoStream.getTracks().forEach((t) => t.stop());
          }
          cleanupStreams();
          return;
        }

        if (!videoStream && fallbackCanvas && typeof fallbackCanvas.captureStream === 'function') {
          videoStream = fallbackCanvas.captureStream(24);
        }

        if (!videoStream) {
          throw new Error('ไม่สามารถเข้าถึงภาพหน้าจอสำหรับบันทึกได้');
        }
        streamsRef.current.push(videoStream);

        let micStream: MediaStream | null = null;
        if (navigator.mediaDevices?.getUserMedia) {
          try {
            micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            streamsRef.current.push(micStream);
          } catch {
            micStream = null;
          }
        }

        if (unmountedRef.current) {
          cleanupStreams();
          return;
        }

        const finalTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

        const displayAudio = videoStream.getAudioTracks();
        const micAudio = micStream ? micStream.getAudioTracks() : [];

        if (displayAudio.length > 0 && micAudio.length > 0) {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            audioCtxRef.current = ctx;
            const dest = ctx.createMediaStreamDestination();
            streamsRef.current.push(dest.stream);
            ctx.createMediaStreamSource(new MediaStream(displayAudio)).connect(dest);
            ctx.createMediaStreamSource(new MediaStream(micAudio)).connect(dest);
            finalTracks.push(...dest.stream.getAudioTracks());
          } else {
            finalTracks.push(...micAudio);
          }
        } else if (micAudio.length > 0) {
          finalTracks.push(...micAudio);
        } else if (displayAudio.length > 0) {
          finalTracks.push(...displayAudio);
        }

        const combinedStream = new MediaStream(finalTracks);
        streamsRef.current.push(combinedStream);
        const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
          ? 'video/webm;codecs=vp9,opus'
          : MediaRecorder.isTypeSupported('video/webm')
            ? 'video/webm'
            : '';

        const recorder = mimeType
          ? new MediaRecorder(combinedStream, { mimeType })
          : new MediaRecorder(combinedStream);

        recorderRef.current = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
          chunksRef.current = [];
          cleanupStreams();
          if (unmountedRef.current) return;
          setState({ isRecording: false, isPaused: false, elapsedSec: 0, error: null });

          if (blob.size > 0) {
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            link.href = url;
            link.download = `gorclass-lesson-${stamp}.webm`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
          }
        };

        // Auto-stop when user clicks browser's "Stop sharing"
        videoStream.getVideoTracks()[0]?.addEventListener('ended', () => {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        });

        recorder.start(1000);
        setState({ isRecording: true, isPaused: false, elapsedSec: 0, error: null });

        timerRef.current = window.setInterval(() => {
          setState((prev) =>
            prev.isRecording && !prev.isPaused
              ? { ...prev, elapsedSec: prev.elapsedSec + 1 }
              : prev,
          );
        }, 1000);
      } catch (err) {
        cleanupStreams();
        if (unmountedRef.current) return;
        setState({
          isRecording: false,
          isPaused: false,
          elapsedSec: 0,
          error: err instanceof Error ? err.message : 'ไม่สามารถเริ่มบันทึกวิดีโอได้',
        });
      }
    },
    [cleanupStreams],
  );

  const pauseRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state === 'recording') {
      rec.pause();
      setState((s) => ({ ...s, isPaused: true }));
    }
  }, []);

  const resumeRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state === 'paused') {
      rec.resume();
      setState((s) => ({ ...s, isPaused: false }));
    }
  }, []);

  const stopAndDownload = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupStreams();
      setState({ isRecording: false, isPaused: false, elapsedSec: 0, error: null });
    }
  }, [cleanupStreams]);

  return {
    ...state,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopAndDownload,
  };
}
