import { useEffect } from 'react';
import type { EmotionOverrideId } from '../types/studio';

export interface StudioHotkeyHandlers {
  onToggleMute: () => void;
  onToggleChromaKey: () => void;
  onCalibrateAndReset: () => void;
  onTogglePip: () => void;
  onToggleEmotion: (emotion: EmotionOverrideId) => void;
}

const EMOTION_HOTKEY_MAP: Record<string, EmotionOverrideId> = {
  '1': 'happy',
  '2': 'angry',
  '3': 'sad',
  '4': 'surprised',
};

const TEXT_INPUT_TYPES = new Set([
  '',
  'text',
  'password',
  'search',
  'url',
  'email',
  'tel',
  'number',
]);

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag === 'input') {
    const type = ((target as HTMLInputElement).type || 'text').toLowerCase();
    return TEXT_INPUT_TYPES.has(type);
  }
  if (target.isContentEditable) return true;
  const ce = target.getAttribute('contenteditable');
  if (ce === '' || ce === 'true' || ce === 'plaintext-only') return true;
  if (target.getAttribute('role') === 'textbox') return true;
  if (
    typeof target.closest === 'function' &&
    target.closest('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]')
  ) {
    return true;
  }
  return false;
}

export function handleStudioKeydown(
  event: KeyboardEvent,
  handlers: StudioHotkeyHandlers,
): boolean {
  if (event.isComposing || event.key === 'Process') return false;
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return false;
  if (isEditableTarget(event.target)) return false;

  const key = event.key.toLowerCase();
  if (key === 'm') {
    event.preventDefault();
    handlers.onToggleMute();
    return true;
  }
  if (key === 'g') {
    event.preventDefault();
    handlers.onToggleChromaKey();
    return true;
  }
  if (key === 'r') {
    event.preventDefault();
    handlers.onCalibrateAndReset();
    return true;
  }
  if (key === 'p') {
    event.preventDefault();
    handlers.onTogglePip();
    return true;
  }
  const emotion = EMOTION_HOTKEY_MAP[key];
  if (emotion) {
    event.preventDefault();
    handlers.onToggleEmotion(emotion);
    return true;
  }
  return false;
}

export function useStudioHotkeys(handlers: StudioHotkeyHandlers, disabled = false): void {
  useEffect(() => {
    if (disabled) return;
    const listener = (e: KeyboardEvent) => {
      handleStudioKeydown(e, handlers);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [handlers, disabled]);
}
