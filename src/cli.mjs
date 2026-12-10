#!/usr/bin/env node
// Motion Studio CLI：render <manifest.json> --out <output.mp4>
// 流程：校验 manifest → 按帧精确时间轴(buildTimeline)逐场景串行渲染 → FFmpeg 终合成
// （转场/双轨混音(人声优先)/响度/可选字幕烧录 → h264+yuv420p+aac+faststart）
// 时间轴纪律（WP2 整改3）：xfade 重叠量在 buildTimeline 中统一扣除，场景起始/总长/音轨/字幕全以之为准。
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEngine } from './engines/index.mjs';
import { synthBeatWav, beatTimesFor } from './audio/synth.mjs';
import { resolveOpenverseBgm } from './audio/openverse.mjs';
import { assertValidManifest, buildTimeline, resolveSize } from './schema/validate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = existsSync(path.join(ROOT, 'bin/ffmpeg')) ? path.join(ROOT, 'bin/ffmpeg') : 'ffmpeg';

function run(args, label) {
  const t0 = Date.now();
  const r = spawnSync(args[0], args.slice(1), { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) {
    throw new Error(`${label} 失败 (exit=${r.status})\n${(r.stderr ?? '').slice(-3000)}`);
  }
  return { ms: Date.now() - t0, stderr: r.stderr ?? '' };
}

const FFPROBE = existsSync(path.join(ROOT, 'bin/ffprobe')) ? path.join(ROOT, 'bin/ffprobe') : 'ffprobe';

function probeChannels(file) {
  const r = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  const n = parseInt(String(r.stdout ?? '').trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

// 统一到立体声：单声道复制双声道（sidechaincompress 要求两路格式/布局一致）
function stereoChain(file) {
  return probeChannels(file) === 1 ? 'pan=stereo|c0=c0|c1=c0' : 'anull';
}

function srtTime(s) {
  const ms = Math.round(s * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
  const sec = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  return `${h}:${m}:${sec},${String(ms % 1000).padStart(3, '0')}`;
}

async function resolveBgm({ manifest, workDir, totalS }) {
  const source = manifest.audio?.source ?? { kind: 'none' };
  const kind = source.kind;
  if (kind === 'synth') {
    const bpm = manifest.audio?.bpm ?? 112;
    const p = path.join(workDir, 'audio_synth.wav');
    writeFileSync(p, synthBeatWav({ bpm, duration_s: totalS + 0.1, pattern: source.synthPattern ?? 'drums-chords' }));
    return { path: p, kind, bpm };
  }
  if (kind === 'file') {
    const p = path.resolve(path.dirname(manifest._path), source.path ?? '');
    if (!existsSync(p)) throw new Error(`audio.source.path 不存在: ${p}`);
    return { path: p, kind };
  }
  if (kind === 'openverse') {
    const res = await resolveOpenverseBgm({ query: source.query ?? 'ambient', fallbackPattern: source.synthPattern ?? 'drums-chords' });
    if (res.file) return { path: res.file, kind: 'openverse', track: res.track };
    const bpm = manifest.audio?.bpm ?? 112;
    const p = path.join(workDir, 'audio_synth.wav');
    writeFileSync(p, synthBeatWav({ bpm, duration_s: totalS + 0.1, pattern: res.pattern ?? 'drums-chords' }));
    return { path: p, kind: 'openverse-fallback-synth', bpm, openverseQuery: source.query };
  }
  const p = path.join(workDir, 'audio_silence.wav');
  run([FFMPEG, '-y', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', String(totalS + 0.1), p], 'silence-gen');
  return { path: p, kind: 'none' };
}

function forensicsCommand(args) {
  const input = args[0];
  const outIdx = args.indexOf('--out-dir');
  const outDir = outIdx >= 0 ? args[outIdx + 1] : null;
  if (!input || !outDir) {
    console.error('用法: node src/cli.mjs forensics <input.mp4> --out-dir <pack_dir>');
    process.exit(2);
  }
  const py = path.join(ROOT, '.venv/bin/python');
  const script = path.join(ROOT, 'scripts/forensics_video.py');
  const r = spawnSync(py, [script, path.resolve(input), '--out-dir', path.resolve(outDir)], {
    stdio: 'inherit',
    env: { ...process.env, PATH: `${path.join(ROOT, 'bin')}:${process.env.PATH ?? ''}` },
  });
  process.exit(r.status ?? 1);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv[0] === 'forensics') {
    forensicsCommand(argv.slice(1));
    return;
  }
  if (argv[0] !== 'render' || !argv[1] || argv.includes('--help')) {
    console.error('用法: node src/cli.mjs render <manifest.json> --out <output.mp4>');
    console.error('      node src/cli.mjs forensics <input.mp4> --out-dir <pack_dir>');
    process.exit(argv[0] === 'render' ? 0 : 2);
  }
  const manifestPath = path.resolve(argv[1]);
  const outIdx = argv.indexOf('--out');
  if (outIdx < 0 || !argv[outIdx + 1]) {
    console.error('缺少 --out <output.mp4>');
    process.exit(2);
  }
  const outPath = path.resolve(argv[outIdx + 1]);
  const started = Date.now();

  const manifest = assertValidManifest(JSON.parse(readFileSync(manifestPath, 'utf8')));
  manifest._path = manifestPath;
  const { width, height } = resolveSize(manifest.meta);
  const fps = manifest.meta.fps ?? 30;
  const timeline = buildTimeline(manifest, fps);
  const totalFrames = timeline.totalFrames;
  const totalS = timeline.total_s;
  const workName = path.basename(manifestPath, path.extname(manifestPath));
  const workDir = path.join(ROOT, 'outputs/work', workName);
  const segDir = path.join(workDir, 'segments');
  const bundleDir = path.join(workDir, 'bundle');
  mkdirSync(segDir, { recursive: true });
  mkdirSync(path.dirname(outPath), { recursive: true });
  console.log(`[timeline] total=${totalS.toFixed(2)}s/${totalFrames}f scenes=${timeline.scenes.map((s) => `${s.id}@${s.start_s.toFixed(2)}s`).join(' ')}`);

  // 1) 逐场景串行渲染分镜（重任务串行，避免并发占满 CPU）
  const sceneReports = [];
  const segments = [];
  for (let i = 0; i < manifest.scenes.length; i++) {
    const scene = manifest.scenes[i];
    const tl = timeline.scenes[i];
    const segPath = path.join(segDir, `seg_${String(i).padStart(2, '0')}_${scene.id}.mp4`);
    const t0 = Date.now();
    console.log(`[render] scene ${i + 1}/${manifest.scenes.length} ${scene.id} engine=${scene.engine} dur=${scene.duration_s}s start=${tl.start_s.toFixed(2)}s`);
    const adapter = getEngine(scene.engine);
    await adapter({
      manifest, scene, outPath: segPath, bundleDir, width, height, fps,
      sceneStart_s: tl.start_s,
      sceneStartFrame: tl.startFrame,
      nextOverlapFrames: i + 1 < timeline.scenes.length ? timeline.scenes[i + 1].overlapInFrames : 0,
      overlapInFrames: tl.overlapInFrames,
    });
    const ms = Date.now() - t0;
    console.log(`[render] done ${scene.id} (${(ms / 1000).toFixed(1)}s)`);
    segments.push(segPath);
    sceneReports.push({ id: scene.id, engine: scene.engine, duration_s: scene.duration_s, start_s: tl.start_s, segment: segPath, render_ms: ms });
  }

  // 2) 音轨解析：BGM(source) + 可选人声轨(voice)。人声存在时双轨混音、人声优先。
  const audioCfg = manifest.audio ?? {};
  let beatTimes = audioCfg.beat_times ?? [];
  const bgm = await resolveBgm({ manifest, workDir, totalS });
  if (bgm.kind === 'synth' || bgm.kind === 'openverse-fallback-synth') {
    const bpm = bgm.bpm ?? audioCfg.bpm ?? 112;
    if (!beatTimes.length) beatTimes = beatTimesFor({ bpm, duration_s: totalS });
    console.log(`[audio] bgm synth bpm=${bpm} beats=${beatTimes.length} -> ${bgm.path}`);
  } else {
    console.log(`[audio] bgm ${bgm.kind} -> ${bgm.path}`);
  }
  let voicePath = null;
  if (audioCfg.voice?.path) {
    voicePath = path.resolve(path.dirname(manifestPath), audioCfg.voice.path);
    if (!existsSync(voicePath)) throw new Error(`audio.voice.path 不存在: ${voicePath}`);
    console.log(`[audio] voice ${voicePath}`);
  }

  // 3) FFmpeg 终合成（滤镜脚本参数直传；FFmpeg 9 已移除 -filter_complex_script）
  const segDurS = timeline.scenes.map((s) => s.duration_s);
  const lines = [];
  lines.push(`[0:v]settb=AVTB,setsar=1,fps=${fps},format=yuv420p,scale=w=iw:h=ih:in_range=full:out_range=tv[s0]`);
  let curLabel = 's0';
  let curDur = segDurS[0];
  for (let i = 1; i < segments.length; i++) {
    lines.push(`[${i}:v]settb=AVTB,setsar=1,fps=${fps},format=yuv420p,scale=w=iw:h=ih:in_range=full:out_range=tv[s${i}]`);
    const tr = manifest.scenes[i].transition ?? { type: 'cut' };
    if (tr.type === 'fade') {
      const d = tr.duration_s ?? 0.4;
      const offset = Math.max(0, curDur - d);
      lines.push(`[${curLabel}][s${i}]xfade=transition=fade:duration=${d}:offset=${offset.toFixed(3)}[v${i}]`);
      curDur = curDur + segDurS[i] - d;
    } else {
      lines.push(`[${curLabel}][s${i}]concat=n=2:v=1:a=0[v${i}]`);
      curDur += segDurS[i];
    }
    curLabel = `v${i}`;
  }
  let videoLabel = curLabel;
  const subtitles = audioCfg.subtitles ?? [];
  if (audioCfg.burn_in === true && subtitles.length) {
    const srtPath = path.join(workDir, 'subs.srt');
    const srt = subtitles.map((s, i) => `${i + 1}\n${srtTime(s.start_s)} --> ${srtTime(s.end_s)}\n${s.text}\n`).join('\n');
    writeFileSync(srtPath, srt, 'utf8');
    lines.push(`[${videoLabel}]subtitles=${srtPath.replace(/:/g, '\\:').replace(/'/g, "\\'")}:force_style='FontName=Noto Sans CJK SC,FontSize=19,PrimaryColour=&HFFFFFF,OutlineColour=&HAA000000,BorderStyle=1,Outline=2,Shadow=0,Alignment=2,MarginV=30'[vfinal]`);
    videoLabel = 'vfinal';
  }
  const fadeIn = audioCfg.fade_in_s ?? 0.15;
  const fadeOut = audioCfg.fade_out_s ?? 0.3;
  const lufs = audioCfg.target_lufs ?? -14;
  const fadeChain = `afade=t=in:st=0:d=${fadeIn},afade=t=out:st=${Math.max(0, totalS - fadeOut).toFixed(3)}:d=${fadeOut},loudnorm=I=${lufs}:TP=-1.5:LRA=11`;
  const trimChain = `atrim=0:${totalS.toFixed(3)},asetpts=N/SR/TB,apad,atrim=0:${totalS.toFixed(3)}`;
  const bgmStartS = audioCfg.source?.start_offset_s ?? 0;
  const bgmTrimChain = bgmStartS > 0
    ? `atrim=${bgmStartS}:${(bgmStartS + totalS).toFixed(3)},asetpts=N/SR/TB,apad,atrim=0:${totalS.toFixed(3)}`
    : trimChain;
  let audioInputPaths;
  if (voicePath) {
    const voiceIdx = segments.length;
    const bgmIdx = segments.length + 1;
    lines.push(`[${voiceIdx}:a]${trimChain},aresample=44100,${stereoChain(voicePath)},aformat=sample_fmts=fltp:channel_layouts=stereo[vox]`);
    lines.push(`[${bgmIdx}:a]${bgmTrimChain},aresample=44100,${stereoChain(bgm.path)},aformat=sample_fmts=fltp:channel_layouts=stereo[bgmraw]`);
    // [vox] 标签在滤镜图中只能消费一次，须 asplit 成侧链与主混音两路
    lines.push(`[vox]asplit=2[voxMain][voxSc]`);
    lines.push(`[bgmraw][voxSc]sidechaincompress=threshold=0.03:ratio=8:attack=200:release=300[ducked]`);
    lines.push(`[ducked][voxMain]amix=inputs=2:weights='0.7 1.0':normalize=0,${fadeChain}[aout]`);
    audioInputPaths = [voicePath, bgm.path];
  } else {
    const aIdx = segments.length;
    lines.push(`[${aIdx}:a]${bgmTrimChain},${fadeChain}[aout]`);
    audioInputPaths = [bgm.path];
  }
  const filterPath = path.join(workDir, 'filter.txt');
  writeFileSync(filterPath, lines.join(';\n'), 'utf8');

  const ffArgs = ['-y', '-v', 'error'];
  for (const seg of segments) ffArgs.push('-i', seg);
  for (const p of audioInputPaths) ffArgs.push('-i', p);
  ffArgs.push(
    '-filter_complex', lines.join(';'),
    '-map', `[${videoLabel}]`, '-map', '[aout]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '44100',
    '-movflags', '+faststart', '-t', (totalS + 0.05).toFixed(3), outPath,
  );
  console.log(`[mux] ffmpeg final -> ${outPath} (total=${totalS.toFixed(2)}s)`);
  const muxRes = run([FFMPEG, ...ffArgs], 'ffmpeg-final-mux');

  const report = {
    manifest: manifestPath,
    out: outPath,
    width, height, fps,
    total_duration_s: Math.round(totalS * 1000) / 1000,
    total_frames: totalFrames,
    timeline: timeline.scenes.map((s) => ({ id: s.id, start_s: s.start_s, end_s: s.end_s, overlapInFrames: s.overlapInFrames })),
    audio: {
      bgm_kind: bgm.kind,
      bgm_track: bgm.track ?? null,
      voice: voicePath,
      bpm: audioCfg.bpm ?? bgm.bpm ?? null,
      beat_times_count: beatTimes.length,
      target_lufs: lufs,
    },
    scenes: sceneReports,
    mux_ms: muxRes.ms,
    elapsed_ms: Date.now() - started,
  };
  writeFileSync(path.join(workDir, 'build-report.json'), JSON.stringify(report, null, 2), 'utf8');
  if (process.env.MOTION_QUIET_REPORT === '1') {
    console.log(`[cli] done out=${outPath} elapsed=${(report.elapsed_ms / 1000).toFixed(1)}s`);
  } else {
    console.log(JSON.stringify(report, null, 2));
  }
}

main().catch((err) => {
  console.error(`[cli] FAILED: ${err?.stack ?? err}`);
  process.exit(1);
});
