// 合成节拍音轨（纯 JS WAV 合成，无外部音频文件依赖）：四四拍 kick + 反拍 hat + 每两拍一和弦 stab。
// 供 manifest.audio.source.kind === 'synth' 时 CLI 生成与画面同长的音轨，再走 FFmpeg 响度链。

function writeWavStereo(samplesL, samplesR, sampleRate) {
  const n = samplesL.length;
  const dataSize = n * 2 * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(2, 22); // stereo
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 4, 28);
  buffer.writeUInt16LE(4, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  let off = 44;
  for (let i = 0; i < n; i++) {
    const l = Math.max(-1, Math.min(1, samplesL[i]));
    const r = Math.max(-1, Math.min(1, samplesR[i]));
    buffer.writeInt16LE(Math.round(l * 32767), off);
    buffer.writeInt16LE(Math.round(r * 32767), off + 2);
    off += 4;
  }
  return buffer;
}

// 确定性伪随机噪声（同一输入输出一致，保证可复现验收）
function noiseStream(seed = 123456789) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff * 2 - 1;
  };
}

export function synthBeatWav({ bpm = 112, duration_s = 6, pattern = 'drums-chords', sampleRate = 44100 } = {}) {
  const totalSamples = Math.ceil(duration_s * sampleRate);
  const L = new Float32Array(totalSamples);
  const R = new Float32Array(totalSamples);
  const rand = noiseStream();
  const spb = 60 / bpm; // 每拍秒数
  const firstBeat = spb / 2;

  const addKick = (t0) => {
    const dur = 0.14;
    const start = Math.floor(t0 * sampleRate);
    const len = Math.floor(dur * sampleRate);
    let phase = 0;
    for (let i = 0; i < len && start + i < totalSamples; i++) {
      const t = i / sampleRate;
      const freq = 48 + 110 * Math.exp(-28 * t);
      phase += (2 * Math.PI * freq) / sampleRate;
      const env = Math.exp(-22 * t) * 0.9;
      const v = Math.sin(phase) * env;
      L[start + i] += v;
      R[start + i] += v;
    }
  };

  const addHat = (t0, accent = 0.1) => {
    const dur = 0.045;
    const start = Math.floor(t0 * sampleRate);
    const len = Math.floor(dur * sampleRate);
    let prev = 0;
    for (let i = 0; i < len && start + i < totalSamples; i++) {
      const t = i / sampleRate;
      const white = rand();
      const high = white - prev; // 简易高通
      prev = white;
      const v = high * Math.exp(-90 * t) * accent;
      L[start + i] += v;
      R[start + i] += v * 0.9;
    }
  };

  // 和弦 stab：小调进行 Am - F - C - G 根音三和弦（比例用半音百分数近似）
  const PROGRESSION = [
    { root: 110.0, ratios: [1, 1.1892, 1.4983] }, // Am
    { root: 87.31, ratios: [1, 1.2599, 1.4983] }, // F
    { root: 130.81, ratios: [1, 1.2599, 1.4983] }, // C
    { root: 98.0, ratios: [1, 1.2599, 1.4983] }, // G
  ];
  const addChord = (t0, chordIdx) => {
    const chord = PROGRESSION[chordIdx % PROGRESSION.length];
    const dur = 0.38;
    const start = Math.floor(t0 * sampleRate);
    const len = Math.floor(dur * sampleRate);
    for (const ratio of chord.ratios) {
      const freq = chord.root * ratio;
      for (let i = 0; i < len && start + i < totalSamples; i++) {
        const t = i / sampleRate;
        const env = Math.exp(-7 * t) * 0.11;
        L[start + i] += Math.sin(2 * Math.PI * freq * t) * env;
        R[start + i] += Math.sin(2 * Math.PI * freq * 1.004 * t) * env; // 微失谐拓宽
      }
    }
  };

  let beatIdx = 0;
  for (let t0 = firstBeat; t0 < duration_s; t0 += spb, beatIdx++) {
    if (pattern !== 'chords') addKick(t0);
    if (pattern.includes('drums')) addHat(t0 + spb / 2, beatIdx % 2 ? 0.12 : 0.09);
    if (pattern.includes('chords') && beatIdx % 2 === 0) addChord(t0, beatIdx / 2);
  }

  // 软限幅避免削波，首尾各 8ms 淡化防爆音
  const edge = Math.floor(0.008 * sampleRate);
  for (let i = 0; i < totalSamples; i++) {
    let g = 1;
    if (i < edge) g = i / edge;
    else if (i > totalSamples - edge) g = (totalSamples - i) / edge;
    L[i] = Math.tanh(L[i] * 1.15) * g * 0.85;
    R[i] = Math.tanh(R[i] * 1.15) * g * 0.85;
  }
  return writeWavStereo(L, R, sampleRate);
}

export function beatTimesFor({ bpm = 112, duration_s = 6 } = {}) {
  const spb = 60 / bpm;
  const times = [];
  for (let t = spb / 2; t < duration_s; t += spb) times.push(Math.round(t * 1000) / 1000);
  return times;
}
