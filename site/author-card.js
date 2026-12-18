import { encode } from 'uqr';

const ink = '#14284b';
const blue = '#215be0';
const font = '"Avenir Next", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';

// Wrap on word boundaries first, then split long package names and CJK runs.
function wrap(ctx, text, width, maxLines) {
  const lines = [];
  let line = '';
  for (const token of text.split(/(\s+)/)) {
    if (line && ctx.measureText(line + token).width > width && ctx.measureText(token).width <= width) {
      lines.push(line.trimEnd());
      line = '';
    }
    for (const char of token) {
      if (!line && !char.trim()) continue;
      if (ctx.measureText(line + char).width > width) {
        lines.push(line.trimEnd());
        line = '';
      }
      line += char;
    }
    if (lines.length >= maxLines) break;
  }
  if (line) lines.push(line.trimEnd());
  if (lines.length > maxLines) {
    const chars = Array.from(lines[maxLines - 1]);
    while (chars.length && ctx.measureText(chars.join('') + '…').width > width) chars.pop();
    lines[maxLines - 1] = chars.join('').trimEnd() + '…';
  }
  return lines.slice(0, maxLines);
}

export function drawCard(canvas, card, whale, icon) {
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  const text = (value, x, y, size, weight = 800, color = ink, width = 900) => {
    ctx.fillStyle = color;
    ctx.font = weight + ' ' + size + 'px ' + font;
    ctx.fillText(value, x, y, width);
  };
  const box = (x, y, w, h, radius, fill, stroke = 5) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = stroke;
    ctx.strokeStyle = ink;
    if (stroke) ctx.stroke();
  };
  const chip = (x, y, value, color) => {
    ctx.font = '750 32px ' + font;
    const width = Math.min(384, ctx.measureText(value).width + 54);
    box(x, y, width, 62, 31, color, 4);
    text(value, x + 27, y + 43, 32, 750, ink, width - 54);
    return x + width + 16;
  };

  ctx.fillStyle = '#dcebff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#b6d1ff';
  for (let y = 8; y < canvas.height; y += 32) {
    for (let x = 8; x < canvas.width; x += 32) ctx.fillRect(x, y, 4, 4);
  }
  box(687, 46, 328, 328, 164, '#ffc94d');
  text(card.brand, 81, 149, 61, 850, ink, 595);
  text('DeepSeek Harness', 84, 214, 42, 700, blue);
  box(74, 301, 950, 988, 48, ink);
  box(60, 286, 950, 988, 48, '#fff');
  ctx.drawImage(whale, 665, 11, 366, 366);

  box(115, 345, 128, 128, 32, '#fff9ee', 4);
  const art = icon || whale;
  const width = art.naturalWidth || art.width;
  const height = art.naturalHeight || art.height;
  const scale = 106 / Math.max(width, height);
  const w = width * scale, h = height * scale;
  ctx.drawImage(art, 179 - w / 2, 409 - h / 2, w, h);
  if (card.category) text(card.category, 272, 398, 35, 800, blue, 485);
  if (card.version) text('v' + card.version, 272, 450, 32, 650, '#4f6282', 665);

  ctx.font = '850 72px ' + font;
  const heading = wrap(ctx, card.title, 844, 2);
  let y = 576;
  for (const line of heading) { text(line, 113, y, 72, 850); y += 83; }
  if (card.title !== card.name) {
    text(card.name, 116, y - 27, 32, 650, blue, 830);
    y += 24;
  }
  y += 28;
  ctx.font = '550 38px ' + font;
  for (const line of wrap(ctx, card.description, 838, Math.floor((897 - y) / 54) + 1)) {
    text(line, 116, y, 38, 550, '#344d72');
    y += 54;
  }
  let x = 115;
  if (card.stars != null) x = chip(x, 921, '★ ' + card.stars, '#ffebaa');
  if (card.likes != null) x = chip(x, 921, '♥ ' + card.likes, '#ffd9e8');
  if (card.pick) chip(x, 921, card.pick, '#bff0d8');

  ctx.beginPath();
  ctx.setLineDash([12, 14]);
  ctx.moveTo(88, 1027);
  ctx.lineTo(680, 1027);
  ctx.strokeStyle = '#9fb4d4';
  ctx.lineWidth = 4;
  ctx.stroke();
  text('dshopen.org', 112, 1140, 63, 850, blue);
  text(card.scan, 115, 1206, 35, 700, ink, 552);

  const qr = encode(card.url, { ecc: 'M', border: 4 });
  const cell = Math.floor(274 / qr.size);
  const left = 842 - Math.floor(qr.size * cell / 2);
  const top = 1125 - Math.floor(qr.size * cell / 2);
  ctx.fillStyle = ink;
  qr.data.forEach((row, r) => row.forEach((on, c) => {
    if (on) ctx.fillRect(left + c * cell, top + r * cell, cell, cell);
  }));
}

export async function createCard(data) {
  const whale = new Image();
  whale.src = new URL('./logo-256.png', import.meta.url).href;
  const icon = document.querySelector('.detail-avatar img:not(.avatar-placeholder)');
  if (icon) icon.loading = 'eager';
  await whale.decode();
  const loaded = icon && await icon.decode().then(() => icon, () => null);
  const canvas = document.createElement('canvas');
  drawCard(canvas, data, whale, loaded);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG export failed'))));
}
