import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';
import obsidianImg from '../assets/images/kjvpn_panel_obsidian_1798172481252.jpg';
import clairImg from '../assets/images/kjvpn_panel_clair_1798172481862.jpg';
import hybrideImg from '../assets/images/kjvpn_panel_hybride_1798172484182.jpg';
import graphiteImg from '../assets/images/kjvpn_panel_graphite_1798172484806.jpg';

interface PanelProposal {
  id: string;
  number: string;
  title: string;
  layout: string;
  tone: string;
  accentHex: string;
  canvasHex: string;
  surfaceHex: string;
  image: string;
  alt: string;
  description: string;
  strengths: string;
}

const PROPOSALS: PanelProposal[] = [
  {
    id: 'obsidian',
    number: '01',
    title: 'Sombre Opérationnel',
    layout: 'Menu latéral gauche',
    tone: 'Obsidian & Émeraude',
    accentHex: '#10B981',
    canvasHex: '#0B0F14',
    surfaceHex: '#121821',
    image: obsidianImg,
    alt: 'Maquette 1 : panel KJVPN thème sombre obsidian et accent émeraude',
    description:
      'Fond charbon profond, navigation latérale sobre et courbe de trafic verte. Idéal pour la gestion continue des serveurs VLESS sans fatigue visuelle.',
    strengths: 'Cohérent avec Veltro · Contraste reposant · Vue serveurs & revendeurs',
  },
  {
    id: 'clair',
    number: '02',
    title: 'Clair Éditorial',
    layout: 'Menu latéral gauche',
    tone: 'Blanc Pur & Bleu Cobalt',
    accentHex: '#1D4ED8',
    canvasHex: '#FFFFFF',
    surfaceHex: '#F8FAFC',
    image: clairImg,
    alt: 'Maquette 2 : panel KJVPN thème clair blanc pur et bleu cobalt',
    description:
      'Ambiance console SaaS lumineuse inspirée des outils financiers modernes. Très lisible en plein jour pour suivre ventes, quotas et abonnements.',
    strengths: 'Lisibilité maximale · Graphique mensuel net · Suivi revendeurs',
  },
  {
    id: 'hybride',
    number: '03',
    title: 'Hybride Contrasté',
    layout: 'Menu nuit + zone claire',
    tone: 'Bleu Nuit & Ambre',
    accentHex: '#D97706',
    canvasHex: '#F4F6F9',
    surfaceHex: '#0F172A',
    image: hybrideImg,
    alt: 'Maquette 3 : panel KJVPN hybride barre latérale bleu nuit et zone claire accent ambre',
    description:
      'Barre de navigation bleu nuit bien ancrée et espace de travail clair pour les tableaux, campagnes d’essai et tickets de support.',
    strengths: 'Hiérarchie très marquée · Répartition régionale · Support rapide',
  },
  {
    id: 'graphite',
    number: '04',
    title: 'Compact Haute Densité',
    layout: 'Onglets horizontaux + tiroir',
    tone: 'Graphite & Cyan Acier',
    accentHex: '#0EA5E9',
    canvasHex: '#111315',
    surfaceHex: '#191C20',
    image: graphiteImg,
    alt: 'Maquette 4 : panel KJVPN compact graphite avec navigation horizontale et panneau de détail',
    description:
      'Sans menu latéral : toute la largeur est dédiée aux tableaux de nœuds VPN et au volet de détail rapide sur la droite.',
    strengths: 'Gain de largeur · Détails sans changer de page · Idéal grand écran',
  },
];

interface PanelMockupsViewProps {
  onNotify?: (msg: string) => void;
}

