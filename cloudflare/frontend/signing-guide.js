// 署名画面の操作部分だけを描く。契約書や署名URLは画像に渡さない。
export function signingGuide(name) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = 'system-ui, "Hiragino Sans", "Yu Gothic", sans-serif';
  const ink = '#172a48';
  const red = '#da293c';
  const outline = '#f03649';

  // 長い氏名も省略せず、入力欄を縦に広げる。
  ctx.font = `700 26px ${font}`;
  const lines = [''];
  for (const { segment } of new Intl.Segmenter('ja').segment(name)) {
    if (ctx.measureText(lines.at(-1) + segment).width > 478) lines.push('');
    lines[lines.length - 1] += segment;
  }
  const extra = (lines.length - 1) * 36;
  const height = 658 + extra;
  canvas.width = 1320;
  canvas.height = height * 2;
  ctx.scale(2, 2);
  ctx.textBaseline = 'middle';

  function text(value, x, y, size, color = ink, weight = 600) {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }
  function box(x, y, w, h, radius, fill, stroke, width = 1) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  function step(number, y, label) {
    box(46, y - 17, 34, 34, 17, red);
    ctx.textAlign = 'center';
    text(number, 63, y, 21, '#fff', 700);
    ctx.textAlign = 'left';
    text(label, 96, y, 21, red, 700);
  }

  box(0, 0, 660, height, 0, '#f4f7fb');
  box(0, 0, 660, 76, 0, '#11264d');
  text('電子契約の署名手順', 30, 38, 28, '#fff', 700);
  ctx.textAlign = 'right';
  text('Minimal E-Contract', 630, 38, 17, '#d4e3ff');
  ctx.textAlign = 'left';
  text('契約書を確認し、PDFの下にある「署名の実行」に進みます。', 30, 111, 19);

  box(22, 144, 616, 490 + extra, 16, '#fff', '#d8e0ed');
  step('1', 184, '枠内のお名前をそのまま入力してください。');
  text('登録されている署名者名を正確に入力してください', 96, 226, 17);
  box(96, 249, 510, 60 + extra, 8, '#fff', outline, 3);
  lines.forEach((line, i) => text(line, 112, 279 + i * 36, 26, ink, 700));

  ctx.translate(0, extra);
  box(46, 335, 568, 1, 0, '#dce4ef');
  step('2', 374, '内容に同意する場合はチェックを入れてください。');
  box(96, 404, 408, 54, 8, '#fff', outline, 3);
  box(112, 421, 20, 20, 4, '#fff', '#68758a', 2);
  text('契約書の内容を確認し、同意します', 144, 431, 20);

  box(46, 484, 568, 1, 0, '#dce4ef');
  step('3', 523, '青いボタンを押すと署名が完了します。');
  box(96, 550, 218, 58, 11, '#fff', outline, 3);
  box(102, 556, 206, 46, 7, '#225ac7');
  text('署名して完了する', 125, 579, 20, '#fff', 700);

  return canvas;
}

export function downloadSigningGuide(name) {
  const link = document.createElement('a');
  const recipient = Array.from(name.replace(/[^\p{Letter}\p{Number}\p{Mark} ・-]/gu, '')).slice(0, 48).join('');
  link.download = `署名ガイド_${recipient}.png`;
  link.href = signingGuide(name).toDataURL('image/png');
  link.click();
}
