#!/usr/bin/env node
// Motion Studio 工作台后端（WP6）：Node 原生 http，零重型框架。
// 端口默认 127.0.0.1:7788（PORT 环境变量覆盖）；单并发 FIFO 渲染队列；渲染后自动质检。
// 路由：GET /（UI）· GET /api/gallery · POST /api/route · POST /api/render · GET /api/jobs
//       GET /api/jobs/:id · GET /gallery/*.mp4 · GET /evidence/... · GET /vendor/tweakpane/*
//       POST /api/forensics（参考视频/音频上传取证，multipart 解析见下）
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { cpSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { routeIntent } from '../router/intent.mjs';
import { assertValidManifest, buildTimeline } from '../schema/validate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = Number(process.env.PORT ?? 7788);
const HOST = '127.0.0.1';
const GALLERY_DIR = path.join(ROOT, 'outputs/gallery');
const WORK_DIR = path.join(ROOT, 'outputs/work/web-renders');
const UPLOAD_DIR = path.join(ROOT, 'outputs/cache/web-uploads');
const EVIDENCE_DIR = path.join(ROOT, 'outputs/evidence');
mkdirSync(WORK_DIR, { recursive: true });
mkdirSync(UPLOAD_DIR, { recursive: true });

const GALLERY_FILES = [
  { template: 'T1', engine: 'remotion-t1', file: 'T1_kinetic_typo.mp4', title: '动力字 · 信息图卡点' },
  { template: 'T2', engine: 'remotion-t2', file: 'T2_product_anatomy.mp4', title: '产品解剖 · 爆炸拆解' },
  { template: 'T3', engine: 'remotion-t3', file: 'T3_3d_physics_fx.mp4', title: '物理碰撞 · 粒子辉光' },
  { template: 'T4', engine: 'manim', file: 'T4_manim_math.mp4', title: '数学科普 · 傅里叶级数' },
  { template: 'T5', engine: 'remotion-t5', file: 'T5_svg_hairline.mp4', title: 'SVG 单线 · 等距描绘' },
  { template: 'T6', engine: 'remotion-t6', file: 'T6_talking_head_captions.mp4', title: '竖屏口播 · 卡点字幕' },
  { template: 'T7', engine: 'remotion-t7', file: 'T7_reference_forensics.mp4', title: '参考取证 · 分镜拆解' },
  { template: 'T8', engine: 'remotion-t8', file: 'T8_gsap_lottie.mp4', title: '网页动效 · GSAP×Lottie' },
  { template: 'T9', engine: 'sculta-cad', file: 'T9_sculta_cad.mp4', title: '参数化 CAD · 硬表面建模' },
  { template: 'T10', engine: 'blender', file: 'T10_blender_native.mp4', title: 'Blender 原生 · 摄影棚渲染' },
];

function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function serveFile(req, res, filePath, contentType) {
  if (!existsSync(filePath)) { json(res, 404, { error: 'not found' }); return; }
  const st = statSync(filePath);
  const range = req.headers.range;
  const headers = {
    'Content-Type': contentType,
    'Cache-Control': 'no-cache',
    'Accept-Ranges': 'bytes',
  };
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m) {
      let start;
      let end;
      if (!m[1] && m[2]) {
        const suffix = parseInt(m[2], 10);
        start = Math.max(0, st.size - suffix);
        end = st.size - 1;
      } else {
        start = m[1] ? parseInt(m[1], 10) : 0;
        end = m[2] ? parseInt(m[2], 10) : st.size - 1;
      }
      if (start > end || start >= st.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        res.end();
        return;
      }
      const clampedEnd = Math.min(end, st.size - 1);
      res.writeHead(206, {
        ...headers,
        'Content-Range': `bytes ${start}-${clampedEnd}/${st.size}`,
        'Content-Length': clampedEnd - start + 1,
      });
      if (req.method === 'HEAD') { res.end(); return; }
      createReadStream(filePath, { start, end: clampedEnd }).pipe(res);
      return;
    }
  }
  res.writeHead(200, { ...headers, 'Content-Length': st.size });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(filePath).pipe(res);
}

const TEMPLATE_EVIDENCE_DIR = {
  T1: 'T1_kinetic_typo', T2: 'T2_product_anatomy', T3: 'T3_3d_physics_fx', T4: 'T4_manim_math',
  T5: 'T5_svg_hairline', T6: 'T6_talking_head_captions', T7: 'T7_reference_forensics', T8: 'T8_gsap_lottie',
  T9: 'T9_sculta_cad', T10: 'T10_blender_native',
};

