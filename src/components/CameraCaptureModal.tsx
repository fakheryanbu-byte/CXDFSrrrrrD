import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Check, RefreshCw, SwitchCamera, X } from 'lucide-react';
import { t, type AppLang } from '../lib/i18n';
import { compressCanvasToOptimalDataUrl } from '../lib/restaurantCard';

interface CameraCaptureModalProps {
  lang: AppLang;
  open: boolean;
  title?: string;
  note?: string;
  dishLabel?: string;
  confirmLabel?: string;
  maxDim?: number;
  targetBytes?: number;
  onClose: () => void;
  onCapture: (jpegDataUrl: string) => void;
}

const MAX_CAPTURE_DIM = 800;

export function CameraCaptureModal({
  lang,
  open,
  title,
  note,
  dishLabel,
  confirmLabel,
  maxDim = MAX_CAPTURE_DIM,
  targetBytes,
  onClose,
  onCapture,
}: CameraCaptureModalProps) {
  const str = t(lang);
  const modalTitle = title || str.restCameraTitle;
  const modalNote = note || str.restCameraOnlyNote;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [starting, setStarting] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraError(null);
      setStarting(true);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setStarting(false);
        setCameraError(str.restCameraUnsupportedErr);
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: mode === 'environment' ? { exact: 'environment' } : { ideal: mode },
              width: { ideal: 1280 },
              height: { ideal: 960 },
            },
            audio: false,
          });
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: { ideal: mode },
                width: { ideal: 1280 },
                height: { ideal: 960 },
              },
              audio: false,
            });
          } catch {
            // Fallback to any available video camera if facingMode constraints fail on desktop
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          }
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        setCameraReady(true);
      } catch (err) {
        const name = (err as { name?: string })?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError(str.restCameraDeniedErr);
        } else {
          setCameraError(str.restCameraUnsupportedErr);
        }
      } finally {
        setStarting(false);
      }
    },
    [stopStream, str.restCameraDeniedErr, str.restCameraUnsupportedErr],
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      setCapturedDataUrl(null);
      setCameraError(null);
      return;
    }
    if (!capturedDataUrl) {
      void startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [open, facingMode, capturedDataUrl, startCamera, stopStream]);

  if (!open) return null;

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;

    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 960;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    const targetW = Math.max(1, Math.round(vw * scale));
    const targetH = Math.max(1, Math.round(vh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(video, 0, 0, targetW, targetH);
    const compressedUrl = compressCanvasToOptimalDataUrl(canvas, targetBytes);
    stopStream();
    setCapturedDataUrl(compressedUrl);
  };

  const handleConfirmPhoto = () => {
    if (!capturedDataUrl) return;
    const photo = capturedDataUrl;
    stopStream();
    setCapturedDataUrl(null);
    onCapture(photo);
  };

  const handleRetake = () => {
    setCapturedDataUrl(null);
  };

  const handleCloseModal = () => {
    stopStream();
    setCapturedDataUrl(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1933]/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
    >
      <div className="w-full max-w-lg rounded-2xl bg-white border-2 border-[#1B4D9E] overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="bg-[#1B4D9E] text-white px-4 py-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Camera className="w-5 h-5 shrink-0" />
              <h3 className="text-sm sm:text-base font-bold truncate">{modalTitle}</h3>
            </div>
            {dishLabel && (
              <p className="text-xs text-blue-100 truncate mt-0.5">{dishLabel}</p>
            )}
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            aria-label={str.close}
            className="min-h-[38px] min-w-[38px] rounded-xl text-blue-100 hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Camera guidance note */}
        <div className="bg-[#EBF3FC] border-b border-[#C4D7F2] px-4 py-2 text-xs font-semibold text-[#14346B] text-center">
          {modalNote}
        </div>

        {/* Viewfinder / Captured Preview */}
        <div className="p-4 space-y-4">
          <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-[#0F1E3A] flex items-center justify-center border border-[#C4D7F2]">
            {capturedDataUrl ? (
              <img
                src={capturedDataUrl}
                alt={dishLabel || modalTitle}
                className="w-full h-full object-contain bg-[#0F1E3A]"
              />
            ) : cameraError ? (
              <div className="p-5 text-center space-y-3 text-white max-w-xs">
                <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
                <p className="text-xs sm:text-sm font-semibold leading-relaxed">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="min-h-[40px] px-4 rounded-xl bg-white text-[#14346B] text-xs font-bold hover:bg-blue-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{str.retry}</span>
                </button>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {starting && (
                  <div className="absolute inset-0 bg-[#0F1E3A]/75 flex items-center justify-center text-xs font-bold text-blue-100">
                    {str.processing}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Controls — Strictly Camera Actions Only (ZERO gallery/file picker) */}
          {capturedDataUrl ? (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleRetake}
                className="flex-1 min-h-[46px] px-4 rounded-xl border border-[#C4D7F2] text-[#1B4D9E] hover:bg-[#EBF3FC] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{str.restRetakePhotoBtn}</span>
              </button>
              <button
                type="button"
                onClick={handleConfirmPhoto}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>{confirmLabel || str.restCameraUseBtn}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={starting}
                onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                className="min-h-[48px] px-3.5 rounded-xl border border-[#C4D7F2] text-[#1B4D9E] hover:bg-[#EBF3FC] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 shrink-0"
                title={str.restCameraSwitchBtn}
              >
                <SwitchCamera className="w-4 h-4" />
                <span className="hidden sm:inline">{str.restCameraSwitchBtn}</span>
              </button>

              <button
                type="button"
                disabled={!cameraReady || Boolean(cameraError)}
                onClick={handleCaptureFrame}
                className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#1B4D9E] text-white hover:bg-[#153D7E] disabled:opacity-45 disabled:cursor-not-allowed text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera className="w-5 h-5" />
                <span>{str.restCameraCaptureBtn}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
