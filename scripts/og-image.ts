import { join } from 'node:path';
import { root, screenshot } from './screenshot';

const WIDTH = 1200;
const HEIGHT = 630;
const CIRCLE_PX = 420;

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
:root {
  --ground: #0c0a0b;
  --pink: #dba3bd;
}
* { margin: 0; box-sizing: border-box; }
html, body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; }
body {
  display: grid;
  place-items: center;
  background: radial-gradient(120% 80% at 50% 30%, #151113 0%, #0a0809 70%) var(--ground);
}
.circle {
  width: ${CIRCLE_PX}px;
  height: ${CIRCLE_PX}px;
  border: 3px solid color-mix(in srgb, var(--pink) 55%, var(--ground));
  border-radius: 50%;
  background: radial-gradient(
    circle,
    color-mix(in srgb, var(--pink) 22%, transparent) 0%,
    color-mix(in srgb, var(--pink) 6%, transparent) 72%
  );
  box-shadow: 0 0 120px color-mix(in srgb, var(--pink) 6%, transparent);
}
</style>
</head>
<body>
<div class="circle"></div>
</body>
</html>
`;

screenshot({ html, width: WIDTH, height: HEIGHT, outputPath: join(root, 'public/og-image.png') });
