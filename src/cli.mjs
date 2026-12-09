#!/usr/bin/env node
// Motion Studio CLI：render <manifest.json> --out <output.mp4>
// 流程：校验 manifest → 逐场景串行渲染分镜 → FFmpeg 终合成（转场/混音/响度/字幕 → h264+yuv420p+aac+faststart）
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEngine } from './engines/index.mjs';
import { synthBeatWav, beatTimesFor } from './audio/synth.mjs';
import { assertValidManifest, resolveSize, totalDuration_s } from './schema/validate.mjs';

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

function srtTime(s) {
  const ms = Math.round(s * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
  const sec = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  return `${h}:${m}:${sec},${String(ms % 1000).padStart(3, '0')}`;
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv[0] !== 'render' || !argv[1] || argv.includes('--help')) {
    console.error('用法: node src/cli.mjs render <manifest.json> --out <output.mp4>');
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
  const { width, height } = resolveSize(manifest.meta);
  const fps = manifest.meta.fps ?? 30;
  const workName = path.basename(manifestPath, path.extname(manifestPath));
  const workDir = path.join(ROOT, 'outputs/work', workName);
  const segDir = path.join(workDir, 'segments');
  const bundleDir = path.join(workDir, 'bundle');
  mkdirSync(segDir, { recursive: true });
  mkdirSync(path.dirname(outPath), { recursive: true });

  // 1) 逐场景串行渲染分镜（重任务串行，避免并发占满 CPU）
  const sceneReports = [];
  const segments = [];
  for (let i = 0; i < manifest.scenes.length; i++) {
    const scene = manifest.scenes[i];
    const segPath = path.join(segDir, `seg_${String(i).padStart(2, '0')}_${scene.id}.mp4`);
    const t0 = Date.now();
    console.log(`[render] scene ${i + 1}/${manifest.scenes.length} ${scene.id} engine=${scene.engine} dur=${scene.duration_s}s`);
    const adapter = getEngine(scene.engine);
    await adapter({ manifest, scene, outPath: segPath, bundleDir, width, height, fps });
    const ms = Date.now() - t0;
    console.log(`[render] done ${scene.id} (${(ms / 1000).toFixed(1)}s)`);
    segments.push(segPath);
    sceneReports.push({ id: scene.id, engine: scene.engine, duration_s: scene.duration_s, segment: segPath, render_ms: ms });
  }

  // 2) 音轨解析：synth 合成 / file 直用 / none 静音
  const totalFrames = segments.reduce((acc, _p, i) => acc + Math.round(manifest.scenes[i].duration_s * fps), 0)
    - manifest.scenes.reduce((acc, sc, i) => (i > 0 && sc.transition?.type === 'fade' ? acc + Math.round((sc.transition.duration_s ?? 0.4) * fps) : acc), 0);
  const totalS = totalFrames / fps;
  const audioCfg = manifest.audio ?? {};
  const kind = audioCfg.source?.kind ?? 'none';
  let audioPath;
  let beatTimes = audioCfg.beat_times ?? [];
  if (kind === 'synth') {
    audioPath = path.join(workDir, 'audio_synth.wav');
    const bpm = audioCfg.bpm ?? 112;
    writeFileSync(audioPath, synthBeatWav({ bpm, duration_s: totalS + 0.1, pattern: audioCfg.source.synthPattern ?? 'drums-chords' }));
    if (!beatTimes.length) beatTimes = beatTimesFor({ bpm, duration_s: totalS });
    console.log(`[audio] synth bpm=${bpm} beats=${beatTimes.length} -> ${audioPath}`);
  } else if (kind === 'file') {
    audioPath = path.resolve(path.dirname(manifestPath), audioCfg.source.path ?? '');
    if (!existsSync(audioPath)) throw new Error(`audio.source.path 不存在: ${audioPath}`);
    console.log(`[audio] file ${audioPath}`);
  } else {
    audioPath = path.join(workDir, 'audio_silence.wav');
    run([FFMPEG, '-y', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', String(totalS + 0.1), audioPath], 'silence-gen');
    console.log(`[audio] silence -> ${audioPath}`);
  }

  // 3) FFmpeg 终合成（filter_complex_script 写入文件避开引号转义问题）
  const segDurS = manifest.scenes.map((sc) => Math.round(sc.duration_s * fps) / fps);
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
  if (subtitles.length) {
    const srtPath = path.join(workDir, 'subs.srt');
    const srt = subtitles.map((s, i) => `${i + 1}\n${srtTime(s.start_s)} --> ${srtTime(s.end_s)}\n${s.text}\n`).join('\n');
    writeFileSync(srtPath, srt, 'utf8');
    lines.push(`[${videoLabel}]subtitles=${srtPath.replace(/:/g, '\\:').replace(/'/g, "\\'")}:force_style='FontName=Noto Sans CJK SC,FontSize=19,PrimaryColour=&HFFFFFF,OutlineColour=&HAA000000,BorderStyle=1,Outline=2,Shadow=0,Alignment=2,MarginV=30'[vfinal]`);
    videoLabel = 'vfinal';
  }
  const fadeIn = audioCfg.fade_in_s ?? 0.15;
  const fadeOut = audioCfg.fade_out_s ?? 0.3;
  const lufs = audioCfg.target_lufs ?? -14;
  const aIdx = segments.length;
  lines.push(`[${aIdx}:a]atrim=0:${totalS.toFixed(3)},asetpts=N/SR/TB,apad,atrim=0:${totalS.toFixed(3)},afade=t=in:st=0:d=${fadeIn},afade=t=out:st=${Math.max(0, totalS - fadeOut).toFixed(3)}:d=${fadeOut},loudnorm=I=${lufs}:TP=-1.5:LRA=11[aout]`);
  const filterPath = path.join(workDir, 'filter.txt');
  writeFileSync(filterPath, lines.join(';\n'), 'utf8');

  const ffArgs = ['-y', '-v', 'error'];
  for (const seg of segments) ffArgs.push('-i', seg);
  ffArgs.push('-i', audioPath);
  ffArgs.push(
    // FFmpeg 9 已移除 -filter_complex_script，改参数直传（spawnSync 数组传参无 shell 引号问题）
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
    total_duration_s: Math.round(totalDuration_s(manifest) * 1000) / 1000,
    total_frames: totalFrames,
    audio: { kind, bpm: audioCfg.bpm ?? null, beat_times_count: beatTimes.length, target_lufs: lufs },
    scenes: sceneReports,
    mux_ms: muxRes.ms,
    elapsed_ms: Date.now() - started,
  };
  writeFileSync(path.join(workDir, 'build-report.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(`[cli] FAILED: ${err?.stack ?? err}`);
  process.exit(1);
});
