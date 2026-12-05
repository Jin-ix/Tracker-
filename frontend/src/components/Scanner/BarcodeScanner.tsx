import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  Zap,
  ZapOff,
  Keyboard,
  RefreshCw,
  VideoOff,
  Video,
  SwitchCamera,
  AlertTriangle,
  ShieldAlert,
  Search
} from 'lucide-react';
import { Button } from '../ui';

interface CameraOption {
  id: string;
  label: string;
}

interface BarcodeScannerProps {
  onScan: (decodedText: string) => void;
  fps?: number;
  qrbox?: number;
  className?: string;
  autoStart?: boolean;
  defaultManualOpen?: boolean;
}

export const BarcodeScanner: React.FC<BarcodeScannerProps> = ({
  onScan,
  fps = 10,
  qrbox = 240,
  className = '',
  autoStart = true,
  defaultManualOpen = true,
}) => {
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [manualInput, setManualInput] = useState('');
  const [showManual, setShowManual] = useState(defaultManualOpen);
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);

  const qrCodeRef = useRef<Html5Qrcode | null>(null);
  const lastScannedCodeRef = useRef<string>('');
  const lastScannedTimeRef = useRef<number>(0);
  const scannerContainerId = 'html5qr-code-full-region';

  const wedgeBufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);

  const handleDecoded = (decodedText: string) => {
    const clean = decodedText.trim();
    if (!clean) return;
    const now = Date.now();
    if (clean === lastScannedCodeRef.current && now - lastScannedTimeRef.current < 2500) {
      setDuplicateNotice(`Duplicate scan prevented (${clean.slice(0, 26)})`);
      setTimeout(() => setDuplicateNotice(null), 2200);
      return;
    }
    lastScannedCodeRef.current = clean;
    lastScannedTimeRef.current = now;
    setDuplicateNotice(null);
    onScan(clean);
  };

  useEffect(() => {
    Html5Qrcode.getCameras()
      .then((devices) => {
        if (devices && devices.length > 0) {
          setCameras(devices.map((d) => ({ id: d.id, label: d.label || `Camera ${d.id.slice(0, 6)}` })));
        }
      })
      .catch(() => {});
  }, []);

  const startCamera = async (mode: 'environment' | 'user' = facingMode, explicitCameraId?: string) => {
    setCameraError(null);
    try {
      if (qrCodeRef.current && qrCodeRef.current.isScanning) {
        await qrCodeRef.current.stop();
      }

      const html5QrCode = new Html5Qrcode(scannerContainerId, {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.DATA_MATRIX,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
        ],
        verbose: false,
      });
      qrCodeRef.current = html5QrCode;

      const targetSource: string | { facingMode: string } = explicitCameraId
        ? explicitCameraId
        : { facingMode: mode };

      await html5QrCode.start(
        targetSource,
        { fps, qrbox: { width: qrbox, height: qrbox }, aspectRatio: 1.0 },
        (decodedText) => handleDecoded(decodedText),
        () => {}
      );

      setCameraActive(true);

      try {
        const capabilities = html5QrCode.getRunningTrackCapabilities();
        setHasTorch(Boolean((capabilities as any)?.torch));
      } catch {
        setHasTorch(false);
      }
    } catch (err: any) {
      setCameraActive(false);
      setShowManual(true);
      setCameraError(
        err?.message ||
          'Camera unavailable or permission denied. Use manual UID search or connect a USB QR scanner.'
      );
    }
  };

  const stopCamera = async () => {
    try {
      if (qrCodeRef.current && qrCodeRef.current.isScanning) {
        await qrCodeRef.current.stop();
      }
      setCameraActive(false);
      setTorchOn(false);
    } catch (e) {
      console.error('Error stopping camera', e);
    }
  };

  const switchCameraFacing = async () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    setSelectedCameraId('');
    if (cameraActive) {
      await startCamera(nextMode);
    }
  };

  const handleCameraSelect = async (camId: string) => {
    setSelectedCameraId(camId);
    await startCamera(facingMode, camId || undefined);
  };

  const toggleTorch = async () => {
    if (!qrCodeRef.current || !hasTorch) return;
    try {
      await qrCodeRef.current.applyVideoConstraints({
        advanced: [{ torch: !torchOn } as any],
      });
      setTorchOn(!torchOn);
    } catch (e) {
      console.error('Torch toggle error', e);
    }
  };

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      const now = Date.now();
      if (now - lastKeyTimeRef.current > 200) {
        wedgeBufferRef.current = '';
      }
      lastKeyTimeRef.current = now;

      if (e.key === 'Enter') {
        if (wedgeBufferRef.current.trim().length > 0) {
          e.preventDefault();
          const code = wedgeBufferRef.current.trim();
          wedgeBufferRef.current = '';
          handleDecoded(code);
        }
      } else if (e.key.length === 1) {
        wedgeBufferRef.current += e.key;
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onScan]);

  useEffect(() => {
    if (autoStart) {
      startCamera();
    }
    return () => {
      if (qrCodeRef.current && qrCodeRef.current.isScanning) {
        qrCodeRef.current.stop().catch(console.error);
      }
    };
  }, []);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualInput.trim()) {
      handleDecoded(manualInput.trim());
      setManualInput('');
    }
  };

  return (
    <div className={`w-full space-y-3 ${className}`}>
      {duplicateNotice && (
        <div className="px-3 py-2 bg-amber-50 border border-amber-300 text-amber-900 rounded-lg text-xs flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{duplicateNotice}</span>
        </div>
      )}

      {/* Camera Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] rounded-lg p-2">
        <div className="flex items-center gap-2 flex-1 min-w-[180px]">
          <Camera className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400 shrink-0 ml-1" />
          {cameras.length > 0 ? (
            <select
              value={selectedCameraId}
              onChange={(e) => handleCameraSelect(e.target.value)}
              className="bg-white dark:bg-[#0B1220] border border-[#E2E8F0] dark:border-[#24344D] rounded-md px-2 py-1 text-xs text-[#172033] dark:text-slate-100 flex-1"
            >
              <option value="">Auto ({facingMode === 'environment' ? 'Rear Camera' : 'Front Camera'})</option>
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.label}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-slate-500">Default System Camera</span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!cameraActive || !hasTorch}
            onClick={toggleTorch}
            title={
              !cameraActive
                ? 'Start camera to toggle flashlight'
                : hasTorch
                ? torchOn
                  ? 'Turn Flashlight Off'
                  : 'Turn Flashlight On'
                : 'Flashlight not supported on this camera'
            }
            className={`btn btn-sm h-7 px-2.5 text-[11px] ${
              torchOn
                ? 'bg-amber-500 text-slate-950 border border-amber-600'
                : 'btn-secondary disabled:opacity-40'
            }`}
          >
            {torchOn ? <Zap className="w-3.5 h-3.5 fill-current" /> : <ZapOff className="w-3.5 h-3.5" />}
            <span>{torchOn ? 'Flash On' : 'Flashlight'}</span>
          </button>

          {cameraActive && (
            <>
              <button type="button" onClick={switchCameraFacing} className="btn btn-sm btn-secondary h-7 px-2" title="Flip Camera">
                <SwitchCamera className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={stopCamera} className="btn btn-sm btn-secondary h-7 px-2 text-red-700" title="Stop Camera">
                <VideoOff className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Optical Viewfinder */}
      <div className="relative w-full aspect-square max-h-[340px] bg-slate-900 rounded-xl overflow-hidden border border-slate-300 shadow-inner flex items-center justify-center">
        <div id={scannerContainerId} className="w-full h-full object-cover" />

        {cameraActive && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-6">
            <div className="relative w-52 h-52 border-2 border-sky-400/80 rounded-xl shadow-[0_0_0_9999px_rgba(15,23,42,0.55)] flex items-center justify-center">
              <div className="absolute -top-1 -left-1 w-5 h-5 border-t-4 border-l-4 border-sky-300 rounded-tl" />
              <div className="absolute -top-1 -right-1 w-5 h-5 border-t-4 border-r-4 border-sky-300 rounded-tr" />
              <div className="absolute -bottom-1 -left-1 w-5 h-5 border-b-4 border-l-4 border-sky-300 rounded-bl" />
              <div className="absolute -bottom-1 -right-1 w-5 h-5 border-b-4 border-r-4 border-sky-300 rounded-br" />
              <span className="text-[10px] font-mono text-sky-200 font-bold tracking-widest uppercase bg-slate-900/80 px-2 py-0.5 rounded">
                ALIGN PART QR
              </span>
            </div>
          </div>
        )}

        {!cameraActive && (
          <div className="absolute inset-0 bg-slate-900 flex flex-col items-center justify-center p-6 text-center text-white z-10">
            {cameraError ? (
              <>
                <div className="w-11 h-11 rounded-xl bg-amber-950/90 border border-amber-700 flex items-center justify-center text-amber-400 mb-3">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h4 className="font-bold text-xs text-white mb-1">Camera Standby / Unavailable</h4>
                <p className="text-[11px] text-slate-300 mb-3 max-w-xs">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => startCamera()}
                  className="btn btn-sm bg-white text-slate-900 hover:bg-slate-100"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Camera</span>
                </button>
              </>
            ) : (
              <>
                <div className="w-11 h-11 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 mb-3">
                  <VideoOff className="w-5 h-5" />
                </div>
                <h4 className="font-bold text-xs text-white mb-1">Optical Scanner Paused</h4>
                <p className="text-[11px] text-slate-400 mb-3">Activate webcam/mobile lens or type Part UID below</p>
                <button
                  type="button"
                  onClick={() => startCamera()}
                  className="btn btn-sm bg-white text-slate-900 hover:bg-slate-100"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>Start Camera</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Hardware & Manual Entry Footer */}
      <div className="flex items-center justify-between px-1 text-xs">
        <span className="flex items-center gap-1.5 text-slate-500 font-mono text-[11px]">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          USB / Bluetooth Wedge Scanner Listening
        </span>
        <button
          type="button"
          onClick={() => setShowManual((v) => !v)}
          className="text-[#1E3A5F] hover:text-[#0F172A] font-semibold text-[11px] flex items-center gap-1"
        >
          <Keyboard className="w-3.5 h-3.5" />
          <span>{showManual ? 'Hide Manual Lookup' : 'Manual UID Entry'}</span>
        </button>
      </div>

      {showManual && (
        <form onSubmit={handleManualSubmit} className="p-3 bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] rounded-lg">
          <label className="label">Manual Part UID or Signed QR Code Lookup</label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="manual-qr-input"
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Enter Part UID (e.g. PRT-2026-000001) or PT2|..."
                className="input pl-8 h-9 font-mono text-xs"
              />
            </div>
            <Button id="manual-qr-submit" type="submit" variant="primary" size="md" disabled={!manualInput.trim()}>
              Verify & Open
            </Button>
          </div>
        </form>
      )}
    </div>
  );
};