function posterUrlFor(template) {
  const dir = path.join(EVIDENCE_DIR, TEMPLATE_EVIDENCE_DIR[template] ?? '');
  if (!existsSync(dir)) return null;
  const frames = readdirSync(dir).filter((f) => /^frame_0[34]_.*\.png$/.test(f)).sort();
  const pick = frames.find((f) => f.startsWith('frame_03')) ?? frames[0];
  return pick ? `/evidence/${TEMPLATE_EVIDENCE_DIR[template]}/${pick}` : null;
}

function galleryList() {
  return GALLERY_FILES.map((g) => ({
    ...g,
    exists: existsSync(path.join(GALLERY_DIR, g.file)),
    url: `/gallery/${g.file}`,
    posterUrl: posterUrlFor(g.template),
  }));
}

// ---- 单并发 FIFO 渲染队列 ----
const jobs = new Map();
let jobSeq = 0;
let running = false;
const queue = [];

function pumpQueue() {
  if (running || !queue.length) return;
  running = true;
  const job = queue.shift();
  runJob(job).finally(() => {
    running = false;
    pumpQueue();
  });
}

function pushLog(job, line) {
  const stamp = new Date().toISOString();
  job.logs.push(`[${stamp}] ${line}`);
  if (job.logs.length > 400) job.logs.splice(0, job.logs.length - 400);
}

function runChild(job, cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, PATH: `${path.join(ROOT, 'bin')}:${process.env.PATH ?? ''}` }, ...opts });
    const started = Date.now();
    const onData = (buf) => {
      if (opts.silentStdout) return; // verify_video.py 原始 JSON 不进日志，改由 report.json 摘要一行
      for (const line of String(buf).split(/\r?\n/).filter(Boolean)) pushLog(job, line.slice(0, 400));
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.on('error', (err) => resolve({ code: -1, ms: Date.now() - started, error: String(err) }));
    child.on('close', (code) => resolve({ code: code ?? -1, ms: Date.now() - started }));
  });
}

async function runJob(job) {
  job.status = 'running';
  job.phase = 'rendering';
  job.started_at = new Date().toISOString();
  pushLog(job, `job ${job.id} start (${job.template})`);
  const manifestPath = path.join(WORK_DIR, `${job.id}_manifest.json`);
  writeFileSync(manifestPath, JSON.stringify(job.manifest, null, 2), 'utf8');
  const outRel = `web_${job.id}_${job.template}.mp4`;
  const outPath = path.join(GALLERY_DIR, outRel);
  const render = await runChild(job, process.execPath, ['src/cli.mjs', 'render', manifestPath, '--out', outPath], { env: { ...process.env, MOTION_QUIET_REPORT: '1' } });
  job.render_ms = render.ms;
  if (render.code !== 0) {
    job.status = 'failed';
    job.phase = 'failed';
    job.error = `render exit=${render.code}`;
    pushLog(job, job.error);
    job.finished_at = new Date().toISOString();
    return;
  }
  job.phase = 'verifying';
  pushLog(job, 'auto verify_video.py …');
  const evidenceName = `web_${job.id}`;
  const vw = job.manifest?.meta?.width;
  const vh = job.manifest?.meta?.height;
  const verifyArgs = ['scripts/verify_video.py', outPath, '--expect-audio', '--evidence-dir', path.join(EVIDENCE_DIR, evidenceName)];
  if (vw) verifyArgs.push('--expected-width', String(vw));
  if (vh) verifyArgs.push('--expected-height', String(vh));
  // 总长由 cli 的 buildTimeline 决定（已扣 xfade 重叠），从 manifest 场景时长近似：优先用 job 预存的 timeline
  const expectedDur = job.expectedDurationS ?? null;
  if (expectedDur) verifyArgs.push('--expected-duration', String(expectedDur), '--duration-tolerance', '0.35');
  const verify = await runChild(job, 'python3', verifyArgs, { silentStdout: true });
  job.verify_ms = verify.ms;
  const reportPath = path.join(EVIDENCE_DIR, evidenceName, 'report.json');
  if (existsSync(reportPath)) {
    try {
      const rep = JSON.parse(readFileSync(reportPath, 'utf8'));
      job.report = rep;
      job.checks = (rep.checks ?? []).map((c) => ({ name: c.name, pass: c.pass }));
      job.frames = (rep.frames ?? []).map((f) => `/evidence/${evidenceName}/${path.basename(f)}`);
      job.ok = rep.ok === true && verify.code === 0;
      pushLog(job, `[verify] ok=${rep.ok} ${rep.checks?.filter((c) => c.pass).length ?? 0}/${rep.checks?.length ?? 0} dur=${rep.duration_s}s lufs=${rep.loudness?.mean_volume_db ?? '?'}dB diff=${rep.max_adjacent_frame_diff ?? '?'}`);
    } catch { /* keep */ }
  }
  job.outputUrl = `/gallery/${outRel}`;
  job.status = job.ok ? 'done' : 'done-with-issues';
  job.phase = 'done';
  job.finished_at = new Date().toISOString();
  pushLog(job, `done ok=${job.ok} elapsed=${((Date.now() - new Date(job.started_at).getTime()) / 1000).toFixed(1)}s`);
}

