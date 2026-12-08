import { useEffect, useRef, useState } from "react";
import { cropPassportPhoto } from "../lib/resume.js";

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const DEFAULT_FRAME = { width: 240, height: 240 * (9 / 7) };

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export default function PhotoCropDialog({ open, source, onCancel, onApply }) {
  const dialogRef = useRef(null);
  const viewportRef = useRef(null);
  const dragRef = useRef(null);
  const [dims, setDims] = useState(null);
  const [frame, setFrame] = useState(DEFAULT_FRAME);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setDims(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setApplying(false);
  }, [open, source]);

  useEffect(() => {
    if (!source) return undefined;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setDims({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      if (!cancelled) setDims(null);
    };
    img.src = source;
    return () => {
      cancelled = true;
    };
  }, [source]);

  useEffect(() => {
    if (!open) return undefined;
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    const measure = () =>
      setFrame({ width: viewport.clientWidth || DEFAULT_FRAME.width, height: viewport.clientHeight || DEFAULT_FRAME.height });
    measure();
    if (!("ResizeObserver" in window)) return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [open]);

  const scale = dims ? Math.max(frame.width / dims.width, frame.height / dims.height) * zoom : 1;
  const displayWidth = dims ? dims.width * scale : 0;
  const displayHeight = dims ? dims.height * scale : 0;
  const limitX = Math.max(0, (displayWidth - frame.width) / 2);
  const limitY = Math.max(0, (displayHeight - frame.height) / 2);
  const shift = { x: clamp(offset.x, -limitX, limitX), y: clamp(offset.y, -limitY, limitY) };

  const startDrag = (event) => {
    if (!dims) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, ox: shift.x, oy: shift.y };
  };

  const moveDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    setOffset({
      x: clamp(drag.ox + event.clientX - drag.x, -limitX, limitX),
      y: clamp(drag.oy + event.clientY - drag.y, -limitY, limitY),
    });
  };

  const endDrag = (event) => {
    if (dragRef.current && dragRef.current.id === event.pointerId) {
      dragRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  const nudge = (event) => {
    const step = event.shiftKey ? 16 : 6;
    const moves = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (!move || !dims) return;
    event.preventDefault();
    setOffset((current) => ({
      x: clamp(current.x + move[0], -limitX, limitX),
      y: clamp(current.y + move[1], -limitY, limitY),
    }));
  };

  const apply = () => {
    if (!dims || applying) return;
    setApplying(true);
    const img = new Image();
    img.onload = () => {
      onApply(
        cropPassportPhoto(img, {
          width: dims.width,
          height: dims.height,
          frameWidth: frame.width,
          frameHeight: frame.height,
          zoom,
          offsetX: shift.x,
          offsetY: shift.y,
        })
      );
      setApplying(false);
    };
    img.onerror = () => setApplying(false);
    img.src = source;
  };

  return (
    <dialog
      className="dialog dialog--crop"
      ref={dialogRef}
      aria-labelledby="crop-title"
      aria-describedby="crop-hint"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClose={() => open && onCancel()}
    >
      <form
        method="dialog"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
      >
        <h2 id="crop-title">Crop your photo</h2>
        <p className="crop__hint" id="crop-hint">
          Drag to reposition, then zoom. Saved at 3.5 × 4.5 cm passport size for crisp printing.
        </p>

        <div
          className="crop__viewport"
          ref={viewportRef}
          tabIndex={0}
          role="group"
          aria-label="Photo crop area. Drag the photo or use the arrow keys to move it."
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={nudge}
        >
          {source && dims ? (
            <img
              className="crop__img"
              src={source}
              alt=""
              draggable={false}
              style={{
                width: displayWidth,
                height: displayHeight,
                transform: `translate(calc(-50% + ${shift.x}px), calc(-50% + ${shift.y}px))`,
              }}
            />
          ) : (
            <span className="crop__loading">Loading photo…</span>
          )}
          <span className="crop__grid" aria-hidden="true" />
        </div>

        <div className="field crop__zoom">
          <label>
            <span>Zoom</span>
            <input
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step="0.01"
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
            />
          </label>
        </div>

        <div className="dialog__actions">
          <button type="button" className="btn-outline" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn--sm" disabled={!dims || applying}>
            {applying ? "Saving…" : "Use photo"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
