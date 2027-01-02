import { onAuthStateChanged, type User } from 'firebase/auth';
import { CheckCircle2, Eye, Loader2, Share2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdDetailModal } from './components/AdDetailModal';
import { AdSlotCard } from './components/AdSlotCard';
import { AdminPanel } from './components/AdminPanel';
import { AdvertiserDashboard } from './components/AdvertiserDashboard';
import { ArticleModal } from './components/ArticleModal';
import { AuthModal } from './components/AuthModal';
import {
  CoverCommercialBlocks,
  SectionLanding,
  findAdForCoverSlot,
  type PortalSection,
} from './components/CoverSections';
import { CoverStatsBar } from './components/CoverStatsBar';
import { NewsArchiveSection } from './components/NewsArchiveSection';
import { X_PROFILE_HANDLE, X_PROFILE_URL } from './utils/socialLinks';
import {
  cleanDisplaySubtitle,
  formatArticleAttribution,
} from './utils/articleAuthor';
import { NewsletterBox } from './components/NewsletterBox';
import { stripArticleLinkTags } from './components/RichArticleContent';
import { NewspaperHeader } from './components/NewspaperHeader';
import { PublishAdModal, type AdSlotTarget } from './components/PublishAdModal';
import { SubmitArticleModal } from './components/SubmitArticleModal';
import { WeatherHoroscopeBar } from './components/WeatherHoroscopeBar';
import { DEFAULT_SETTINGS } from './data/defaults';
import { auth, isFirebaseConfigured } from './lib/firebase';
import { getUserProfile, signOutUser } from './services/authService';
import {
  getAds,
  getArticles,
  getSettings,
  incrementArticleViews,
  recordAndGetCoverViews,
} from './services/newspaperService';
import type {
  Ad,
  Article,
  NewspaperSettings,
  UserProfile,
} from './types/newspaper';
import {
  PUBLIC_BASE_URL,
  SECTION_TO_PATH,
  getArticlePath,
  getSectionFromLocation,
  updatePageSeo,
} from './utils/seo';
import { shareArticle } from './utils/shareArticle';

