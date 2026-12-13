import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Brain,
  Compass,
  FileCheck2,
  FlaskConical,
  GitCompareArrows,
  Layers,
  Lightbulb,
  Network,
  Radar,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { AuthUser, NavRoute } from '../types/research';
import { ASSET_URLS, EXPLORE_SUGGESTED_QUESTIONS } from '../data/seedResearch';
import { AletheiaBrand } from '../components/AletheiaBrand';
import { PublicNavbar } from '../components/PublicNavbar';
import type { PublicNavSection } from '../components/PublicNavbar';

interface PublicLandingViewProps {
  user: AuthUser | null;
  initialSection?: PublicNavSection;
  onStartResearchFromLanding: (question: string) => void;
  onOpenExplore: () => void;
  onOpenSignIn: () => void;
  onRequestSaveHistory: (reason?: string) => void;
  onOpenWorkspace: (route?: NavRoute) => void;
  onLogout: () => void;
}

const HOME_HIGHLIGHTS = [
  {
    icon: Search,
    title: 'Discover Research',
    description: 'Find and summarize relevant papers',
  },
  {
    icon: Layers,
    title: 'Analyze Knowledge',
    description: 'Compare studies and extract key insights',
  },
  {
    icon: Radar,
    title: 'Identify Research Gaps',
    description: 'Spot open questions and opportunities',
  },
  {
    icon: FlaskConical,
    title: 'Generate Hypotheses',
    description: 'Propose testable research ideas',
  },
];

const CORE_FEATURES = [
  {
    icon: Search,
    title: 'Discover Research',
    description:
      'Retrieve real peer-reviewed papers and preprints across arXiv, OpenAlex, Semantic Scholar, and Crossref with verifiable source links.',
  },
  {
    icon: Brain,
    title: 'Analyze Knowledge',
    description:
      'Distill objectives, methodologies, reported results, and evidence-linked insights directly from retrieved literature.',
  },
  {
    icon: TrendingUp,
    title: 'Identify Research Gaps',
    description:
      'Surface underexplored questions, missing empirical benchmarks, and methodological tensions grounded in the analyzed corpus.',
  },
  {
    icon: FlaskConical,
    title: 'Generate Hypotheses',
    description:
      'Formulate structured, falsifiable scientific proposals with experimental designs, variables, and clear epistemic boundaries.',
  },
];

const PLATFORM_CAPABILITIES = [
  {
    icon: Network,
    title: 'Interactive Knowledge Graph',
    description:
      'Navigate papers, authors, concepts, research gaps, and hypotheses visually with distinction between metadata links and AI-inferred connections.',
  },
  {
    icon: GitCompareArrows,
    title: 'Compare Studies',
    description:
      'Evaluate retrieved papers side by side across methodology, datasets, limitations, shared findings, and potential contradictions.',
  },
  {
    icon: FileCheck2,
    title: 'Evidence and Citations',
    description:
      'Inspect supporting source excerpts for every synthesis claim, copy formatted APA, IEEE, or BibTeX citations, and export complete Markdown reports.',
  },
  {
    icon: BookOpen,
    title: 'Personal Research Library',
    description:
      'Organize saved papers, reports, gaps, and hypotheses into custom collections and revisit completed or partial research sessions anytime.',
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    step: '1. Ask',
    icon: Search,
    description:
      'Enter any scientific question in AGI, alignment, neuro-symbolic AI, or beyond—or choose a curated research prompt.',
  },
  {
    step: '2. Explore',
    icon: Compass,
    description:
      'Watch Aletheia plan queries, search live academic indices, compare methodologies, and map an interactive knowledge graph.',
  },
  {
    step: '3. Discover',
    icon: Lightbulb,
    description:
      'Review verified citations, uncover open research gaps, inspect falsifiable hypotheses, and export Markdown or BibTeX reports.',
  },
];

const TECH_STACK_ITEMS = [
  {
    label: 'AI Synthesis Engine',
    value: 'Google Gemini API with structured JSON synthesis & automatic model fallback',
  },
  {
    label: 'Academic Literature Sources',
    value: 'arXiv, Crossref, OpenAlex, and Semantic Scholar live metadata & abstract retrieval',
  },
  {
    label: 'Application Stack',
    value: 'React, TypeScript, Vite, Tailwind CSS, and Node.js / Express streaming orchestration',
  },
  {
    label: 'Cloud Accounts & Persistence',
    value: 'Supabase Authentication (Email & Password), PostgreSQL with RLS, and Supabase Storage',
  },
];

