"use client";

import { useEffect, useState } from "react";
import { PIXEL_BUDGET, gpuFamily, previousDeviceDiag, recommendedQuality, renderPixelRatio, touchFirst } from "@/game/three/quality";

type Row = [string, string];

/**
 * What this device's browser reports to the game's renderer, on one page: for comparing a device that crashes
 * with one that doesn't. Nothing is sent anywhere; the visitor can read it out or screenshot it.
 */
export default function DiagnosticsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    const out: Row[] = [];
    const nav = navigator as Navigator & { deviceMemory?: number; hardwareConcurrency?: number };
    const dpr = window.devicePixelRatio || 1;
    out.push(["Screen (CSS px)", `${screen.width} × ${screen.height}`], ["Window (CSS px)", `${innerWidth} × ${innerHeight}`], ["Device pixel ratio", String(dpr)]);
    out.push(["Device memory", nav.deviceMemory !== undefined ? `${nav.deviceMemory} GB (as reported)` : "not reported by this browser"], ["CPU threads", String(nav.hardwareConcurrency ?? "not reported")]);
    out.push(["Touch-first", touchFirst({ primaryCoarse: matchMedia("(pointer: coarse)").matches, anyFine: matchMedia("(any-pointer: fine)").matches }) ? "yes" : "no"]);
    // Why a touch tablet can read "no": a pen, keyboard trackpad or mouse also counts as a fine pointer.
    out.push(["Primary pointer", matchMedia("(pointer: coarse)").matches ? "touch" : matchMedia("(pointer: fine)").matches ? "fine (mouse, trackpad or pen)" : "none"], ["Fine pointer also present", matchMedia("(any-pointer: fine)").matches ? "yes (pen, mouse or trackpad)" : "no"]);
    let renderer = "";
    try {
      const c = document.createElement("canvas");
      const gl2 = c.getContext("webgl2");
      const gl = (gl2 || c.getContext("webgl")) as WebGLRenderingContext | null;
      if (!gl) out.push(["WebGL", "not available: the game uses its 2D map instead"]);
      else {
        const info = gl.getExtension("WEBGL_debug_renderer_info");
        renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
        out.push(["WebGL", gl2 ? "WebGL 2" : "WebGL 1 only"], ["GPU", renderer], ["GPU family", gpuFamily(renderer)]);
        out.push(["Largest texture", `${gl.getParameter(gl.MAX_TEXTURE_SIZE)} px`], ["Largest canvas", (gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array).join(" × ")], ["Anti-aliasing samples", String(gl2 ? gl2.getParameter(gl2.MAX_SAMPLES) : "n/a")]);
        out.push(["Parallel shader compile", gl.getExtension("KHR_parallel_shader_compile") ? "yes" : "no"]);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    } catch (e) {
      out.push(["WebGL", `error: ${String(e)}`]);
    }
    const soft = /swiftshader|llvmpipe|software/i.test(renderer);
    const tier = recommendedQuality(soft);
    const r = renderPixelRatio(tier, dpr, innerWidth, innerHeight);
    out.push(["Graphics tier PHLife picks", tier], ["Canvas density at that tier", `${r.toFixed(2)} (budget ${PIXEL_BUDGET[tier]} MP)`], ["Canvas size at that tier", `${Math.round(innerWidth * r)} × ${Math.round(innerHeight * r)}`]);
    const prev = previousDeviceDiag();
    // Written only by the game (not the welcome-page city), when a load starts: the tier the last load ran at,
    // whether it finished or not.
    if (prev.quality) out.push(["Last game load on this device", `${prev.quality}, ${prev.mp ?? "?"} MP canvas, density ${prev.dpr ?? "?"}`]);
    setRows(out);
  }, []);
  return (
    <main className="legal">
      <nav aria-label="Diagnostics">
        <a href="/">PHLife</a>
        <a href="/report">Report a problem</a>
      </nav>
      <h1>Device check</h1>
      <p className="hint">What this browser tells PHLife&apos;s 3D renderer. Nothing on this page is sent anywhere. If the game crashes on this device, a screenshot of this page helps us fix it.</p>
      {rows === null ? (
        <p role="status">Checking…</p>
      ) : (
        <table className="diag">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k}>
                <th scope="row">{k}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
