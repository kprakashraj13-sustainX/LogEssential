import { useEffect, useRef } from "react";
import { usePrefs } from "@/hooks/usePreferences";
// Orthographic projection of an abstract woven data sphere. No event geography.
export default function CyberBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { mode, still } = usePrefs();
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!;
    const small = window.innerWidth < 720,
      memory = (navigator as Navigator & { deviceMemory?: number })
        .deviceMemory,
      low =
        small ||
        (memory !== undefined && memory <= 4) ||
        navigator.hardwareConcurrency <= 4,
      full = mode === "Cinematic" && !still;
    let seed = 71;
    function random() {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    }
    const stars = Array.from({ length: full ? 120 : 48 }, () => [
      random(),
      random(),
      random(),
    ]);
    let frame = 0,
      active = false,
      last = 0,
      time = 0,
      x = 0,
      y = 0,
      tx = 0,
      ty = 0;
    const w = 900,
      c = 450,
      r = 274;
    canvas.width = canvas.height = small ? 640 : full && !low ? 1370 : 960;
    ctx.scale(canvas.width / w, canvas.width / w);
    const fog = ctx.createRadialGradient(c, c, 150, c, c, 423);
    fog.addColorStop(0, "#00ff9912");
    fog.addColorStop(0.52, "#00ff9b10");
    fog.addColorStop(1, "#00ff9400");
    function point(lat: number, lon: number, rad = r) {
      const a = lon + time * 0.07 + x;
      const z = Math.cos(a) * Math.cos(lat),
        p = Math.sin(a) * Math.cos(lat),
        q = Math.sin(lat);
      const t = 0.3 + y;
      const h = q * Math.cos(t) - z * Math.sin(t);
      return [
        c + rad * (0.935 * p + 0.355 * h),
        c + rad * (0.935 * h - 0.355 * p),
        z * Math.cos(t) + q * Math.sin(t),
      ];
    }
    function dot(a: number, b: number, size: number, color: string) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(a, b, size, 0, Math.PI * 2);
      ctx.fill();
    }
    // Keep the sphere in model space. Per-frame work is one camera rotation
    // and projection of the visible hemisphere, without allocating per point.
    const rows = low ? (full ? 66 : 54) : full ? 102 : 78;
    const points = new Float32Array(rows * rows * 2 * 5);
    const colors = ["#79ffcf", "#00ed97", "#00bbbf"];
    let length = 0;
    for (let i = 1; i < rows; i++) {
      const lat = (i * Math.PI) / rows - Math.PI / 2;
      const cols = Math.ceil(rows * 2 * Math.cos(lat));
      for (let j = 0; j < cols; j++) {
        const lon = (j * Math.PI * 2) / cols;
        const wave =
          Math.sin(lon * 5 + lat * 3) +
          0.6 * Math.cos(12 * lat - 2 * lon) +
          0.31 * Math.sin(21 * lon + lat * 7);
        const angle = lat + wave * 0.04;
        points[length++] = Math.sin(lon) * Math.cos(angle);
        points[length++] = Math.cos(lon) * Math.cos(angle);
        points[length++] = Math.sin(angle);
        points[length++] = wave;
        points[length++] = 0.48 + Math.min(0.52, Math.abs(wave) * 0.34);
      }
    }
    function draw() {
      ctx.clearRect(0, 0, w, w);
      dot(c, c, 425, "#00120c05");
      ctx.fillStyle = fog;
      ctx.fillRect(0, 0, w, w);
      for (const [a, b, q] of stars)
        dot((a * 900 + time * q * 3) % 900, b * 900, 1 + q, "#a8ffde68");
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(-0.34 + x);
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = ["#39ffbe22", "#98ffcf38", "#1bfaba44"][i];
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.setLineDash(i === 1 ? [2, 11] : []);
        ctx.arc(0, 0, [358, 330, 289][i], 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (let i = 0; i < 144; i++) {
        ctx.fillStyle = i % 12 ? "#68ffd665" : "#89ffdb";
        ctx.fillRect(0, 344, 1.3, i % 12 ? 4 : 14);
        ctx.rotate(Math.PI / 72);
      }
      ctx.restore();
      const aura = ctx.createRadialGradient(c, c, 40, c, c, r);
      aura.addColorStop(0, "#020f0d");
      aura.addColorStop(0.85, "#06372c");
      aura.addColorStop(0.98, "#0d6744");
      aura.addColorStop(1, "#46ffae94");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.fill();
      const yaw = time * 0.07 + x,
        cos = Math.cos(yaw),
        sin = Math.sin(yaw),
        tilt = Math.cos(0.3 + y),
        pitch = Math.sin(0.3 + y);
      for (let k = 0; k < length; k += 5) {
        const depth = points[k + 1] * cos - points[k] * sin;
        const z = depth * tilt + points[k + 2] * pitch;
        if (z < 0) continue;
        const p = points[k] * cos + points[k + 1] * sin,
          h = points[k + 2] * tilt - depth * pitch;
        const wave = points[k + 3],
          radius = r + (2 + wave) * 3;
        ctx.fillStyle = colors[wave > 0.45 ? 0 : wave > -0.35 ? 1 : 2];
        const size = (wave > 0.45 ? 2.95 : 1.55) * (1 + (0.45 - z) * 0.45);
        ctx.globalAlpha = points[k + 4];
        ctx.fillRect(
          c + radius * (0.935 * p + 0.355 * h),
          c + radius * (0.935 * h - 0.355 * p),
          size,
          size,
        );
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 9; i++) {
        const color = i % 3 === 0 ? "#34e2ff" : "#4cffb8";
        const orbit = (t: number) => {
          const a = 2 * Math.PI * t + i * 1.95,
            angle = i * 0.77 + 0.35 + x * 0.4;
          const u = (r + 50 + i * 5) * Math.cos(a),
            v = (74 + i * 11) * Math.sin(a);
          return [
            c + u * Math.cos(angle) + v * Math.sin(angle),
            c + v * Math.cos(angle) - u * Math.sin(angle),
          ];
        };
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        const phase = (time * 0.035 + i * 0.213) % 1;
        for (let j = 0; j <= 120; j++) {
          const [a, b] = orbit(phase - 0.47 + j * 0.004);
          if (!j) ctx.moveTo(a, b);
          else ctx.lineTo(a, b);
        }
        ctx.strokeStyle = color + "66";
        ctx.stroke();
        const [a, b] = orbit(phase);
        for (let j = 0; j < 16; j++) {
          const [p, q] = orbit(phase - j * 0.001);
          dot(p, q, 2 - j * 0.11, color);
        }
        dot(a, b, 16, color + "1c");
        dot(a, b, 8, color + "48");
        dot(a, b, 4, "white");
      }
      for (let i = 0; i < 11; i++) {
        const [a, b, z] = point(Math.sin(i * 7) * 1.2, i * 2.04);
        if (z < 0) continue;
        dot(a, b, 12, "#00ff9655");
        dot(a, b, 5, "#00ff94");
        dot(a, b, 2.4, "white");
      }
    }
    const frameInterval = 1000 / (full ? (low ? 30 : 60) : 22);
    function render(t: number) {
      if (t - last >= frameInterval - 1) {
        time += Math.min(75, t - last) / 1000;
        last = t;
        x += (tx - x) * 0.13;
        y += (ty - y) * 0.13;
        draw();
      }
      frame = requestAnimationFrame(render);
    }
    function sync() {
      cancelAnimationFrame(frame);
      if (!document.hidden && active && !still)
        frame = requestAnimationFrame(render);
    }
    const observer = new IntersectionObserver(([entry]) => {
      active = entry.isIntersecting;
      sync();
    });
    function move(e: PointerEvent) {
      const host = canvas.closest<HTMLElement>(".public");
      if (host && full)
        host.style.setProperty("--spot", e.clientX + "px " + e.clientY + "px");
      tx = (e.clientX / innerWidth - 0.5) * 0.65;
      ty = (e.clientY / innerHeight - 0.5) * 0.42;
    }
    draw();
    observer.observe(canvas);
    document.addEventListener("visibilitychange", sync);
    if (!still) window.addEventListener("pointermove", move);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pointermove", move);
    };
  }, [mode, still]);
  return (
    <div className="orb" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  );
}
