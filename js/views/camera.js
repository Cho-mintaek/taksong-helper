// 연속 촬영용 전체 화면 카메라 (앱 안 카메라).
import { h, toast } from '../ui.js';

const CONSTRAINTS = {
  video: { facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 3072 } },
  audio: false,
};

// onShutter(): 셔터를 누른 순간 호출. 이 사진의 칸 같은 표시(token)를 돌려준다.
// onShot(blob, token): 찍힌 사진 저장. 찍은 순서대로 하나씩 처리한다.
// nextLabel(): 지금 찍을 각도 안내. onSkip(): [건너뛰기].
// 닫히고(완료·뒤로 가기·오류) 저장 대기열이 모두 끝나면 resolve.
export function openCamera({ nextLabel, onShutter, onShot, onSkip }) {
  return new Promise((resolve) => {
    let stream = null;
    let closed = false;
    let pending = 0;
    let queue = Promise.resolve();
    let lastUrl = null;

    const video = h('video', { autoplay: true, muted: true });
    video.setAttribute('playsinline', '');
    const label = h('div', { class: 'cam-label' });
    const status = h('div', { class: 'cam-status' });
    const last = h('img', { class: 'cam-last', alt: '마지막 사진' });
    const refresh = () => {
      label.textContent = nextLabel();
      status.textContent = pending ? `저장 중 ${pending}` : '';
    };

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
      if (closed || !stream) return;
      const token = onShutter();
      pending++;
      root.classList.add('flash');
      setTimeout(() => root.classList.remove('flash'), 120);
      refresh();
      // 찍기와 저장을 한 줄로 세워 순서가 섞이지 않게 한다.
      queue = queue.then(async () => {
        try {
          const blob = await grab();
          if (lastUrl) URL.revokeObjectURL(lastUrl);
          lastUrl = URL.createObjectURL(blob);
          last.src = lastUrl;
          await onShot(blob, token);
        } catch (e) {
          toast(e.message || '사진을 찍을 수 없습니다', 'error');
        } finally {
          pending--;
          if (!closed) refresh();
        }
      });
    }

    const stop = () => { stream?.getTracks().forEach((t) => t.stop()); };
    async function close() {
      if (closed) return;
      closed = true;
      observer.disconnect();
      // 대기 중인 사진은 마저 찍고 저장한 뒤 카메라를 끈다.
      status.textContent = pending ? `저장 중 ${pending}` : '';
      await queue;
      stop();
      root.remove();
      if (lastUrl) URL.revokeObjectURL(lastUrl);
      resolve();
    }

    const root = h('div', { class: 'viewer camera' },
      video, label,
      h('div', { class: 'cam-bar' },
        h('button', { onclick: () => { onSkip(); refresh(); } }, '건너뛰기'),
        h('div', { class: 'cam-mid' }, last, h('button', { class: 'cam-shutter', 'aria-label': '셔터', onclick: shoot }), status),
        h('button', { class: 'primary', onclick: close }, '완료')));

    // 뒤로 가기 등으로 화면이 사라지면 카메라를 끈다.
    const observer = new MutationObserver(() => { if (!root.isConnected) close(); });

    document.body.append(root);
    observer.observe(document.body, { childList: true });
    refresh();

    navigator.mediaDevices.getUserMedia(CONSTRAINTS).then((s) => {
      stream = s;
      if (closed) { stop(); return; }
      video.srcObject = s;
    }).catch(() => {
      toast('카메라를 열 수 없습니다. 크롬 사이트 설정에서 카메라를 허용하거나 칸을 눌러 한 장씩 찍으세요.', 'error');
      close();
    });
  });
}
