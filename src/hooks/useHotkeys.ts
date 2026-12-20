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

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  if (target.getAttribute('contenteditable') === 'true') return true;
  if (target.getAttribute('role') === 'textbox') return true;
  return false;
}

export function handleStudioKeydown(
  event: KeyboardEvent,
  handlers: StudioHotkeyHandlers,
): boolean {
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

export function useStudioHotkeys(handlers: StudioHotkeyHandlers): void {
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      handleStudioKeydown(e, handlers);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [handlers]);
}
