// src/sfx.js — Hiệu ứng âm thanh tổng hợp giàu hài âm bằng Web Audio API (100% offline, có compressor chống rè)

let audioCtx = null;
let masterBus = null;
let noiseBuffer = null;
let enabled = true;
let volume = 0.8;

export const SFX_TYPES = ['correct', 'wrong', 'flip', 'select', 'match', 'complete', 'fail'];

export function configureSfx(opts = {}) {
  if (typeof opts.enabled === 'boolean') {
    enabled = opts.enabled;
  }
  if (typeof opts.volume === 'number' && Number.isFinite(opts.volume)) {
    volume = Math.max(0, Math.min(1, opts.volume));
  }
}

export function getSfxConfig() {
  return { enabled, volume };
}

function getAudioGraph() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
      // Dùng DynamicsCompressor nếu trình duyệt hỗ trợ để âm thanh dày, rõ, không bị vỡ tiếng
      if (typeof audioCtx.createDynamicsCompressor === 'function') {
        const comp = audioCtx.createDynamicsCompressor();
        if (comp.threshold?.setValueAtTime) comp.threshold.setValueAtTime(-14, audioCtx.currentTime);
        if (comp.knee?.setValueAtTime) comp.knee.setValueAtTime(18, audioCtx.currentTime);
        if (comp.ratio?.setValueAtTime) comp.ratio.setValueAtTime(6, audioCtx.currentTime);
        if (comp.attack?.setValueAtTime) comp.attack.setValueAtTime(0.003, audioCtx.currentTime);
        if (comp.release?.setValueAtTime) comp.release.setValueAtTime(0.15, audioCtx.currentTime);
        comp.connect(audioCtx.destination);
        masterBus = comp;
      } else {
        masterBus = audioCtx.destination;
      }
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return { ctx: audioCtx, out: masterBus || audioCtx.destination };
}

function getNoiseBuffer(ctx) {
  if (noiseBuffer) return noiseBuffer;
  if (typeof ctx.createBuffer !== 'function') return null;
  const length = Math.floor((ctx.sampleRate || 44100) * 0.25);
  const buf = ctx.createBuffer(1, length, ctx.sampleRate || 44100);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buf;
  return noiseBuffer;
}

