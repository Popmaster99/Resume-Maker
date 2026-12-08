import { useEffect, useRef, useState } from "react";
import { ResumeMatcher } from "../lib/matcher.js";
import { prefersReducedMotion } from "../lib/resume.js";

export default function Gauge({ value = 0, loading = false, label, caption }) {
  const [shown, setShown] = useState(value);
  const frame = useRef(0);
  const shownRef = useRef(value);

  useEffect(() => {
    cancelAnimationFrame(frame.current);
    if (loading) return undefined;
    const from = shownRef.current;
    const target = Math.max(0, Math.min(100, value));
    if (prefersReducedMotion() || from === target) {
      shownRef.current = target;
      setShown(target);
      return undefined;
    }
    const duration = Math.min(1300, 450 + Math.abs(target - from) * 10);
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = t < 1 ? from + (target - from) * eased : target;
      shownRef.current = next;
      setShown(next);
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [value, loading]);

  const rounded = Math.round(shown);
  const band = ResumeMatcher.bandFor(rounded);

  return (
    <figure className="gauge-card">
      <div
        className={"gauge" + (loading ? " is-loading" : "")}
        data-band={band}
        role="img"
        aria-label={label ? `${label}: ${loading ? "calculating" : rounded + " out of 100"}` : undefined}
      >
        <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
          <circle className="gauge__track" cx="60" cy="60" r="52" pathLength="100" />
          <circle
            className="gauge__fill"
            cx="60"
            cy="60"
            r="52"
            pathLength="100"
            style={{ strokeDasharray: `${loading ? 0 : shown} 100`, strokeOpacity: loading || shown < 0.4 ? 0 : 1 }}
          />
        </svg>
        <div className="gauge__label" aria-hidden="true">
          <span className="gauge__num">{loading ? "…" : rounded}</span>
          <span className="gauge__of">out of 100</span>
        </div>
      </div>
      {caption && <figcaption className="gauge-card__cap">{caption}</figcaption>}
    </figure>
  );
}
