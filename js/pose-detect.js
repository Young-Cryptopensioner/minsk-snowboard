// Обёртка над MediaPipe Pose Landmarker. Работает и в воркере, и в основном потоке.
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export async function createDetector(inWorker) {
  const { FilesetResolver, PoseLandmarker } = await import(`${CDN}/vision_bundle.mjs`);
  const files = await FilesetResolver.forVisionTasks(`${CDN}/wasm`, inWorker);
  const make = (delegate) => PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numPoses: 1,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  let lm, delegate = 'GPU';
  try { lm = await make('GPU'); } catch { delegate = 'CPU'; lm = await make('CPU'); }
  let last = 0;
  return {
    delegate,
    detect(img, t) {
      last = Math.max(last + 1, Math.round(t)); // время обязано расти
      const r = lm.detectForVideo(img, last), p = r.landmarks[0];
      const out = p ? p.map((q) => [q.x, q.y, q.visibility ?? 1]) : null;
      r.close?.();
      return out;
    },
  };
}
