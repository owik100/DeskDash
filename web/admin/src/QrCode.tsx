import { useMemo } from 'react';
import QRCode from 'qrcode';

/** Empty modules around the code; the QR standard asks for 4, and scanners find the code faster with them. */
const QUIET_ZONE = 4;

/**
 * A QR code as SVG, drawn from the module matrix (no HTML strings). Always dark on white, whatever the panel's theme:
 * phone cameras read light codes on dark backgrounds badly.
 */
export function QrCode({ text, size = 220, label }: { text: string; size?: number; label: string }) {
  const { path, width } = useMemo(() => {
    const modules = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules;
    let d = '';
    for (let row = 0; row < modules.size; row++) {
      for (let col = 0; col < modules.size; col++) {
        if (modules.get(row, col)) d += `M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`;
      }
    }
    return { path: d, width: modules.size + QUIET_ZONE * 2 };
  }, [text]);

  return (
    <svg className="qr" role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${width} ${width}`} shapeRendering="crispEdges">
      <rect width={width} height={width} fill="#ffffff" />
      <path d={path} fill="#111111" />
    </svg>
  );
}
