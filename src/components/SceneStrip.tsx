import { useState } from 'react';
import { Copy, Columns2, Info, Plus, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n';
import { useStudio } from '../state/studioStore';

const SCENE_NAME_KEYS: Record<string, string> = {
  scene_main: 'scenes.mainStudio',
  scene_chroma: 'scenes.chromaGreen',
  scene_closeup: 'scenes.podcastCloseup',
  scene_cyber: 'scenes.cyberStage',
};

export function SceneStrip() {
  const { t } = useI18n();
  const {
    settings,
    telemetry,
    selectScene,
    addScene,
    duplicateScene,
    deleteScene,
    setStudioModeEnabled,
    setAboutModalOpen,
  } = useStudio();
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const isLive = telemetry.streaming || telemetry.recording || telemetry.vcamActive;

  const handleCreate = () => {
    addScene(newName.trim() || t('scenes.addScene'));
    setNewName('');
    setAdding(false);
  };

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#1E2636] bg-[#121722] px-3">
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex items-center gap-2 pr-2 border-r border-[#1E2636] shrink-0">
          <img src="./icon.png" alt="" className="h-6 w-6 rounded-md object-contain" />
          <span className="hidden text-xs font-semibold tracking-wide text-slate-100 sm:inline">
            {t('common.appTitle')}
          </span>
        </div>

        <nav className="flex min-w-0 items-center gap-1.5 overflow-x-auto py-1">
          {settings.scenes.map((scene) => {
            const label = SCENE_NAME_KEYS[scene.id]
              ? t(SCENE_NAME_KEYS[scene.id])
              : scene.name;
            const isProgram = settings.studioMode.enabled
              ? scene.id === settings.studioMode.programSceneId
              : scene.id === settings.activeSceneId;
            const isPreview =
              settings.studioMode.enabled &&
              scene.id === settings.studioMode.previewSceneId;

            return (
              <div key={scene.id} className="group flex items-center shrink-0">
                <button
                  type="button"
                  title={label}
                  onClick={() => selectScene(scene.id)}
                  className={`flex max-w-[160px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    isProgram
                      ? 'border-rose-500/70 bg-rose-500/15 text-rose-100'
                      : isPreview
                        ? 'border-indigo-500/80 bg-indigo-500/20 text-indigo-100'
                        : 'border-[#1E2636] bg-[#171D2B] text-slate-300 hover:border-slate-600 hover:text-white'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      isProgram
                        ? 'bg-rose-500'
                        : isPreview
                          ? 'bg-indigo-400'
                          : 'bg-slate-600'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                </button>
                {(isProgram || isPreview) && (
                  <div className="ml-0.5 flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 focus-within:opacity-100">
                    {settings.scenes.length < 32 && (
                      <button
                        type="button"
                        onClick={() => duplicateScene(scene.id)}
                        aria-label={t('scenes.duplicateScene')}
                        title={t('scenes.duplicateScene')}
                        className="rounded p-1 text-slate-400 hover:bg-[#1E2636] hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                    )}
                    {settings.scenes.length > 1 && (
                      confirmDeleteId === scene.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            deleteScene(scene.id);
                            setConfirmDeleteId(null);
                          }}
                          onBlur={() => setConfirmDeleteId(null)}
                          className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-rose-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                        >
                          {t('common.confirm')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (isProgram && isLive) {
                              setConfirmDeleteId(scene.id);
                            } else if (isProgram) {
                              setConfirmDeleteId(scene.id);
                            } else {
                              deleteScene(scene.id);
                            }
                          }}
                          aria-label={t('scenes.deleteScene')}
                          title={t('scenes.deleteScene')}
                          className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {adding ? (
            <form
              className="flex items-center gap-1 shrink-0"
              onSubmit={(e) => {
                e.preventDefault();
                handleCreate();
              }}
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t('scenes.addScene')}
                autoFocus
                className="w-28 rounded-full border border-indigo-500 bg-[#0B0E14] px-2.5 py-0.5 text-xs text-slate-100 outline-none"
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setAdding(false);
                }}
              />
              <button
                type="submit"
                className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-medium text-white hover:bg-indigo-500"
              >
                {t('common.save')}
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              aria-label={t('scenes.addScene')}
              title={t('scenes.addScene')}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-dashed border-[#2C364C] bg-[#171D2B] text-slate-400 transition hover:border-indigo-500 hover:text-indigo-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
        </nav>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setStudioModeEnabled(!settings.studioMode.enabled)}
          className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
            settings.studioMode.enabled
              ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
              : 'border-[#1E2636] bg-[#171D2B] text-slate-300 hover:text-white'
          }`}
        >
          <Columns2 className="h-3.5 w-3.5" />
          <span>{t('scenes.studioMode')}</span>
        </button>
        <button
          type="button"
          onClick={() => setAboutModalOpen(true)}
          aria-label={t('common.about')}
          title={t('common.about')}
          className="flex h-7 w-7 items-center justify-center rounded-full border border-[#1E2636] bg-[#171D2B] text-slate-400 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <Info className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
