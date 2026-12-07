"use client";

import { useEffect, useState, useRef } from "react";
import {
  Html5Qrcode,
  Html5QrcodeScannerState,
  Html5QrcodeSupportedFormats,
} from "html5-qrcode";
import { processScan } from "@/app/actions/scan";

type QRScannerProps = {
  eventId: string;
  mode?: "standard" | "kiosk";
  eventTitle?: string;
  onChangeEvent?: () => void;
};

function getCameraErrorMessage(error: unknown, fallbackError?: unknown) {
  const detail = [error, fallbackError]
    .map((value) =>
      value instanceof Error ? `${value.name} ${value.message}` : String(value),
    )
    .join(" ");

  if (
    /NotAllowedError|permission denied|permission.*denied|denied.*permission/i.test(
      detail,
    )
  ) {
    return "Camera permission was denied. Allow camera access in your browser and device settings, then retry.";
  }

  if (/NotFoundError|DevicesNotFoundError|no camera|camera.*not found/i.test(detail)) {
    return "No camera is available on this device. Connect or enable a camera, then retry.";
  }

  return "Unable to start the camera. Check camera permissions and device settings, then retry.";
}

export default function QRScanner({
  eventId,
  mode = "standard",
  eventTitle,
  onChangeEvent,
}: QRScannerProps) {
  const [scanResult, setScanResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStartingCamera, setIsStartingCamera] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isProcessingRef = useRef(false);
  const resumeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPromiseRef = useRef<Promise<void> | null>(null);
  const isKiosk = mode === "kiosk";

  const restartCamera = () => {
    setCameraError(null);
    setScanResult(null);
    setRetryCount((prev) => prev + 1);
  };

  useEffect(() => {
    let isUnmounted = false;

    const getRegistrationIdFromPayload = (payload: unknown): string | null => {
      if (!payload || typeof payload !== "object") {
        return null;
      }

      const p = payload as {
        registrationId?: unknown;
        r_id?: unknown;
      };

      if (typeof p.registrationId === "string" && p.registrationId.trim()) {
        return p.registrationId;
      }

      if (typeof p.r_id === "string" && p.r_id.trim()) {
        return p.r_id;
      }

      return null;
    };

    const getEventIdFromPayload = (payload: unknown): string | null => {
      if (!payload || typeof payload !== "object") {
        return null;
      }

      const p = payload as {
        eventId?: unknown;
        e_id?: unknown;
      };

      if (typeof p.eventId === "string" && p.eventId.trim()) {
        return p.eventId;
      }

      if (typeof p.e_id === "string" && p.e_id.trim()) {
        return p.e_id;
      }

      return null;
    };

    const stopAndClearScanner = async (scanner: Html5Qrcode | null) => {
      if (!scanner) return;

      try {
        const state = scanner.getState();
        if (
          state === Html5QrcodeScannerState.SCANNING ||
          state === Html5QrcodeScannerState.PAUSED
        ) {
          await scanner.stop();
        }
      } catch {
        // Ignore stop errors during teardown.
      }

      try {
        await scanner.clear();
      } catch {
        // Ignore clear errors during teardown.
      }
    };

    if (!window.isSecureContext) {
      setCameraError(
        "Camera needs HTTPS or localhost. Open this app on a secure origin.",
      );
      setIsStartingCamera(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("This browser does not support camera access.");
      setIsStartingCamera(false);
      return;
    }

    const startScanner = async () => {
      setIsStartingCamera(true);
      setCameraError(null);
      const scanner = new Html5Qrcode("reader", false);
      scannerRef.current = scanner;

      const scanBoxSize = Math.min(
        280,
        Math.max(180, Math.floor(window.innerWidth * 0.62)),
      );

      const config = {
        fps: 10,
        qrbox: { width: scanBoxSize, height: scanBoxSize },
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      };

      const onScanSuccess = async (decodedText: string) => {
        if (isProcessingRef.current) return;

        isProcessingRef.current = true;
        scanner.pause(true);

        let result = { success: false, message: "Unrecognized QR Code" };
        let isValidJson = true;
        let payload: unknown;
        try {
          payload = JSON.parse(decodedText);
        } catch {
          isValidJson = false;
        }

        if (isValidJson) {
          try {
            const scannedRegistrationId =
              getRegistrationIdFromPayload(payload);
            const scannedEventId = getEventIdFromPayload(payload);

            if (!scannedRegistrationId) {
              result = { success: false, message: "Invalid QR Format" };
            } else if (scannedEventId && scannedEventId !== eventId) {
              result = {
                success: false,
                message: "This ticket belongs to a different event.",
              };
            } else {
              result = await processScan(eventId, scannedRegistrationId);
            }
          } catch (error) {
            console.error("Ticket scan failed", error);
            result = {
              success: false,
              message: "Unable to process this ticket. Please try again.",
            };
          }
        }

        if (isUnmounted) {
          isProcessingRef.current = false;
          return;
        }

        setScanResult(result);

        if (resumeTimeoutRef.current) {
          clearTimeout(resumeTimeoutRef.current);
        }

        resumeTimeoutRef.current = setTimeout(() => {
          if (!isUnmounted) {
            setScanResult(null);
          }
          isProcessingRef.current = false;
          scanner.resume();
        }, isKiosk ? 3000 : 2500);
      };

      try {
        await scanner.start(
          { facingMode: "environment" },
          config,
          onScanSuccess,
          () => {
            // Ignore background frame decode failures.
          },
        );
      } catch (initialStartError) {
        try {
          const cameras = await Html5Qrcode.getCameras();
          if (!cameras.length) {
            throw new Error("No camera found");
          }

          await scanner.start(
            { deviceId: { exact: cameras[0].id } },
            config,
            onScanSuccess,
            () => {
              // Ignore background frame decode failures.
            },
          );
        } catch (fallbackError) {
          if (!isUnmounted) {
            setCameraError(
              getCameraErrorMessage(initialStartError, fallbackError),
            );
          }
        }
      }

      if (!isUnmounted) {
        setIsStartingCamera(false);
      } else {
        await stopAndClearScanner(scanner);
        if (scannerRef.current === scanner) {
          scannerRef.current = null;
        }
      }
    };

    const startPromise = startScanner();
    startPromiseRef.current = startPromise;

    // Cleanup function when the component unmounts (leaving the page)
    return () => {
      isUnmounted = true;

      if (resumeTimeoutRef.current) {
        clearTimeout(resumeTimeoutRef.current);
        resumeTimeoutRef.current = null;
      }

      const scannerAtCleanup = scannerRef.current;
      scannerRef.current = null;

      void (async () => {
        try {
          await startPromiseRef.current;
        } catch {
          // Ignore start errors during teardown.
        }
        await stopAndClearScanner(scannerAtCleanup);
      })();
    };
  }, [eventId, isKiosk, retryCount]);

  return (
    <div
      className={
        isKiosk
          ? "fixed inset-0 z-50 flex min-h-screen w-full flex-col items-center gap-5 overflow-y-auto bg-slate-950 p-4 text-white sm:justify-center sm:p-8"
          : "mx-auto flex w-full max-w-md flex-col gap-4 px-2 sm:px-0"
      }
    >
      {isKiosk && (
        <div className="flex w-full max-w-2xl items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold sm:text-2xl">
              {eventTitle ?? "Self-service check-in"}
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Hold your ticket QR code in front of the camera.
            </p>
          </div>
          {onChangeEvent && (
            <button
              type="button"
              onClick={onChangeEvent}
              className="shrink-0 rounded-lg border border-slate-500 px-3 py-2 text-sm font-medium hover:bg-slate-800"
            >
              Change event
            </button>
          )}
        </div>
      )}

      <div
        id="reader"
        className={`min-h-[260px] w-full overflow-hidden rounded-xl bg-black shadow-sm sm:min-h-[320px] ${
          isKiosk ? "max-w-2xl" : ""
        } [&>div]:!w-full [&_canvas]:h-full [&_canvas]:w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover`}
      ></div>

      {cameraError && (
        <div className="flex flex-col gap-3">
          <div className="rounded-lg bg-amber-600 p-4 text-center text-sm font-semibold text-white shadow-lg sm:text-base">
            {cameraError}
          </div>
          <button
            type="button"
            onClick={restartCamera}
            className={`w-full rounded-lg px-4 py-2 font-medium text-white transition-colors hover:bg-slate-700 sm:w-auto ${
              isKiosk ? "bg-slate-700" : "bg-slate-800"
            }`}
          >
            Retry Camera
          </button>
        </div>
      )}

      {isStartingCamera && !cameraError && (
        <div className="rounded-lg bg-slate-100 p-3 text-center text-sm font-medium text-slate-700 sm:text-base">
          Starting camera...
        </div>
      )}

      {scanResult && (
        <div
          role="status"
          aria-live="assertive"
          className={
            isKiosk
              ? `fixed inset-0 z-[60] flex flex-col items-center justify-center p-8 text-center text-white ${
                  scanResult.success ? "bg-green-700" : "bg-red-700"
                }`
              : `rounded-lg p-4 text-center text-sm font-bold text-white shadow-lg transition-all sm:text-base ${
                  scanResult.success ? "bg-green-600" : "bg-red-600"
                }`
          }
        >
          {isKiosk && (
            <span className="mb-4 text-6xl" aria-hidden="true">
              {scanResult.success ? "✓" : "×"}
            </span>
          )}
          <span className={isKiosk ? "text-3xl font-bold sm:text-5xl" : ""}>
            {scanResult.message}
          </span>
        </div>
      )}
    </div>
  );
}
