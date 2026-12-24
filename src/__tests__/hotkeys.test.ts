import { describe, expect, it, vi } from 'vitest';
import { handleStudioKeydown, isEditableTarget } from '../hooks/useHotkeys';

function makeHandlers() {
  return {
    onToggleMute: vi.fn(),
    onToggleChromaKey: vi.fn(),
    onCalibrateAndReset: vi.fn(),
    onTogglePip: vi.fn(),
    onToggleEmotion: vi.fn(),
  };
}

function dispatch(key: string, target: EventTarget = document.body, extra: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra });
  Object.defineProperty(event, 'target', { value: target });
  return event;
}

describe('studio hotkeys', () => {
  it('triggers M, G, R, P and 1-4 actions', () => {
    const h = makeHandlers();
    expect(handleStudioKeydown(dispatch('m'), h)).toBe(true);
    expect(handleStudioKeydown(dispatch('G'), h)).toBe(true);
    expect(handleStudioKeydown(dispatch('r'), h)).toBe(true);
    expect(handleStudioKeydown(dispatch('P'), h)).toBe(true);
    expect(handleStudioKeydown(dispatch('1'), h)).toBe(true);
    expect(handleStudioKeydown(dispatch('2'), h)).toBe(true);
    expect(handleStudioKeydown(dispatch('3'), h)).toBe(true);
    expect(handleStudioKeydown(dispatch('4'), h)).toBe(true);

    expect(h.onToggleMute).toHaveBeenCalledTimes(1);
    expect(h.onToggleChromaKey).toHaveBeenCalledTimes(1);
    expect(h.onCalibrateAndReset).toHaveBeenCalledTimes(1);
    expect(h.onTogglePip).toHaveBeenCalledTimes(1);
    expect(h.onToggleEmotion.mock.calls).toEqual([
      ['happy'],
      ['angry'],
      ['sad'],
      ['surprised'],
    ]);
  });

  it('ignores hotkeys inside form inputs, selects, textareas, and contentEditable', () => {
    const h = makeHandlers();
    const input = document.createElement('input');
    const select = document.createElement('select');
    const textarea = document.createElement('textarea');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');

    for (const el of [input, select, textarea, editable]) {
      expect(isEditableTarget(el)).toBe(true);
      expect(handleStudioKeydown(dispatch('m', el), h)).toBe(false);
    }
    expect(h.onToggleMute).not.toHaveBeenCalled();
  });

  it('ignores modified shortcut combos like Ctrl+R', () => {
    const h = makeHandlers();
    expect(handleStudioKeydown(dispatch('r', document.body, { ctrlKey: true }), h)).toBe(false);
    expect(h.onCalibrateAndReset).not.toHaveBeenCalled();
  });

  it('allows hotkeys on range/checkbox/color inputs and blocks during IME composition (BUG-37)', () => {
    const h = makeHandlers();
    const range = document.createElement('input');
    range.type = 'range';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    const color = document.createElement('input');
    color.type = 'color';

    for (const el of [range, checkbox, color]) {
      expect(isEditableTarget(el)).toBe(false);
      expect(handleStudioKeydown(dispatch('m', el), h)).toBe(true);
    }
    expect(h.onToggleMute).toHaveBeenCalledTimes(3);

    expect(handleStudioKeydown(dispatch('g', document.body, { isComposing: true }), h)).toBe(false);
    expect(h.onToggleChromaKey).not.toHaveBeenCalled();
  });
});
