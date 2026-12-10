import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configureSfx, getSfxConfig, playSfx, SFX_TYPES, _resetSfxForTest } from '../src/sfx.js';
import { fromSettings, validateSettingsForm } from '../src/views/settings/form-state.js';

function createMockAudioContext() {
  const oscCalls = [];
  return {
    oscCalls,
    AudioContext: class MockAudioContext {
      constructor() {
        this.state = 'running';
        this.currentTime = 0;
        this.destination = {};
      }
      resume() { return Promise.resolve(); }
      createOscillator() {
        const rec = { type: 'sine', freq: [], started: false, stopped: false };
        oscCalls.push(rec);
        return {
          get type() { return rec.type; },
          set type(v) { rec.type = v; },
          frequency: {
            setValueAtTime(f) { rec.freq.push(f); },
            exponentialRampToValueAtTime(f) { rec.freq.push(f); },
          },
          connect() {},
          start() { rec.started = true; },
          stop() { rec.stopped = true; },
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime() {},
            linearRampToValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect() {},
        };
      }
    },
  };
}

test('sfx: cấu hình bật/tắt và giới hạn âm lượng [0, 1]', () => {
  _resetSfxForTest();
  assert.deepEqual(getSfxConfig(), { enabled: true, volume: 0.8 });

  configureSfx({ enabled: false, volume: 1.5 });
  assert.deepEqual(getSfxConfig(), { enabled: false, volume: 1 });

  configureSfx({ enabled: true, volume: -0.2 });
  assert.deepEqual(getSfxConfig(), { enabled: true, volume: 0 });
});

test('sfx: phát đủ các loại hiệu ứng âm thanh và tắt khi disabled', () => {
  _resetSfxForTest();
  const mock = createMockAudioContext();
  const prevWindow = globalThis.window;
  globalThis.window = { AudioContext: mock.AudioContext };

  try {
    for (const type of SFX_TYPES) {
      assert.equal(playSfx(type, { streak: 3 }), true);
    }
    assert.ok(mock.oscCalls.length >= SFX_TYPES.length);
    assert.ok(mock.oscCalls.every(o => o.started && o.stopped));

    const countBefore = mock.oscCalls.length;
    configureSfx({ enabled: false });
    assert.equal(playSfx('correct'), false);
    assert.equal(mock.oscCalls.length, countBefore);

    // force: true vẫn phát được (dùng cho nút Nghe thử trong Cài đặt)
    assert.equal(playSfx('correct', { force: true }), true);
    assert.ok(mock.oscCalls.length > countBefore);
  } finally {
    globalThis.window = prevWindow;
    _resetSfxForTest();
  }
});

test('settings form-state: đồng bộ và xác thực soundEffects + soundVolume', () => {
  const defForm = fromSettings({});
  assert.equal(defForm.soundEffectsVal, true);
  assert.equal(defForm.soundVolumeVal, 0.8);

  const customForm = fromSettings({ soundEffects: false, soundVolume: 0.35 });
  assert.equal(customForm.soundEffectsVal, false);
  assert.equal(customForm.soundVolumeVal, 0.35);

  const validated = validateSettingsForm(customForm);
  assert.equal(validated.ok, true);
  if (validated.ok) {
    assert.equal(validated.value.soundEffects, false);
    assert.equal(validated.value.soundVolume, 0.35);
  }
});

