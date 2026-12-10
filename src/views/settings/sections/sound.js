// src/views/settings/sections/sound.js — Mục cài đặt Hiệu ứng âm thanh (SFX)

import { h } from '../../dom.js';
import { configureSfx, playSfx } from '../../../sfx.js';

export function createSoundSection({ form }) {
  const toggleInput = h('input', {
    type: 'checkbox',
    checked: Boolean(form.soundEffectsVal),
    onchange: ev => {
      form.soundEffectsVal = ev.target.checked;
      configureSfx({ enabled: form.soundEffectsVal, volume: form.soundVolumeVal });
      syncControls();
      if (form.soundEffectsVal) playSfx('select');
    },
  });

  const volumeLabel = h('span', { class: 'muted', style: 'min-width: 38px; text-align: right; font-variant-numeric: tabular-nums;' },
    `${Math.round((form.soundVolumeVal ?? 0.8) * 100)}%`);

  const volumeSlider = h('input', {
    type: 'range',
    min: '0',
    max: '100',
    step: '5',
    value: String(Math.round((form.soundVolumeVal ?? 0.8) * 100)),
    style: 'flex: 1; accent-color: var(--c-primary);',
    oninput: ev => {
      const pct = Number(ev.target.value);
      form.soundVolumeVal = Math.max(0, Math.min(1, pct / 100));
      volumeLabel.textContent = `${pct}%`;
      configureSfx({ enabled: form.soundEffectsVal, volume: form.soundVolumeVal });
    },
    onchange: () => {
      if (form.soundEffectsVal) playSfx('select');
    },
  });

  const previewButtons = [
    ['✓ Đúng', 'correct'],
    ['✕ Sai', 'wrong'],
    ['🃏 Lật thẻ', 'flip'],
    ['🎯 Ghép cặp', 'match'],
    ['🏆 Hoàn thành', 'complete'],
  ].map(([label, type]) =>
    h('button', {
      type: 'button',
      class: 'ux-btn sm',
      onclick: () => {
        configureSfx({ enabled: true, volume: form.soundVolumeVal });
        playSfx(type, { force: true, streak: 2 });
        configureSfx({ enabled: form.soundEffectsVal, volume: form.soundVolumeVal });
      },
    }, label)
  );

  function syncControls() {
    volumeSlider.disabled = !form.soundEffectsVal;
  }
  syncControls();

  const element = h(
    'section',
    { class: 'panel settings-panel', style: 'margin-top: 24px;' },
    h('h2', null, 'Hiệu ứng âm thanh'),
    h(
      'p',
      { class: 'muted settings-help', style: 'margin-bottom: 16px;' },
      'Âm thanh phản hồi khi trả lời đúng/sai, lật flashcard, ghép thẻ và hoàn thành phiên học (tổng hợp trực tiếp, hoạt động hoàn toàn offline).'
    ),
    h(
      'div',
      { class: 'settings-grid' },
      h(
        'div',
        { class: 'form-group settings-field' },
        h(
          'label',
          { style: 'display: inline-flex; align-items: center; gap: 8px; cursor: pointer; font-weight: 500;' },
          toggleInput,
          'Bật hiệu ứng âm thanh khi học'
        )
      ),
      h(
        'div',
        { class: 'form-group settings-field' },
        h('label', null, 'Âm lượng hiệu ứng'),
        h(
          'div',
          { style: 'display: flex; align-items: center; gap: 10px;' },
          volumeSlider,
          volumeLabel
        )
      ),
      h(
        'div',
        { class: 'form-group settings-field' },
        h('label', null, 'Nghe thử hiệu ứng'),
        h('div', { style: 'display: flex; flex-wrap: wrap; gap: 8px;' }, ...previewButtons)
      )
    )
  );

  return {
    element,
    reset() {
      form.soundEffectsVal = true;
      form.soundVolumeVal = 0.8;
      toggleInput.checked = true;
      volumeSlider.value = '80';
      volumeLabel.textContent = '80%';
      configureSfx({ enabled: true, volume: 0.8 });
      syncControls();
    },
  };
}

