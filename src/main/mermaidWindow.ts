import crypto from 'node:crypto';

export function mermaidWindowHtml(svg: string, theme?: string) {
  const isDark = theme === 'dark' || theme === 'solarized-dark';
  const bgColor = isDark ? '#1e1e1e' : '#ffffff';
  const textColor = isDark ? '#d4d4d4' : '#333333';

  // Encode SVG safely for embedding and generate per-window CSP nonce
  const encodedSvg = Buffer.from(svg, 'utf-8').toString('base64');
  const nonce = crypto.randomBytes(16).toString('base64');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<title>Mermaid Diagram</title>
<style nonce="${nonce}">
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    background: ${bgColor};
    color: ${textColor};
    overflow: hidden;
    width: 100vw;
    height: 100vh;
    cursor: grab;
    user-select: none;
  }
  body.dragging { cursor: grabbing; }
  #container {
    position: absolute;
    top: 0; left: 0;
    width: max-content;
    transform-origin: 0 0;
  }
  #diagram img {
    display: block;
    max-width: none;
    max-height: none;
  }
  #controls {
    position: fixed;
    bottom: 16px;
    right: 16px;
    display: flex;
    gap: 8px;
    z-index: 100;
    opacity: 0.7;
    transition: opacity 0.2s;
  }
  #controls:hover { opacity: 1; }
  #controls button {
    width: 36px;
    height: 36px;
    border-radius: 6px;
    border: 1px solid ${isDark ? '#555' : '#ccc'};
    background: ${isDark ? '#333' : '#f0f0f0'};
    color: ${textColor};
    font-size: 18px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  #controls button:hover {
    background: ${isDark ? '#444' : '#e0e0e0'};
  }
  #zoom-level {
    font-size: 12px;
    color: ${textColor};
    opacity: 0.6;
    position: fixed;
    bottom: 20px;
    left: 16px;
  }
</style>
</head>
<body>
<div id="container">
  <div id="diagram"></div>
</div>
<div id="controls">
  <button id="zoom-in" title="Zoom In">+</button>
  <button id="zoom-out" title="Zoom Out">-</button>
  <button id="zoom-fit" title="Fit to Window">&#8635;</button>
</div>
<div id="zoom-level"></div>
<script nonce="${nonce}">
  const diagram = document.getElementById('diagram');
  const container = document.getElementById('container');
  const zoomLabel = document.getElementById('zoom-level');

  // SVG loaded as an image cannot execute embedded scripts.
  const image = document.createElement('img');
  image.draggable = false;
  image.addEventListener('load', fitToWindow);
  image.src = 'data:image/svg+xml;base64,${encodedSvg}';
  diagram.appendChild(image);

  let scale = 1;
  let panX = 0;
  let panY = 0;
  let isDragging = false;
  let startX = 0;
  let startY = 0;

  function updateTransform() {
    container.style.transform = 'translate(' + panX + 'px, ' + panY + 'px) scale(' + scale + ')';
    zoomLabel.textContent = Math.round(scale * 100) + '%';
  }

  function fitToWindow() {
    const svg = diagram.querySelector('img');
    if (!svg) return;
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    // Reset transform first to get natural size
    scale = 1; panX = 0; panY = 0;
    updateTransform();
    // Measure natural size (guard against pre-load zero dimensions)
    const naturalRect = svg.getBoundingClientRect();
    if (naturalRect.width <= 0 || naturalRect.height <= 0) return;
    const scaleX = Math.max(1, winW - 40) / naturalRect.width;
    const scaleY = Math.max(1, winH - 40) / naturalRect.height;
    scale = Math.min(scaleX, scaleY, 2);
    // Center
    const scaledW = naturalRect.width * scale;
    const scaledH = naturalRect.height * scale;
    panX = (winW - scaledW) / 2;
    panY = (winH - scaledH) / 2;
    updateTransform();
  }

  // Mouse wheel zoom
  window.addEventListener('wheel', function(e) {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    const newScale = Math.max(0.1, Math.min(10, scale * delta));
    // Zoom toward cursor
    const mouseX = e.clientX;
    const mouseY = e.clientY;
    panX = mouseX - (mouseX - panX) * (newScale / scale);
    panY = mouseY - (mouseY - panY) * (newScale / scale);
    scale = newScale;
    updateTransform();
  }, { passive: false });

  // Pan with mouse drag
  window.addEventListener('mousedown', function(e) {
    if (e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('#controls')) return;
    isDragging = true;
    startX = e.clientX - panX;
    startY = e.clientY - panY;
    document.body.classList.add('dragging');
  });
  window.addEventListener('mousemove', function(e) {
    if (!isDragging) return;
    panX = e.clientX - startX;
    panY = e.clientY - startY;
    updateTransform();
  });
  function endDrag() {
    isDragging = false;
    document.body.classList.remove('dragging');
  }
  window.addEventListener('mouseup', endDrag);
  window.addEventListener('blur', endDrag);

  // Button controls
  document.getElementById('zoom-in').addEventListener('click', function() {
    scale = Math.min(10, scale * 1.25);
    updateTransform();
  });
  document.getElementById('zoom-out').addEventListener('click', function() {
    scale = Math.max(0.1, scale * 0.8);
    updateTransform();
  });
  document.getElementById('zoom-fit').addEventListener('click', fitToWindow);

  // Keyboard controls (+/-/0/Esc)
  window.addEventListener('keydown', function(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || (e.shiftKey && e.key !== '+')) return;
    if (e.key === '+' || e.key === '=') {
      scale = Math.min(10, scale * 1.25);
      updateTransform();
    } else if (e.key === '-') {
      scale = Math.max(0.1, scale * 0.8);
      updateTransform();
    } else if (e.key === '0') {
      fitToWindow();
    } else if (e.key === 'Escape') {
      window.close();
    }
  });

  // Initial fit if already decoded
  if (image.complete && image.naturalWidth > 0) {
    fitToWindow();
  }

  // Re-fit on resize
  window.addEventListener('resize', fitToWindow);
</script>
</body>
</html>`;
}
