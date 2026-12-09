// 사진 처리: 앱 안 사본 만들기(축소 + 글자), 파일 다운로드.

const MAX_SIDE = 1600;
const QUALITY = 0.85;

export async function makeStampedCopy(file, lines) {
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('사진을 읽을 수 없습니다');
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const hgt = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = hgt;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bmp, 0, 0, w, hgt);
  bmp.close?.();

  // 하단 띠: 검정 60% 위에 흰 글자.
  const fs = Math.max(14, Math.round(w * 0.035));
  const pad = Math.round(fs * 0.5);
  const lh = Math.round(fs * 1.3);
  const band = lines.length * lh + pad * 2;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(0, hgt - band, w, band);
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${fs}px "Noto Sans KR", "Malgun Gothic", sans-serif`;
  ctx.textBaseline = 'top';
  lines.forEach((line, i) => ctx.fillText(line, pad, hgt - band + pad + i * lh));

  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('사진을 저장할 수 없습니다'))), 'image/jpeg', QUALITY);
  });
}

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName; a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