function playTone(graph, {
  freq,
  endFreq = null,
  startOffset = 0,
  duration = 0.2,
  attack = 0.008,
  type = 'sine',
  gain = 0.45,
  detune = 0,
  filterFreq = null,
}) {
  const { ctx, out } = graph;
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (detune && osc.detune?.setValueAtTime) {
    osc.detune.setValueAtTime(detune, now);
  }
  if (endFreq !== null && endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }

  const peak = Math.max(0.0001, gain * volume);
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(peak, now + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  if (filterFreq && typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    osc.connect(filter);
    filter.connect(amp);
  } else {
    osc.connect(amp);
  }

  amp.connect(out);
  osc.start(now);
  osc.stop(now + duration + 0.03);
}

// Tiếng gió / lật giấy nhẹ bằng noise lọc bandpass
function playNoiseBurst(graph, {
  startOffset = 0,
  duration = 0.09,
  freqStart = 900,
  freqEnd = 2600,
  q = 1.8,
  gain = 0.32,
}) {
  const { ctx, out } = graph;
  if (typeof ctx.createBufferSource !== 'function' || typeof ctx.createBiquadFilter !== 'function') {
    return;
  }
  const buf = getNoiseBuffer(ctx);
  if (!buf) return;

  const now = ctx.currentTime + startOffset;
  const src = ctx.createBufferSource();
  src.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.setValueAtTime(q, now);
  filter.frequency.setValueAtTime(freqStart, now);
  filter.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);

  const amp = ctx.createGain();
  const peak = Math.max(0.0001, gain * volume);
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(peak, now + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(amp);
  amp.connect(out);
  src.start(now);
  src.stop(now + duration + 0.02);
}

// Đánh 1 nốt chuông sáng giàu hài âm (fundamental + octave shimmer)
function playBellNote(graph, freq, startOffset, duration, gain = 0.44) {
  playTone(graph, { freq, startOffset, duration, attack: 0.005, type: 'triangle', gain });
  playTone(graph, { freq: freq * 2, startOffset, duration: duration * 0.72, attack: 0.004, type: 'sine', gain: gain * 0.42 });
  playTone(graph, { freq: freq * 3, startOffset, duration: duration * 0.35, attack: 0.003, type: 'sine', gain: gain * 0.14 });
}

/**
 * Phát hiệu ứng âm thanh theo loại sự kiện.
 * @param {'correct'|'wrong'|'flip'|'select'|'match'|'complete'|'fail'} name
 * @param {{ streak?: number, force?: boolean }} [opts]
 * @returns {boolean} true nếu đã phát âm thanh
 */
export function playSfx(name, opts = {}) {
  if (!opts.force && (!enabled || volume <= 0)) return false;
  const graph = getAudioGraph();
  if (!graph) return false;

  try {
    switch (name) {
      case 'correct': {
        // Chuông tươi sáng kiểu Duolingo: tăng nhẹ cao độ khi có chuỗi đúng (streak)
        const streakBoost = Math.min(4, Math.max(0, (opts.streak || 1) - 1));
        const pitchMul = Math.pow(2, streakBoost / 12); // tăng nửa cung mỗi chuỗi
        const f1 = 587.33 * pitchMul; // D5
        const f2 = 880.0 * pitchMul;  // A5
        const f3 = 1174.66 * pitchMul; // D6

        playBellNote(graph, f1, 0, 0.17, 0.42);
        playBellNote(graph, f2, 0.075, 0.28, 0.48);
        // Thêm nốt lấp lánh trên cùng khi có chuỗi >= 2
        if (streakBoost >= 1) {
          playBellNote(graph, f3, 0.14, 0.24, 0.3);
        }
        return true;
      }
      case 'wrong': {
        // Âm báo sai rõ ràng, trầm ấm (2 nhịp trượt xuống có lọc lowpass, không gắt tai)
        playTone(graph, {
          freq: 260,
          endFreq: 205,
          startOffset: 0,
          duration: 0.14,
          attack: 0.006,
          type: 'sawtooth',
          gain: 0.34,
          filterFreq: 750,
        });
        playTone(graph, {
          freq: 195,
          endFreq: 142,
          startOffset: 0.12,
          duration: 0.22,
          attack: 0.006,
          type: 'sawtooth',
          gain: 0.38,
          filterFreq: 620,
        });
        // Lớp bass đệm giúp nghe đầm hơn
        playTone(graph, {
          freq: 130,
          endFreq: 98,
          startOffset: 0.12,
          duration: 0.22,
          attack: 0.008,
          type: 'triangle',
          gain: 0.32,
        });
        return true;
      }
      case 'flip': {
        // Tiếng lật thẻ giấy chân thực: noise sweep + tiếng bật thẻ gọn
        playNoiseBurst(graph, {
          startOffset: 0,
          duration: 0.095,
          freqStart: 750,
          freqEnd: 2800,
          q: 1.5,
          gain: 0.38,
        });
        playTone(graph, {
          freq: 360,
          endFreq: 760,
          startOffset: 0.01,
          duration: 0.075,
          attack: 0.004,
          type: 'triangle',
          gain: 0.26,
        });
        return true;
      }
      case 'select': {
        // Tiếng nhấn chọn ô/thẻ giòn, nảy (pop)
        playTone(graph, {
          freq: 520,
          endFreq: 940,
          startOffset: 0,
          duration: 0.055,
          attack: 0.003,
          type: 'sine',
          gain: 0.28,
        });
        playTone(graph, {
          freq: 1040,
          startOffset: 0,
          duration: 0.03,
          attack: 0.002,
          type: 'triangle',
          gain: 0.14,
        });
        return true;
      }
      case 'match': {
        // Ghép đúng cặp thẻ: hợp âm xylophone leo thang ngũ cung cực đã tay
        const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
        const idx = Math.min(pentatonic.length - 1, Math.max(0, (opts.streak || 1) - 1));
        const base = pentatonic[idx];
        playBellNote(graph, base, 0, 0.15, 0.42);
        playBellNote(graph, base * 1.25, 0.065, 0.26, 0.46);
        playTone(graph, {
          freq: base * 1.5,
          startOffset: 0.11,
          duration: 0.22,
          attack: 0.005,
          type: 'sine',
          gain: 0.24,
        });
        return true;
      }
      case 'complete': {
        // Fanfare ăn mừng hoàn thành: arpeggio tăng + hợp âm trưởng nở rộ giàu hài âm
        const arp = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
        arp.forEach((f, i) => {
          playBellNote(graph, f, i * 0.085, i === arp.length - 1 ? 0.55 : 0.22, i === arp.length - 1 ? 0.5 : 0.4);
        });
        // Hợp âm nền ấm ở nhịp cuối (C5 + E5 + G5 có detune nhẹ tạo hiệu ứng chorus)
        const chordAt = 0.255;
        [523.25, 659.25, 783.99].forEach(f => {
          playTone(graph, { freq: f, startOffset: chordAt, duration: 0.58, attack: 0.02, type: 'triangle', gain: 0.22, detune: -6 });
          playTone(graph, { freq: f, startOffset: chordAt, duration: 0.58, attack: 0.02, type: 'sine', gain: 0.2, detune: 6 });
        });
        return true;
      }
      case 'fail': {
        // Giai điệu hạ nhẹ khi chưa đạt bài thi
        const notes = [440.0, 415.3, 392.0, 349.23];
        notes.forEach((f, i) => {
          playTone(graph, {
            freq: f,
            startOffset: i * 0.12,
            duration: i === notes.length - 1 ? 0.36 : 0.18,
            attack: 0.01,
            type: 'triangle',
            gain: 0.36,
            filterFreq: 1200,
          });
        });
        playTone(graph, {
          freq: 174.61,
          startOffset: 0.36,
          duration: 0.38,
          attack: 0.015,
          type: 'sine',
          gain: 0.28,
        });
        return true;
      }
      default:
        return false;
    }
  } catch {
    return false;
  }
}

export function _resetSfxForTest() {
  audioCtx = null;
  masterBus = null;
  noiseBuffer = null;
  enabled = true;
  volume = 0.8;
}
