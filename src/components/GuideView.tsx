import React from 'react';
import {
  AudioWaveform,
  BookOpen,
  Download,
  FileAudio,
  FolderOpen,
  Ghost,
  HelpCircle,
  Keyboard,
  Maximize2,
  PictureInPicture2,
  Radio,
  Search,
  Settings,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { isAndroidApp, isDesktopElectron } from '../platform/bridge';
import { useStudioStore } from '../store/useStudioStore';
import { GoatexFox } from './GoatexFox';

export const GuideView: React.FC = () => {
  const navigate = useStudioStore((s) => s.navigate);
  const importFiles = useStudioStore((s) => s.importFiles);
  const importFolder = useStudioStore((s) => s.importFolder);
  const tracksCount = useStudioStore((s) => s.tracks.length);
  const currentTrackId = useStudioStore((s) => s.currentTrackId);
  const setStageOpen = useStudioStore((s) => s.setStageOpen);
  const setInterfaceMode = useStudioStore((s) => s.setInterfaceMode);
  const checkForUpdates = useStudioStore((s) => s.checkForUpdates);
  const currentAppVersion = useStudioStore(
    (s) => s.updateStatus.currentAppVersion || '3.0.0'
  );

  const android = isAndroidApp();
  const desktop = isDesktopElectron();

  const keyboardRows = [
    { keys: 'Espace', label: 'Lecture / Pause instantanée', highlight: true },
    {
      keys: 'N · Maj+→ · Ctrl+→ · ⏭',
      label: 'Passer à la musique suivante',
      highlight: true,
    },
    {
      keys: 'P · Maj+← · Ctrl+← · ⏮',
      label: 'Revenir à la musique précédente',
      highlight: true,
    },
    { keys: '← / →', label: 'Reculer ou avancer de 5 secondes dans le morceau' },
    { keys: '[ / ]', label: 'Placer le Point A / Point B sur la forme d’onde' },
    { keys: 'L', label: 'Activer ou couper la boucle A–B' },
    { keys: 'M', label: 'Poser un marqueur repère sur la forme d’onde' },
    { keys: 'Ctrl + K', label: 'Ouvrir la Recherche globale (morceaux, artistes, playlists)' },
    { keys: 'Ctrl + Alt + C', label: 'Capture rétroactive (-15s) même application réduite' },
    { keys: 'Alt + ← / →', label: 'Écran précédent / écran suivant' },
    { keys: 'F1 ou ?', label: 'Ouvrir ce Guide d’utilisation à tout moment' },
  ];

  const workshops = [
    {
      icon: <AudioWaveform className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />,
      title: '1. Studio A–B & Découpe de précision',
      summary:
        'Isole un passage exact à la milliseconde, répète-le en boucle sans coupure (ou en montée progressive de vitesse) et exporte ton extrait en MP3, WAV ou FLAC.',
      tips: [
        'Clique sur la forme d’onde pour déplacer la lecture, ou utilise [ et ] pendant l’écoute.',
        'La Capture -15s dans la barre du haut transforme instantanément ce que tu viens d’entendre en boucle A–B.',
      ],
      actionLabel: 'Ouvrir l’Atelier A–B',
      onAction: () => navigate('studio'),
    },
    {
      icon: <Ghost className="w-4 h-4 text-[var(--cyan)]" aria-hidden="true" />,
      title: '2. Clips Fantômes (0 Ko sur disque)',
      summary:
        'Sauvegarde tes refrains, drops ou solos préférés avec leur vitesse et leur effet audio sans jamais dupliquer tes fichiers.',
      tips: [
        'Dans le Studio A–B, clique sur « Enregistrer Clip Fantôme » après avoir réglé A et B.',
        'Enchaîne tous tes Clips Fantômes d’un clic ou mélange-les dans tes Playlists.',
      ],
      actionLabel: 'Voir mes Clips',
      onAction: () => navigate('clips'),
    },
    {
      icon: <Sliders className="w-4 h-4 text-[var(--emerald)]" aria-hidden="true" />,
      title: '3. Alchimie Sonore & EQ 10 Bandes',
      summary:
        'Sculpte le rendu en temps réel 100 % hors ligne sans modifier tes fichiers audio d’origine.',
      tips: [
        'Essaie Slowed + Reverb, Nightcore, Lo-Fi Vinyl, Focus / Nuit ou Spatial 8D en un clic.',
        'Ajuste finement l’égaliseur 10 bandes et sauvegarde tes propres modes personnalisés.',
      ],
      actionLabel: 'Ouvrir l’Alchimie',
      onAction: () => navigate('alchemy'),
    },
    {
      icon: <Sparkles className="w-4 h-4 text-[var(--amber)]" aria-hidden="true" />,
      title: '4. GOATEX Stage & Mini-Capsule flottante',
      summary:
        'Profite du lecteur plein écran atmosphérique (avec paroles synchronisées .lrc) ou réduis l’app en mini-lecteur flottant.',
      tips: [
        'Clique sur la pochette dans le lecteur du bas pour ouvrir GOATEX Stage plein écran.',
        'Si le fichier est une vidéo (.mp4, .mkv, .webm, .mov), Stage affiche automatiquement la vidéo avec mode plein écran !',
        desktop
          ? 'Clique sur l’icône Capsule dans la barre du haut pour garder un mini-lecteur au-dessus de tes autres fenêtres.'
          : 'Sur Android, la lecture continue écran verrouillé grâce aux contrôles de notification.',
      ],
      actionLabel: currentTrackId ? 'Ouvrir GOATEX Stage' : 'Parcourir la bibliothèque',
      onAction: () => {
        if (currentTrackId) setStageOpen(true);
        else navigate('library');
      },
    },
    {
      icon: <Download className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />,
      title: '5. Télécharger YouTube, TikTok & Facebook',
      summary:
        'Colle n’importe quel lien dans l’onglet Télécharger (Windows PC) et choisis Vidéo (MP4 1080p/720p) ou Son seulement (MP3/M4A/WAV/FLAC).',
      tips: [
        'Tous les téléchargements utilisent yt-dlp + FFmpeg local et s’ajoutent automatiquement à ta bibliothèque.',
        'Si un site change ses protections, clique sur « Mettre à jour moteur » dans l’onglet Télécharger.',
      ],
      actionLabel: 'Ouvrir Télécharger',
      onAction: () => navigate('download'),
    },
  ];

  return (
    <div className="h-full overflow-y-auto px-5 lg:px-8 py-6 space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 flex items-center justify-center shrink-0">
            <GoatexFox
              expr="guiding"
              trackCursor
              className="w-full h-full drop-shadow-[0_4px_12px_rgba(0,0,0,0.28)]"
            />
          </div>
          <div>
            <div className="flex items-center gap-2 text-[11px] font-mono-studio uppercase tracking-[0.18em] text-[var(--accent)] font-semibold">
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Guide Utilisateur • v{currentAppVersion}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)] mt-0.5">
              Maîtriser GOATEX MUSIC facilement
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Tout fonctionne 100 % hors ligne sur tes propres musiques — sans compte ni publicité.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('goatex-replay-splash'))}
          className="cursor-pointer gx-btn flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium"
        >
          <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>Rejouer l’intro</span>
        </button>
      </div>

      {/* Quick Start Steps */}
      <section className="gx-surface rounded-3xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Radio className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              Démarrage rapide en 30 secondes
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {tracksCount > 0
                ? `${tracksCount} morceau${tracksCount > 1 ? 'x' : ''} déjà prêt${tracksCount > 1 ? 's' : ''} dans ta bibliothèque locale.`
                : 'Commence par charger tes musiques locales depuis ton appareil.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void (android ? importFolder() : importFiles())}
              className="cursor-pointer gx-btn-primary flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold"
            >
              <FileAudio className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{android ? 'Scanner téléphone' : 'Importer fichiers'}</span>
            </button>
            <button
              type="button"
              onClick={() => void (android ? importFiles() : importFolder())}
              className="cursor-pointer gx-btn flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[var(--cyan)]" aria-hidden="true" />
              <span>{android ? 'Choisir fichiers' : 'Importer dossier'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              step: 'Étape 1',
              title: 'Ajoute ta musique & vidéos',
              desc: desktop
                ? 'Glisse-dépose n’importe quel fichier audio ou vidéo dans la fenêtre (MP3, MP4, MKV, WEBM, FLAC, WAV, M4A, OGG), ou télécharge depuis YouTube/TikTok.'
                : 'Appuie sur Scanner téléphone pour indexer automatiquement tes musiques et vidéos Android.',
            },
            {
              step: 'Étape 2',
              title: 'Pilote au clavier ou au toucher',
              desc: desktop
                ? 'Appuie sur Espace pour Lire/Mettre en pause, et sur N / P (ou Maj + ← / →) pour changer de morceau instantanément.'
                : 'Utilise la barre du bas, le lecteur plein écran ou les boutons de la notification Android.',
            },
            {
              step: 'Étape 3',
              title: 'Sculpte & découpe à volonté',
              desc: 'Passe par l’Atelier A–B pour boucler ou découper un passage, et par l’Alchimie Sonore pour personnaliser le son.',
            },
          ].map((item) => (
            <div key={item.step} className="gx-well rounded-2xl p-4 space-y-1.5">
              <div className="font-mono-studio text-[10px] uppercase tracking-[0.18em] text-[var(--accent)] font-semibold">
                {item.step}
              </div>
              <div className="text-xs font-semibold text-[var(--text-primary)]">{item.title}</div>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Keyboard Controls Highlight */}
      <section className="gx-surface rounded-3xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              Contrôles clavier rapides
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Change de musique et pilote la lecture sans quitter ton clavier (hors champs de texte).
            </p>
          </div>
          {desktop && (
            <button
              type="button"
              onClick={() => void setInterfaceMode('capsule')}
              className="cursor-pointer gx-btn flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium"
            >
              <PictureInPicture2 className="w-3.5 h-3.5 text-[var(--cyan)]" aria-hidden="true" />
              <span>Tester Mini-Capsule</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {keyboardRows.map((row) => (
            <div
              key={row.keys}
              className={`flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 border ${
                row.highlight
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                  : 'gx-well border-[var(--border-subtle)]'
              }`}
            >
              <span className="text-xs font-medium text-[var(--text-primary)]">{row.label}</span>
              <kbd className="shrink-0 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono-studio text-[10px] font-semibold text-[var(--accent)]">
                {row.keys}
              </kbd>
            </div>
          ))}
        </div>
      </section>

      {/* Deep Feature Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {workshops.map((w) => (
          <div
            key={w.title}
            className="gx-surface rounded-3xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl gx-well flex items-center justify-center shrink-0">
                  {w.icon}
                </div>
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  {w.title}
                </h3>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{w.summary}</p>
              <ul className="space-y-1.5 text-[11px] text-[var(--text-secondary)]">
                {w.tips.map((tip) => (
                  <li key={tip} className="flex items-start gap-2">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-1 flex items-center justify-end">
              <button
                type="button"
                onClick={w.onAction}
                className="cursor-pointer gx-btn flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-[var(--accent)]"
              >
                <Maximize2 className="w-3 h-3" aria-hidden="true" />
                <span>{w.actionLabel}</span>
              </button>
            </div>
          </div>
        ))}
      </section>

      {/* Bottom Help / Search / Settings Shortcuts */}
      <section className="gx-surface rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <HelpCircle className="w-5 h-5 text-[var(--accent)] shrink-0" aria-hidden="true" />
          <div>
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Mises à jour &amp; personnalisation
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Passe du thème sombre au thème clair, change ton nom d’auditeur ou vérifie les nouveautés 3.x.
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('search')}
            className="cursor-pointer gx-btn flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Recherche</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void checkForUpdates(false);
              navigate('settings');
            }}
            className="cursor-pointer gx-btn flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium"
          >
            <Settings className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>Paramètres &amp; MàJ</span>
          </button>
        </div>
      </section>
    </div>
  );
};
