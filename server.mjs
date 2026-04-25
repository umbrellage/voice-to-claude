import http from "node:http";
import { exec } from "node:child_process";
import { networkInterfaces, hostname as osHostname } from "node:os";

const PORT = 8765;

function getLocalIP() {
  for (const iface of Object.values(networkInterfaces())) {
    for (const addr of iface) {
      if (addr.family === "IPv4" && !addr.internal) return addr.address;
    }
  }
  return "127.0.0.1";
}

function sendToClipboard(text) {
  return new Promise((resolve, reject) => {
    const proc = exec("pbcopy", (err) => (err ? reject(err) : resolve()));
    proc.stdin.write(text);
    proc.stdin.end();
  });
}

function pasteToFrontmost() {
  return new Promise((resolve) => {
    exec(
      `osascript -e 'tell application "System Events" to keystroke "v" using command down'`,
      (err) => {
        if (err) {
          console.log("  (auto-paste skipped: grant accessibility permission to see auto-paste)");
          console.log("  System Settings → Privacy & Security → Accessibility → enable your terminal");
        }
        resolve();
      }
    );
  });
}

const APP_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="To Claude">
<link rel="apple-touch-icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect fill='%23000' width='100' height='100' rx='20'/><text x='50' y='68' font-size='50' text-anchor='middle' fill='%23fff'>C</text></svg>">
<title>To Claude</title>
<style>
  :root {
    --bg: #000; --surface: #1c1c1e; --text: #f5f5f7; --muted: #86868b;
    --accent: #0a84ff; --green: #30d158; --red: #ff453a;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, sans-serif;
    background: var(--bg); color: var(--text);
    min-height: 100dvh; display: flex; flex-direction: column;
    padding: env(safe-area-inset-top) 16px env(safe-area-inset-bottom);
  }
  header { text-align: center; padding: 20px 0 8px; }
  header h1 { font-size: 20px; font-weight: 600; letter-spacing: -0.02em; }
  main { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; gap: 12px; padding-bottom: 8px; }
  textarea {
    width: 100%; min-height: 100px; max-height: 200px; padding: 14px 16px;
    background: var(--surface); border: 1px solid #333; border-radius: 16px;
    color: var(--text); font-size: 17px; line-height: 1.5; resize: none;
    outline: none; -webkit-appearance: none;
  }
  textarea:focus { border-color: var(--accent); }
  .btn-row { display: flex; gap: 10px; }
  .btn {
    flex: 1; padding: 16px; border: none; border-radius: 14px;
    font-size: 17px; font-weight: 600; cursor: pointer;
    transition: opacity 0.15s, transform 0.1s;
    -webkit-tap-highlight-color: transparent;
  }
  .btn:active { transform: scale(0.97); }
  .btn-send { background: var(--accent); color: #fff; }
  .btn-send:disabled, .btn-send.sending { opacity: 0.4; }
  .btn-mic {
    width: 64px; min-width: 64px; flex: none;
    background: var(--surface); border: 1px solid #333;
    display: flex; align-items: center; justify-content: center;
  }
  .btn-mic.recording { background: var(--red); border-color: var(--red); animation: pulse 1s infinite; }
  .btn-mic.recording svg { fill: #fff; }
  .btn-mic svg { width: 24px; height: 24px; fill: var(--muted); transition: transform 0.2s; }
  .btn-mic.holding svg { transform: scale(0.9); }
  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.7; }
  }
  .status { text-align: center; font-size: 13px; color: var(--muted); min-height: 20px; }
  .status.ok { color: var(--green); }
  .status.err { color: var(--red); }
</style>
</head>
<body>
<header><h1>To Claude</h1></header>
<main>
  <textarea id="input" placeholder="输入或语音..."></textarea>
  <div class="btn-row">
    <button class="btn btn-mic" id="mic" aria-label="语音输入">
      <svg viewBox="0 0 24 24"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm-1-9c0-.55.45-1 1-1s1 .45 1 1v6c0 .55-.45 1-1 1s-1-.45-1-1V5zm6 6c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/></svg>
    </button>
    <button class="btn btn-clear" id="clear" style="background:#2c2c2e;color:var(--muted)">清除</button>
    <button class="btn btn-send" id="send" disabled>发送</button>
  </div>
  <div class="status" id="status"></div>
</main>
<script>
const input = document.getElementById('input');
const sendBtn = document.getElementById('send');
const micBtn = document.getElementById('mic');
const clearBtn = document.getElementById('clear');
const statusEl = document.getElementById('status');

// State machine: IDLE -> RECORDING -> IDLE, IDLE -> SENDING -> IDLE
let state = 'IDLE';
let manualCancel = false;
let statusTimer = null;
let recordingTimeout = null;
let isNewRecording = true; // Track if this is a fresh recording after send
let savedInput = ''; // Save original input for appending

function transitionTo(next) {
  state = next;
  micBtn.classList.toggle('recording', state === 'RECORDING');
  sendBtn.classList.toggle('sending', state === 'SENDING');
  micBtn.disabled = state !== 'IDLE';
  clearBtn.disabled = state !== 'IDLE';
  updateSendBtn();
  // Clear recording timeout when leaving RECORDING state
  if (state !== 'RECORDING') {
    clearTimeout(recordingTimeout);
    recordingTimeout = null;
  }
}

function updateSendBtn() {
  sendBtn.disabled = state !== 'IDLE' || !input.value.trim();
}

function showStatus(text, type) {
  statusEl.textContent = text;
  statusEl.className = type ? 'status ' + type : 'status';
}

