import { useEffect, useRef, useState, type PointerEvent } from "react";
import { uid, type Send } from "./net";
type Stroke = {
  id?: string;
  owner?: string;
  color?: string;
  points: number[][];
};
export function DrawingCanvas({
  strokes = [],
  enabled = false,
  live = false,
  singleStroke = false,
  onStroke,
  onChange,
  highlight,
}: {
  strokes?: Stroke[];
  enabled?: boolean;
  live?: boolean;
  singleStroke?: boolean;
  onStroke?: Send;
  onChange?: (strokes: Stroke[]) => void;
  highlight?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const active = useRef<Stroke | null>(null);
  const local = useRef<Stroke[]>([]);
  const queue = useRef<number[][]>([]);
  const busy = useRef(false);
  const pointer = useRef<number | null>(null);
  const [version, setVersion] = useState(0);
  const flush = async () => {
    if (
      busy.current ||
      !active.current ||
      queue.current.length === 0 ||
      !onStroke
    )
      return;
    const id = active.current.id,
      chunk = queue.current.splice(0, 32);
    busy.current = true;
    try {
      await onStroke({ type: "stroke", strokeId: id, points: chunk });
    } catch {
      queue.current = [];
    } finally {
      busy.current = false;
    }
  };
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void flush(), 50);
    return () => clearInterval(t);
  }, [live, onStroke]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const draw = () => {
      const r = canvas.getBoundingClientRect(),
        ratio = Math.min(devicePixelRatio || 1, 2);
      canvas.width = r.width * ratio;
      canvas.height = r.width * ratio;
      ctx.fillStyle = "#faf8f2";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = canvas.width * 0.006;
      for (const s of [
        ...strokes,
        ...(!live ? local.current : []),
        ...(active.current ? [active.current] : []),
      ]) {
        ctx.globalAlpha = highlight && s.owner !== highlight ? 0.08 : 1;
        ctx.strokeStyle = s.color || "#24344f";
        ctx.beginPath();
        s.points.forEach(([x, y], i) =>
          i
            ? ctx.lineTo(x * canvas.width, y * canvas.height)
            : ctx.moveTo(x * canvas.width, y * canvas.height),
        );
        if (s.points.length === 1) {
          const [x, y] = s.points[0];
          ctx.lineTo(x * canvas.width + 0.1, y * canvas.height + 0.1);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [strokes, version, live, highlight]);
  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.round(
        Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 1000,
      ) / 1000,
      Math.round(
        Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * 1000,
      ) / 1000,
    ];
  };
  const finish = async (pointerId: number) => {
    if (!active.current || pointer.current !== pointerId) return;
    pointer.current = null;
    const stroke = active.current;
    if (live) {
      while (queue.current.length || busy.current) {
        await flush();
        if (busy.current) await new Promise((r) => setTimeout(r, 10));
      }
      if (singleStroke) await onStroke?.({ type: "endTurn" });
    } else {
      local.current.push(stroke);
      onChange?.([...local.current]);
    }
    active.current = null;
    setVersion((v) => v + 1);
  };
  return (
    <div className="canvas-wrap">
      <canvas
        ref={ref}
        aria-label={enabled ? "مساحة الرسم باللمس" : "الرسمة"}
        className={enabled ? "drawing active" : "drawing"}
        onPointerDown={(e) => {
          if (
            !enabled ||
            active.current ||
            local.current.length >= 40 ||
            (!live &&
              local.current.reduce((n, s) => n + s.points.length, 0) >= 2500)
          )
            return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointer.current = e.pointerId;
          const p = point(e);
          active.current = { id: uid(), points: [p] };
          if (live) queue.current = [p];
          setVersion((v) => v + 1);
        }}
        onPointerMove={(e) => {
          if (
            !enabled ||
            !active.current ||
            pointer.current !== e.pointerId ||
            active.current.points.length >= 1000 ||
            (!live &&
              local.current.reduce((n, s) => n + s.points.length, 0) +
                active.current.points.length >=
                2500)
          )
            return;
          const p = point(e),
            last = active.current.points.at(-1)!;
          if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.002) return;
          active.current.points.push(p);
          if (live) queue.current.push(p);
          setVersion((v) => v + 1);
        }}
        onPointerUp={(e) => void finish(e.pointerId)}
        onPointerCancel={(e) => void finish(e.pointerId)}
        onLostPointerCapture={(e) => void finish(e.pointerId)}
      />
      {!live && enabled && (
        <button
          className="quiet"
          onClick={() => {
            local.current.pop();
            onChange?.([...local.current]);
            setVersion((v) => v + 1);
          }}
        >
          تراجع عن آخر خط
        </button>
      )}
    </div>
  );
}
