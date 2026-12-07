import { join } from 'node:path';
import { root, screenshot } from './screenshot';

const SIZE = 512;
const RING_PX = 328;
const STROKE_PX = 36;

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
* { margin: 0; box-sizing: border-box; }
html, body { width: ${SIZE}px; height: ${SIZE}px; overflow: hidden; }
body {
  display: grid;
  place-items: center;
  background: #0c0a0b;
}
.ring {
  width: ${RING_PX}px;
  height: ${RING_PX}px;
  border: ${STROKE_PX}px solid #f9a8d4;
  border-radius: 50%;
}
</style>
</head>
<body>
<div class="ring"></div>
</body>
</html>
`;

screenshot({
  html,
  width: SIZE,
  height: SIZE,
  outputPath: join(root, 'public/maskable-icon-512x512.png'),
});
