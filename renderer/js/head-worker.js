// Finds the face in each camera picture and reports which way it points. Pictures never leave this file.
const face = new URL('../vendor/face/', self.location.href).href;
self.onmessage = async ({ data: { readable } }) => {
  try {
    const { FaceLandmarker } = await import(face + 'vision_bundle.mjs'), find = await FaceLandmarker.createFromOptions({ wasmLoaderPath: face + 'vision_wasm_internal.js', wasmBinaryPath: face + 'vision_wasm_internal.wasm' }, { baseOptions: { modelAssetPath: face + 'face_landmarker.task', delegate: 'CPU' }, runningMode: 'VIDEO', numFaces: 1, outputFacialTransformationMatrixes: true });
    postMessage({ ready: true }); const reader = readable.getReader(); let last = 0;
    for (;;) {
      const { done, value: frame } = await reader.read(); if (done) return;
      let r; const t0 = performance.now(), t = last = Math.max(last + 1, t0); try { r = find.detectForVideo(frame, t); } finally { frame.close(); }
      postMessage({ face: r.facialTransformationMatrixes[0]?.data || null, t: t / 1000, ms: performance.now() - t0 });
    }
  } catch (e) { postMessage({ error: e.message || String(e) }); }
};
