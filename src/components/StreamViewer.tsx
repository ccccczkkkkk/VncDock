import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Clipboard,
  LoaderCircle,
  Maximize2,
  Minimize2,
  RefreshCw,
  Scan,
  Unplug,
} from "lucide-react";
import { useI18n } from "../i18n";
import { Machine, NativeStreamInfo, normalizeDisplayOptions } from "../model";
import {
  decodeServerMessage,
  domButtonsToProtocolMask,
  domKeyToX11Keysym,
  encodeClipboardText,
  encodeKeyEvent,
  encodePointerEvent,
  encodeRequestKeyframe,
  parseAvcCodecFromAnnexB,
} from "../streamProto";

export function StreamViewer({
  stream,
  machine,
  onDisconnect,
}: {
  stream: NativeStreamInfo;
  machine: Machine;
  onDisconnect: () => void;
}) {
  const { t } = useI18n();
  const displayOpts = normalizeDisplayOptions(machine.displayOptions);

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const lastMoveAtRef = useRef(0);
  const wheelAccumRef = useRef(0);
  const lastClipboardRef = useRef("");
  const dimsRef = useRef({
    width: stream.width || 1280,
    height: stream.height || 720,
  });

  const [dims, setDims] = useState({
    width: stream.width || 1280,
    height: stream.height || 720,
  });
  const [scaleMode, setScaleMode] = useState<"native" | "fit">(
    displayOpts.dpiScaleMode === "native" ? "native" : "fit",
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [status, setStatus] = useState<"connecting" | "waiting" | "live" | "error">(
    typeof VideoDecoder === "undefined" ? "error" : "connecting",
  );
  const [errorText, setErrorText] = useState(
    typeof VideoDecoder === "undefined" ? t("stream.noWebCodecs") : "",
  );
  const [stats, setStats] = useState({ fps: 0, kbps: 0 });

  // Sync fullscreen state & optional start-in-fullscreen
  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    if (displayOpts.fullScreen && rootRef.current?.requestFullscreen) {
      rootRef.current.requestFullscreen().catch(() => {});
    }
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      if (document.fullscreenElement === rootRef.current) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [displayOpts.fullScreen]);

  // WebSocket + WebCodecs VideoDecoder pipeline
  useEffect(() => {
    if (typeof VideoDecoder === "undefined") {
      setStatus("error");
      setErrorText(t("stream.noWebCodecs"));
      return;
    }

    let disposed = false;
    let decoder: VideoDecoder | null = null;
    let configuredCodec = "";
    let gotKeyframe = false;
    let frameCount = 0;
    let byteCount = 0;

    const statsTimer = window.setInterval(() => {
      setStats({
        fps: frameCount,
        kbps: Math.round(byteCount / 1024),
      });
      frameCount = 0;
      byteCount = 0;
    }, 1000);

    const ensureDecoder = (codec: string) => {
      if (decoder && decoder.state === "configured" && configuredCodec === codec) {
        return true;
      }
      if (decoder && decoder.state !== "closed") {
        try {
          decoder.close();
        } catch {
          // ignore
        }
      }
      try {
        decoder = new VideoDecoder({
          output: (frame) => {
            try {
              const canvas = canvasRef.current;
              if (!canvas) return;
              const fw = frame.displayWidth || frame.codedWidth;
              const fh = frame.displayHeight || frame.codedHeight;
              if (fw > 0 && fh > 0) {
                if (canvas.width !== fw || canvas.height !== fh) {
                  canvas.width = fw;
                  canvas.height = fh;
                }
                if (
                  dimsRef.current.width !== fw ||
                  dimsRef.current.height !== fh
                ) {
                  dimsRef.current = { width: fw, height: fh };
                  setDims({ width: fw, height: fh });
                }
              }
              const ctx = canvas.getContext("2d");
              if (ctx) {
                ctx.drawImage(frame, 0, 0);
              }
              frameCount++;
              setStatus("live");
            } finally {
              frame.close();
            }
          },
          error: (err) => {
            if (!disposed) {
              gotKeyframe = false;
              configuredCodec = "";
              setErrorText(err.message || "VideoDecoder error");
              // Request a fresh keyframe to recover cleanly
              if (wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(encodeRequestKeyframe());
              }
            }
          },
        });
        decoder.configure({
          codec,
          optimizeForLatency: true,
        });
        configuredCodec = codec;
        return true;
      } catch (e) {
        if (!disposed) {
          setStatus("error");
          setErrorText(e instanceof Error ? e.message : String(e));
        }
        return false;
      }
    };

    const ws = new WebSocket(stream.wsUrl);
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;

    ws.onopen = () => {
      if (disposed) return;
      setStatus("waiting");
      setErrorText("");
      ws.send(encodeRequestKeyframe());
    };

    ws.onmessage = (ev) => {
      if (disposed || !(ev.data instanceof ArrayBuffer)) return;
      byteCount += ev.data.byteLength;
      const msg = decodeServerMessage(ev.data);
      if (!msg) return;

      if (msg.type === "hello") {
        if (msg.hello.width > 0 && msg.hello.height > 0) {
          dimsRef.current = {
            width: msg.hello.width,
            height: msg.hello.height,
          };
          setDims({ width: msg.hello.width, height: msg.hello.height });
        }
        return;
      }

      if (msg.type === "error") {
        setStatus("error");
        setErrorText(msg.message);
        return;
      }

      if (msg.type === "clipboard") {
        if (msg.text && msg.text !== lastClipboardRef.current) {
          lastClipboardRef.current = msg.text;
          navigator.clipboard?.writeText(msg.text).catch(() => {});
        }
        return;
      }

      if (msg.type === "frame") {
        if (!gotKeyframe) {
          if (!msg.keyframe) return;
          gotKeyframe = true;
        }
        const detectedCodec =
          (msg.keyframe ? parseAvcCodecFromAnnexB(msg.data) : null) ||
          configuredCodec ||
          "avc1.42001f";
        if (!ensureDecoder(detectedCodec)) return;
        if (!decoder || decoder.state !== "configured") return;

        // Drop non-keyframe if decoder queue backs up to keep latency low
        if (!msg.keyframe && decoder.decodeQueueSize > 3) {
          return;
        }
        try {
          decoder.decode(
            new EncodedVideoChunk({
              type: msg.keyframe ? "key" : "delta",
              timestamp: msg.timestampUs,
              data: msg.data,
            }),
          );
        } catch {
          gotKeyframe = false;
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(encodeRequestKeyframe());
          }
        }
      }
    };

    ws.onerror = () => {
      if (!disposed) {
        setStatus("error");
        setErrorText(t("stream.disconnected"));
      }
    };

    ws.onclose = () => {
      if (!disposed) {
        setStatus((prev) => (prev === "error" ? prev : "error"));
        setErrorText((prev) => prev || t("stream.disconnected"));
      }
    };

    return () => {
      disposed = true;
      window.clearInterval(statsTimer);
      wsRef.current = null;
      try {
        ws.close();
      } catch {
        // ignore
      }
      if (decoder && decoder.state !== "closed") {
        try {
          decoder.close();
        } catch {
          // ignore
        }
      }
    };
  }, [stream.wsUrl]);

  async function pushLocalClipboard(force = false) {
    if (displayOpts.viewOnly) return;
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      const text = await navigator.clipboard?.readText();
      if (!text) return;
      if (force || text !== lastClipboardRef.current) {
        lastClipboardRef.current = text;
        ws.send(encodeClipboardText(text));
      }
    } catch {
      // Clipboard read may be denied when unfocused
    }
  }

  // Sync local clipboard when viewer regains focus
  useEffect(() => {
    const onFocus = () => {
      void pushLocalClipboard(false);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [displayOpts.viewOnly]);

  // Non-passive wheel listener to prevent macOS/Windows/Linux local container scroll & rubber-banding
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (displayOpts.viewOnly) return;
      const ws = wsRef.current;
      const canvas = canvasRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      // Normalize deltaMode (0 = px, 1 = lines, 2 = pages) and accumulate small trackpad deltas
      const dy =
        e.deltaMode === 1
          ? e.deltaY * 16
          : e.deltaMode === 2
            ? e.deltaY * 120
            : e.deltaY;
      wheelAccumRef.current += dy;
      const threshold = 14;
      if (Math.abs(wheelAccumRef.current) < threshold) return;

      const steps = Math.trunc(wheelAccumRef.current / threshold);
      wheelAccumRef.current -= steps * threshold;
      const wheel = steps < 0 ? 120 : -120;
      const rx = ((e.clientX - rect.left) / rect.width) * dimsRef.current.width;
      const ry = ((e.clientY - rect.top) / rect.height) * dimsRef.current.height;
      const mask = domButtonsToProtocolMask(e.buttons);
      ws.send(encodePointerEvent(mask, rx, ry, wheel));
    };

    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [displayOpts.viewOnly]);

  // Keyboard capture
  useEffect(() => {
    if (displayOpts.viewOnly) return;

    const sendKey = (down: boolean, e: KeyboardEvent) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const keysym = domKeyToX11Keysym(e);
      if (keysym === null) return;
      e.preventDefault();
      e.stopPropagation();
      if (down && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
        void pushLocalClipboard(false).finally(() => {
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(encodeKeyEvent(true, keysym));
          }
        });
        return;
      }
      ws.send(encodeKeyEvent(down, keysym));
    };

    const onKeyDown = (e: KeyboardEvent) => sendKey(true, e);
    const onKeyUp = (e: KeyboardEvent) => sendKey(false, e);

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [displayOpts.viewOnly]);

  function sendPointer(
    clientX: number,
    clientY: number,
    buttons: number,
    wheel = 0,
    throttleMove = false,
  ) {
    if (displayOpts.viewOnly) return;
    if (throttleMove) {
      const now = performance.now();
      if (now - lastMoveAtRef.current < 16) return;
      lastMoveAtRef.current = now;
    }
    const ws = wsRef.current;
    const canvas = canvasRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rx = ((clientX - rect.left) / rect.width) * dimsRef.current.width;
    const ry = ((clientY - rect.top) / rect.height) * dimsRef.current.height;
    const mask = domButtonsToProtocolMask(buttons);
    ws.send(encodePointerEvent(mask, rx, ry, wheel));
  }

  function requestKeyframe() {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(encodeRequestKeyframe());
    }
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      rootRef.current?.requestFullscreen?.().catch(() => {});
    }
  }

  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const canvasStyle =
    scaleMode === "native"
      ? {
          width: `${Math.round(dims.width / dpr)}px`,
          height: `${Math.round(dims.height / dpr)}px`,
        }
      : undefined;

  return (
    <div className="stream-overlay" ref={rootRef}>
      <header className="stream-toolbar">
        <div className="stream-toolbar-left">
          <span className={`stream-dot ${status === "live" ? "live" : ""}`} />
          <strong className="stream-title">{stream.machineName}</strong>
          {displayOpts.viewOnly && (
            <span className="stream-badge">{t("stream.viewOnlyBadge")}</span>
          )}
          <span className="stream-stats">
            {dims.width}×{dims.height}
            {status === "live"
              ? ` · ${stats.fps} fps · ${stats.kbps} KB/s`
              : ""}
          </span>
        </div>

        <div className="stream-toolbar-actions">
          <button
            type="button"
            className={`stream-btn ${scaleMode === "native" ? "active" : ""}`}
            onClick={() =>
              setScaleMode((m) => (m === "native" ? "fit" : "native"))
            }
          >
            <Scan size={14} />
            {scaleMode === "native"
              ? t("stream.scaleNative")
              : t("stream.scaleFit")}
          </button>
          <button
            type="button"
            className="stream-btn"
            onClick={toggleFullscreen}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            {isFullscreen
              ? t("stream.exitFullscreen")
              : t("stream.fullscreen")}
          </button>
          {!displayOpts.viewOnly && (
            <button
              type="button"
              className="stream-btn"
              onClick={() => void pushLocalClipboard(true)}
            >
              <Clipboard size={14} />
              {t("stream.syncClipboard")}
            </button>
          )}
          <button
            type="button"
            className="stream-btn"
            onClick={requestKeyframe}
          >
            <RefreshCw size={14} />
            {t("stream.refreshFrame")}
          </button>
          <button
            type="button"
            className="stream-btn danger"
            onClick={onDisconnect}
          >
            <Unplug size={14} />
            {t("stream.disconnect")}
          </button>
        </div>
      </header>

      <div className={`stream-stage ${scaleMode}`} ref={stageRef}>
        <canvas
          ref={canvasRef}
          className={`stream-canvas ${scaleMode}`}
          style={canvasStyle}
          width={dims.width}
          height={dims.height}
          onContextMenu={(e) => e.preventDefault()}
          onMouseMove={(e) =>
            sendPointer(e.clientX, e.clientY, e.buttons, 0, true)
          }
          onMouseDown={(e) => {
            e.preventDefault();
            sendPointer(e.clientX, e.clientY, e.buttons);
          }}
          onMouseUp={(e) => {
            e.preventDefault();
            sendPointer(e.clientX, e.clientY, e.buttons);
          }}
        />

        {status !== "live" && (
          <div className="stream-status-overlay">
            {status === "error" ? (
              <>
                <AlertCircle size={26} />
                <p>{errorText || t("stream.disconnected")}</p>
                <button
                  type="button"
                  className="primary"
                  onClick={onDisconnect}
                >
                  {t("stream.disconnect")}
                </button>
              </>
            ) : (
              <>
                <LoaderCircle className="spin" size={24} />
                <p>
                  {status === "connecting"
                    ? t("stream.connecting")
                    : t("stream.waitingFrame")}
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