clearBtn.addEventListener('click', () => {
  if (state !== 'IDLE') return;
  input.value = '';
  updateSendBtn();
});

input.addEventListener('input', updateSendBtn);

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
});

sendBtn.addEventListener('click', send);

async function send() {
  if (state !== 'IDLE') return;
  const text = input.value.trim();
  if (!text) return;
  transitionTo('SENDING');
  showStatus('发送中...', '');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch('/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: controller.signal
    });
    const data = await res.json();
    if (data.ok) {
      showStatus('已发送', 'ok');
      input.value = '';
      isNewRecording = true; // Reset: next recording is fresh
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { if (state === 'IDLE') showStatus('', ''); }, 1500);
    } else {
      throw new Error(data.error || 'failed');
    }
  } catch (e) {
    showStatus(e.name === 'AbortError' ? '发送超时' : '发送失败: ' + e.message, 'err');
  } finally {
    clearTimeout(timeout);
    transitionTo('IDLE');
  }
}

// Voice input via Web Speech API
if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const recog = new SpeechRecognition();
  recog.lang = 'zh-CN';
  recog.continuous = false;
  recog.interimResults = true;

  // 按住说话，松开结束
  function startRecording() {
    if (state !== 'IDLE') return;

    if (isNewRecording) {
      input.value = ''; // 清空输入框，准备新录音
      savedInput = '';
    } else {
      savedInput = input.value; // 保存现有内容用于追加
    }
    manualCancel = false;
    showStatus('正在听...', '');
    try {
      recog.start();
      transitionTo('RECORDING');
      micBtn.classList.add('holding');
      // Safety timeout: force end after 30 seconds
      recordingTimeout = setTimeout(() => {
        if (state === 'RECORDING') {
          manualCancel = false;
          recog.stop();
        }
      }, 30000);
    } catch (e) {
      showStatus('无法启动语音: ' + e.message, 'err');
      transitionTo('IDLE');
    }
  }

  function stopRecording() {
    if (state !== 'RECORDING') return;
    micBtn.classList.remove('holding');
    clearTimeout(recordingTimeout);
    recordingTimeout = null;
    // Get current transcript before stopping
    let finalTranscript = '';
    if (recog.results) {
      for (let i = 0; i < recog.results.length; i++) {
        finalTranscript += recog.results[i][0].transcript;
      }
    }
    manualCancel = false;
    recog.stop();
    // Update with final result, appending to saved input if needed
    if (finalTranscript) {
      if (isNewRecording || !savedInput) {
        input.value = finalTranscript;
      } else {
        input.value = savedInput + finalTranscript;
      }
    }
    isNewRecording = false; // Mark as not new, next recording will append
    showStatus('', '');
    transitionTo('IDLE');
  }

  // Mouse events
  micBtn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    startRecording();
  });
  micBtn.addEventListener('mouseup', (e) => {
    e.preventDefault();
    stopRecording();
  });
  micBtn.addEventListener('mouseleave', () => {
    if (state === 'RECORDING') stopRecording();
  });

  // Touch events
  micBtn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    startRecording();
  }, { passive: false });
  micBtn.addEventListener('touchend', (e) => {
    e.preventDefault();
    stopRecording();
  }, { passive: false });
  micBtn.addEventListener('touchcancel', () => {
    if (state === 'RECORDING') stopRecording();
  });

  // Prevent context menu on long press
  micBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  recog.onresult = (e) => {
    let transcript = '';
    for (let i = 0; i < e.results.length; i++) {
      transcript += e.results[i][0].transcript;
    }
    // 实时更新输入框，追加到已保存的内容后面
    input.value = savedInput + transcript;
  };

  recog.onend = () => {
    if (state !== 'RECORDING') return;
    // Fallback if stopRecording didn't handle it
    let finalTranscript = '';
    if (recog.results) {
      for (let i = 0; i < recog.results.length; i++) {
        finalTranscript += recog.results[i][0].transcript;
      }
    }
    manualCancel = false;
    if (finalTranscript) {
      input.value = savedInput + finalTranscript;
    }
    showStatus('', '');
    transitionTo('IDLE');
  };

  recog.onerror = (e) => {
    manualCancel = false;
    const msgs = {
      'no-speech': '未检测到语音，请重试',
      'not-allowed': '请允许麦克风权限',
      'network': '网络错误，请检查连接',
      'aborted': ''
    };
    const msg = msgs[e.error];
    if (msg) {
      showStatus(msg, 'err');
    } else {
      showStatus('', '');
    }
    transitionTo('IDLE');
  };
} else {
  micBtn.style.display = 'none';
}
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && (req.url === "/" || req.url === "/app")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(APP_HTML);
    return;
  }

  if (req.method === "POST" && req.url === "/send") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", async () => {
      try {
        const data = JSON.parse(body);
        const text = data.text?.trim();
        if (!text) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "text is required" }));
          return;
        }

        console.log(`[${new Date().toLocaleTimeString()}] ${text}`);

        await sendToClipboard(text);
        await pasteToFrontmost();

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        console.error("Error:", e.message);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end("Not found");
});

server.listen(PORT, "0.0.0.0", () => {
  const ip = getLocalIP();
  const localName = osHostname() + ".local";
  console.log(`Voice to Claude server running`);
  console.log(`  Local:   http://localhost:${PORT}`);
  console.log(`  Network: http://${ip}:${PORT}`);
  console.log(`  Bonjour: http://${localName}:${PORT}`);
  console.log(`\nOpen on iPhone: http://${localName}:${PORT}`);
  console.log("Then tap Share → Add to Home Screen\n");
  console.log("Waiting for messages...\n");
});