export const PublicLandingView: React.FC<PublicLandingViewProps> = ({
  user,
  initialSection = 'home',
  onStartResearchFromLanding,
  onOpenExplore,
  onOpenSignIn,
  onRequestSaveHistory,
  onOpenWorkspace,
  onLogout,
}) => {
  const [activeNav, setActiveNav] = useState<PublicNavSection>(initialSection);
  const [questionInput, setQuestionInput] = useState('');
  const [homeBgFailed, setHomeBgFailed] = useState(false);
  const [featuresBgFailed, setFeaturesBgFailed] = useState(false);
  const [howBgFailed, setHowBgFailed] = useState(false);
  const [aboutBgFailed, setAboutBgFailed] = useState(false);

  useEffect(() => {
    setActiveNav(initialSection);
    if (initialSection === 'features' || initialSection === 'about') {
      const targetId = initialSection === 'features' ? 'section-features' : 'section-about';
      window.setTimeout(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }, [initialSection]);

  // Track visible section cleanly while scrolling so top navbar stays accurate
  useEffect(() => {
    const sections: Array<{ id: string; nav: PublicNavSection }> = [
      { id: 'section-home', nav: 'home' },
      { id: 'section-features', nav: 'features' },
      { id: 'section-about', nav: 'about' },
    ];

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        const found = sections.find((s) => s.id === visible.target.id);
        if (found) setActiveNav(found.nav);
      },
      { rootMargin: '-25% 0px -45% 0px', threshold: [0.15, 0.35, 0.6] },
    );

    sections.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  const scrollToElement = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleNavSelect = (section: PublicNavSection) => {
    if (section === 'explore') {
      onOpenExplore();
      return;
    }
    setActiveNav(section);
    if (section === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (section === 'features') {
      scrollToElement('section-features');
      return;
    }
    if (section === 'about') {
      scrollToElement('section-about');
    }
  };

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = questionInput.trim();
    if (!trimmed) {
      onOpenExplore();
      return;
    }
    onStartResearchFromLanding(trimmed);
  };

  const handleSaveToHistoryClick = () => {
    if (user) {
      onOpenWorkspace('history');
      return;
    }
    onRequestSaveHistory(
      'Create an account to save your queries, reports, and discoveries, and access them anytime.',
    );
  };

  return (
    <div className="min-h-screen bg-[#0B0712] text-[#FFF4DF] overflow-x-hidden selection:bg-[#8B5CF6]/40 selection:text-[#FFF4DF]">
      <PublicNavbar
        activeSection={activeNav}
        user={user}
        onSelectSection={handleNavSelect}
        onOpenSignIn={onOpenSignIn}
        onOpenWorkspace={onOpenWorkspace}
        onLogout={onLogout}
      />

      <main>
        {/* ============================================================
            SECTION 1: HERO / HOME (Observatory Arched Window + Brain)
           ============================================================ */}
        <section
          id="section-home"
          aria-label="Aletheia Hero"
          className="relative lg:min-h-[calc(100vh-72px)] flex flex-col justify-between overflow-hidden border-b border-[#43246B]/45"
        >
          {/* Full-bleed custom observatory artwork */}
          {!homeBgFailed ? (
            <img
              src={ASSET_URLS.landingHomeBg}
              alt=""
              aria-hidden="true"
              onError={() => setHomeBgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-[66%_14%] sm:object-[72%_center] lg:object-center pointer-events-none select-none"
            />
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_40%,_#3B1C63_0%,_#130A22_52%,_#0B0712_100%)]"
            />
          )}

          {/* Readability gradient overlays preserving the glowing brain & cosmic window on the right */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#0B0712]/92 sm:from-[#0B0712]/96 via-[#0B0712]/78 md:via-[#0B0712]/62 to-[#0B0712]/35 sm:to-[#0B0712]/25"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-[#0B0712]/60 sm:from-[#0B0712]/45 via-[#0B0712]/40 sm:via-transparent to-[#0B0712]"
          />

          <div className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-8 sm:pt-12 sm:pb-10 lg:pt-16 flex-1 flex flex-col justify-between gap-6 sm:gap-8 lg:gap-10">
            {/* Hero Content Block (Left-aligned so right cosmic brain & book remain open) */}
            <div className="max-w-xl lg:max-w-[560px]">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#F3D6A0]/35 bg-[#1C1030]/75 backdrop-blur-md px-3.5 sm:px-4 py-1 sm:py-1.5 mb-3 sm:mb-5">
                <Sparkles className="w-3.5 h-3.5 text-[#F3D6A0] shrink-0" />
                <span className="font-label text-[11.5px] sm:text-[13px] font-medium tracking-wide text-[#F3D6A0]">
                  Research Agent for AGI &amp; Beyond
                </span>
              </div>

              <h1 className="font-display aletheia-hero-title text-[46px] sm:text-[74px] lg:text-[88px] leading-[0.98] tracking-[-0.02em] font-semibold">
                Aletheia
              </h1>

              <p className="font-body text-[15px] sm:text-[22px] tracking-[0.12em] sm:tracking-[0.22em] text-[#FFF4DF]/95 mt-2 sm:mt-3 whitespace-nowrap">
                Ask. Explore. Discover.
              </p>

              <p className="font-body text-[14.5px] sm:text-[17px] text-[#C5B8D6] mt-3 sm:mt-5 leading-[1.52] sm:leading-[1.68] max-w-lg text-pretty">
                Your AI-powered scientific research partner to explore ideas, analyze real academic
                literature, and discover new knowledge in AGI and beyond.
              </p>

              {/* Primary + Secondary CTAs */}
              <div className="mt-5 sm:mt-8 flex flex-wrap items-center gap-2.5 sm:gap-3.5">
                <button
                  type="button"
                  onClick={onOpenExplore}
                  className="aletheia-gold-cta flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-full px-5 sm:px-7 py-3 sm:py-3.5 min-h-[44px] font-label text-[14px] sm:text-[15px] font-semibold whitespace-nowrap transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3D6A0]"
                >
                  <span>{user ? 'Open Workspace' : 'Try Aletheia'}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => scrollToElement('section-how-it-works')}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-full border border-[#C4B5FD]/40 bg-[#130A22]/75 hover:bg-[#1C1030]/90 hover:border-[#F3D6A0]/60 backdrop-blur-md px-4 sm:px-6 py-3 sm:py-3.5 min-h-[44px] font-label text-[14px] sm:text-[15px] font-medium text-[#FFF4DF] whitespace-nowrap transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
                >
                  <Compass className="w-4 h-4 text-[#C4B5FD] shrink-0" />
                  <span>How It Works</span>
                </button>
              </div>
            </div>

            {/* Bottom Hero Region: Mobile prioritizes Research Input higher; Desktop preserves Reference 1 order */}
            <div className="flex flex-col gap-5 sm:gap-6 pt-1 sm:pt-4">
              {/* 4 Compact Home Feature Highlights (below input on mobile, above input on md+/desktop) */}
              <div className="order-2 md:order-1 grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-6 border-t border-[#43246B]/55 pt-5 sm:pt-6">
                {HOME_HIGHLIGHTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="flex flex-col items-start sm:items-center sm:text-center gap-1.5 sm:gap-2"
                    >
                      <span className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-[#C4B5FD]/30 bg-[#1C1030]/70 text-[#FFF4DF]">
                        <Icon className="w-4 h-4 text-[#F3D6A0]" />
                      </span>
                      <h2 className="font-title text-[14px] sm:text-[15px] font-semibold text-[#FFF4DF] leading-snug">
                        {item.title}
                      </h2>
                      <p className="font-body text-[12px] sm:text-[13px] text-[#C5B8D6] leading-snug max-w-[200px]">
                        {item.description}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Interactive Research Question Bar + Save to History + Suggested Prompts */}
              <div className="order-1 md:order-2 flex flex-col gap-3 sm:gap-4">
                <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5 sm:gap-3">
                  <form
                    onSubmit={handleHeroSubmit}
                    className="flex-1 min-w-0 flex items-center gap-2 sm:gap-3 rounded-2xl sm:rounded-full border border-[#8B5CF6]/45 bg-[#130A22]/88 backdrop-blur-xl pl-3.5 pr-1.5 sm:pl-5 sm:pr-2 py-1.5 sm:py-2 shadow-[0_12px_36px_rgba(7,4,14,0.72)] focus-within:border-[#C4B5FD] focus-within:ring-1 focus-within:ring-[#8B5CF6]/60 transition-all"
                  >
                    <Sparkles className="w-4 h-4 text-[#F3D6A0] shrink-0" />
                    <input
                      type="text"
                      value={questionInput}
                      onChange={(e) => setQuestionInput(e.target.value)}
                      placeholder="Ask a research question (e.g., AGI in healthcare)..."
                      aria-label="Ask a scientific research question"
                      className="min-w-0 w-full bg-transparent border-0 text-[16px] sm:text-[15px] text-[#FFF4DF] placeholder:text-[#C5B8D6]/70 focus:outline-none focus:ring-0 py-1.5 sm:py-1"
                    />
                    <button
                      type="submit"
                      aria-label="Start autonomous research"
                      title="Start autonomous research"
                      className="aletheia-purple-cta inline-flex items-center justify-center w-11 h-11 sm:w-10 sm:h-10 rounded-xl sm:rounded-full shrink-0 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD]"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>

                  <button
                    type="button"
                    onClick={handleSaveToHistoryClick}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-[#C4B5FD]/35 bg-[#1C1030]/80 hover:bg-[#2B174A]/90 hover:border-[#F3D6A0]/60 backdrop-blur-xl px-5 py-2.5 sm:py-3 min-h-[44px] font-label text-[14px] font-medium text-[#FFF4DF] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
                  >
                    <Bookmark className="w-4 h-4 text-[#F3D6A0]" />
                    <span>{user ? 'Research History' : 'Save to History'}</span>
                  </button>
                </div>

                {/* Suggested Quick Prompts for Instant Exploration */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-label text-[11px] uppercase tracking-wider text-[#C5B8D6]/80 mr-1 w-full sm:w-auto">
                    Try asking:
                  </span>
                  {EXPLORE_SUGGESTED_QUESTIONS.slice(0, 3).map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => onStartResearchFromLanding(prompt)}
                      className="max-w-full rounded-2xl sm:rounded-full border border-[#43246B]/80 bg-[#130A22]/75 hover:border-[#8B5CF6]/70 hover:bg-[#1C1030]/90 px-3.5 py-2 sm:py-1.5 font-body text-[12.5px] sm:text-[12px] leading-snug text-[#C5B8D6] hover:text-[#FFF4DF] transition-colors text-left break-words"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ============================================================
            SECTION 2: POWERFUL FEATURES (Classical Library + Armillary Globe)
           ============================================================ */}
        <section
          id="section-features"
          aria-labelledby="features-heading"
          className="relative py-12 sm:py-16 lg:py-28 overflow-hidden border-b border-[#43246B]/45"
        >
          {!featuresBgFailed ? (
            <img
              src={ASSET_URLS.landingFeaturesBg}
              alt=""
              aria-hidden="true"
              onError={() => setFeaturesBgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-[70%_top] sm:object-center pointer-events-none select-none opacity-85"
            />
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-b from-[#130A22] via-[#0B0712] to-[#130A22]"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-[#0B0712]/90 via-[#130A22]/76 sm:via-[#130A22]/72 to-[#0B0712]/95"
          />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto">
              <div className="inline-flex items-center gap-2.5 sm:gap-3 text-[#F3D6A0] mb-2.5 sm:mb-3">
                <span className="h-px w-6 sm:w-10 bg-gradient-to-r from-transparent to-[#F3D6A0]/70" />
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="font-label text-[12px] sm:text-[13px] font-medium tracking-wider uppercase">
                  Powerful Features
                </span>
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="h-px w-6 sm:w-10 bg-gradient-to-l from-transparent to-[#F3D6A0]/70" />
              </div>

              <h2
                id="features-heading"
                className="font-display text-[32px] sm:text-[48px] lg:text-[54px] leading-[1.1] font-semibold text-[#FFF4DF] text-balance"
              >
                Everything You Need for Smarter Research
              </h2>
              <p className="font-body text-[14.5px] sm:text-[16px] text-[#C5B8D6] mt-3 sm:mt-4 leading-relaxed">
                Explore evidence-grounded AI tools designed to help you discover peer-reviewed
                literature, compare methodologies, and uncover high-value scientific directions.
              </p>
            </div>

            {/* 4 Primary Feature Cards matching Reference 2 */}
            <div className="mt-8 sm:mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
              {CORE_FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <article
                    key={feat.title}
                    className="aletheia-glass-card rounded-2xl border border-[#8B5CF6]/35 hover:border-[#F3D6A0]/60 p-5 sm:p-6 flex flex-col items-center text-center transition-all duration-200 hover:-translate-y-0.5"
                  >
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border border-[#F3D6A0]/55 bg-[#2B174A]/70 flex items-center justify-center mb-3.5 sm:mb-5 shadow-[0_0_22px_rgba(243,214,160,0.2)]">
                      <Icon className="w-5 h-5 sm:w-6 sm:h-6 text-[#F3D6A0]" />
                    </div>
                    <h3 className="font-title text-[17px] sm:text-[18px] font-semibold text-[#FFF4DF]">
                      {feat.title}
                    </h3>
                    <p className="font-body text-[13.5px] sm:text-[14px] text-[#C5B8D6] mt-2 sm:mt-2.5 leading-relaxed">
                      {feat.description}
                    </p>
                  </article>
                );
              })}
            </div>

            {/* 4 Additional Verified Platform Capabilities */}
            <div className="mt-5 sm:mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
              {PLATFORM_CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <article
                    key={cap.title}
                    className="rounded-xl border border-[#43246B]/80 bg-[#130A22]/78 backdrop-blur-md p-4 sm:p-5 flex flex-col gap-2 sm:gap-2.5 hover:border-[#8B5CF6]/55 transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 text-[#C4B5FD] shrink-0" />
                      <h3 className="font-title text-[15px] font-semibold text-[#FFF4DF]">
                        {cap.title}
                      </h3>
                    </div>
                    <p className="font-body text-[13px] text-[#C5B8D6] leading-relaxed">
                      {cap.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* ============================================================
            SECTION 3: HOW IT WORKS (Starts with 1. Ask -> 2. Explore -> 3. Discover)
           ============================================================ */}
        <section
          id="section-how-it-works"
          aria-labelledby="how-it-works-heading"
          className="relative py-12 sm:py-16 lg:py-28 overflow-hidden border-b border-[#43246B]/45"
        >
          {!howBgFailed ? (
            <img
              src={ASSET_URLS.landingHowItWorksBg}
              alt=""
              aria-hidden="true"
              onError={() => setHowBgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none opacity-85"
            />
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom,_#43246B_0%,_#130A22_55%,_#0B0712_100%)]"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-[#0B0712]/90 via-[#130A22]/76 sm:via-[#130A22]/72 to-[#0B0712]/90"
          />

          <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto">
              <div className="inline-flex items-center gap-2.5 sm:gap-3 text-[#F3D6A0] mb-2.5 sm:mb-3">
                <span className="h-px w-6 sm:w-10 bg-gradient-to-r from-transparent to-[#F3D6A0]/70" />
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="font-label text-[12px] sm:text-[13px] font-medium tracking-wider uppercase">
                  How It Works
                </span>
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="h-px w-6 sm:w-10 bg-gradient-to-l from-transparent to-[#F3D6A0]/70" />
              </div>

              <h2
                id="how-it-works-heading"
                className="font-display text-[32px] sm:text-[48px] lg:text-[54px] leading-[1.1] font-semibold text-[#FFF4DF]"
              >
                Get Started in 3 Simple Steps
              </h2>
              <p className="font-body text-[14.5px] sm:text-[16px] text-[#C5B8D6] mt-2.5 sm:mt-3">
                Your scientific research journey, open from the very first question.
              </p>
            </div>

            {/* 3 Steps: 1. Ask -> 2. Explore -> 3. Discover */}
            <div className="mt-9 sm:mt-14 grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8 items-start relative">
              {HOW_IT_WORKS_STEPS.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="relative flex flex-col items-center text-center px-2 sm:px-4"
                  >
                    {/* Connecting arrow on desktop */}
                    {idx < HOW_IT_WORKS_STEPS.length - 1 && (
                      <div
                        aria-hidden="true"
                        className="hidden md:flex items-center justify-center absolute top-9 -right-5 w-10 text-[#F3D6A0]/70"
                      >
                        <ArrowRight className="w-6 h-6" />
                      </div>
                    )}

                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-[#F3D6A0]/75 bg-[#1C1030]/80 backdrop-blur-md flex items-center justify-center shadow-[0_0_32px_rgba(243,214,160,0.28)]">
                      <Icon className="w-7 h-7 sm:w-8 sm:h-8 text-[#F3D6A0]" />
                    </div>

                    <h3 className="font-title text-[20px] sm:text-[22px] font-semibold text-[#FFF4DF] mt-4 sm:mt-6">
                      {item.step}
                    </h3>
                    <p className="font-body text-[13.5px] sm:text-[14px] text-[#C5B8D6] mt-2 sm:mt-2.5 leading-relaxed max-w-xs">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Non-intrusive Invitation to Try or Sign In */}
            <div className="mt-8 sm:mt-12 flex flex-col sm:flex-row items-center justify-center gap-3.5 sm:gap-4 text-center">
              <button
                type="button"
                onClick={onOpenExplore}
                className="aletheia-gold-cta w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full px-7 py-3 min-h-[44px] font-label text-[14px] font-semibold transition-all"
              >
                <span>Start Exploring Free</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {!user && (
                <button
                  type="button"
                  onClick={onOpenSignIn}
                  className="font-body text-[13px] text-[#C5B8D6] hover:text-[#F3D6A0] transition-colors underline underline-offset-4 py-1"
                >
                  Optional: Sign in with your email account to save your research library
                </button>
              )}
            </div>
          </div>
        </section>

        {/* ============================================================
            SECTION 4: ABOUT ALETHEIA (Thinker Statue + Cosmic Galaxy)
           ============================================================ */}
        <section
          id="section-about"
          aria-labelledby="about-heading"
          className="relative py-12 sm:py-16 lg:py-28 overflow-hidden border-b border-[#43246B]/45"
        >
          {!aboutBgFailed ? (
            <img
              src={ASSET_URLS.landingAboutBg}
              alt=""
              aria-hidden="true"
              onError={() => setAboutBgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-[76%_16%] md:object-[right_center] pointer-events-none select-none opacity-90"
            />
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[radial-gradient(ellipse_at_right,_#43246B_0%,_#130A22_55%,_#0B0712_100%)]"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#0B0712]/94 sm:from-[#0B0712]/96 via-[#0B0712]/84 md:via-[#0B0712]/72 to-[#0B0712]/45 sm:to-[#0B0712]/35"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-[#0B0712]/80 via-[#0B0712]/25 sm:via-transparent to-[#0B0712]"
          />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#F3D6A0]/35 bg-[#1C1030]/75 backdrop-blur-md px-3.5 sm:px-4 py-1 sm:py-1.5 mb-3.5 sm:mb-5">
                <Sparkles className="w-3.5 h-3.5 text-[#F3D6A0]" />
                <span className="font-label text-[12px] font-medium tracking-wide text-[#F3D6A0]">
                  About Aletheia
                </span>
              </div>

              <h2
                id="about-heading"
                className="font-display text-[32px] sm:text-[50px] lg:text-[56px] leading-[1.08] font-semibold text-[#FFF4DF] text-balance"
              >
                Building a Smarter Research Future
              </h2>

              <p className="font-body text-[14.5px] sm:text-[16px] text-[#C5B8D6] mt-3.5 sm:mt-5 leading-[1.62] sm:leading-[1.72] text-pretty">
                Aletheia is more than a search box — it is an autonomous scientific research partner
                dedicated to advancing human inquiry in Artificial General Intelligence and beyond.
                Every session grounds its synthesis in real academic publications, links claims to
                inspectable excerpts, and distinguishes verified literature from exploratory
                hypotheses.
              </p>

              <div className="mt-5 sm:mt-7">
                <button
                  type="button"
                  onClick={onOpenExplore}
                  className="aletheia-gold-cta w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full px-7 py-3 min-h-[44px] font-label text-[15px] font-semibold transition-all"
                >
                  <span>Explore More</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Verified Technology Overview & Responsible AI Transparency */}
            <div className="mt-9 sm:mt-14 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
              <div className="lg:col-span-7 aletheia-glass-card rounded-2xl border border-[#43246B]/85 p-5 sm:p-6 backdrop-blur-xl">
                <h3 className="font-headline text-[21px] sm:text-[24px] font-semibold text-[#F3D6A0] mb-3.5 sm:mb-4">
                  Technology &amp; Academic Infrastructure
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  {TECH_STACK_ITEMS.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-[#43246B]/65 bg-[#0B0712]/55 p-3.5 sm:p-4"
                    >
                      <dt className="font-label text-[12px] uppercase tracking-wider text-[#C4B5FD] font-semibold">
                        {item.label}
                      </dt>
                      <dd className="font-body text-[13px] text-[#FFF4DF]/90 mt-1.5 leading-relaxed">
                        {item.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="lg:col-span-5 aletheia-glass-card rounded-2xl border border-[#F3D6A0]/35 p-5 sm:p-6 backdrop-blur-xl flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 mb-2.5 sm:mb-3">
                    <ShieldCheck className="w-5 h-5 text-[#F3D6A0] shrink-0" />
                    <h3 className="font-headline text-[21px] sm:text-[24px] font-semibold text-[#FFF4DF]">
                      Responsible AI &amp; Scientific Transparency
                    </h3>
                  </div>
                  <p className="font-body text-[13.5px] sm:text-[14px] text-[#C5B8D6] leading-relaxed">
                    Aletheia synthesizes findings strictly from retrieved academic metadata and
                    abstracts without fabricating references or citations. Generated research gaps
                    reflect coverage within the analyzed corpus, and proposed hypotheses are clearly
                    labeled as unverified theoretical directions that require independent human
                    review and empirical validation.
                  </p>
                </div>
                <p className="font-body text-[12px] text-[#F3D6A0]/90 border-t border-[#43246B]/70 pt-3">
                  Always verify primary source publications directly via the provided arXiv, DOI,
                  and publisher links before citing in formal manuscripts.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ============================================================
          REFINED FOOTER
         ============================================================ */}
      <footer className="bg-[#08050E] border-t border-[#43246B]/55 py-9 sm:py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col gap-6 sm:gap-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6">
            <div>
              <AletheiaBrand size="md" showTagline />
              <p className="font-body text-[13px] text-[#C5B8D6] mt-2">
                Research Agent for AGI &amp; Beyond
              </p>
            </div>

            <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-5 sm:gap-x-6 gap-y-2">
              <button
                type="button"
                onClick={() => handleNavSelect('home')}
                className="font-label text-[13px] text-[#C5B8D6] hover:text-[#FFF4DF] py-1 transition-colors"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => handleNavSelect('explore')}
                className="font-label text-[13px] text-[#C5B8D6] hover:text-[#FFF4DF] py-1 transition-colors"
              >
                Explore
              </button>
              <button
                type="button"
                onClick={() => handleNavSelect('features')}
                className="font-label text-[13px] text-[#C5B8D6] hover:text-[#FFF4DF] py-1 transition-colors"
              >
                Features
              </button>
              <button
                type="button"
                onClick={() => scrollToElement('section-how-it-works')}
                className="font-label text-[13px] text-[#C5B8D6] hover:text-[#FFF4DF] py-1 transition-colors"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => handleNavSelect('about')}
                className="font-label text-[13px] text-[#C5B8D6] hover:text-[#FFF4DF] py-1 transition-colors"
              >
                About
              </button>
              <button
                type="button"
                onClick={() => (user ? onOpenWorkspace('dashboard') : onOpenSignIn())}
                className="font-label text-[13px] text-[#F3D6A0] hover:underline py-1"
              >
                {user ? 'Workspace' : 'Sign In'}
              </button>
            </nav>
          </div>

          <div className="border-t border-[#43246B]/45 pt-5 sm:pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 text-[12px] text-[#C5B8D6]/80">
            <p className="font-body">
              AI-assisted research synthesis grounded in public academic literature. Verify original
              sources for formal scientific work.
            </p>
            <p className="font-body shrink-0">
              Aletheia — Ask. Explore. Discover.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
};
