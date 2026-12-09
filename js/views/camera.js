// 연속 촬영용 전체 화면 카메라 (앱 안 카메라).
import { h, toast } from '../ui.js';

const CONSTRAINTS = {
  video: { facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 3072 } },
  audio: false,
};
const MAX_PENDING = 5; // 저장 대기 사진이 이만큼 쌓이면 셔터를 잠시 막는다 (메모리 보호)

function openError(e) {
  const tail = ' 칸을 눌러 한 장씩 찍을 수도 있습니다.';
  switch (e?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return `카메라 권한이 없습니다. 크롬 사이트 설정에서 카메라를 허용하세요.${tail}`;
    case 'NotFoundError':
    case 'OverconstrainedError':
      return `카메라를 찾을 수 없습니다.${tail}`;
    case 'NotReadableError':
      return `다른 앱이 카메라를 쓰고 있습니다. 그 앱을 닫고 다시 시도하세요.${tail}`;
    default:
      return `카메라를 열 수 없습니다.${tail}`;
  }
}

// onShutter(): 셔터를 누른 순간 호출. 이 사진의 칸 같은 표시(token)를 돌려준다.
// onShot(blob, token, ms, err): 찍힌 사진 저장. 찍기에 실패하면 blob은 null, err에 오류. 찍은 순서대로 하나씩 처리한다.
// nextLabel(): 지금 찍을 각도 안내. onSkip(): [건너뛰기].
// 닫히고(완료·뒤로 가기·오류) 저장 대기열이 모두 끝나면 resolve.
export function openCamera({ nextLabel, onShutter, onShot, onSkip }) {
  return new Promise((resolve) => {
    let stream = null;
    let closed = false;
    let pending = 0;
    let grabQueue = Promise.resolve(); // 사진 찍기 (셔터 순서, 겹치지 않게)
    let saveQueue = Promise.resolve(); // 저장 (찍은 순서)
    let lastUrl = null;

    const video = h('video', { autoplay: true, muted: true });
    video.setAttribute('playsinline', '');
    const label = h('div', { class: 'cam-label' });
    const status = h('div', { class: 'cam-status' });
    const last = h('img', { class: 'cam-last', alt: '마지막 사진' });
    const shutter = h('button', { class: 'cam-shutter', 'aria-label': '셔터', onclick: shoot });
    const skipBtn = h('button', { onclick: () => { onSkip(); refresh(); } }, '건너뛰기');
    const doneBtn = h('button', { class: 'primary', onclick: () => close() }, '완료');

    function refresh() {
      if (closed) {
        status.textContent = pending ? `마무리 저장 중 ${pending}` : '';
        return;
      }
      label.textContent = nextLabel();
      status.textContent = pending ? `저장 중 ${pending}` : '';
      shutter.disabled = pending >= MAX_PENDING;
    }

    async function grab() {
      const track = stream.getVideoTracks()[0];
      if ('ImageCapture' in window) {
        try { return await new window.ImageCapture(track).takePhoto(); } catch { /* 미리보기 캡처로 대체 */ }
      }
      const c = document.createElement('canvas');
      c.width = video.videoWidth; c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0);
      return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('사진을 찍을 수 없습니다'))), 'image/jpeg', 0.92));
    }

    function shoot() {
      if (closed || !stream || pending >= MAX_PENDING) return;
      const ms = Date.now();
      const token = onShutter();
      pending++;
      root.classList.add('flash');
      setTimeout(() => root.classList.remove('flash'), 120);
      refresh();
      // 셔터를 누른 즉시 찍는다(앞 사진 저장을 기다리지 않음). 찍기끼리만 순서대로.
      const blobPromise = grabQueue.then(() => grab());
      grabQueue = blobPromise.catch(() => {});
      saveQueue = saveQueue.then(async () => {
        let blob = null, err = null;
        try { blob = await blobPromise; } catch (e) { err = e; toast(e.message || '사진을 찍을 수 없습니다', 'error'); }
        try {
          if (blob) {
            if (lastUrl) URL.revokeObjectURL(lastUrl);
            lastUrl = URL.createObjectURL(blob);
            last.src = lastUrl;
          }
          await onShot(blob, token, ms, err);
        } catch (e) {
          toast(e.message, 'error');
        } finally {
          pending--;
          refresh();
        }
      });
    }

    const stop = () => { stream?.getTracks().forEach((t) => t.stop()); };
    async function close() {
      if (closed) return;
      closed = true;
      observer.disconnect();
      shutter.disabled = true; skipBtn.disabled = true; doneBtn.disabled = true;
      refresh();
      // 이미 누른 사진은 마저 찍고 저장한 뒤 카메라를 끈다.
      await saveQueue;
      stop();
      root.remove();
      if (lastUrl) URL.revokeObjectURL(lastUrl);
      resolve();
    }

    const root = h('div', { class: 'viewer camera' },
      video, label,
      h('div', { class: 'cam-bar' }, skipBtn, h('div', { class: 'cam-mid' }, last, shutter, status), doneBtn));

    // 뒤로 가기 등으로 화면이 사라지면 카메라를 끈다.
    const observer = new MutationObserver(() => { if (!root.isConnected) close(); });

    document.body.append(root);
    observer.observe(document.body, { childList: true });
    refresh();

    if (!navigator.mediaDevices?.getUserMedia) {
      toast(openError(null), 'error');
      close();
      return;
    }
    navigator.mediaDevices.getUserMedia(CONSTRAINTS).then((s) => {
      stream = s;
      if (closed) { stop(); return; }
      video.srcObject = s;
    }).catch((e) => {
      toast(openError(e), 'error');
      close();
    });
  });
}
