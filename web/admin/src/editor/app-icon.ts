/** The side of an app's icon in px, as the PC's own icons (WindowsAppLauncher). */
const SIZE = 192;

/**
 * A picture the user chose as a PNG of an icon's size: whole, in the middle, transparent around it. Made here, in the
 * browser, which reads every usual kind of picture; the server takes only the PNG.
 */
export async function iconFrom(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error('This file is not a picture the browser can read. Try a PNG, JPG, SVG or ICO.');
    });
    // An SVG may say no size of its own.
    const width = image.naturalWidth || SIZE;
    const height = image.naturalHeight || SIZE;
    const scale = SIZE / Math.max(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The browser could not prepare the picture.');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, (SIZE - width * scale) / 2, (SIZE - height * scale) / 2, width * scale, height * scale);
    const png = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'));
    if (!png) throw new Error('The browser could not prepare the picture.');
    return png;
  } finally {
    URL.revokeObjectURL(url);
  }
}
