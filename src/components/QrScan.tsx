// 앱 안 QR 카메라: 홈 화면 앱(아이폰)은 사파리와 저장 공간이 달라서, 앱 안에서 직접 찍어야 연결이 남는다
import { useEffect, useRef, useState } from 'react';
import { Sheet } from './ui';

export function QrScan({ onResult, onClose }: { onResult: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setErr('이 브라우저에선 카메라를 쓸 수 없어요. 연결 링크를 붙여 넣어 주세요.'); return; }
      try {
        const [{ default: jsQR }, s] = await Promise.all([
          import('jsqr'),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }),
        ]);
        stream = s;
        if (stopped) { s.getTracks().forEach((t) => t.stop()); return; }
        const v = video.current!;
        v.srcObject = s;
        v.setAttribute('playsinline', '');
        v.muted = true;
        await v.play();
        setReady(true);
        const tick = () => {
          if (stopped) return;
          if (v.videoWidth && ctx) {
            // 큰 화면은 줄여서 읽기(빠르고 배터리 덜 씀)
            const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
            canvas.width = Math.round(v.videoWidth * scale);
            canvas.height = Math.round(v.videoHeight * scale);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
            if (hit?.data) { stopped = true; onResult(hit.data); return; }
          }
          timer = window.setTimeout(tick, 200);
        };
        tick();
      } catch (e) {
        const name = (e as { name?: string }).name;
        setErr(name === 'NotAllowedError'
          ? '카메라 권한이 꺼져 있어요. 아이폰 설정 → 사파리(또는 이 앱) → 카메라를 "허용"으로 바꾼 뒤 다시 눌러 주세요.'
          : '카메라를 열지 못했어요. 연결 링크를 붙여 넣어 주세요.');
      }
    })();
    return () => { stopped = true; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Sheet title="QR 찍어서 연결" onClose={onClose}>
      <div className="stack" style={{ gap: 12 }}>
        <p className="small muted">처음 기기(아이패드)의 설정 → 기기 간 동기화 → "다른 기기 추가"에 뜬 QR을 비춰 주세요.</p>
        {err ? <p className="small strong" role="alert">{err}</p> : (
          <div className="qr-cam">
            <video ref={video} aria-label="카메라 화면" />
            <span className="qr-frame" aria-hidden />
            {!ready && <p className="qr-wait small">카메라 켜는 중…</p>}
          </div>
        )}
      </div>
    </Sheet>
  );
}