export function App() {
  const [settings, setSettings] = useState<NewspaperSettings>(DEFAULT_SETTINGS);
  const [articles, setArticles] = useState<Article[]>([]);
  const [ads, setAds] = useState<Ad[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeSection, setActiveSection] = useState<PortalSection>(() =>
    typeof window !== 'undefined'
      ? getSectionFromLocation(window.location.pathname, window.location.search) || 'Capa'
      : 'Capa'
  );
  const [activeRegion, setActiveRegion] = useState('Ipiranga');
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [activeArticle, setActiveArticle] = useState<Article | null>(null);
  const [activeAd, setActiveAd] = useState<Ad | null>(null);
  const [isAdminView, setIsAdminView] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname === '/admin' : false
  );
  const [isAdvertiserView, setIsAdvertiserView] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [submitArticleOpen, setSubmitArticleOpen] = useState(false);

  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [publishInitialSizeId, setPublishInitialSizeId] = useState<
    string | undefined
  >(undefined);
  const [publishSlot, setPublishSlot] = useState<AdSlotTarget | null>(null);
  const [toastMessage, setToastMessage] = useState('');
  const [coverViews, setCoverViews] = useState(0);

  const loadAll = useCallback(async () => {
    const [loadedSettings, loadedArticles, loadedAds] = await Promise.all([
      getSettings(),
      getArticles(),
      getAds(),
    ]);
    setSettings(loadedSettings);
    setArticles(loadedArticles);
    setAds(loadedAds);
  }, []);

  useEffect(() => {
    loadAll().finally(() => setLoading(false));
    recordAndGetCoverViews().then(setCoverViews);
  }, [loadAll]);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    return onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        const prof = await getUserProfile(currentUser.uid);
        setUserProfile(prof);
      } else {
        setUserProfile(null);
      }
    });
  }, []);

  // Suporte a URLs amigáveis /anuncio/<slug> e /noticia/<slug>
  useEffect(() => {
    if (ads.length === 0) return;
    const path = window.location.pathname;
    if (path.startsWith('/anuncio/')) {
      const slugOrId = path.replace('/anuncio/', '').trim();
      const found = ads.find((a) => a.slug === slugOrId || a.id === slugOrId);
      if (found) setActiveAd(found);
    }
  }, [ads]);

  useEffect(() => {
    if (articles.length === 0) return;
    const path = window.location.pathname;
    if (path.startsWith('/noticia/')) {
      const found = articles.find(
        (a) =>
          getArticlePath(a) === path ||
          path === `/noticia/${a.id}` ||
          path.endsWith(`-${a.id}`)
      );
      if (found) setActiveArticle(found);
    }
  }, [articles]);

  // Sincronizar navegação pelo botão Voltar/Avançar do navegador
  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      setIsAdminView(path === '/admin');

      if (path.startsWith('/anuncio/')) {
        const slugOrId = path.replace('/anuncio/', '').trim();
        setActiveAd(ads.find((a) => a.slug === slugOrId || a.id === slugOrId) || null);
        setActiveArticle(null);
        return;
      }

      if (path.startsWith('/noticia/')) {
        const found = articles.find(
          (a) =>
            getArticlePath(a) === path ||
            path === `/noticia/${a.id}` ||
            path.endsWith(`-${a.id}`)
        );
        setActiveArticle(found || null);
        setActiveAd(null);
        return;
      }

      setActiveAd(null);
      setActiveArticle(null);
      const sec = getSectionFromLocation(path, window.location.search);
      if (sec) setActiveSection(sec);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [ads, articles]);

  // SEO dinâmico + JSON-LD (Google Indexação)
  useEffect(() => {
    const baseUrl =
      typeof window !== 'undefined' ? window.location.origin : PUBLIC_BASE_URL;

    if (isAdminView || isAdvertiserView) {
      updatePageSeo({
        title: `${isAdminView ? 'Administração' : 'Área do Anunciante'} — ${settings.title}`,
        description: settings.subtitle,
        url: `${baseUrl}${isAdminView ? '/admin' : '/'}`,
        noindex: true,
      });
      return;
    }

    if (activeAd) {
      updatePageSeo({
        title: `${activeAd.title} — ${settings.title}`,
        description: activeAd.body.slice(0, 155),
        url: `${baseUrl}/anuncio/${activeAd.slug || activeAd.id}`,
        image: activeAd.imageUrl,
        structuredData: {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: activeAd.title,
          description: activeAd.body,
          image: activeAd.imageUrl,
          offers: activeAd.price
            ? {
                '@type': 'Offer',
                price: activeAd.price,
                priceCurrency: 'BRL',
                availability: 'https://schema.org/InStock',
              }
            : undefined,
        },
      });
      return;
    }

    if (activeArticle) {
      const articleUrl = `${baseUrl}${getArticlePath(activeArticle)}`;
      updatePageSeo({
        title: `${activeArticle.title} — ${settings.title}`,
        description: activeArticle.subtitle || activeArticle.content.slice(0, 155),
        url: articleUrl,
        image: activeArticle.imageUrl,
        ogType: 'article',
        structuredData: {
          '@context': 'https://schema.org',
          '@type': 'NewsArticle',
          headline: activeArticle.title,
          description: activeArticle.subtitle || activeArticle.content.slice(0, 155),
          image: activeArticle.imageUrl ? [activeArticle.imageUrl] : undefined,
          datePublished: activeArticle.publishedAt,
          dateModified: activeArticle.publishedAt,
          author: { '@type': 'Person', name: activeArticle.author },
          publisher: {
            '@type': 'NewsMediaOrganization',
            name: settings.title,
            url: baseUrl,
            logo: {
              '@type': 'ImageObject',
              url: `${baseUrl}/logo-ipiranga.png`,
            },
          },
          mainEntityOfPage: {
            '@type': 'WebPage',
            '@id': articleUrl,
          },
        },
      });
      return;
    }

    const sectionPath = SECTION_TO_PATH[activeSection];
    const sectionSeoMap: Record<PortalSection, { title: string; description: string }> = {
      Capa: {
        title: `${settings.title} | Classificados, Notícias e Serviços`,
        description:
          'Encontre classificados, carros, imóveis, empresas, serviços e notícias do Ipiranga e região. Divulgue seu negócio e anuncie no portal regional.',
      },
      Classificados: {
        title: `Classificados no ${activeRegion} — ${settings.title}`,
        description: `Classificados locais no ${activeRegion} e região: produtos, móveis, eletrônicos, oportunidades e anúncios gratuitos ou em destaque.`,
      },
      Autos: {
        title: `Autos & Motos no ${activeRegion} — ${settings.title}`,
        description: `Carros usados, seminovos e motos à venda no ${activeRegion} e zona sul de São Paulo com contato direto via WhatsApp.`,
      },
      Imóveis: {
        title: `Imóveis no ${activeRegion} — ${settings.title}`,
        description: `Casas, apartamentos, sobrados e salas comerciais para venda e locação no ${activeRegion} e arredores.`,
      },
      'Guia Comercial': {
        title: `Guia Comercial e Serviços no ${activeRegion} — ${settings.title}`,
        description: `Empresas, comércios, oficinas, clínicas, restaurantes e prestadores de serviço recomendados no ${activeRegion}.`,
      },
      Notícias: {
        title: `Notícias do ${activeRegion} e Região — ${settings.title}`,
        description: `Notícias locais do ${activeRegion}, Sacomã, Vila Monumento, Cursino e zona sul de São Paulo atualizadas diariamente.`,
      },
    };

    const currentSectionSeo = sectionSeoMap[activeSection];

    updatePageSeo({
      title: currentSectionSeo.title,
      description: currentSectionSeo.description,
      url: `${baseUrl}${sectionPath}`,
      structuredData: {
        '@context': 'https://schema.org',
        '@type': 'NewsMediaOrganization',
        name: settings.title,
        url: baseUrl,
        areaServed: activeRegion,
      },
    });
  }, [
    activeAd,
    activeArticle,
    activeRegion,
    activeSection,
    isAdminView,
    isAdvertiserView,
    settings.subtitle,
    settings.title,
  ]);

  const navigateSection = (sec: PortalSection) => {
    setActiveSection(sec);
    if (typeof window !== 'undefined') {
      const targetPath = SECTION_TO_PATH[sec];
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
  };

  const handleOpenAd = (ad: Ad) => {
    setActiveAd(ad);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', `/anuncio/${ad.slug || ad.id}`);
    }
  };

  const handleCloseAd = () => {
    setActiveAd(null);
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/anuncio/')) {
      window.history.pushState({}, '', SECTION_TO_PATH[activeSection]);
    }
  };

  const handleMetricUpdated = (id: string, field: 'views' | 'whatsappClicks') => {
    setAds((prev) =>
      prev.map((a) => (a.id === id ? { ...a, [field]: (a[field] || 0) + 1 } : a))
    );
    setActiveAd((prev) =>
      prev && prev.id === id ? { ...prev, [field]: (prev[field] || 0) + 1 } : prev
    );
  };

  const handleOpenArticle = (article: Article) => {
    const bumped = { ...article, views: (article.views || 0) + 1 };
    setActiveArticle(bumped);
    setArticles((prev) =>
      prev.map((a) => (a.id === article.id ? bumped : a))
    );
    incrementArticleViews(article.id);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', getArticlePath(article));
    }
  };

  const handleCloseArticle = () => {
    setActiveArticle(null);
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/noticia/')) {
      window.history.pushState({}, '', SECTION_TO_PATH[activeSection]);
    }
  };

  const openPublishModal = (sizeId?: string, slot?: AdSlotTarget) => {
    setPublishInitialSizeId(sizeId);
    setPublishSlot(slot || null);
    setPublishModalOpen(true);
  };

  const handleAdPublished = (ad: Ad) => {
    setAds((prev) => [ad, ...prev]);
    setToastMessage(
      `Anúncio "${ad.title}" publicado com sucesso! Já está visível no jornal.`
    );
    setTimeout(() => setToastMessage(''), 5000);
  };

  const handleQuickShareArticle = async (
    e: React.MouseEvent,
    article: Article
  ) => {
    e.stopPropagation();
    const result = await shareArticle(article);
    if (result === 'copied') {
      setToastMessage('Link da matéria copiado para compartilhar!');
      setTimeout(() => setToastMessage(''), 3500);
    }
  };

  const visibleArticles = useMemo(() => {
    const published = articles.filter((a) => a.status === 'published');
    if (selectedCategory === 'Todas') return published;
    return published.filter((a) => a.category === selectedCategory);
  }, [articles, selectedCategory]);

  const featuredArticle = useMemo(() => {
    const manualFeatured = visibleArticles.find(
      (a) => a.featured && !a.isAutoGenerated
    );
    return manualFeatured || visibleArticles[0] || null;
  }, [visibleArticles]);

  const secondaryArticles = useMemo(
    () => visibleArticles.filter((a) => a.id !== featuredArticle?.id),
    [visibleArticles, featuredArticle]
  );

  const coverNewsLimit = settings.coverLimits?.newsCount ?? 6;

  const coverSecondaryArticles = useMemo(
    () => secondaryArticles.slice(0, coverNewsLimit),
    [secondaryArticles, coverNewsLimit]
  );

  const activeAds = useMemo(() => {
    const sizeRank: Record<string, number> = { large: 3, medium: 2, small: 1 };
    return ads
      .filter((ad) => ad.status === 'active')
      .sort((a, b) => {
        // 1º Pagos na frente de gratuitos/cupom 100%
        const paidA = a.pricePaid > 0 ? 1 : 0;
        const paidB = b.pricePaid > 0 ? 1 : 0;
        if (paidB !== paidA) return paidB - paidA;
        // 2º Maior formato primeiro (Meia Página > Destaque > Compacto)
        const rankDiff = (sizeRank[b.sizeId] || 1) - (sizeRank[a.sizeId] || 1);
        if (rankDiff !== 0) return rankDiff;
        // 3º Mais recentes primeiro
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [ads]);

  const totalAdViews = useMemo(
    () =>
      ads.reduce((sum, a) => sum + (a.views || 0), 0) +
      articles.reduce((sum, art) => sum + (art.views || 0), 0),
    [ads, articles]
  );
  const totalWhatsappClicks = useMemo(
    () => ads.reduce((sum, a) => sum + (a.whatsappClicks || 0), 0),
    [ads]
  );
  const publishedArticlesCount = useMemo(
    () => articles.filter((a) => a.status === 'published').length,
    [articles]
  );

  const sizeMap = useMemo(() => {
    const map = new Map(settings.adSizes.map((s) => [s.id, s]));
    return map;
  }, [settings.adSizes]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fdfbf3]">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#1e3a5f]">
          <Loader2 className="h-5 w-5 animate-spin" />
          Carregando edição do jornal...
        </div>
      </div>
    );
  }

  const smallSize = settings.adSizes[0];
  const mediumSize = settings.adSizes[1] || settings.adSizes[0];

  const topSlot1Ad =
    findAdForCoverSlot(activeAds, 'capa-topo-1') ||
    activeAds.find((a) => !a.slotId);
  const topSlot2Ad = findAdForCoverSlot(activeAds, 'capa-topo-2');

  const isAdminUser =
    user?.email?.toLowerCase() === 'gazetai.online@gmail.com';

  return (
    <div className="flex min-h-screen flex-col bg-[#fdfbf3] text-[#0f2342]">
      <NewspaperHeader
        settings={settings}
        activeSection={activeSection}
        onSelectSection={(sec) => {
          setIsAdminView(false);
          setIsAdvertiserView(false);
          navigateSection(sec);
        }}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        onOpenPublishAd={() => openPublishModal()}
        onOpenAdmin={() => {
          setIsAdvertiserView(false);
          setIsAdminView((v) => {
            const next = !v;
            if (typeof window !== 'undefined') {
              window.history.pushState({}, '', next ? '/admin' : '/');
            }
            return next;
          });
        }}
        isAdminView={isAdminView}
        showAdminButton={isAdminUser || isAdminView}
        user={user}
        isAdvertiserView={isAdvertiserView}
        onOpenAdvertiser={() => {
          if (!user) {
            setAuthModalOpen(true);
            return;
          }
          setIsAdminView(false);
          setIsAdvertiserView((v) => !v);
        }}
        activeRegion={activeRegion}
        onSelectRegion={setActiveRegion}
        suppressH1={Boolean(activeArticle)}
      />

      {toastMessage && (
        <div className="mx-auto mt-4 flex max-w-6xl items-center gap-2 border border-emerald-400 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 shadow-sm">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {toastMessage}
        </div>
      )}

      <main className="flex-1">
        {isAdminView ? (
          <AdminPanel
            user={user}
            settings={settings}
            articles={articles}
            ads={ads}
            onRefresh={loadAll}
          />
        ) : isAdvertiserView && user ? (
          <AdvertiserDashboard
            user={user}
            profile={userProfile}
            ads={ads}
            settings={settings}
            onOpenAuthCpf={() => setAuthModalOpen(true)}
            onOpenPublish={() => openPublishModal()}
            onSelectAd={handleOpenAd}
            onSignOut={async () => {
              await signOutUser();
              setIsAdvertiserView(false);
            }}
            onRefresh={loadAll}
          />
        ) : activeSection === 'Notícias' ? (
          <div className="mx-auto max-w-6xl px-4 py-4">
            <NewsArchiveSection
              articles={visibleArticles}
              selectedCategory={selectedCategory}
              onOpenArticle={handleOpenArticle}
              onOpenSubmitArticle={() => setSubmitArticleOpen(true)}
            />
          </div>
        ) : activeSection !== 'Capa' ? (
          <div className="mx-auto max-w-6xl px-4 py-4">
            <SectionLanding
              section={activeSection}
              ads={activeAds}
              sizeMap={sizeMap}
              smallSize={smallSize}
              mediumSize={mediumSize}
              onPublishHere={openPublishModal}
              onSelectAd={handleOpenAd}
              onBackToCover={() => navigateSection('Capa')}
            />
          </div>
        ) : (
          <div className="mx-auto max-w-6xl px-3 py-2.5 sm:px-4 sm:py-5">
            {activeSection === 'Capa' && (
              <>
                <WeatherHoroscopeBar />
                <CoverStatsBar
                  coverViews={coverViews}
                  adViews={totalAdViews}
                  whatsappClicks={totalWhatsappClicks}
                  activeAdsCount={activeAds.length}
                  publishedArticlesCount={publishedArticlesCount}
                />
              </>
            )}

            {/* PRIMEIRA DOBRA: Manchete Principal + Espaço Lateral */}
            <section className="grid gap-4 border-b-2 border-[#0f2342] pb-5 sm:gap-6 sm:pb-8 lg:grid-cols-3">
              {featuredArticle ? (
                <article
                  onClick={() => handleOpenArticle(featuredArticle)}
                  className="group cursor-pointer lg:col-span-2 lg:border-r lg:border-[#0f2342]/20 lg:pr-6"
                >
                  <span className="text-[11px] font-bold uppercase tracking-widest text-amber-800 sm:text-xs">
                    {featuredArticle.category} • Destaque de Capa
                  </span>
                  <h2 className="font-newspaper-title mt-1 text-2xl font-extrabold leading-tight text-[#0f2342] group-hover:underline sm:text-4xl">
                    {featuredArticle.title}
                  </h2>
                  {cleanDisplaySubtitle(featuredArticle.subtitle) && (
                    <p className="font-newspaper-body mt-1.5 text-sm text-[#1e3a5f] sm:mt-2 sm:text-base">
                      {cleanDisplaySubtitle(featuredArticle.subtitle)}
                    </p>
                  )}
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[#486581] sm:mt-2">
                    {(() => {
                      const { authorLabel, sourceLabel } =
                        formatArticleAttribution(featuredArticle);
                      return (
                        <span>
                          Por <strong>{authorLabel}</strong>
                          {sourceLabel && (
                            <span className="ml-1 text-[10px] font-normal italic text-[#627d98]">
                              • {sourceLabel}
                            </span>
                          )}
                        </span>
                      );
                    })()}
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#627d98]">
                      <Eye className="h-3 w-3" />
                      {featuredArticle.views ?? 0}
                    </span>
                  </div>
                  {featuredArticle.imageUrl && (
                    <div className="mt-2.5 overflow-hidden border border-[#0f2342]/20 sm:mt-4">
                      <img
                        src={featuredArticle.imageUrl}
                        alt={`${featuredArticle.title} — ${featuredArticle.category} no Ipiranga`}
                        className="h-44 w-full object-cover transition duration-300 group-hover:scale-[1.01] sm:h-72"
                      />
                    </div>
                  )}
                  <p className="font-newspaper-body mt-2.5 line-clamp-2 text-sm leading-relaxed text-[#1e3a5f] sm:mt-3 sm:line-clamp-3">
                    {stripArticleLinkTags(featuredArticle.content)}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-3 sm:mt-2">
                    <span className="inline-block text-xs font-bold uppercase tracking-wider text-amber-800">
                      Ler matéria completa →
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleQuickShareArticle(e, featuredArticle)}
                      className="inline-flex items-center gap-1.5 border border-[#0f2342]/25 bg-white px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#0f2342] transition hover:border-[#0f2342] hover:bg-[#0f2342] hover:text-[#fdfbf3]"
                      title="Compartilhar matéria"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Compartilhar
                    </button>
                  </div>
                </article>
              ) : (
                <div className="flex items-center justify-center border border-dashed border-[#0f2342]/30 p-8 text-sm text-[#486581] lg:col-span-2">
                  Nenhuma matéria publicada nesta editoria.
                </div>
              )}

              {/* Coluna lateral direita: Posições fixas da capa */}
              <div className="flex flex-col gap-4">
                <AdSlotCard
                  ad={topSlot1Ad}
                  sizeConfig={
                    topSlot1Ad
                      ? sizeMap.get(topSlot1Ad.sizeId) || mediumSize
                      : mediumSize
                  }
                  onPublishHere={(sizeId) =>
                    openPublishModal(sizeId, {
                      slotId: 'capa-topo-1',
                      slotLabel: 'Capa • Lateral Superior',
                    })
                  }
                  onSelectAd={handleOpenAd}
                />

                <AdSlotCard
                  ad={topSlot2Ad}
                  sizeConfig={
                    topSlot2Ad
                      ? sizeMap.get(topSlot2Ad.sizeId) || smallSize
                      : smallSize
                  }
                  onPublishHere={(sizeId) =>
                    openPublishModal(sizeId, {
                      slotId: 'capa-topo-2',
                      slotLabel: 'Capa • Lateral Inferior',
                    })
                  }
                  onSelectAd={handleOpenAd}
                />
              </div>
            </section>

            {/* DEMAIS MATÉRIAS EM COLUNAS DE JORNAL (máx. 6 recentes na capa) */}
            {coverSecondaryArticles.length > 0 && (
              <section className="border-b-2 border-[#0f2342] py-5 sm:py-8">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#0f2342]/25 pb-1 sm:mb-4">
                  <h3 className="font-newspaper-title text-lg font-bold uppercase tracking-wide text-[#0f2342] sm:text-xl">
                    Últimas Notícias
                  </h3>
                  <div className="flex flex-wrap items-center gap-3">
                    {secondaryArticles.length > coverNewsLimit && (
                      <button
                        type="button"
                        onClick={() => navigateSection('Notícias')}
                        className="text-xs font-bold uppercase tracking-wider text-[#0f2342] hover:underline"
                      >
                        Ver edições anteriores →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSubmitArticleOpen(true)}
                      className="text-xs font-bold uppercase tracking-wider text-amber-800 hover:underline"
                    >
                      + Enviar matéria / opinião
                    </button>
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-3 md:gap-6">
                  {coverSecondaryArticles.map((art) => (
                    <article
                      key={art.id}
                      onClick={() => handleOpenArticle(art)}
                      className="group flex cursor-pointer flex-col justify-between border-b border-[#0f2342]/20 pb-3 sm:pb-4 md:border-r md:border-b-0 md:pr-5 md:last:border-r-0"
                    >
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-widest text-amber-800">
                          {art.category}
                        </span>
                        <h4 className="font-newspaper-title mt-1 text-lg font-bold leading-snug text-[#0f2342] group-hover:underline sm:text-xl">
                          {art.title}
                        </h4>
                        {art.imageUrl && (
                          <div className="mt-2 overflow-hidden border border-[#0f2342]/20 sm:mt-3">
                            <img
                              src={art.imageUrl}
                              alt={`${art.title} — ${art.category} no Ipiranga`}
                              loading="lazy"
                              className="h-32 w-full object-cover sm:h-40"
                            />
                          </div>
                        )}
                        {cleanDisplaySubtitle(art.subtitle) && (
                          <p className="font-newspaper-body mt-2 line-clamp-3 text-sm text-[#1e3a5f]">
                            {cleanDisplaySubtitle(art.subtitle)}
                          </p>
                        )}
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2 text-xs font-semibold text-[#486581]">
                        {(() => {
                          const { authorLabel, sourceLabel } =
                            formatArticleAttribution(art);
                          return (
                            <span className="truncate">
                              Por {authorLabel}
                              {sourceLabel && (
                                <span className="ml-1 text-[10px] font-normal italic text-[#627d98]">
                                  • {sourceLabel}
                                </span>
                              )}
                            </span>
                          );
                        })()}
                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#627d98]">
                            <Eye className="h-3 w-3" />
                            {art.views ?? 0}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleQuickShareArticle(e, art)}
                            className="inline-flex items-center gap-1 rounded border border-[#0f2342]/20 bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0f2342] transition hover:border-[#0f2342] hover:bg-[#0f2342] hover:text-[#fdfbf3]"
                            title="Compartilhar matéria"
                            aria-label={`Compartilhar ${art.title}`}
                          >
                            <Share2 className="h-3 w-3" />
                            Compartilhar
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {/* BLOCOS COMERCIAIS DA CAPA */}
            {activeSection === 'Capa' && (
              <CoverCommercialBlocks
                ads={activeAds}
                sizeMap={sizeMap}
                smallSize={smallSize}
                mediumSize={mediumSize}
                coverLimits={settings.coverLimits}
                onPublishHere={openPublishModal}
                onSelectAd={handleOpenAd}
                onSelectSection={navigateSection}
              />
            )}
          </div>
        )}
      </main>

      <NewsletterBox />

      <footer className="border-t-2 border-[#0f2342] bg-[#0f2342] py-4 text-xs text-[#fdfbf3]/85">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4">
          <span>
            © {new Date().getFullYear()} {settings.title} — Todos os direitos
            reservados.
          </span>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href={X_PROFILE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-[#fdfbf3] hover:text-amber-300"
            >
              <span>𝕏</span>
              <span>Siga {X_PROFILE_HANDLE}</span>
            </a>
            <span className="font-mono text-[11px] text-[#fdfbf3]/60">
              Versão v{__APP_VERSION__}
            </span>
          </div>
        </div>
      </footer>

      <ArticleModal
        article={activeArticle}
        onClose={handleCloseArticle}
      />

      <AdDetailModal
        ad={activeAd}
        onClose={handleCloseAd}
        onMetricUpdated={handleMetricUpdated}
      />

      <AuthModal
        isOpen={authModalOpen}
        user={user}
        profile={userProfile}
        onClose={() => setAuthModalOpen(false)}
        onProfileSaved={(prof) => setUserProfile(prof)}
      />

      <SubmitArticleModal
        isOpen={submitArticleOpen}
        settings={settings}
        user={user}
        profile={userProfile}
        onRequireAuth={() => setAuthModalOpen(true)}
        onClose={() => setSubmitArticleOpen(false)}
        onSubmitted={() => {
          loadAll();
          setToastMessage(
            'Matéria enviada! Ela ficará em análise editorial no painel Admin.'
          );
          setTimeout(() => setToastMessage(''), 5000);
        }}
      />

      {publishModalOpen && (
        <PublishAdModal
          isOpen={publishModalOpen}
          initialSizeId={publishInitialSizeId}
          initialSlot={publishSlot}
          settings={settings}
          user={user}
          profile={userProfile}
          existingAds={ads}
          onRequireAuth={() => setAuthModalOpen(true)}
          onClose={() => setPublishModalOpen(false)}
          onPublished={handleAdPublished}
        />
      )}
    </div>
  );
}

export default App;
