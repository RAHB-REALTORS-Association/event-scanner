const FRAME_INTERVAL = 120;
const CLEAR_INTERVAL = 700;
const MAX_FRAME_EDGE = 800;

function release(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}

function cameraError(error) {
  if (error.name === 'NotAllowedError') return 'Camera access was denied. Allow camera access in your browser and try again.';
  if (error.name === 'NotFoundError') return 'No camera was found.';
  if (error.name === 'NotReadableError') return 'The camera is busy. Close any other app using it and try again.';
  return 'The camera could not start. Try again.';
}

export function setupCamera(onScan, { resumeOnVisible = false, onActiveChange = () => {} } = {}) {
  const button = document.querySelector('#camera-button');
  const preview = document.querySelector('#camera-preview');
  const video = document.querySelector('#camera-video');
  const message = document.querySelector('#camera-message');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const startLabel = button.textContent;
  let current;
  let resume = false;

  function showMessage(text = '') {
    message.hidden = !text;
    message.textContent = text;
  }

  function stop(text) {
    const session = current;
    current = undefined;
    resume = false;
    if (session) {
      cancelAnimationFrame(session.frame);
      session.worker?.terminate();
      release(session.stream);
      video.srcObject = null;
    }
    preview.hidden = true;
    button.textContent = startLabel;
    showMessage(text);
    onActiveChange(false);
  }

  function pause() {
    stop(resumeOnVisible ? 'Camera paused while this page is hidden.' : 'Camera paused. Use the camera again to resume.');
    resume = resumeOnVisible;
  }

  function decodeFrames(session) {
    const worker = new Worker('/qr-worker.js');
    session.worker = worker;
    worker.onmessage = ({ data }) => {
      if (current !== session) return;
      session.pending = false;
      const now = performance.now();
      if (typeof data === 'string' && data.length > 0) {
        if (session.emptySince !== undefined && now - session.emptySince >= CLEAR_INTERVAL) {
          session.lastCode = undefined;
        }
        session.emptySince = undefined;
        if (data !== session.lastCode) {
          session.lastCode = data;
          onScan(data);
        }
      } else {
        session.emptySince ??= now;
      }
    };
    worker.onerror = () => {
      if (current === session) stop('The QR reader could not start. Try again.');
    };

    function readFrame(time) {
      if (current !== session) return;
      if (!session.pending && time - session.lastFrame >= FRAME_INTERVAL && video.readyState >= 2) {
        const { videoWidth, videoHeight } = video;
        const scale = Math.min(1, MAX_FRAME_EDGE / Math.max(videoWidth, videoHeight));
        const width = Math.round(videoWidth * scale);
        const height = Math.round(videoHeight * scale);
        if (width && height) {
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          context.drawImage(video, 0, 0, width, height);
          const { data } = context.getImageData(0, 0, width, height);
          worker.postMessage({ data, width, height }, [data.buffer]);
          session.pending = true;
          session.lastFrame = time;
        }
      }
      session.frame = requestAnimationFrame(readFrame);
    }
    session.frame = requestAnimationFrame(readFrame);
  }

  async function start() {
    if (!isSecureContext) {
      showMessage('Open the scanner over HTTPS to use the camera.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !context) {
      showMessage('Camera scanning is unavailable in this browser.');
      return;
    }

    const session = { lastFrame: -Infinity, pending: false };
    current = session;
    button.textContent = 'Cancel camera';
    showMessage('Waiting for camera access…');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (current !== session) return release(stream);
      session.stream = stream;
      if (document.hidden) return pause();
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (current === session) stop('Camera disconnected. Use the camera again to resume.');
        });
      }
      preview.hidden = false;
      video.srcObject = stream;
      await video.play();
      if (current !== session) return;
      button.textContent = 'Stop camera';
      showMessage('Center the ticket QR code in the frame.');
      decodeFrames(session);
      onActiveChange(true);
    } catch (error) {
      if (current === session) stop(cameraError(error));
    }
  }

  button.addEventListener('click', () => {
    if (current) stop();
    else void start();
  });
  window.addEventListener('pagehide', () => stop());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && current?.stream) pause();
    else if (!document.hidden && resume) {
      resume = false;
      void start();
    }
  });
  return stop;
}
