// Prepara las imágenes del icono a partir de icon.png (cuadrada, 1024x1024)
const sharp = require('sharp');
const S = 1024, INNER = Math.round(S * 0.62);
(async () => {
  const clear = { r: 0, g: 0, b: 0, alpha: 0 };
  const fg = await sharp('icon.png').resize(INNER, INNER, { fit: 'contain', background: clear }).toBuffer();
  await sharp({ create: { width: S, height: S, channels: 4, background: clear } })
    .composite([{ input: fg, gravity: 'center' }]).png().toFile('assets/icon-foreground.png');
  await sharp({ create: { width: S, height: S, channels: 4, background: '#0c0b14' } }).png().toFile('assets/icon-background.png');
  await sharp('icon.png').resize(S, S).png().toFile('assets/icon-only.png');
})();
