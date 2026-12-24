import { createDetector } from './pose-detect.js';
let det;
createDetector(true).then(
  (d) => { det = d; postMessage({ ready: d.delegate }); },
  (e) => postMessage({ fail: String(e && e.message || e) }),
);
onmessage = ({ data: { img, t } }) => {
  try { postMessage({ pose: det.detect(img, t), t }); } catch (e) { postMessage({ fail: String(e && e.message || e) }); }
  img.close();
};
