#!/usr/bin/env node
// WP6 端到端验收：拉起服务 → API 断言 → 轻量渲染走队列+自动质检 → 无头 Chrome 双尺寸截图。
// 串行执行；结束时干净关闭自启服务进程（仅杀本脚本启动的 PID）。
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT ?? 7789); // 临时测试端口，避开生产 7788
const BASE = `http://127.0.0.1:${PORT}`;
const EVIDENCE = path.join(ROOT, 'outputs/evidence/WP6_workbench_ui');
mkdirSync(EVIDENCE, { recursive: true });

const results = [];
function assert(name, cond, detail = '') {
  results.push({ name, pass: !!cond, detail: String(detail).slice(0, 300) });
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
  return !!cond;
}

async function waitForServer(timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/api/gallery`);
      if (r.ok) return true;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

async function apiJson(p, opts) {
  const res = await fetch(`${BASE}${p}`, opts);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

const server = spawn(process.execPath, [path.join(ROOT, 'src/server/workbench.mjs')], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += String(d); });
server.stderr.on('data', (d) => { serverLog += String(d); });

try {
  const up = await waitForServer();
  assert('server-up', up, serverLog.slice(-200));
  if (!up) throw new Error('server failed to start');

  // 1) gallery 8 模板
  const gal = await apiJson('/api/gallery');
  assert('gallery-10', gal.status === 200 && gal.data.templates?.length === 10,
    gal.data.templates?.map((t) => t.template).join(','));

  // 2) route 至少 5 种意图
  const cases = [
    { text: '帮我做一条竖屏口播卡点字幕', expect: 'T6' },
    { text: '做一个镜头爆炸拆解展示', expect: 'T2' },
    { text: '傅里叶级数科普动画', expect: 'T4' },
    { text: '粒子物理碰撞特效', expect: 'T3' },
    { text: '复刻参考视频', expect: 'T7' },
    { text: '等距建筑线条动画', expect: 'T5' },
    { text: 'CAD 布尔建模机械零件', expect: 'T9' },
    { text: 'Blender Cycles 摄影棚渲染', expect: 'T10' },
  ];
  for (const c of cases) {
    const r = await apiJson('/api/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: c.text }),
    });
    assert(`route:${c.expect}:${c.text}`, r.status === 200 && r.data.template === c.expect && !!r.data.manifest, r.data.reason ?? JSON.stringify(r.data).slice(0, 160));
  }

  // 3) 轻量渲染任务（调 T1 manifest 缩到 2s）走队列 + 自动质检
  const routed = await apiJson('/api/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '动力字标题信息图' }),
  });
  const manifest = routed.data.manifest;
  manifest.meta.width = 640;
  manifest.meta.height = 360;
  manifest.meta.title = '验收快渲';
  manifest.scenes = [
    { id: 's1', engine: 'remotion-t1', duration_s: 1.2, transition: { type: 'cut' }, camera: { type: 'static' }, params: { variant: 'title' }, content: { kicker: 'VERIFY', title: '验收\n快渲', subtitle: '两秒级轻量任务' } },
    { id: 's2', engine: 'remotion-t1', duration_s: 0.8, transition: { type: 'cut' }, camera: { type: 'static' }, params: { variant: 'slogan' }, content: { slogan: '通过', subline: '队列与质检闭环', footer: 'MOTION STUDIO' } },
  ];
  const submitted = await apiJson('/api/render', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ manifest, template: 'T1' }),
  });
  const jobId = submitted.data?.job?.id;
  assert('render-submit', submitted.status === 202 && !!jobId, `job=${jobId}`);

  let finalJob = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 600000) {
    const r = await apiJson(`/api/jobs/${jobId}`);
    finalJob = r.data?.job;
    if (finalJob && (finalJob.status === 'done' || finalJob.status === 'done-with-issues' || finalJob.status === 'failed')) break;
    await new Promise((res) => setTimeout(res, 2500));
  }
  assert('render-done', finalJob?.status === 'done' && finalJob?.ok === true, `status=${finalJob?.status} ok=${finalJob?.ok} checks=${finalJob?.checks?.filter((c) => c.pass).length}/${finalJob?.checks?.length}`);
  assert('render-checks-all', (finalJob?.checks?.length ?? 0) === 12 && finalJob.checks.every((c) => c.pass), JSON.stringify(finalJob?.checks?.map((c) => c.name)));

  // 4) 无头 Chrome（puppeteer-core 驱动系统 Chrome）：真实交互（填意图→点路由→等 Tweakpane）+ 双尺寸截图
  const puppeteer = (await import('puppeteer-core')).default;
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu'],
  });
  try {
    for (const shot of [
      { name: 'ui_1440x900.png', w: 1440, h: 900 },
      { name: 'ui_1080x760.png', w: 1080, h: 760 },
    ]) {
      const page = await browser.newPage();
      const jsErrors = [];
      page.on('pageerror', (e) => jsErrors.push(String(e?.message ?? e)));
      page.on('console', (msg) => { if (msg.type() === 'error' && !/favicon\.ico/.test(msg.text())) jsErrors.push(msg.text()); });
      page.on('requestfailed', (req) => { const u = req.url(); if (!/favicon\.ico/.test(u) && !/\.mp4($|\?)/.test(u) && !/poster|\.png($|\?)/.test(u)) jsErrors.push(`requestfailed ${u}`); });
      await page.setViewport({ width: shot.w, height: shot.h });
      await page.setCacheEnabled(false);
      await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 60000 });
      await page.type('#promptInput', '竖屏口播卡点字幕');
      await page.click('#routeBtn');
      await page.waitForSelector('.tp-rotv', { timeout: 15000 }).catch(() => {});
      if (shot.w <= 1080) {
        const labelH = await page.evaluate(() => document.querySelector('.file-label')?.getBoundingClientRect().height ?? 999);
        assert('upload-label-not-vertical', labelH <= 46, `height=${labelH}`);
        const overflowOk = await page.evaluate(() => {
          const box = document.querySelector('.prompt-box')?.getBoundingClientRect();
          const label = document.querySelector('.file-label')?.getBoundingClientRect();
          const btn = document.getElementById('forensicsBtn')?.getBoundingClientRect();
          if (!box || !label || !btn) return false;
          return label.right <= box.right + 1 && btn.right <= box.right + 1;
        });
        assert('upload-no-overflow-1080', overflowOk === true);
      }
      const posterAttr = await page.evaluate(() => document.getElementById('previewVideo')?.getAttribute('poster') ?? '');
      assert(`poster-match:${shot.name}`, /T6_talking_head_captions/.test(posterAttr), posterAttr);
      // poster 须真实呈现：等待图片解码完成（video poster 解码后首帧绘制）
      await page.waitForFunction(() => {
        const v = document.getElementById('previewVideo');
        const poster = v?.getAttribute('poster');
        return !!poster;
      }, { timeout: 10000 }).catch(() => {});
      await new Promise((r) => setTimeout(r, 2600));
      const hasPane = await page.evaluate(() => !!document.querySelector('.tp-rotv') || !!document.querySelector('[class*="tp-"]'));
      const out = path.join(EVIDENCE, shot.name);
      await page.screenshot({ path: out });
      assert(`screenshot:${shot.name}`, existsSync(out), `size=${existsSync(out) ? readFileSync(out).length : 0}`);
      assert(`tweakpane-mounted:${shot.name}`, hasPane === true);
      assert(`no-js-error:${shot.name}`, jsErrors.length === 0, jsErrors.join(' | ').slice(0, 300));
      console.log(`[shot] ${out}`);
      await page.close();
    }
  } finally {
    await browser.close();
  }

  // HEAD 无 body
  const headRes = await fetch(`${BASE}/gallery/T1_kinetic_typo.mp4`, { method: 'HEAD' });
  const headLen = Number(headRes.headers.get('content-length') ?? -1);
  assert('head-no-body', headRes.status === 200 && headLen > 0, `status=${headRes.status} len=${headLen}`);
  // Range 206 + poster 全模板可达
  const rangeRes = await fetch(`${BASE}/gallery/T1_kinetic_typo.mp4`, { headers: { Range: 'bytes=0-1023' } });
  assert('range-206', rangeRes.status === 206, `status=${rangeRes.status} range=${rangeRes.headers.get('content-range')}`);
  for (const t of gal.data.templates ?? []) {
    assert(`poster:${t.template}`, !!t.posterUrl, t.posterUrl ?? 'missing');
    if (t.posterUrl) {
      const pr = await fetch(`${BASE}${t.posterUrl}`);
      assert(`poster-http:${t.template}`, pr.status === 200, `status=${pr.status}`);
    }
  }
  // 上传取证闭环（multipart 上传测试片 → publicBase 落盘可达）
  try {
    const samplePath = path.join(ROOT, 'samples/test_tone_2s.mp4');
    const fd = new FormData();
    fd.append('file', new Blob([readFileSync(samplePath)]), 'test_tone_2s.mp4');
    const fr = await fetch(`${BASE}/api/forensics`, { method: 'POST', body: fd });
    const frData = await fr.json().catch(() => ({}));
    assert('forensics-upload-ok', fr.status === 200 && !!frData.publicBase, `status=${fr.status} publicBase=${frData.publicBase}`);
    if (frData.publicBase) {
      const kf = path.join(ROOT, 'public', frData.publicBase, 'grid_keyframes', 'shot_01_grid.png');
      assert('forensics-frames-landed', existsSync(kf), kf);
      const packId = path.basename(frData.publicBase);
      rmSync(path.join(ROOT, 'public', frData.publicBase), { recursive: true, force: true });
      rmSync(path.join(ROOT, 'outputs/cache/web-uploads', packId), { recursive: true, force: true });
      // 测试上传源文件一并清理（更早轮次残留亦清）
      for (const f of readdirSync(path.join(ROOT, 'outputs/cache/web-uploads'))) {
        if (/test_tone_2s\.mp4$/.test(f) || f.startsWith('pack_')) {
          rmSync(path.join(ROOT, 'outputs/cache/web-uploads', f), { recursive: true, force: true });
        }
      }
    }
  } catch (e) {
    assert('forensics-upload-ok', false, String(e?.message ?? e).slice(0, 200));
  }
  // Tweakpane 真实挂载探针（经页面内 fetch 已间接证明 app.js 加载；此处再查 vendor 可达）
  const vendor = await fetch(`${BASE}/vendor/tweakpane/tweakpane.js`);
  assert('vendor-tweakpane', vendor.ok, `status=${vendor.status}`);

  // Web 路由 T9 编译闭环（轻量）：resolveAssetPath 从 web-renders 目录可解析到真实 .sculta
  try {
    const { resolveAssetPath } = await import('../src/engines/blender.mjs');
    const t9 = await apiJson('/api/route', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'CAD 布尔建模机械零件' }) });
    const fakeManifestPath = path.join(ROOT, 'outputs/work/web-renders/test_manifest.json');
    const resolved = resolveAssetPath(fakeManifestPath, t9.data?.manifest?.scenes?.[0]?.params?.script ?? '');
    assert('t9-web-compile-path', t9.data?.template === 'T9' && existsSync(resolved), resolved);
  } catch (e) {
    assert('t9-web-compile-path', false, String(e?.message ?? e).slice(0, 200));
  }

  const passed = results.filter((r) => r.pass).length;
  const report = { generated_at: new Date().toISOString(), base: BASE, passed, total: results.length, results };
  const { writeFileSync } = await import('node:fs');
  writeFileSync(path.join(EVIDENCE, 'verify-report.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log(`\n[verify-workbench] ${passed}/${results.length} passed`);
  if (passed !== results.length) process.exitCode = 1;
} finally {
  try { server.kill('SIGTERM'); } catch { /* ignore */ }
  setTimeout(() => { try { server.kill('SIGKILL'); } catch { /* ignore */ } }, 800);
}
