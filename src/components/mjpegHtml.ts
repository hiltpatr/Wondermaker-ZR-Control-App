const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Page that shows an MJPEG stream filling the view, with Fluidd's flip/rotation applied. */
export function mjpegHtml(url: string, flipH?: boolean, flipV?: boolean, rotation = 0): string {
  const flips = `${flipH ? 'scaleX(-1) ' : ''}${flipV ? 'scaleY(-1)' : ''}`.trim() || 'none';
  const quarter = rotation === 90 || rotation === 270;
  const wrap = quarter
    ? `position:absolute;top:50%;left:50%;width:100vh;height:100vw;transform:translate(-50%,-50%) rotate(${rotation}deg);`
    : rotation === 180
      ? 'width:100%;height:100%;transform:rotate(180deg);'
      : 'width:100%;height:100%;';
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}
.w{${wrap}}img{width:100%;height:100%;object-fit:contain;transform:${flips}}</style></head>
<body><div class="w"><img src="${esc(url)}"></div></body></html>`;
}
