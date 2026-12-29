import React, { useState } from 'react';
import {
  Disc,
  Power,
  Radio,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  Waves,
} from 'lucide-react';
import { BUILTIN_SOUND_MODES, EQ_LABELS } from '../audio/presets';
import { useStudioStore } from '../store/useStudioStore';
import type { ReverbSize } from '../types/audio';
import { GoatexFox } from './GoatexFox';

export const SoundAlchemyRack: React.FC = () => {
  const customModes = useStudioStore((s) => s.customModes);
  const activeModeId = useStudioStore((s) => s.activeModeId);
  const workingMode = useStudioStore((s) => s.workingMode);
  const dspBypass = useStudioStore((s) => s.dspBypass);
  const selectSoundMode = useStudioStore((s) => s.selectSoundMode);
  const updateWorkingMode = useStudioStore((s) => s.updateWorkingMode);
  const updateEqBand = useStudioStore((s) => s.updateEqBand);
  const toggleDspBypass = useStudioStore((s) => s.toggleDspBypass);
  const saveWorkingAsCustomMode = useStudioStore((s) => s.saveWorkingAsCustomMode);
  const deleteCustomMode = useStudioStore((s) => s.deleteCustomMode);

  const [newModeName, setNewModeName] = useState('');
  const [newModeSub, setNewModeSub] = useState('');
  const [applySpeedOnPick, setApplySpeedOnPick] = useState(true);

  const allModes = [...customModes, ...BUILTIN_SOUND_MODES];

  return (
    <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div
            className="hidden sm:flex w-12 h-12 items-center justify-center shrink-0"
            title={dspBypass ? 'Alchimie Sonore en pause (Bypass)' : 'Alchimie Sonore active'}
          >
            <GoatexFox expr={dspBypass ? 'sleep' : 'magic'} className="w-full h-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.24)]" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-[11px] font-mono-studio uppercase tracking-[0.18em] text-[var(--accent)] font-semibold">
              <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Moteur DSP Temps Réel</span>
            </div>
            <h1 className="font-display text-3xl font-bold text-[var(--text-primary)] mt-0.5">
              Alchimie Sonore &amp; EQ 10 Bandes
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Sculpte la couleur sonore 100 % hors ligne — sans jamais altérer tes fichiers originaux.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer mr-1">
            <input
              type="checkbox"
              checked={applySpeedOnPick}
              onChange={(e) => setApplySpeedOnPick(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Appliquer la vitesse du mode
          </label>

          <button
            type="button"
            onClick={() => selectSoundMode('studio-flat', false)}
            className="cursor-pointer gx-btn flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>À plat</span>
          </button>

          <button
            type="button"
            onClick={toggleDspBypass}
            className={`cursor-pointer flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-mono-studio font-semibold border transition-colors ${
              dspBypass
                ? 'gx-well text-[var(--text-muted)]'
                : 'bg-[var(--emerald)]/15 border-[var(--emerald)]/45 text-[var(--emerald)]'
            }`}
          >
            <Power className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{dspBypass ? 'DSP BYPASS' : 'DSP ACTIF'}</span>
          </button>
        </div>
      </div>

      {/* Mode Cards */}
      <section className="space-y-3">
        <span className="text-[11px] font-mono-studio uppercase tracking-widest text-[var(--text-muted)]">
          Modes Intégrés &amp; Personnalisés ({allModes.length})
        </span>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {allModes.map((mode) => {
            const active = activeModeId === mode.id;
            return (
              <div
                key={mode.id}
                className={`group relative rounded-2xl p-3.5 border transition-all ${
                  active
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                    : 'gx-surface hover:border-[var(--border-strong)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => selectSoundMode(mode.id, applySpeedOnPick)}
                  className="cursor-pointer w-full text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: mode.accentColor }}
                      />
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {mode.name}
                      </span>
                    </div>
                    {mode.defaultSpeed !== undefined && Math.abs(mode.defaultSpeed - 1) > 0.01 && (
                      <span className="font-mono-studio text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--bg-well)] text-[var(--accent)] shrink-0">
                        {mode.defaultSpeed}x
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1.5 line-clamp-2 leading-snug">
                    {mode.subtitle}
                  </p>
                </button>

                {!mode.isBuiltIn && (
                  <button
                    type="button"
                    onClick={() => deleteCustomMode(mode.id)}
                    aria-label={`Supprimer ${mode.name}`}
                    className="cursor-pointer absolute top-2.5 right-2.5 opacity-75 md:opacity-0 md:group-hover:opacity-100 p-1 rounded-lg gx-well text-[var(--text-muted)] hover:text-[var(--crimson)]"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 10-Band EQ + FX Processors */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 gx-surface rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono-studio uppercase tracking-widest text-[var(--text-muted)]">
              Égaliseur 10 Bandes (-12 dB à +12 dB)
            </span>
            <button
              type="button"
              onClick={() => updateWorkingMode({ eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] })}
              className="cursor-pointer text-[11px] font-mono-studio text-[var(--accent)] hover:underline"
            >
              Réinitialiser EQ
            </button>
          </div>

          <div className="gx-well rounded-2xl p-4 grid grid-cols-10 gap-1 items-center">
            {EQ_LABELS.map((label, idx) => {
              const val = workingMode.eq[idx] ?? 0;
              return (
                <div key={label} className="flex flex-col items-center gap-2">
                  <span
                    className={`font-mono-studio text-[10px] ${
                      val > 0.2
                        ? 'text-[var(--accent)] font-semibold'
                        : val < -0.2
                          ? 'text-[var(--cyan)] font-semibold'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)}
                  </span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={val}
                    onChange={(e) => updateEqBand(idx, Number(e.target.value))}
                    aria-label={`Bande ${label} Hz`}
                    className="gx-eq-fader"
                  />
                  <span className="font-mono-studio text-[10px] text-[var(--text-secondary)]">
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Alchemy FX */}
        <div className="xl:col-span-5 gx-surface rounded-3xl p-5 space-y-3.5">
          <span className="block text-[11px] font-mono-studio uppercase tracking-widest text-[var(--text-muted)]">
            Processeurs Alchimie
          </span>

          {/* Reverb */}
          <div className="gx-well rounded-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Waves className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                Réverbération Convolution
              </span>
              <span className="font-mono-studio text-xs text-[var(--accent)]">
                {Math.round(workingMode.reverbMix * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.02}
              value={workingMode.reverbMix}
              onChange={(e) => updateWorkingMode({ reverbMix: Number(e.target.value) })}
              aria-label="Intensité réverbération"
              className="gx-slider w-full"
            />
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'room', label: 'Pièce' },
                  { id: 'studio', label: 'Studio' },
                  { id: 'hall', label: 'Salle' },
                  { id: 'cathedral', label: 'Cathédrale' },
                ] as { id: ReverbSize; label: string }[]
              ).map((sz) => (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => updateWorkingMode({ reverbSize: sz.id })}
                  className={`cursor-pointer py-1 rounded-full text-[10px] font-mono-studio border ${
                    workingMode.reverbSize === sz.id
                      ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                      : 'gx-btn text-[var(--text-secondary)]'
                  }`}
                >
                  {sz.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="gx-well rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 font-medium text-[var(--text-primary)]">
                  <Radio className="w-3.5 h-3.5 text-[var(--amber)]" aria-hidden="true" />
                  Lo-Fi / Pièce
                </span>
                <span className="font-mono-studio text-[10px] text-[var(--amber)]">
                  {Math.round(workingMode.lofiAmount * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={workingMode.lofiAmount}
                onChange={(e) => updateWorkingMode({ lofiAmount: Number(e.target.value) })}
                aria-label="Filtre Lo-Fi"
                className="gx-slider w-full"
              />
            </div>

            <div className="gx-well rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 font-medium text-[var(--text-primary)]">
                  <Disc className="w-3.5 h-3.5 text-[var(--amber)]" aria-hidden="true" />
                  Grain Vinyle
                </span>
                <span className="font-mono-studio text-[10px] text-[var(--amber)]">
                  {Math.round(workingMode.vinylCrackle * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={workingMode.vinylCrackle}
                onChange={(e) => updateWorkingMode({ vinylCrackle: Number(e.target.value) })}
                aria-label="Grain vinyle"
                className="gx-slider w-full"
              />
            </div>

            <div className="gx-well rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 font-medium text-[var(--text-primary)]">
                  <Shield className="w-3.5 h-3.5 text-[var(--emerald)]" aria-hidden="true" />
                  Focus / Nuit
                </span>
                <span className="font-mono-studio text-[10px] text-[var(--emerald)]">
                  {Math.round(workingMode.compressorAmount * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={workingMode.compressorAmount}
                onChange={(e) => updateWorkingMode({ compressorAmount: Number(e.target.value) })}
                aria-label="Compresseur Focus"
                className="gx-slider w-full"
              />
            </div>

            <div className="gx-well rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 font-medium text-[var(--text-primary)]">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--cyan)]" aria-hidden="true" />
                  Spatial 8D
                </span>
                <span className="font-mono-studio text-[10px] text-[var(--cyan)]">
                  {Math.round(workingMode.spatial8D * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={workingMode.spatial8D}
                onChange={(e) => updateWorkingMode({ spatial8D: Number(e.target.value) })}
                aria-label="Spatial 8D"
                className="gx-slider w-full"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Save Custom Mode */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!newModeName.trim()) return;
          saveWorkingAsCustomMode(newModeName, newModeSub);
          setNewModeName('');
          setNewModeSub('');
        }}
        className="gx-surface rounded-3xl p-4 flex flex-wrap items-center gap-2.5 mb-6"
      >
        <span className="text-[11px] font-mono-studio uppercase tracking-wider text-[var(--accent)] font-semibold">
          Créer ton Mode :
        </span>
        <input
          type="text"
          value={newModeName}
          onChange={(e) => setNewModeName(e.target.value)}
          placeholder="Ex: Nuit GOATEX, Sport Boost…"
          className="flex-1 min-w-[180px] px-3.5 py-2 text-xs rounded-full bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
        />
        <input
          type="text"
          value={newModeSub}
          onChange={(e) => setNewModeSub(e.target.value)}
          placeholder="Description courte (optionnel)"
          className="flex-1 min-w-[180px] px-3.5 py-2 text-xs rounded-full bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
        />
        <button
          type="submit"
          disabled={!newModeName.trim()}
          className="cursor-pointer disabled:opacity-40 gx-btn-primary flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold"
        >
          <Save className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Enregistrer</span>
        </button>
      </form>
    </div>
  );
};