function publicJob(job) {
  return {
    id: job.id,
    template: job.template,
    status: job.status,
    phase: job.phase,
    title: job.manifest?.meta?.title ?? '',
    created_at: job.created_at,
    started_at: job.started_at ?? null,
    finished_at: job.finished_at ?? null,
    render_ms: job.render_ms ?? null,
    verify_ms: job.verify_ms ?? null,
    ok: job.ok ?? null,
    error: job.error ?? null,
    outputUrl: job.outputUrl ?? null,
    checks: job.checks ?? null,
    frames: job.frames ?? null,
    queuePosition: job.status === 'queued' ? queue.indexOf(job) + 1 : 0,
    logsTail: job.logs.slice(-30),
  };
}

// ---- 精简 multipart 解析（单文件上传） ----
function parseMultipart(buffer, contentType) {
  const m = /boundary=(.+)$/.exec(contentType ?? '');
  if (!m) throw new Error('missing multipart boundary');
  const boundary = `--${m[1].trim()}`;
  const text = buffer.toString('latin1');
  const parts = text.split(boundary);
  for (const part of parts) {
    const headerEnd = part.indexOf('\r\n\r\n');
    if (headerEnd < 0) continue;
    const header = part.slice(0, headerEnd);
    const nameMatch = /name="([^"]+)"/.exec(header);
    const fileMatch = /filename="([^"]+)"/.exec(header);
    if (!nameMatch) continue;
    const bodyStart = headerEnd + 4;
    let body = part.slice(bodyStart);
    if (body.endsWith('\r\n')) body = body.slice(0, -2);
    if (fileMatch) {
      return { field: nameMatch[1], filename: fileMatch[1], data: Buffer.from(body, 'latin1') };
    }
  }
  throw new Error('no file part');
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);
    const pathname = url.pathname;

    if (pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (pathname === '/' || pathname === '/index.html') {
      const html = readFileSync(path.join(ROOT, 'src/server/index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    if (pathname === '/app.js') {
      const js = readFileSync(path.join(ROOT, 'src/server/app.js'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(js);
      return;
    }
    if (pathname.startsWith('/vendor/tweakpane/')) {
      const rel = pathname.slice('/vendor/tweakpane/'.length);
      const file = path.join(ROOT, 'node_modules/tweakpane/dist', rel);
      const safe = path.resolve(file);
      if (!safe.startsWith(path.join(ROOT, 'node_modules/tweakpane/dist'))) { json(res, 400, { error: 'bad path' }); return; }
      serveFile(req, res, safe, rel.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
      return;
    }
    if (pathname.startsWith('/gallery/')) {
      const name = path.basename(decodeURIComponent(pathname.slice('/gallery/'.length)));
      serveFile(req, res, path.join(GALLERY_DIR, name), 'video/mp4');
      return;
    }
    if (pathname.startsWith('/evidence/')) {
      const rest = pathname.slice('/evidence/'.length);
      const file = path.join(EVIDENCE_DIR, rest);
      const safe = path.resolve(file);
      if (!safe.startsWith(path.resolve(EVIDENCE_DIR))) { json(res, 400, { error: 'bad path' }); return; }
      serveFile(req, res, safe, safe.endsWith('.png') ? 'image/png' : 'application/json');
      return;
    }
    if (pathname === '/api/gallery' && req.method === 'GET') {
      json(res, 200, { templates: galleryList() });
      return;
    }
    if (pathname === '/api/route' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const routed = routeIntent(body);
      json(res, 200, routed);
      return;
    }
    if (pathname === '/api/render' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const manifest = body.manifest ?? routeIntent(body).manifest;
      assertValidManifest(manifest);
      jobSeq += 1;
      const id = `j${String(jobSeq).padStart(3, '0')}`;
      const template = body.template ?? manifest.scenes?.[0]?.engine ?? 'custom';
      const job = {
        id,
        template,
        manifest,
        status: 'queued',
        phase: 'queued',
        created_at: new Date().toISOString(),
        logs: [],
      };
      try { job.expectedDurationS = buildTimeline(manifest, manifest.meta?.fps ?? 30).total_s; } catch { job.expectedDurationS = null; }
      jobs.set(id, job);
      queue.push(job);
      pushLog(job, `queued template=${template}`);
      pumpQueue();
      json(res, 202, { job: publicJob(job) });
      return;
    }
    if (pathname === '/api/jobs' && req.method === 'GET') {
      json(res, 200, { jobs: [...jobs.values()].map(publicJob), queueLength: queue.length, running });
      return;
    }
    const jobMatch = /^\/api\/jobs\/(j\d+)$/.exec(pathname);
    if (jobMatch && req.method === 'GET') {
      const job = jobs.get(jobMatch[1]);
      if (!job) { json(res, 404, { error: 'job not found' }); return; }
      json(res, 200, { job: publicJob(job) });
      return;
    }
    if (pathname === '/api/forensics' && req.method === 'POST') {
      const buf = await readBody(req, 64 * 1024 * 1024);
      const part = parseMultipart(buf, req.headers['content-type'] ?? '');
      const safeName = path.basename(part.filename).replace(/[^\w.\-]+/g, '_');
      const dest = path.join(UPLOAD_DIR, `${Date.now()}_${safeName}`);
      writeFileSync(dest, part.data);
      const packDir = path.join(UPLOAD_DIR, `pack_${Date.now()}`);
      const py = path.join(ROOT, '.venv/bin/python');
      const r = await new Promise((resolve) => {
        const child = spawn(py, [path.join(ROOT, 'scripts/forensics_video.py'), dest, '--out-dir', packDir], {
          env: { ...process.env, PATH: `${path.join(ROOT, 'bin')}:${process.env.PATH ?? ''}` },
        });
        let stderr = '';
        child.stderr?.on('data', (d) => { stderr += String(d); });
        const timer = setTimeout(() => { child.kill('SIGKILL'); resolve({ status: -1, stderr: stderr + ' timeout' }); }, 300000);
        child.on('error', (err) => { clearTimeout(timer); resolve({ status: -1, stderr: String(err) }); });
        child.on('close', (code) => { clearTimeout(timer); resolve({ status: code ?? -1, stderr }); });
      });
      if (r.status !== 0) { json(res, 500, { error: 'forensics failed', tail: String(r.stderr ?? '').slice(-1000) }); return; }
      const report = JSON.parse(readFileSync(path.join(packDir, 'forensics.json'), 'utf8'));
      // 真闭环：关键帧同步到 public/uploads/<packId>/，前端按 publicBase 引用上传帧（非旧示例）
      const packId = path.basename(packDir);
      const publicBase = `uploads/${packId}`;
      const publicDest = path.join(ROOT, 'public', publicBase);
      mkdirSync(publicDest, { recursive: true });
      for (const sub of ['grid_keyframes', 'raw_keyframes']) {
        const srcDir = path.join(packDir, sub);
        if (existsSync(srcDir)) cpSync(srcDir, path.join(publicDest, sub), { recursive: true });
      }
      const promptByShot = {};
      for (const rel of report.prompts ?? []) {
        const m = /shot(\d+)/.exec(rel);
        const key = m ? String(parseInt(m[1], 10)) : null;
        if (!key) continue;
        try {
          promptByShot[key] = readFileSync(path.join(packDir, rel), 'utf8').split('\n').filter((l) => l.trim()).slice(0, 4);
        } catch { /* ignore missing prompt */ }
      }
      json(res, 200, { pack: path.relative(ROOT, packDir), publicBase, promptByShot, report });
      return;
    }
    json(res, 404, { error: `no route: ${req.method} ${pathname}` });
  } catch (err) {
    json(res, 400, { error: String(err?.message ?? err) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[workbench] http://${HOST}:${PORT} (root=${ROOT})`);
});

process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));