export function PanelMockupsView({ onNotify }: PanelMockupsViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % PROPOSALS.length));
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + PROPOSALS.length) % PROPOSALS.length
        );
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxIndex]);

  const activeProposal = lightboxIndex !== null ? PROPOSALS[lightboxIndex] : null;
  const chosenProposal = PROPOSALS.find((p) => p.id === selectedId) || null;

  const handleSelect = (proposal: PanelProposal) => {
    setSelectedId(proposal.id);
    onNotify?.(`Proposition ${proposal.number} (${proposal.title}) sélectionnée.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#1E293B]">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-[#F1F5F9]">
            Propositions d’interface pour le panel KJVPN
          </h1>
          <p className="text-sm text-[#94A3B8] max-w-2xl">
            Cliquez sur une maquette pour l’afficher en grand format. Les petits textes d’exemple
            visuels seront remplacés par du français propre et vos vraies données dans le code final.
          </p>
        </div>

        {chosenProposal && (
          <div className="text-xs text-[#CBD5E1] shrink-0">
            <span className="text-[#94A3B8]">Choix actuel : </span>
            <span className="font-semibold text-[#10B981]">
              {chosenProposal.number}. {chosenProposal.title}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {PROPOSALS.map((proposal, index) => {
          const isSelected = selectedId === proposal.id;
          const hasError = imgErrors[proposal.id];

          return (
            <article
              key={proposal.id}
              className={`rounded-2xl bg-[#121821] border overflow-hidden flex flex-col transition-colors ${
                isSelected ? 'border-[#10B981]' : 'border-[#1E293B] hover:border-[#334155]'
              }`}
            >
              {/* Image preview area */}
              <button
                type="button"
                onClick={() => setLightboxIndex(index)}
                className="group relative aspect-[16/9] w-full bg-[#0D1219] overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
                aria-label={`Agrandir la maquette ${proposal.number} ${proposal.title}`}
              >
                {hasError ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-[#0D1219]">
                    <span className="text-sm font-semibold text-[#E2E8F0]">
                      {proposal.number}. {proposal.title}
                    </span>
                    <span className="text-xs text-[#94A3B8]">{proposal.tone}</span>
                  </div>
                ) : (
                  <img
                    src={proposal.image}
                    alt={proposal.alt}
                    referrerPolicy="no-referrer"
                    onError={() => setImgErrors((prev) => ({ ...prev, [proposal.id]: true }))}
                    className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/0 opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-end p-4">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B0F14]/90 border border-[#334155] text-xs font-medium text-[#F1F5F9] whitespace-nowrap">
                    <Maximize2 className="w-3.5 h-3.5" />
                    Agrandir
                  </span>
                </div>
              </button>

              {/* Card body */}
              <div className="p-5 flex flex-col flex-1 gap-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <h2 className="text-base font-semibold text-[#F1F5F9]">
                      {proposal.number}. {proposal.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#94A3B8]">
                      <span>{proposal.tone}</span>
                      <span aria-hidden="true">·</span>
                      <span>{proposal.layout}</span>
                    </div>
                  </div>

                  {/* Subtle palette swatches */}
                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5" aria-label={`Palette ${proposal.tone}`}>
                    <span
                      className="w-4 h-4 rounded-sm border border-[#334155]"
                      style={{ backgroundColor: proposal.canvasHex }}
                      title={`Fond ${proposal.canvasHex}`}
                    />
                    <span
                      className="w-4 h-4 rounded-sm border border-[#334155]"
                      style={{ backgroundColor: proposal.surfaceHex }}
                      title={`Surface ${proposal.surfaceHex}`}
                    />
                    <span
                      className="w-4 h-4 rounded-sm border border-[#334155]"
                      style={{ backgroundColor: proposal.accentHex }}
                      title={`Accent ${proposal.accentHex}`}
                    />
                  </div>
                </div>

                <p className="text-sm text-[#CBD5E1] leading-relaxed">{proposal.description}</p>

                <p className="text-xs text-[#94A3B8] mt-auto pt-3 border-t border-[#1E293B]">
                  {proposal.strengths}
                </p>

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleSelect(proposal)}
                    className={`flex-1 min-h-[40px] px-4 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'bg-[#10B981] text-[#04130E]'
                        : 'bg-[#1E293B] hover:bg-[#2A3749] text-[#F1F5F9]'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5" />}
                    {isSelected ? 'Sélectionnée' : 'Préférer celle-ci'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(index)}
                    className="min-h-[40px] px-4 rounded-lg border border-[#1E293B] hover:border-[#334155] text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    Plein écran
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Fullscreen Lightbox */}
      {activeProposal && lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Aperçu plein écran : ${activeProposal.number}. ${activeProposal.title}`}
          className="fixed inset-0 z-50 bg-[#05070A]/95 backdrop-blur-sm flex flex-col p-4 sm:p-6"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            className="flex items-center justify-between gap-4 pb-4 max-w-7xl w-full mx-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-[#F1F5F9] truncate">
                {activeProposal.number}. {activeProposal.title}
              </h2>
              <p className="text-xs text-[#94A3B8]">
                {activeProposal.tone} · {activeProposal.layout}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSelect(activeProposal)}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  selectedId === activeProposal.id
                    ? 'bg-[#10B981] text-[#04130E]'
                    : 'bg-[#1E293B] hover:bg-[#2A3749] text-[#F1F5F9]'
                }`}
              >
                {selectedId === activeProposal.id && <Check className="w-3.5 h-3.5" />}
                {selectedId === activeProposal.id ? 'Sélectionnée' : 'Choisir ce style'}
              </button>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                className="min-h-[38px] min-w-[38px] rounded-lg border border-[#334155] text-[#CBD5E1] hover:text-[#F1F5F9] hover:bg-[#1E293B] flex items-center justify-center transition-colors"
                aria-label="Fermer l’aperçu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 min-h-0 flex items-center justify-center gap-3 sm:gap-5 max-w-7xl w-full mx-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() =>
                setLightboxIndex((lightboxIndex - 1 + PROPOSALS.length) % PROPOSALS.length)
              }
              className="hidden sm:flex min-h-[44px] min-w-[44px] rounded-lg border border-[#334155] bg-[#121821] hover:bg-[#1E293B] text-[#F1F5F9] items-center justify-center shrink-0 transition-colors"
              aria-label="Proposition précédente"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="flex-1 min-w-0 max-h-full flex items-center justify-center rounded-xl overflow-hidden border border-[#1E293B] bg-[#0B0F14]">
              <img
                src={activeProposal.image}
                alt={activeProposal.alt}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[76vh] w-auto h-auto object-contain"
              />
            </div>

            <button
              type="button"
              onClick={() => setLightboxIndex((lightboxIndex + 1) % PROPOSALS.length)}
              className="hidden sm:flex min-h-[44px] min-w-[44px] rounded-lg border border-[#334155] bg-[#121821] hover:bg-[#1E293B] text-[#F1F5F9] items-center justify-center shrink-0 transition-colors"
              aria-label="Proposition suivante"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
