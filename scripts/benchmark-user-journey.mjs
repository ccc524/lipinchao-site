import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

const CHROME_BIN = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME_BIN) {
  throw new Error('未找到本地 Chrome / Edge 浏览器可执行文件');
}

const TARGET_URL = process.env.BENCH_URL || 'https://soulmaker.cc/me/';
const OUT_PATH = process.argv[2] || '';
const THROTTLE_MBPS = Number(process.env.BENCH_MBPS || 0); // 0 = 真实直连不限速; >0 = 模拟固定带宽

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class CdpSession {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message));
          else p.resolve(msg.result);
        }
      } else if (msg.method) {
        const fns = this.listeners.get(msg.method) || [];
        for (const fn of fns) fn(msg.params);
      }
    });
  }

  on(method, fn) {
    const arr = this.listeners.get(method) || [];
    arr.push(fn);
    this.listeners.set(method, arr);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        `Eval error: ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description || ''}`,
      );
    }
    return res.result?.value;
  }

  async waitFor(fnExpr, timeoutMs = 45000, pollMs = 25) {
    const start = performance.now();
    while (performance.now() - start < timeoutMs) {
      try {
        const val = await this.eval(`Boolean(${fnExpr})`);
        if (val) return { val, elapsedMs: Math.round((performance.now() - start) * 10) / 10 };
      } catch {
        // 页面硬刷新切页瞬间旧执行上下文销毁属正常现象，继续轮询新上下文
      }
      await sleep(pollMs);
    }
    let diag = '';
    try {
      diag = await this.eval(`JSON.stringify({ url: location.href, h1: document.querySelector('h1')?.textContent })`);
    } catch {}
    throw new Error(`Timeout (${timeoutMs}ms) waiting for: ${fnExpr.slice(0, 120)} | state=${diag}`);
  }

  /**
   * 真实用户鼠标移动 + 悬停 + 按下松开点击
   */
  async realHoverAndClick(selectorExpr, hoverMs = 0) {
    await this.send('Page.bringToFront').catch(() => {});
    await this.waitFor(
      `getComputedStyle(document.body).display === 'flex' && Boolean(${selectorExpr})`,
      12000,
      20,
    );
    await this.eval(`(() => {
      const el = ${selectorExpr};
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.top < 72 || r.bottom > window.innerHeight - 16) {
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
    })()`);
    await this.eval(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const rect = await this.eval(`(() => {
      const raw = ${selectorExpr};
      if (!raw) return null;
      const el = raw.querySelector?.('h3') || raw;
      const r = el.getBoundingClientRect();
      const x = Math.round(r.left + Math.min(r.width / 2, 80));
      const y = Math.round(r.top + r.height / 2);
      const hit = document.elementFromPoint(x, y);
      raw.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
      raw.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
      return { x, y, hitTag: hit?.tagName, inRaw: Boolean(hit && raw.contains(hit)) };
    })()`);
    if (!rect) throw new Error(`Element not found for click: ${selectorExpr}`);

    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: rect.x,
      y: rect.y,
    });
    if (hoverMs > 0) {
      await sleep(hoverMs);
    }
    const clickT0 = performance.now();
    if (rect.inRaw) {
      await this.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: rect.x,
        y: rect.y,
        button: 'left',
        buttons: 1,
        clickCount: 1,
      });
      await this.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: rect.x,
        y: rect.y,
        button: 'left',
        buttons: 0,
        clickCount: 1,
      });
    } else {
      await this.eval(`(() => { const el = ${selectorExpr}; if (el) el.click(); })()`);
    }
    return clickT0;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function runSingleJourney(port) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lpc-bench-'));
  const proc = spawn(
    CHROME_BIN,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--screen-info={0,0 1600x1000}',
      '--window-size=1440,960',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  let cdp = null;
  try {
    // 等待 DevTools 端口就绪
    let pageWsUrl = '';
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/list`);
        if (res.ok) {
          const list = await res.json();
          const page = list.find((x) => x.type === 'page');
          if (page?.webSocketDebuggerUrl) {
            pageWsUrl = page.webSocketDebuggerUrl;
            break;
          }
        }
      } catch {
        // retry
      }
      await sleep(120);
    }
    if (!pageWsUrl) throw new Error('Chrome CDP 端口启动超时');

    cdp = new CdpSession(pageWsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Network.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });

    if (THROTTLE_MBPS > 0) {
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 35,
        downloadThroughput: (THROTTLE_MBPS * 1024 * 1024) / 8,
        uploadThroughput: (4 * 1024 * 1024) / 8,
      });
    }

    // 网络统计跟踪器
    const reqMeta = new Map();
    let totalTransferBytes = 0;
    let stepTransferBytes = 0;
    let stepRequests = 0;
    const assetBytesByUrl = new Map();
    const protocols = new Set();

    cdp.on('Network.responseReceived', (p) => {
      reqMeta.set(p.requestId, p.response.url);
      if (p.response.protocol) protocols.add(p.response.protocol);
    });
    cdp.on('Network.loadingFinished', (p) => {
      const bytes = p.encodedDataLength || 0;
      totalTransferBytes += bytes;
      stepTransferBytes += bytes;
      stepRequests += 1;
      const u = reqMeta.get(p.requestId) || '';
      if (u) assetBytesByUrl.set(u, (assetBytesByUrl.get(u) || 0) + bytes);
    });

    const resetStepNet = () => {
      stepTransferBytes = 0;
      stepRequests = 0;
    };

    // 注入跨导航持久化的 CLS 与 LongTask 采集脚本
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `
        window.__benchCls = 0;
        window.__benchLongTaskMs = 0;
        try {
          new PerformanceObserver((list) => {
            for (const e of list.getEntries()) {
              if (!e.hadRecentInput) window.__benchCls += e.value;
            }
          }).observe({ type: 'layout-shift', buffered: true });
          new PerformanceObserver((list) => {
            for (const e of list.getEntries()) {
              window.__benchLongTaskMs += Math.max(0, e.duration - 50);
            }
          }).observe({ type: 'longtask', buffered: true });
        } catch {}
      `,
    });

    // =========================================================================
    // Step 1: 首屏冷启动 -> 测量 FCP、总传输流量、以及 G1 3D 物理可点击就绪耗时
    // =========================================================================
    resetStepNet();
    const navT0 = performance.now();
    await cdp.send('Page.navigate', { url: TARGET_URL });

    // 等待首屏标题渲染
    await cdp.waitFor(`Boolean(document.querySelector('h1'))`, 20000);
    // 等待宇树 G1 MuJoCo 3D 引擎加载解压编译完毕并出现“迈步行走”控制按钮
    await cdp.waitFor(
      `Array.from(document.querySelectorAll('button')).some(b => b.textContent.trim() === '迈步行走')`,
      60000,
      40,
    );
    const g1ReadyMs = Math.round(performance.now() - navT0);
    await sleep(250);

    const step1Perf = await cdp.eval(`(() => {
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0;
      const nav = performance.getEntriesByType('navigation')[0];
      return {
        fcpMs: Math.round(fcp),
        domInteractiveMs: Math.round(nav?.domInteractive || 0),
        cls: Math.round((window.__benchCls || 0) * 10000) / 10000,
        tbtMs: Math.round(window.__benchLongTaskMs || 0),
      };
    })()`);
    const step1TransferKB = Math.round((stepTransferBytes / 1024) * 10) / 10;

    // 提取关键重资产实际传输字节
    let packKB = 0;
    let wasmKB = 0;
    let viewerJsKB = 0;
    for (const [u, b] of assetBytesByUrl.entries()) {
      if (u.includes('g1_slim.pack') || u.includes('g1_mesh')) packKB += b / 1024;
      if (u.includes('mujoco.wasm')) wasmKB += b / 1024;
      if (u.includes('G1MujocoViewer')) viewerJsKB += b / 1024;
    }

    // =========================================================================
    // Step 2: 真实点击 G1 物理控制按钮（迈步行走 -> 挥手 -> 推力冲击）并采样实时帧率
    // =========================================================================
    await cdp.realHoverAndClick(
      `Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === '迈步行走')`,
      80,
    );
    await sleep(180);
    await cdp.realHoverAndClick(
      `Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === '挥手')`,
      80,
    );
    await sleep(180);
    await cdp.realHoverAndClick(
      `Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === '推力冲击')`,
      80,
    );

    const physicsFps = await cdp.eval(`new Promise((resolve) => {
      let frames = 0;
      const t0 = performance.now();
      function tick() {
        frames++;
        if (performance.now() - t0 >= 1200) {
          resolve(Math.round((frames * 1000) / (performance.now() - t0) * 10) / 10);
        } else {
          requestAnimationFrame(tick);
        }
      }
      requestAnimationFrame(tick);
    })`);

    // =========================================================================
    // Step 3: 顶栏“项目”真实鼠标悬停 200ms + 点击切页耗时
    // =========================================================================
    resetStepNet();
    const clickProjT0 = await cdp.realHoverAndClick(
      `Array.from(document.querySelectorAll('header nav a')).find(a => a.textContent.trim() === '项目')`,
      200,
    );
    await cdp.waitFor(
      `getComputedStyle(document.body).display === 'flex' && document.querySelector('h1')?.textContent?.trim() === '项目经历' && document.querySelectorAll('.project-row').length >= 8`,
      15000,
      15,
    );
    const navToProjectsMs = Math.round((performance.now() - clickProjT0) * 10) / 10;
    const navToProjectsReqs = stepRequests;
    const navToProjectsKB = Math.round((stepTransferBytes / 1024) * 10) / 10;

    // =========================================================================
    // Step 4: 在项目列表悬停 200ms + 点击进入《消防救援》详页并等待交互沙盘就绪
    // =========================================================================
    resetStepNet();
    const clickFireT0 = await cdp.realHoverAndClick(
      `Array.from(document.querySelectorAll('.project-row')).find(a => a.getAttribute('href')?.includes('fire-command-platform'))`,
      200,
    );
    await cdp.waitFor(
      `getComputedStyle(document.body).display === 'flex' && location.pathname.includes('fire-command-platform') && document.querySelector('article h1') && document.querySelectorAll('article button').length >= 4`,
      15000,
      15,
    );
    const navToFireDetailMs = Math.round((performance.now() - clickFireT0) * 10) / 10;

    // =========================================================================
    // Step 5: 点击唤醒 AI 面试助手 -> 点击快捷提问 -> 点击出处徽章跳转核验并检测浮窗保持
    // =========================================================================
    const hydrateWaitT0 = performance.now();
    await cdp.waitFor(
      `(() => { const b = document.querySelector('button[aria-label*="AI 知识库助手"]'); return Boolean(b && Object.keys(b).some(k => k.startsWith('__react'))); })()`,
      12000,
      20,
    );
    const aiHydrationGapMs = Math.round((performance.now() - hydrateWaitT0) * 10) / 10;
    await cdp.realHoverAndClick(
      `document.querySelector('button[aria-label*="AI 知识库助手"]')`,
      100,
    );
    await cdp.waitFor(
      `Array.from(document.querySelectorAll('button')).some(b => b.textContent.includes('宇树 G1 人形机器人'))`,
      5000,
      20,
    );
    const aiAskT0 = await cdp.realHoverAndClick(
      `Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('宇树 G1 人形机器人'))`,
      80,
    );
    // 等待出处徽章出现（RRF 检索返回）
    await cdp.waitFor(
      `Array.from(document.querySelectorAll('a')).some(a => a.textContent.includes('↗'))`,
      15000,
      25,
    );
    const aiSourcesReadyMs = Math.round(performance.now() - aiAskT0);

    // 等待流式回答结束（发送按钮恢复为“发送”）
    await cdp.waitFor(
      `Array.from(document.querySelectorAll('button')).some(b => b.textContent.trim() === '发送')`,
      35000,
      60,
    );
    const aiFullAnswerMs = Math.round(performance.now() - aiAskT0);

    // 点击 AI 回答下方的第一枚项目出处徽章（指向 humanoid-g1-slam）
    const clickBadgeT0 = await cdp.realHoverAndClick(
      `Array.from(document.querySelectorAll('a')).find(a => a.textContent.includes('↗') && a.getAttribute('href')?.includes('/projects/')) || Array.from(document.querySelectorAll('a')).find(a => a.textContent.includes('↗'))`,
      150,
    );
    await cdp.waitFor(
      `getComputedStyle(document.body).display === 'flex' && !location.pathname.includes('fire-command-platform') && Boolean(document.querySelector('h1'))`,
      15000,
      15,
    );
    const badgeJumpMs = Math.round((performance.now() - clickBadgeT0) * 10) / 10;
    await sleep(120);
    // 检测跳转后 AI 面试助手对话窗口是否仍然保持打开！
    const aiDialogPersisted = await cdp.eval(
      `Boolean(document.querySelector('button[aria-label="最小化聊天窗口"]'))`,
    );

    // =========================================================================
    // Step 6: 悬停 200ms 点击“个人简介” -> 点击微信二维码弹出高清大图
    // =========================================================================
    resetStepNet();
    const clickAboutT0 = await cdp.realHoverAndClick(
      `Array.from(document.querySelectorAll('header nav a')).find(a => a.textContent.trim() === '个人简介')`,
      200,
    );
    await cdp.waitFor(
      `document.readyState === 'complete' && getComputedStyle(document.body).display === 'flex' && location.pathname.includes('/about') && Boolean(document.getElementById('open-wechat-qr-btn'))`,
      15000,
      15,
    );
    const navToAboutMs = Math.round((performance.now() - clickAboutT0) * 10) / 10;

    const clickQrT0 = await cdp.realHoverAndClick(`document.getElementById('open-wechat-qr-btn')`, 80);
    await cdp.waitFor(
      `!document.getElementById('wechat-qr-modal')?.classList.contains('hidden')`,
      5000,
      10,
    );
    const qrModalOpenMs = Math.round((performance.now() - clickQrT0) * 10) / 10;
    await sleep(300);

    let wechatQrKB = 0;
    for (const [u, b] of assetBytesByUrl.entries()) {
      if (u.includes('wechat-qr')) wechatQrKB += b / 1024;
    }

    return {
      url: TARGET_URL,
      throttleMbps: THROTTLE_MBPS || 'direct',
      protocols: Array.from(protocols),
      step1_coldStart: {
        fcpMs: step1Perf.fcpMs,
        domInteractiveMs: step1Perf.domInteractiveMs,
        g1Interactive3dMs: g1ReadyMs,
        homeTransferKB: step1TransferKB,
        packTransferKB: Math.round(packKB * 10) / 10,
        wasmTransferKB: Math.round(wasmKB * 10) / 10,
        viewerJsTransferKB: Math.round(viewerJsKB * 10) / 10,
        cls: step1Perf.cls,
        tbtMs: step1Perf.tbtMs,
      },
      step2_physicsClicks: {
        fpsUnderInteraction: physicsFps,
      },
      step3_hoverClickProjects: {
        clickToRenderMs: navToProjectsMs,
        extraRequests: navToProjectsReqs,
        transferKB: navToProjectsKB,
      },
      step4_hoverClickFireDetail: {
        clickToInteractiveDemoMs: navToFireDetailMs,
      },
      step5_aiAssistantCitationClick: {
        hydrationDeadClickGapMs: aiHydrationGapMs,
        sourcesHitMs: aiSourcesReadyMs,
        fullStreamMs: aiFullAnswerMs,
        citationClickNavMs: badgeJumpMs,
        aiDialogPersistedAfterClick: aiDialogPersisted,
      },
      step6_aboutAndWechatQrClick: {
        clickToAboutMs: navToAboutMs,
        qrClickModalMs: qrModalOpenMs,
        wechatQrTransferKB: Math.round(wechatQrKB * 10) / 10,
      },
      totalSessionTransferKB: Math.round((totalTransferBytes / 1024) * 10) / 10,
    };
  } finally {
    if (cdp) cdp.close();
    proc.kill();
    await sleep(400);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore Windows temp file lock
    }
  }
}

const ROUNDS = Number(process.env.BENCH_ROUNDS || 2);
const results = [];
for (let r = 0; r < ROUNDS; r++) {
  console.log(`[bench] 开始第 ${r + 1}/${ROUNDS} 轮真实用户点击测试 (${TARGET_URL}, throttle=${THROTTLE_MBPS || 'direct'})...`);
  const res = await runSingleJourney(19330 + r);
  results.push(res);
  console.log(`[bench] 第 ${r + 1} 轮完成: 3D就绪=${res.step1_coldStart.g1Interactive3dMs}ms, 切项目页=${res.step3_hoverClickProjects.clickToRenderMs}ms, AI出处跳转=${res.step5_aiAssistantCitationClick.citationClickNavMs}ms (浮窗保持=${res.step5_aiAssistantCitationClick.aiDialogPersistedAfterClick})`);
}

function avg(nums) {
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
}

const summary = {
  testedAt: new Date().toISOString(),
  targetUrl: TARGET_URL,
  rounds: ROUNDS,
  throttleMbps: THROTTLE_MBPS || 'direct',
  protocols: results[0].protocols,
  averages: {
    fcpMs: avg(results.map((r) => r.step1_coldStart.fcpMs)),
    g1Interactive3dMs: avg(results.map((r) => r.step1_coldStart.g1Interactive3dMs)),
    homeTransferKB: avg(results.map((r) => r.step1_coldStart.homeTransferKB)),
    packTransferKB: avg(results.map((r) => r.step1_coldStart.packTransferKB)),
    wasmTransferKB: avg(results.map((r) => r.step1_coldStart.wasmTransferKB)),
    viewerJsTransferKB: avg(results.map((r) => r.step1_coldStart.viewerJsTransferKB)),
    cls: avg(results.map((r) => r.step1_coldStart.cls)),
    tbtMs: avg(results.map((r) => r.step1_coldStart.tbtMs)),
    physicsFps: avg(results.map((r) => r.step2_physicsClicks.fpsUnderInteraction)),
    clickProjectsNavMs: avg(results.map((r) => r.step3_hoverClickProjects.clickToRenderMs)),
    clickFireDetailNavMs: avg(results.map((r) => r.step4_hoverClickFireDetail.clickToInteractiveDemoMs)),
    aiHydrationGapMs: avg(results.map((r) => r.step5_aiAssistantCitationClick.hydrationDeadClickGapMs)),
    aiSourcesHitMs: avg(results.map((r) => r.step5_aiAssistantCitationClick.sourcesHitMs)),
    aiCitationJumpMs: avg(results.map((r) => r.step5_aiAssistantCitationClick.citationClickNavMs)),
    aiDialogPersisted: results.every((r) => r.step5_aiAssistantCitationClick.aiDialogPersistedAfterClick),
    clickAboutNavMs: avg(results.map((r) => r.step6_aboutAndWechatQrClick.clickToAboutMs)),
    qrModalOpenMs: avg(results.map((r) => r.step6_aboutAndWechatQrClick.qrClickModalMs)),
    wechatQrTransferKB: avg(results.map((r) => r.step6_aboutAndWechatQrClick.wechatQrTransferKB)),
    totalSessionTransferKB: avg(results.map((r) => r.totalSessionTransferKB)),
  },
  runs: results,
};

console.log(JSON.stringify(summary.averages, null, 2));
if (OUT_PATH) {
  fs.mkdirSync(path.dirname(path.resolve(OUT_PATH)), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(summary, null, 2), 'utf8');
  console.log(`[bench] 结果已保存至: ${OUT_PATH}`);
}
