// Motion Studio 工作台前端（原生 ES Modules，无框架）：
// 意图路由 / Tweakpane 双向绑定 / 串行队列轮询 / 质检展示 / 画廊切换。
import { Pane } from '/vendor/tweakpane/tweakpane.js';

const $ = (id) => document.getElementById(id);
const state = {
  manifest: null,
  template: null,
  routed: null,
  pane: null,
  params: null,
  pollTimer: null,
  gallery: [],
};

async function api(path, options) {
  const res = await fetch(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

function syncManifestToJson() {
  $('manifestJson').value = state.manifest ? JSON.stringify(state.manifest, null, 2) : '';
}

function renderSceneList() {
  const host = $('sceneList');
  host.innerHTML = '';
  if (!state.manifest) return;
  for (const sc of state.manifest.scenes ?? []) {
    const row = document.createElement('div');
    row.className = 'scene-row';
    row.innerHTML = `<span class="sid">${sc.id}</span><span>${sc.engine}</span><span class="smeta">${sc.duration_s}s${sc.transition?.type === 'fade' ? ' · fade ' + (sc.transition.duration_s ?? 0.4) + 's' : ''}</span>`;
    host.appendChild(row);
  }
  $('previewTitle').textContent = state.manifest.meta?.title ?? '（未命名）';
  $('previewMeta').textContent = `${state.manifest.meta?.aspect ?? ''} · ${state.manifest.meta?.width ?? ''}x${state.manifest.meta?.height ?? ''} · ${state.manifest.meta?.fps ?? 30}fps`;
}

function themeFromPreset(name) {
  const presets = {
    klein: { bg: '#0A0E1A', fg: '#F2F4F8', muted: '#8E99B8', accent: '#3B5BFF', accent2: '#FFB03A' },
    obsidian: { bg: '#0D1017', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' },
    aurora: { bg: '#08131A', fg: '#EAF6F2', muted: '#7FA8A0', accent: '#2FD4C4', accent2: '#FFC857' },
  };
  return presets[name] ?? presets.obsidian;
}

function currentThemeName(theme) {
  if (!theme) return 'obsidian';
  const key = (c) => String(c ?? '').toLowerCase();
  if (key(theme.accent) === '#3b5bff') return 'klein';
  if (key(theme.accent) === '#2fd4c4') return 'aurora';
  return 'obsidian';
}

function rebuildPane() {
  if (state.pane) state.pane.dispose();
  const host = $('tweakHost');
  host.innerHTML = '';
  if (!state.manifest) {
    host.innerHTML = '<p class="hint" style="padding:12px">先路由或点选模板，这里会出现参数面板。</p>';
    state.pane = null;
    return;
  }
  const m = state.manifest;
  const params = {
    aspect: m.meta.aspect ?? '16:9',
    theme: currentThemeName(m.meta.theme),
    personality: personalityLabel(m.meta.motionPreset),
    title: m.meta.title ?? '',
    bpm: m.audio?.bpm ?? 112,
    beatShiftMs: 0,
    duration: totalDuration(m),
    lufs: m.audio?.target_lufs ?? -14,
  };
  const scene0 = m.scenes?.[0] ?? {};
  if (scene0.engine === 'remotion-t2' || scene0.engine === 'sculta-cad' || String(m.meta.title).includes('解剖')) {
    params['explodeScale'] = scene0.params?.explodeScale ?? 1.0;
  }
  if (scene0.engine === 'blender') {
    params['renderEngine'] = scene0.params?.engine ?? 'BLENDER_EEVEE_NEXT';
    params['renderSamples'] = scene0.params?.samples ?? 8;
  }
  if (scene0.engine === 'manim') {
    params['harmonics'] = (scene0.params?.amplitudes?.length ?? 5);
  }
  if (scene0.engine === 'remotion-t5') {
    params['seed'] = scene0.params?.seed ?? 7;
  }
  state.params = params;
  const pane = new Pane({ title: '参数微调', container: host });
  state.pane = pane;

  pane.addBinding(params, 'aspect', { label: '画幅比例', options: { '16:9 横屏': '16:9', '9:16 竖屏': '9:16', '4:5': '4:5', '1:1 方形': '1:1' } }).on('change', (ev) => {
    m.meta.aspect = ev.value;
    const sizes = { '16:9': [1280, 720], '9:16': [720, 1280], '4:5': [864, 1080], '1:1': [960, 960] };
    const [w, h] = sizes[ev.value] ?? [1280, 720];
    m.meta.width = w; m.meta.height = h;
    syncManifestToJson(); renderSceneList();
  });
  pane.addBinding(params, 'theme', { label: '主题色板', options: { '深空克莱因': 'klein', '曜石琥珀': 'obsidian', '极光青': 'aurora' } }).on('change', (ev) => {
    m.meta.theme = themeFromPreset(ev.value);
    syncManifestToJson();
  });
  pane.addBinding(params, 'personality', { label: '动效人格', options: { premium: 'premium', snappy: 'snappy', playful: 'playful' } }).on('change', (ev) => {
    m.meta.motionPreset = ev.value === 'smooth' ? 'premium' : ev.value;
    syncManifestToJson();
  });
  pane.addBinding(params, 'title', { label: '主标题' }).on('change', (ev) => {
    m.meta.title = ev.value;
    renderSceneList(); syncManifestToJson();
  });
  pane.addBinding(params, 'bpm', { label: 'BPM节拍',  min: 60, max: 180, step: 1 }).on('change', (ev) => {
    if (!m.audio) m.audio = {};
    m.audio.bpm = Math.round(ev.value);
    syncManifestToJson();
  });
  pane.addBinding(params, 'beatShiftMs', { label: '节拍偏移ms',  min: -300, max: 300, step: 5 }).on('change', (ev) => {
    const shift = ev.value / 1000;
    if (!m.audio) m.audio = {};
    if (!m.audio._baseBeatTimes) m.audio._baseBeatTimes = [...(m.audio.beat_times ?? [])];
    const base = m.audio._baseBeatTimes;
    if (base.length) {
      m.audio.beat_times = base.map((b) => Math.max(0, +(b + shift).toFixed(3)));
    }
    syncManifestToJson();
  });
  pane.addBinding(params, 'duration', { label: '成片时长秒',  min: 1, max: 30, step: 0.5 }).on('change', (ev) => {
    scaleScenes(m, ev.value);
    syncManifestToJson(); renderSceneList();
  });
  pane.addBinding(params, 'lufs', { label: '目标响度LUFS',  min: -24, max: -8, step: 1 }).on('change', (ev) => {
    if (!m.audio) m.audio = {};
    m.audio.target_lufs = ev.value;
    syncManifestToJson();
  });
  if ('explodeScale' in params) {
    pane.addBinding(params, 'explodeScale', { label: '爆炸强度',  min: 0.4, max: 1.8, step: 0.05 }).on('change', (ev) => {
      const sc = m.scenes?.[0];
      if (sc) { sc.params = sc.params ?? {}; sc.params.explodeScale = ev.value; }
      syncManifestToJson();
    });
  }
  if ('harmonics' in params) {
    pane.addBinding(params, 'harmonics', { label: '谐波阶数',  min: 1, max: 8, step: 1 }).on('change', (ev) => {
      const sc = m.scenes?.[0];
      if (sc?.params) {
        const all = [1.9, 0.62, 0.3, 0.16, 0.08, 0.05, 0.03, 0.02];
        const fr = [1, 2, 3, 4, 5, 6, 7, 8];
        sc.params.amplitudes = all.slice(0, ev.value);
        sc.params.frequencies = fr.slice(0, ev.value);
      }
      syncManifestToJson();
    });
  }
  if ('renderEngine' in params) {
    pane.addBinding(params, 'renderEngine', { label: '渲染引擎', options: { EEVEE: 'BLENDER_EEVEE_NEXT', Cycles: 'CYCLES' } }).on('change', (ev) => {
      const sc = m.scenes?.[0];
      if (sc) { sc.params = sc.params ?? {}; sc.params.engine = ev.value; }
      syncManifestToJson();
    });
    pane.addBinding(params, 'renderSamples', { label: '采样数', min: 1, max: 16, step: 1 }).on('change', (ev) => {
      const sc = m.scenes?.[0];
      if (sc) { sc.params = sc.params ?? {}; sc.params.samples = Math.round(ev.value); }
      syncManifestToJson();
    });
  }
  if ('seed' in params) {
    pane.addBinding(params, 'seed', { label: '随机种子',  min: 1, max: 99, step: 1 }).on('change', (ev) => {
      const sc = m.scenes?.[0];
      if (sc) { sc.params = sc.params ?? {}; sc.params.seed = Math.round(ev.value); }
      syncManifestToJson();
    });
  }
}

function personalityLabel(v) {
  return v === 'snappy' ? 'snappy' : v === 'playful' ? 'playful' : 'premium';
}

function totalDuration(m) {
  const scenes = m.scenes ?? [];
  let total = scenes.reduce((s, sc) => s + (sc.duration_s ?? 0), 0);
  scenes.forEach((sc, i) => { if (i > 0 && sc.transition?.type === 'fade') total -= sc.transition.duration_s ?? 0.4; });
  return Math.round(total * 10) / 10;
}

function scaleScenes(m, targetTotal) {
  const scenes = m.scenes ?? [];
  if (!scenes.length) return;
  const cur = totalDuration(m);
  if (!cur) return;
  const factor = targetTotal / cur;
  for (const sc of scenes) sc.duration_s = Math.max(0.5, Math.round(sc.duration_s * factor * 100) / 100);
}

function posterForTemplate(template) {
  const item = (state.gallery ?? []).find((g) => g.template === template);
  return item?.posterUrl ?? null;
}

async function loadGallery() {
  const data = await api('/api/gallery');
  state.gallery = data.templates ?? [];
  const grid = $('galleryGrid');
  grid.innerHTML = '';
  for (const t of state.gallery) {
    const btn = document.createElement('button');
    btn.className = 'tpl-card' + (state.template === t.template ? ' active' : '');
    btn.dataset.template = t.template;
    btn.innerHTML = `<div class="tno">${t.template} · ${t.engine}</div><div class="ttitle">${t.title}</div><div class="tfile">${t.file}${t.exists ? '' : '（未生成）'}</div>`;
    btn.onclick = () => selectTemplate(t.template);
    grid.appendChild(btn);
  }
}

async function selectTemplate(template) {
  const prompts = {
    T1: '动力字标题信息图',
    T2: '镜头爆炸拆解展示',
    T3: '粒子物理碰撞特效',
    T4: '傅里叶级数科普动画',
    T5: '等距建筑线条动画',
    T6: '竖屏口播卡点字幕',
    T7: '复刻参考视频取证分镜',
    T8: '网页动效卡片',
    T9: 'CAD 布尔建模机械零件拆解',
    T10: 'Blender Cycles 摄影棚渲染',
  };
  $('promptInput').value = prompts[template] ?? template;
  await doRoute();
  const item = state.gallery.find((g) => g.template === template);
  if (item?.exists) {
    const video = $('previewVideo');
    const poster = posterForTemplate(template);
    if (poster) video.setAttribute('poster', poster);
    video.src = item.url;
    video.load();
  }
}

async function doRoute() {
  const text = $('promptInput').value.trim();
  const aspect = $('aspectSelect').value || undefined;
  const durationRaw = Number($('durationInput').value || 0);
  const body = { text, aspect, duration_s: durationRaw > 0 ? durationRaw : undefined };
  const routed = await api('/api/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  state.routed = routed;
  state.manifest = routed.manifest;
  state.template = routed.template;
  $('routeReason').textContent = `路由到 ${routed.template} · ${routed.engine}（置信 ${(routed.confidence * 100).toFixed(0)}%）：${routed.reason}`;
  const galItem = (state.gallery ?? []).find((g) => g.template === routed.template);
  if (galItem?.exists) {
    const video = $('previewVideo');
    const poster = galItem.posterUrl ?? posterForTemplate(routed.template);
    if (poster) video.setAttribute('poster', poster);
    video.src = galItem.url;
    video.load();
    video.dataset.job = '';
  }
  $('renderBtn').disabled = false;
  syncManifestToJson();
  renderSceneList();
  rebuildPane();
  document.querySelectorAll('.tpl-card').forEach((el) => el.classList.toggle('active', el.dataset.template === routed.template));
  return routed;
}

async function startRender() {
  let manifest = state.manifest;
  try {
    manifest = JSON.parse($('manifestJson').value || 'null');
  } catch { /* fall through */ }
  if (!manifest) {
    $('routeReason').textContent = '还没有 manifest：先点「智能路由」或点选模板。';
    return;
  }
  state.manifest = manifest;
  const res = await api('/api/render', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ manifest, template: state.template ?? manifest.scenes?.[0]?.engine }),
  });
  state.pendingJobId = res.job.id;
  $('routeReason').textContent = `已提交渲染任务 ${res.job.id}（串行队列）…`;
  startPolling();
  await refreshJobs(res.job.id);
}

async function refreshJobs(focusId) {
  const data = await api('/api/jobs');
  const host = $('jobsHost');
  host.innerHTML = '';
  const jobs = [...(data.jobs ?? [])].reverse();
  if (!jobs.length) {
    host.innerHTML = '<p class="hint">暂无任务。</p>';
    return;
  }
  for (const job of jobs.slice(0, 6)) {
    const card = document.createElement('div');
    card.className = 'job-card';
    const badgeCls = job.status === 'done' ? 'ok' : job.status === 'running' ? 'run' : job.status === 'queued' ? 'queue' : 'fail';
    const badgeText = job.status === 'done' ? (job.ok ? '质检通过' : '已完成·有问题') : job.status;
    const elapsed = job.render_ms ? `${(job.render_ms / 1000).toFixed(1)}s` : '—';
    let checksHtml = '';
    if (job.checks?.length) {
      checksHtml = `<div class="checks">${job.checks.map((c) => `<span class="check ${c.pass ? 'pass' : 'fail'}">${c.pass ? '✓' : '✗'} ${checkLabel(c.name)}</span>`).join('')}</div>`;
    }
    let framesHtml = '';
    if (job.frames?.length) {
      framesHtml = `<div class="frames">${job.frames.map((f) => `<img src="${f}" alt="关键帧" />`).join('')}</div>`;
    }
    let logsHtml = '';
    if (job.logsTail?.length) {
      const cleaned = job.logsTail
        .map((l) => l.replace(/[{}"]/g, ' ').replace(/\s+/g, ' ').trim())
        .filter((l) => l && !/^(mean|detail|pass|name)\b/.test(l) && l.length > 2)
        .slice(-18);
      logsHtml = `<div class="logs">${cleaned.map((l) => l.replace(/</g, '&lt;')).join('\n')}</div>`;
    }
    card.innerHTML = `
      <div class="job-head"><strong>${job.id} · ${job.template}</strong><span class="badge ${badgeCls}">${badgeText}</span></div>
      <div class="hint" style="margin-top:6px">${escapeHtml(job.title)} · 渲染 ${elapsed}${job.queuePosition ? ` · 队列第 ${job.queuePosition} 位` : ''}</div>
      ${checksHtml}${framesHtml}${logsHtml}`;
    host.appendChild(card);
    const shouldLoad = state.pendingJobId && job.id === state.pendingJobId
      && (job.status === 'done' || job.status === 'done-with-issues') && job.outputUrl;
    if (shouldLoad) {
      const video = $('previewVideo');
      if (video.dataset.job !== job.id) {
        video.dataset.job = job.id;
        const poster = job.frames?.[2] ?? job.frames?.[0];
        if (poster) video.setAttribute('poster', poster);
        video.src = `${job.outputUrl}?t=${Date.now()}`;
        video.load();
        $('previewTitle').textContent = `${job.template} · ${job.id}`;
        state.pendingJobId = null;
      }
    }
  }
  const anyActive = jobs.some((j) => j.status === 'running' || j.status === 'queued');
  if (!anyActive && state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

const CHECK_ZH = {
  has_video_stream: '视频流', fps_positive: '帧率正常', width: '宽度', height: '高度', duration: '时长',
  has_audio_stream: '音轨就绪', no_audio_stream: '无音轨', full_decode: '全片解码',
  loudness_parsed: '响度解析', loudness_not_silent: '非静音',
  frames_extracted: '关键帧', frames_not_blank: '画面非空', frames_have_motion: '动态有效',
};
function checkLabel(name) { return CHECK_ZH[name] ?? name; }

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function startPolling() {
  if (state.pollTimer) return;
  state.pollTimer = setInterval(() => { refreshJobs().catch(() => {}); }, 2500);
}

async function doForensics() {
  const fileInput = $('forensicsFile');
  const file = fileInput.files?.[0];
  if (!file) {
    $('forensicsHint').textContent = '请先选择一个视频/音频文件再点取证。';
    return;
  }
  const fd = new FormData();
  fd.append('file', file);
  $('forensicsHint').textContent = `取证中：${file.name} …`;
  try {
    const res = await api('/api/forensics', { method: 'POST', body: fd });
    const r = res.report;
    $('forensicsHint').textContent = `取证完成：${r.media.width}x${r.media.height} · ${r.media.duration_s}s · BPM ${r.audio?.bpm ?? '—'} · ${r.shots?.length ?? 0} 个镜头 → 已写入 ${res.pack}`;
    $('promptInput').value = '复刻参考视频';
    await doRoute();
    // 回填真实取证结果到刚路由出的 T7 manifest（不再空壳 shots）
    try {
      const m = state.manifest;
      const sc = m?.scenes?.[0];
      if (sc && r) {
        sc.content = sc.content ?? {};
        sc.content.shots = (r.shots ?? []).map((sh) => ({
          shot: sh.shot, start_s: sh.start_s, end_s: sh.end_s, tier: sh.tier,
          motion_strength: sh.motion_strength, gridImage: sh.grid_frame ? `${res.publicBase ?? 'reference_pack'}/${sh.grid_frame}` : '',
        }));
        sc.content.beat_times = r.audio?.beat_times ?? [];
        sc.content.accent_times = r.audio?.accent_times ?? [];
        sc.content.bpm = r.audio?.bpm ?? null;
        sc.content.mediaLine = r.media ? `${r.media.width}x${r.media.height} · ${r.media.fps}fps · ${r.media.duration_s}s · ${r.media.video_codec}` : '';
        sc.content.cutLine = `切镜点 ${(r.cuts_s ?? []).map((c) => `${Number(c).toFixed(1)}s`).join(', ') || '—'}`;
        sc.content.promptByShot = res.promptByShot ?? {};
        sc.content.promptLines = res.promptByShot?.['1'] ?? sc.content.promptLines ?? [];
        if (m.audio) { m.audio.bpm = r.audio?.bpm ?? m.audio.bpm; m.audio.beat_times = sc.content.beat_times; }
        syncManifestToJson();
        renderSceneList();
      }
    } catch { /* 回填失败不阻断取证提示 */ }
  } catch (err) {
    $('forensicsHint').textContent = `取证失败：${err.message}`;
  }
}

async function init() {
  try {
    await loadGallery();
    rebuildPane();
    $('routeReason').textContent = '服务已连接。输入一句话点「智能路由」，或点选左侧模板直接载入。';
  } catch (err) {
    $('svcDot').classList.add('err');
    $('routeReason').textContent = `服务连接失败：${err.message}`;
  }
  $('routeBtn').onclick = () => doRoute().catch((e) => { $('routeReason').textContent = `路由失败：${e.message}`; });
  $('renderBtn').onclick = () => startRender().catch((e) => { $('routeReason').textContent = `提交失败：${e.message}`; });
  $('forensicsBtn').onclick = () => doForensics();
  $('applyJsonBtn').onclick = async () => {
    try {
      const parsed = JSON.parse($('manifestJson').value);
      state.manifest = parsed;
      state.template = parsed.scenes?.[0]?.engine ?? state.template;
      $('renderBtn').disabled = false;
      $('jsonHint').textContent = '已载入（渲染时由后端严格校验）。';
      renderSceneList();
      rebuildPane();
    } catch (e) {
      $('jsonHint').textContent = `JSON 解析失败：${e.message}`;
    }
  };
  document.querySelectorAll('#examples .chip').forEach((chip) => {
    chip.onclick = () => { $('promptInput').value = chip.textContent.trim(); doRoute().catch(() => {}); };
  });
  document.addEventListener('visibilitychange', () => {
    const video = $('previewVideo');
    if (document.hidden && video && !video.paused) video.pause();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshJobs().catch(() => {});
  });
  const fileInput = $('forensicsFile');
  fileInput?.addEventListener('change', () => {
    $('forensicsFileName').textContent = fileInput.files?.[0]?.name ?? '未选择文件';
  });
  $('svcText').textContent = window.location.host;
  const t1 = (state.gallery ?? []).find((g) => g.template === 'T1');
  if (t1?.exists) {
    const v0 = $('previewVideo');
    if (t1.posterUrl) v0.setAttribute('poster', t1.posterUrl);
    v0.src = t1.url;
    v0.load();
  }
  const previewVideo = $('previewVideo');
  const seekToClimax = () => {
    if (previewVideo.paused && previewVideo.currentTime < 0.05 && Number.isFinite(previewVideo.duration) && previewVideo.duration > 0) {
      previewVideo.currentTime = Math.min(1.5, previewVideo.duration * 0.5);
    }
  };
  previewVideo?.addEventListener('loadeddata', seekToClimax);
  previewVideo?.addEventListener('canplay', seekToClimax);
  previewVideo?.addEventListener('seeked', seekToClimax);
  refreshJobs().catch(() => {});
}

init();
