import {
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Check,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  List,
  Loader2,
  LogOut,
  Mail,
  Megaphone,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Rss,
  Send,
  Settings,
  Share2,
  Sparkles,
  Tag,
  Trash2,
  Users,
  Wand2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  ArticleImageField,
  type PendingArticleImage,
} from './ArticleImageField';
import { RichArticleContent } from './RichArticleContent';
import { auth, isFirebaseConfigured } from '../lib/firebase';
import {
  fetchNewsletterSubscribers,
  sendDailyNewsletterDigest,
  sendNewsletterCampaign,
  type NewsletterCampaign,
  type NewsletterSubscriber,
} from '../services/newsletterService';
import {
  fetchSocialLogs,
  type SocialChannel,
  type SocialLogEntry,
} from '../services/socialLogService';
import {
  deleteUserProfile,
  getAllUsers,
  setUserBlocked,
  setUserFreeAdsLimit,
  signInWithGoogle,
} from '../services/authService';
import {
  fetchTrendingRegionalNews,
  rewriteNewsWithGemini,
  type TrendingNewsItem,
} from '../services/newsAutomationService';
import {
  deleteAd,
  deleteArticle,
  purgeExpiredAds,
  saveArticle,
  saveSettings,
  updateAdStatus,
  uploadArticleImage,
} from '../services/newspaperService';
import type {
  Ad,
  Article,
  NewspaperSettings,
  UserProfile,
} from '../types/newspaper';
import { formatCpf } from '../utils/cpfAndSlug';

interface AdminPanelProps {
  user: User | null;
  settings: NewspaperSettings;
  articles: Article[];
  ads: Ad[];
  onRefresh: () => Promise<void>;
}

type AdminTab = 'articles' | 'feed' | 'ads' | 'users' | 'newsletter' | 'social' | 'settings';

const LS_GEMINI_KEY = 'jornal_admin_gemini_key';
const ADMIN_EMAIL = 'gazetai.online@gmail.com';

export function AdminPanel({
  user,
  settings,
  articles,
  ads,
  onRefresh,
}: AdminPanelProps) {
  const [tab, setTab] = useState<AdminTab>('articles');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Form de nova matéria
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [artTitle, setArtTitle] = useState('');
  const [artSubtitle, setArtSubtitle] = useState('');
  const [artCategory, setArtCategory] = useState(
    settings.categories[0] || 'Cidade'
  );
  const [artAuthor, setArtAuthor] = useState('Redação');
  const [artImageUrl, setArtImageUrl] = useState('');
  const [pendingArticleImage, setPendingArticleImage] =
    useState<PendingArticleImage | null>(null);
  const [savingArticle, setSavingArticle] = useState(false);
  const [artContent, setArtContent] = useState('');
  const [artFeatured, setArtFeatured] = useState(false);
  const [previewArticle, setPreviewArticle] = useState(false);
  const [reformattingId, setReformattingId] = useState<string | null>(null);
  const contentTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const formatAdminDateTime = (iso?: string): string => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(d);
  };

  const handleAutoFormatContent = () => {
    const raw = artContent.trim();
    if (!raw) return;

    // Se já tem quebras duplas e marcações, apenas normaliza espaçamento
    const hasTags = /<(strong|em|h2|h3|blockquote|link)>/i.test(raw);
    const lines = raw
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const formattedBlocks: string[] = [];
    for (const line of lines) {
      if (
        /^<(h2|h3|blockquote)>|^#{2,3}\s+|^>\s+|^[-*•]\s+/i.test(line) ||
        hasTags
      ) {
        formattedBlocks.push(line);
        continue;
      }

      // Divide blocos longos sem formatação em parágrafos de até 2 frases
      const sentences = line
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);

      if (sentences.length <= 2) {
        formattedBlocks.push(line);
      } else {
        for (let i = 0; i < sentences.length; i += 2) {
          formattedBlocks.push(sentences.slice(i, i + 2).join(' '));
        }
      }
    }

    const result = formattedBlocks
      .map((block) =>
        /^Com informações de /i.test(block) && !/<em>/i.test(block)
          ? `<em>${block}</em>`
          : block
      )
      .join('\n\n');

    setArtContent(result);
    showMessage('Texto organizado em parágrafos para facilitar a leitura!');
  };

  const insertBulletListItem = () => {
    const el = contentTextareaRef.current;
    if (!el) {
      setArtContent((prev) => `${prev}${prev ? '\n' : ''}- Item da lista`);
      return;
    }
    const start = el.selectionStart ?? artContent.length;
    const end = el.selectionEnd ?? artContent.length;
    const selected = artContent.slice(start, end) || 'Item da lista';
    const prefix = start > 0 && artContent[start - 1] !== '\n' ? '\n' : '';
    const suffix = end < artContent.length && artContent[end] !== '\n' ? '\n' : '';
    const inserted = `${prefix}- ${selected}${suffix}`;
    setArtContent(artContent.slice(0, start) + inserted + artContent.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      const innerStart = start + prefix.length + 2;
      el.setSelectionRange(innerStart, innerStart + selected.length);
    });
  };

  const wrapContentWithTag = (
    tag: 'strong' | 'em' | 'h3' | 'blockquote' | 'link'
  ) => {
    const el = contentTextareaRef.current;
    const defaultPlaceholder =
      tag === 'link'
        ? 'https://...'
        : tag === 'h3'
        ? 'Subtítulo da seção'
        : tag === 'blockquote'
        ? 'Citação em destaque'
        : 'texto destacado';

    if (!el) {
      setArtContent((prev) =>
        `${prev}${prev ? '\n' : ''}<${tag}>${defaultPlaceholder}</${tag}>`
      );
      return;
    }

    const start = el.selectionStart ?? artContent.length;
    const end = el.selectionEnd ?? artContent.length;
    const selected = artContent.slice(start, end) || defaultPlaceholder;
    const isBlock = tag === 'h3' || tag === 'blockquote';
    const prefix =
      isBlock && start > 0 && artContent[start - 1] !== '\n' ? '\n' : '';
    const suffix =
      isBlock && end < artContent.length && artContent[end] !== '\n' ? '\n' : '';

    const wrapped = `${prefix}<${tag}>${selected}</${tag}>${suffix}`;
    const next =
      artContent.slice(0, start) + wrapped + artContent.slice(end);
    setArtContent(next);

    requestAnimationFrame(() => {
      el.focus();
      const innerStart = start + prefix.length + tag.length + 2;
      el.setSelectionRange(innerStart, innerStart + selected.length);
    });
  };

  // Form de configurações dinâmicas
  const [draftSettings, setDraftSettings] =
    useState<NewspaperSettings>(settings);
  const [categoriesText, setCategoriesText] = useState(
    settings.categories.join(', ')
  );
  const [forbiddenText, setForbiddenText] = useState(
    settings.forbiddenWords.join(', ')
  );

  // Feed automático regional
  const [feedTopics, setFeedTopics] = useState(
    'Ipiranga São Paulo, Zona Sul São Paulo, São Paulo cidade'
  );
  const [geminiKey, setGeminiKey] = useState(
    () => localStorage.getItem(LS_GEMINI_KEY) || ''
  );
  const [trendingItems, setTrendingItems] = useState<TrendingNewsItem[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [importingLink, setImportingLink] = useState<string | null>(null);
  const [improvingArticle, setImprovingArticle] = useState(false);

  const handleGeminiKeyChange = (val: string) => {
    setGeminiKey(val);
    if (val.trim()) {
      localStorage.setItem(LS_GEMINI_KEY, val.trim());
    } else {
      localStorage.removeItem(LS_GEMINI_KEY);
    }
  };

  // Usuários & Cupons
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponDiscount, setNewCouponDiscount] = useState('50');

  // Newsletter
  const [nlSubscribers, setNlSubscribers] = useState<NewsletterSubscriber[]>([]);
  const [nlCampaigns, setNlCampaigns] = useState<NewsletterCampaign[]>([]);
  const [nlActiveCount, setNlActiveCount] = useState(0);
  const [nlPendingCount, setNlPendingCount] = useState(0);
  const [nlUnsubCount, setNlUnsubCount] = useState(0);
  const [loadingNewsletter, setLoadingNewsletter] = useState(false);
  const [nlSubject, setNlSubject] = useState('');
  const [nlTitle, setNlTitle] = useState('');
  const [nlContent, setNlContent] = useState('');
  const [nlTestEmail, setNlTestEmail] = useState(ADMIN_EMAIL);
  const [sendingNewsletter, setSendingNewsletter] = useState(false);
  const [savingScheduleHours, setSavingScheduleHours] = useState(false);
  const [savingSocialScheduleHours, setSavingSocialScheduleHours] = useState(false);
  const [socialLogs, setSocialLogs] = useState<SocialLogEntry[]>([]);
  const [loadingSocialLogs, setLoadingSocialLogs] = useState(false);
  const [socialFilter, setSocialFilter] = useState<'all' | SocialChannel>('all');

  const toScheduleSlots = (
    hours: number[] | undefined,
    fallback: number[]
  ): [string, string, string] => {
    const list = Array.isArray(hours) ? hours : fallback;
    return [
      list[0] !== undefined ? String(list[0]) : '',
      list[1] !== undefined ? String(list[1]) : '',
      list[2] !== undefined ? String(list[2]) : '',
    ];
  };

  const [nlHourSlots, setNlHourSlots] = useState<[string, string, string]>(() =>
    toScheduleSlots(settings.newsletterScheduleHours, [8])
  );
  const [socialHourSlots, setSocialHourSlots] = useState<[string, string, string]>(
    () => toScheduleSlots(settings.socialScheduleHours, [8, 14, 18])
  );

  useEffect(() => {
    setNlHourSlots(toScheduleSlots(settings.newsletterScheduleHours, [8]));
  }, [settings.newsletterScheduleHours]);

  useEffect(() => {
    setSocialHourSlots(toScheduleSlots(settings.socialScheduleHours, [8, 14, 18]));
  }, [settings.socialScheduleHours]);

  const loadSocialLogsData = async () => {
    setLoadingSocialLogs(true);
    try {
      const [logs, nlData] = await Promise.all([
        fetchSocialLogs(120).catch(() => []),
        fetchNewsletterSubscribers().catch(() => null),
      ]);
      const newsletterEntries: SocialLogEntry[] = (nlData?.campaigns || []).map(
        (camp) => ({
          id: `nl-${camp.id}`,
          channel: 'newsletter',
          title: camp.subject || camp.title,
          slotLabel:
            camp.mode === 'scheduled_daily'
              ? 'Automático'
              : camp.mode === 'test'
                ? 'Teste'
                : 'Manual',
          status: 'sent',
          sentAt: camp.sentAt,
          extraInfo: `${camp.sentCount} envio(s)`,
        })
      );
      const merged = [...logs, ...newsletterEntries].sort((a, b) =>
        String(b.sentAt || '').localeCompare(String(a.sentAt || ''))
      );
      setSocialLogs(merged);
    } catch (err) {
      showMessage(
        err instanceof Error ? err.message : 'Erro ao carregar logs sociais.'
      );
    } finally {
      setLoadingSocialLogs(false);
    }
  };

  const activeNewsletterHours = Array.isArray(settings.newsletterScheduleHours)
    ? settings.newsletterScheduleHours
    : [8];

  const activeSocialHours = Array.isArray(settings.socialScheduleHours)
    ? settings.socialScheduleHours
    : [8, 14, 18];

  const parseScheduleHourSlots = (
    slots: [string, string, string]
  ): number[] | null => {
    const parsed: number[] = [];
    for (const raw of slots) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const num = Number(trimmed);
      if (!Number.isInteger(num) || num < 0 || num > 23) {
        return null;
      }
      if (!parsed.includes(num)) {
        parsed.push(num);
      }
    }
    return parsed.sort((a, b) => a - b);
  };

  const handleSaveScheduleHours = async (
    target: 'newsletter' | 'social'
  ) => {
    const isNewsletter = target === 'newsletter';
    const slots = isNewsletter ? nlHourSlots : socialHourSlots;
    const parsed = parseScheduleHourSlots(slots);
    if (parsed === null) {
      showMessage('Informe apenas horas inteiras entre 0 e 23 (ou deixe em branco para desativar).');
      return;
    }

    const setSaving = isNewsletter
      ? setSavingScheduleHours
      : setSavingSocialScheduleHours;
    setSaving(true);
    try {
      const updated: NewspaperSettings = isNewsletter
        ? { ...settings, newsletterScheduleHours: parsed }
        : { ...settings, socialScheduleHours: parsed };
      await saveSettings(updated);
      setDraftSettings((prev) =>
        isNewsletter
          ? { ...prev, newsletterScheduleHours: parsed }
          : { ...prev, socialScheduleHours: parsed }
      );
      await onRefresh();
      const label = isNewsletter ? 'da newsletter' : 'das redes sociais';
      showMessage(
        parsed.length > 0
          ? `Horários automáticos ${label} atualizados: ${parsed
              .map((h) => `${String(h).padStart(2, '0')}:00`)
              .join(', ')}.`
          : `Envio automático ${label} pausado.`
      );
    } catch (err) {
      showMessage(
        err instanceof Error
          ? err.message
          : 'Erro ao salvar horários de envio.'
      );
    } finally {
      setSaving(false);
    }
  };

  const loadNewsletterData = async () => {
    setLoadingNewsletter(true);
    try {
      const data = await fetchNewsletterSubscribers();
      setNlSubscribers(data.subscribers);
      setNlCampaigns(data.campaigns);
      setNlActiveCount(data.activeCount);
      setNlPendingCount(data.pendingCount || 0);
      setNlUnsubCount(data.unsubscribedCount);
    } catch (err) {
      showMessage(
        err instanceof Error ? err.message : 'Erro ao carregar newsletter.'
      );
    } finally {
      setLoadingNewsletter(false);
    }
  };

  useEffect(() => {
    if (tab !== 'users') return;
    setLoadingUsers(true);
    Promise.all([
      getAllUsers(),
      fetchNewsletterSubscribers().catch(() => null),
    ])
      .then(([users, nlData]) => {
        setUsersList(users);
        if (nlData) {
          setNlSubscribers(nlData.subscribers);
          setNlCampaigns(nlData.campaigns);
          setNlActiveCount(nlData.activeCount);
          setNlUnsubCount(nlData.unsubscribedCount);
        }
      })
      .finally(() => setLoadingUsers(false));
  }, [tab]);

  useEffect(() => {
    if (tab !== 'newsletter') return;
    void loadNewsletterData();
  }, [tab]);

  useEffect(() => {
    if (tab !== 'social') return;
    void loadSocialLogsData();
  }, [tab]);

  const showMessage = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  if (isFirebaseConfigured && auth && user && user.email?.toLowerCase() !== ADMIN_EMAIL) {
    return (
      <div className="mx-auto my-10 max-w-md border-2 border-[#0f2342] bg-[#fdfbf3] p-6 shadow-md">
        <h2 className="font-newspaper-title text-2xl font-bold text-[#0f2342]">
          Acesso Restrito
        </h2>
        <p className="mt-2 text-sm text-[#1e3a5f]">
          Você está conectado como <strong>{user.email}</strong>. O painel
          administrativo é exclusivo para <strong>{ADMIN_EMAIL}</strong>.
        </p>
        <button
          type="button"
          onClick={() => signOut(auth!)}
          className="mt-4 w-full bg-[#0f2342] py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-amber-700"
        >
          Sair e entrar com outra conta
        </button>
      </div>
    );
  }

  if (isFirebaseConfigured && !user && auth) {
    const handleLogin = async (e: React.FormEvent) => {
      e.preventDefault();
      setAuthError('');
      try {
        await signInWithEmailAndPassword(auth!, email, password);
      } catch {
        setAuthError('E-mail ou senha inválidos no Firebase Auth.');
      }
    };

    const handleGoogleAdminLogin = async () => {
      setAuthError('');
      try {
        await signInWithGoogle();
      } catch {
        setAuthError('Não foi possível entrar com a conta Google.');
      }
    };

    return (
      <div className="mx-auto my-10 max-w-md border-2 border-[#0f2342] bg-[#fdfbf3] p-6 shadow-md">
        <h2 className="font-newspaper-title text-2xl font-bold text-[#0f2342]">
          Acesso Administrativo
        </h2>
        <p className="mt-1 text-xs text-[#486581]">
          Exclusivo para <strong>{ADMIN_EMAIL}</strong>.
        </p>
        {authError && (
          <div className="mt-3 border border-red-300 bg-red-50 p-2 text-xs text-red-800">
            {authError}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleAdminLogin}
          className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 border border-[#0f2342] bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0f2342] transition hover:bg-[#0f2342] hover:text-white"
        >
          Entrar com Google ({ADMIN_EMAIL})
        </button>

        <div className="my-4 flex items-center gap-2 text-[11px] uppercase text-[#486581]">
          <div className="h-px flex-1 bg-[#0f2342]/20" />
          <span>ou com e-mail e senha</span>
          <div className="h-px flex-1 bg-[#0f2342]/20" />
        </div>

        <form onSubmit={handleLogin} className="space-y-3">
          <div>
            <label className="block text-xs font-bold uppercase text-stone-700">
              E-mail
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={ADMIN_EMAIL}
              className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-stone-700">
              Senha
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full bg-[#0f2342] py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-amber-700"
          >
            Entrar no Painel
          </button>
        </form>
      </div>
    );
  }

  const resetArticleForm = () => {
    setEditingId(undefined);
    setArtTitle('');
    setArtSubtitle('');
    setArtCategory(settings.categories[0] || 'Cidade');
    setArtAuthor('Redação');
    setArtImageUrl('');
    if (pendingArticleImage?.previewUrl) {
      URL.revokeObjectURL(pendingArticleImage.previewUrl);
    }
    setPendingArticleImage(null);
    setArtContent('');
    setArtFeatured(false);
    setPreviewArticle(false);
  };

  const handleSaveArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    const existing = editingId
      ? articles.find((a) => a.id === editingId)
      : undefined;

    setSavingArticle(true);
    try {
      let finalImageUrl = artImageUrl.trim();
      if (pendingArticleImage) {
        finalImageUrl = await uploadArticleImage(
          pendingArticleImage.blob,
          pendingArticleImage.name
        );
      }

      await saveArticle({
        ...(existing || {}),
        id: editingId,
        title: artTitle.trim(),
        subtitle: artSubtitle.trim(),
        category: artCategory,
        author: artAuthor.trim() || 'Redação',
        imageUrl: finalImageUrl,
        content: artContent.trim(),
        featured: artFeatured,
        publishedAt: existing?.publishedAt || new Date().toISOString(),
        status: existing?.status || 'published',
      });
      resetArticleForm();
      await onRefresh();
      showMessage('Matéria salva e publicada no jornal!');
    } catch (err) {
      showMessage(
        err instanceof Error
          ? err.message
          : 'Erro ao salvar a matéria ou enviar a imagem.'
      );
    } finally {
      setSavingArticle(false);
    }
  };

  const handleImproveArticleWithAI = async () => {
    if (!geminiKey.trim()) {
      showMessage('Informe a chave Gemini API abaixo (ou na aba Feed Automático).');
      return;
    }
    if (!artTitle.trim() && !artContent.trim()) {
      showMessage('Digite pelo menos um título ou rascunho de texto para a IA melhorar.');
      return;
    }
    setImprovingArticle(true);
    try {
      const result = await rewriteNewsWithGemini(
        {
          title: artTitle.trim() || 'Notícia local',
          description: artContent.trim() || artSubtitle.trim() || artTitle.trim(),
          link: '',
          pubDate: new Date().toISOString(),
          sourceName: artAuthor.trim() || 'Redação',
          topic: artCategory,
        },
        settings.categories,
        geminiKey
      );
      setArtTitle(result.title);
      setArtSubtitle(result.subtitle);
      setArtCategory(result.category);
      setArtContent(result.content);
      if (!artImageUrl.trim() && result.imageUrl) {
        setArtImageUrl(result.imageUrl);
      }
      showMessage('Matéria reescrita e aprimorada pela IA! Revise e clique em Publicar/Atualizar.');
    } finally {
      setImprovingArticle(false);
    }
  };

  const handleEditArticle = (art: Article) => {
    setEditingId(art.id);
    setArtTitle(art.title);
    setArtSubtitle(art.subtitle);
    setArtCategory(art.category);
    setArtAuthor(art.author);
    setArtImageUrl(art.imageUrl);
    if (pendingArticleImage?.previewUrl) {
      URL.revokeObjectURL(pendingArticleImage.previewUrl);
    }
    setPendingArticleImage(null);
    setArtContent(art.content);
    setArtFeatured(art.featured);
  };

  const handleDeleteArticle = async (id: string) => {
    await deleteArticle(id);
    await onRefresh();
    showMessage('Matéria removida.');
  };

  const handleToggleArticleStatus = async (art: Article) => {
    const nextStatus = art.status === 'published' ? 'draft' : 'published';
    await saveArticle({ ...art, status: nextStatus });
    await onRefresh();
    showMessage(
      nextStatus === 'published'
        ? 'Matéria publicada na capa!'
        : 'Matéria movida para rascunho (oculta).'
    );
  };

  const handleReformatExistingArticle = async (art: Article) => {
    if (!geminiKey.trim()) {
      showMessage(
        'Cole sua chave Gemini API no formulário ao lado para reformatar matérias com IA.'
      );
      return;
    }
    setReformattingId(art.id);
    try {
      const result = await rewriteNewsWithGemini(
        {
          title: art.title,
          description: art.content || art.subtitle || art.title,
          link: art.sourceUrl || '',
          pubDate: art.publishedAt,
          sourceName: art.sourceName || art.author || 'Redação',
          topic: art.category,
          imageUrl: art.imageUrl,
        },
        settings.categories,
        geminiKey
      );
      await saveArticle({
        ...art,
        title: result.title || art.title,
        subtitle: result.subtitle || art.subtitle,
        content: result.content || art.content,
      });
      await onRefresh();
      showMessage('Matéria reformatada com IA e atualizada no jornal!');
    } finally {
      setReformattingId(null);
    }
  };

  const handleFetchTrending = async () => {
    setLoadingFeed(true);
    try {
      const queries = feedTopics
        .split(',')
        .map((q) => q.trim())
        .filter(Boolean);
      const items = await fetchTrendingRegionalNews(queries);
      setTrendingItems(items);
      showMessage(`${items.length} notícias regionais em alta encontradas.`);
    } finally {
      setLoadingFeed(false);
    }
  };

  const handleImportTrending = async (
    item: TrendingNewsItem,
    publishNow: boolean
  ) => {
    setImportingLink(item.link);
    try {
      if (geminiKey.trim()) {
        localStorage.setItem(LS_GEMINI_KEY, geminiKey.trim());
      }
      const rewritten = await rewriteNewsWithGemini(
        item,
        settings.categories,
        geminiKey
      );
      await saveArticle({
        ...rewritten,
        status: publishNow ? 'published' : 'draft',
      });
      await onRefresh();
      showMessage(
        publishNow
          ? 'Notícia reescrita e publicada no jornal!'
          : 'Notícia importada como rascunho para edição.'
      );
    } finally {
      setImportingLink(null);
    }
  };

  const handleToggleAd = async (ad: Ad) => {
    const nextStatus = ad.status === 'active' ? 'paused' : 'active';
    await updateAdStatus(ad.id, nextStatus);
    await onRefresh();
    showMessage(
      nextStatus === 'active' ? 'Anúncio reativado.' : 'Anúncio pausado.'
    );
  };

  const handleDeleteAd = async (id: string) => {
    await deleteAd(id);
    await onRefresh();
    showMessage('Anúncio excluído.');
  };

  const handlePurgeExpiredAds = async () => {
    const removed = await purgeExpiredAds(ads, 15);
    await onRefresh();
    showMessage(
      removed > 0
        ? `${removed} anúncio(s) expirado(s) removido(s) com suas imagens.`
        : 'Nenhum anúncio expirado há mais de 15 dias para limpar.'
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated: NewspaperSettings = {
      ...draftSettings,
      categories: categoriesText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      forbiddenWords: forbiddenText
        .split(',')
        .map((w) => w.trim())
        .filter(Boolean),
    };
    await saveSettings(updated);
    await onRefresh();
    showMessage('Configurações dinâmicas atualizadas!');
  };

  const handleToggleUserBlocked = async (u: UserProfile) => {
    const nextBlocked = !u.blocked;
    await setUserBlocked(u.uid, nextBlocked);
    setUsersList((prev) =>
      prev.map((item) =>
        item.uid === u.uid ? { ...item, blocked: nextBlocked } : item
      )
    );
    showMessage(
      nextBlocked ? `Usuário ${u.displayName} bloqueado.` : `Usuário ${u.displayName} desbloqueado.`
    );
  };

  const handleChangeUserFreeLimit = async (u: UserProfile, delta: number) => {
    const current = u.customFreeAdsLimit ?? (draftSettings.freeAdsLimitPerCpf ?? 0);
    const nextLimit = Math.max(0, current + delta);
    await setUserFreeAdsLimit(u.uid, nextLimit);
    setUsersList((prev) =>
      prev.map((item) =>
        item.uid === u.uid ? { ...item, customFreeAdsLimit: nextLimit } : item
      )
    );
    showMessage(
      `Limite gratuito de ${u.displayName} ajustado para ${nextLimit} anúncio(s) por CPF.`
    );
  };

  const handleRemoveUser = async (u: UserProfile) => {
    if (
      !window.confirm(
        `Remover o usuário "${u.displayName}" (${u.email})? O cadastro e o vínculo de CPF serão removidos, mas os anúncios existentes permanecerão intactos.`
      )
    ) {
      return;
    }
    try {
      await deleteUserProfile(u.uid, u.cpf);
      setUsersList((prev) => prev.filter((item) => item.uid !== u.uid));
      showMessage(`Usuário ${u.displayName} removido.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido';
      showMessage(`Erro ao remover usuário: ${msg}`);
    }
  };

  const handleAddCoupon = () => {
    const code = newCouponCode.trim().toUpperCase();
    const discount = Math.min(100, Math.max(1, Number(newCouponDiscount) || 0));
    if (!code) return;
    const current = draftSettings.coupons || [];
    if (current.some((c) => c.code.toUpperCase() === code)) {
      showMessage(`Cupom ${code} já existe.`);
      return;
    }
    setDraftSettings({
      ...draftSettings,
      coupons: [...current, { code, discountPercent: discount, active: true }],
    });
    setNewCouponCode('');
  };

  return (
    <section className="mx-auto max-w-6xl px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-stone-900 pb-4">
        <div>
          <h2 className="font-newspaper-title text-2xl font-extrabold text-stone-900">
            Painel Editorial & Configurações
          </h2>
          <p className="text-xs text-stone-600">
            Gerencie matérias, modere anúncios e ajuste valores/formatos dinamicamente.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isFirebaseConfigured && user && auth && (
            <button
              type="button"
              onClick={() => signOut(auth!)}
              className="inline-flex items-center gap-1 border border-stone-400 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:border-stone-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="mt-4 flex items-center gap-2 border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-emerald-800">
          <Check className="h-4 w-4" />
          {feedback}
        </div>
      )}

      {/* Abas */}
      <div className="mt-4 flex flex-wrap gap-2 border-b border-stone-300 pb-3">
        <button
          type="button"
          onClick={() => setTab('articles')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold uppercase tracking-wider ${
            tab === 'articles'
              ? 'bg-stone-900 text-white'
              : 'border border-stone-300 bg-white text-stone-700'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          Matérias ({articles.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('feed')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold uppercase tracking-wider ${
            tab === 'feed'
              ? 'bg-stone-900 text-white'
              : 'border border-stone-300 bg-white text-stone-700'
          }`}
        >
          <Rss className="h-3.5 w-3.5" />
          Feed Automático
        </button>
        <button
          type="button"
          onClick={() => setTab('ads')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold uppercase tracking-wider ${
            tab === 'ads'
              ? 'bg-stone-900 text-white'
              : 'border border-stone-300 bg-white text-stone-700'
          }`}
        >
          <Megaphone className="h-3.5 w-3.5" />
          Anúncios ({ads.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold uppercase tracking-wider ${
            tab === 'users'
              ? 'bg-stone-900 text-white'
              : 'border border-stone-300 bg-white text-stone-700'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          Usuários
        </button>
        <button
          type="button"
          onClick={() => setTab('newsletter')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold uppercase tracking-wider ${
            tab === 'newsletter'
              ? 'bg-stone-900 text-white'
              : 'border border-stone-300 bg-white text-stone-700'
          }`}
        >
          <Mail className="h-3.5 w-3.5" />
          Newsletter
        </button>
        <button
          type="button"
          onClick={() => setTab('social')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold uppercase tracking-wider ${
            tab === 'social'
              ? 'bg-stone-900 text-white'
              : 'border border-stone-300 bg-white text-stone-700'
          }`}
        >
          <Share2 className="h-3.5 w-3.5" />
          Redes Sociais
        </button>
        <button
          type="button"
          onClick={() => setTab('settings')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold uppercase tracking-wider ${
            tab === 'settings'
              ? 'bg-stone-900 text-white'
              : 'border border-stone-300 bg-white text-stone-700'
          }`}
        >
          <Settings className="h-3.5 w-3.5" />
          Valores, Cupons & Config
        </button>
      </div>

      {/* ABA MATÉRIAS */}
      {tab === 'articles' && (
        <div className="mt-6 grid gap-6 lg:grid-cols-5">
          <form
            onSubmit={handleSaveArticle}
            className="space-y-3 border border-stone-300 bg-[#fbf8f1] p-4 lg:col-span-2"
          >
            <h3 className="font-newspaper-title text-lg font-bold text-stone-900">
              {editingId ? 'Editar Matéria' : 'Nova Matéria'}
            </h3>
            <input
              type="text"
              required
              value={artTitle}
              onChange={(e) => setArtTitle(e.target.value)}
              placeholder="Manchete / Título"
              className="w-full border border-stone-400 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={artSubtitle}
              onChange={(e) => setArtSubtitle(e.target.value)}
              placeholder="Linha fina / Subtítulo"
              className="w-full border border-stone-400 bg-white px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={artCategory}
                onChange={(e) => setArtCategory(e.target.value)}
                className="border border-stone-400 bg-white px-3 py-2 text-sm"
              >
                {settings.categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={artAuthor}
                onChange={(e) => setArtAuthor(e.target.value)}
                placeholder="Autor"
                className="border border-stone-400 bg-white px-3 py-2 text-sm"
              />
            </div>
            <ArticleImageField
              imageUrl={artImageUrl}
              onImageUrlChange={setArtImageUrl}
              pendingImage={pendingArticleImage}
              onPendingImageChange={setPendingArticleImage}
              variant="admin"
            />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5 border border-stone-300 bg-stone-100 px-2 py-1.5">
                <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Formatar:
                </span>
                <button
                  type="button"
                  onClick={() => wrapContentWithTag('strong')}
                  className="border border-stone-300 bg-white px-2 py-0.5 text-xs font-bold text-stone-800 hover:border-stone-900"
                  title="Negrito (<strong>)"
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() => wrapContentWithTag('em')}
                  className="border border-stone-300 bg-white px-2 py-0.5 text-xs italic text-stone-800 hover:border-stone-900"
                  title="Itálico (<em>)"
                >
                  I
                </button>
                <button
                  type="button"
                  onClick={() => wrapContentWithTag('h3')}
                  className="border border-stone-300 bg-white px-2 py-0.5 text-[11px] font-bold text-stone-800 hover:border-stone-900"
                  title="Subtítulo (<h3>)"
                >
                  H3
                </button>
                <button
                  type="button"
                  onClick={() => wrapContentWithTag('blockquote')}
                  className="border border-stone-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-800 hover:border-stone-900"
                  title="Citação (<blockquote>)"
                >
                  Citação
                </button>
                <button
                  type="button"
                  onClick={() => wrapContentWithTag('link')}
                  className="border border-stone-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:border-amber-800"
                  title="Link ou vídeo do YouTube (<link>)"
                >
                  Link
                </button>
                <button
                  type="button"
                  onClick={insertBulletListItem}
                  className="inline-flex items-center gap-1 border border-stone-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-800 hover:border-stone-900"
                  title="Adicionar item de lista (- item)"
                >
                  <List className="h-3 w-3" />
                  Lista
                </button>
                <button
                  type="button"
                  onClick={handleAutoFormatContent}
                  className="inline-flex items-center gap-1 border border-stone-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-800 hover:border-stone-900"
                  title="Dividir texto corrido em parágrafos legíveis"
                >
                  <Wand2 className="h-3 w-3" />
                  Organizar
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewArticle((prev) => !prev)}
                  className={`ml-auto inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-bold ${
                    previewArticle
                      ? 'border-amber-800 bg-amber-700 text-white'
                      : 'border-stone-300 bg-white text-stone-800 hover:border-stone-900'
                  }`}
                  title="Visualizar como a matéria ficará formatada no jornal"
                >
                  <Eye className="h-3 w-3" />
                  {previewArticle ? 'Editar' : 'Prévia'}
                </button>
              </div>
              {previewArticle ? (
                <div className="max-h-72 overflow-y-auto border border-stone-300 bg-[#fdfbf3] px-4 py-3">
                  {artContent.trim() ? (
                    <RichArticleContent
                      content={artContent}
                      articleTitle={artTitle || 'Prévia da matéria'}
                    />
                  ) : (
                    <p className="text-xs italic text-stone-500">
                      Digite o conteúdo para visualizar a formatação.
                    </p>
                  )}
                </div>
              ) : (
                <textarea
                  ref={contentTextareaRef}
                  rows={6}
                  required
                  value={artContent}
                  onChange={(e) => setArtContent(e.target.value)}
                  placeholder="Corpo da matéria... (use a barra acima, tags <strong>, <em>, <h3>, <blockquote>, <link>, listas com '- ' ou clique em Melhorar com IA)"
                  className="w-full border border-stone-400 bg-white px-3 py-2 text-sm"
                />
              )}
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-stone-700">
              <input
                type="checkbox"
                checked={artFeatured}
                onChange={(e) => setArtFeatured(e.target.checked)}
              />
              Definir como Manchete Principal de Capa
            </label>
            <div className="border border-amber-200 bg-amber-50/70 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase text-amber-900">
                  Edição assistida por IA (Gemini)
                </span>
                <button
                  type="button"
                  disabled={improvingArticle}
                  onClick={handleImproveArticleWithAI}
                  className="inline-flex items-center gap-1 bg-amber-700 px-3 py-1.5 text-[11px] font-bold uppercase text-white hover:bg-amber-800 disabled:opacity-60"
                >
                  {improvingArticle ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Melhorar com IA
                </button>
              </div>
              {!geminiKey.trim() && (
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => handleGeminiKeyChange(e.target.value)}
                  placeholder="Cole sua chave Gemini API (salva no navegador)"
                  className="w-full border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                />
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={savingArticle}
                className="inline-flex flex-1 items-center justify-center gap-1 bg-stone-900 py-2 text-xs font-bold uppercase text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {savingArticle ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {savingArticle
                  ? 'Salvando...'
                  : editingId
                    ? 'Atualizar'
                    : 'Publicar Matéria'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetArticleForm}
                  className="border border-stone-400 px-3 py-2 text-xs font-bold uppercase text-stone-700"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>

          <div className="space-y-3 lg:col-span-3">
            {articles.map((art) => (
              <div
                key={art.id}
                className="flex items-start justify-between gap-3 border border-stone-300 bg-white p-3.5"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase text-amber-800">
                    <span>{art.category}</span>
                    {art.featured && (
                      <span className="bg-amber-100 px-1.5 py-0.5 text-[10px]">
                        Capa
                      </span>
                    )}
                    {art.isAutoGenerated && (
                      <span className="bg-blue-100 px-1.5 py-0.5 text-[10px] text-blue-900">
                        Automática{art.sourceName ? ` • ${art.sourceName}` : ''}
                      </span>
                    )}
                    {art.isReaderSubmission && (
                      <span className="bg-purple-100 px-1.5 py-0.5 text-[10px] text-purple-900">
                        Enviada por leitor
                      </span>
                    )}
                    {art.status === 'draft' && (
                      <span className="bg-stone-200 px-1.5 py-0.5 text-[10px] text-stone-700">
                        Rascunho (Oculta)
                      </span>
                    )}
                  </div>
                  <h4 className="font-newspaper-title mt-0.5 text-base font-bold text-stone-900">
                    {art.title}
                  </h4>
                  <p className="text-xs text-stone-500">Por {art.author}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-600">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Clock className="h-3 w-3 text-amber-800" />
                      {art.fetchedAt || art.isAutoGenerated
                        ? `Buscada no site em: ${formatAdminDateTime(
                            art.fetchedAt || art.publishedAt
                          )}`
                        : `Publicada em: ${formatAdminDateTime(art.publishedAt)}`}
                    </span>
                    {art.sourceUrl && (
                      <a
                        href={art.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Ver fonte
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={reformattingId === art.id}
                    onClick={() => handleReformatExistingArticle(art)}
                    className="inline-flex items-center gap-1 border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900 hover:border-amber-700 disabled:opacity-60"
                    title="Reescrever e diagramar esta matéria com IA (negritos, subtítulos e parágrafos)"
                  >
                    {reformattingId === art.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-amber-700" />
                    )}
                    Formatar IA
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleArticleStatus(art)}
                    className="inline-flex items-center gap-1 border border-stone-300 px-2 py-1 text-xs font-semibold hover:border-stone-900"
                    title={
                      art.status === 'published'
                        ? 'Ocultar / mover para rascunho'
                        : 'Publicar matéria'
                    }
                  >
                    {art.status === 'published' ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" /> Ocultar
                      </>
                    ) : (
                      <>
                        <PlayCircle className="h-3.5 w-3.5 text-emerald-700" /> Publicar
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEditArticle(art)}
                    className="border border-stone-300 px-2.5 py-1 text-xs font-semibold hover:border-stone-900"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteArticle(art.id)}
                    className="border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                    title="Excluir matéria"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ABA FEED AUTOMÁTICO */}
      {tab === 'feed' && (
        <div className="mt-6 space-y-5">
          <div className="border border-stone-300 bg-[#fbf8f1] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-newspaper-title text-lg font-bold text-stone-900">
                  Feed Regional em Alta + Reescrita com IA
                </h3>
                <p className="text-xs text-stone-600">
                  Busque o que está em alta no Google News (Ipiranga / SP) para
                  publicar na hora, ou ative o robô automático no GitHub Actions.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingFeed}
                onClick={handleFetchTrending}
                className="inline-flex min-h-[40px] items-center gap-1.5 bg-stone-900 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {loadingFeed ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                Buscar em alta agora
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-bold uppercase text-stone-700">
                  Tópicos de busca (separados por vírgula)
                </label>
                <input
                  type="text"
                  value={feedTopics}
                  onChange={(e) => setFeedTopics(e.target.value)}
                  className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-stone-700">
                  Chave Gemini API (opcional para reescrita IA)
                </label>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => handleGeminiKeyChange(e.target.value)}
                  placeholder="AIza... ou AQ... (salva no navegador)"
                  className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          {trendingItems.length === 0 ? (
            <div className="border border-dashed border-stone-400 bg-white/70 p-6 text-center text-sm text-stone-600">
              Clique em <strong>Buscar em alta agora</strong> para listar as notícias regionais do momento.
            </div>
          ) : (
            <div className="space-y-3">
              {trendingItems.map((item) => {
                const alreadyImported = articles.some(
                  (a) => a.sourceUrl === item.link || a.title === item.title
                );
                const busy = importingLink === item.link;

                return (
                  <div
                    key={item.link}
                    className="flex flex-col justify-between gap-3 border border-stone-300 bg-white p-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-amber-800">
                        <span>{item.topic}</span>
                        <span>•</span>
                        <span>{item.sourceName}</span>
                        {item.pubDate && (
                          <>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1 text-stone-600">
                              <Clock className="h-3 w-3" />
                              {formatAdminDateTime(item.pubDate)}
                            </span>
                          </>
                        )}
                        {alreadyImported && (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">
                            Já importada
                          </span>
                        )}
                      </div>
                      <h4 className="font-newspaper-title mt-1 text-base font-bold text-stone-900">
                        {item.title}
                      </h4>
                      {item.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-stone-600">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleImportTrending(item, true)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 bg-amber-700 px-3 py-1.5 text-xs font-bold uppercase text-white hover:bg-amber-800 disabled:opacity-60"
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        {geminiKey.trim() ? 'Reescrever & Publicar' : 'Publicar'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleImportTrending(item, false)}
                        className="inline-flex min-h-[38px] items-center gap-1 border border-stone-400 px-3 py-1.5 text-xs font-semibold text-stone-800 hover:border-stone-900 disabled:opacity-60"
                      >
                        Rascunho
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA ANÚNCIOS */}
      {tab === 'ads' && (
        <div className="mt-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
            <span className="text-xs text-stone-600">
              Modere anúncios sinalizados pela IA, pause, ative ou limpe expirados.
            </span>
            <button
              type="button"
              onClick={handlePurgeExpiredAds}
              className="inline-flex items-center gap-1 border border-stone-400 bg-white px-3 py-1.5 text-xs font-bold uppercase text-stone-800 hover:border-stone-900"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpar expirados (+15d)
            </button>
          </div>
          {ads.length === 0 ? (
            <p className="text-sm text-stone-600">Nenhum anúncio cadastrado ainda.</p>
          ) : (
            ads.map((ad) => (
              <div
                key={ad.id}
                className="flex flex-wrap items-center justify-between gap-4 border border-stone-300 bg-white p-4"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={ad.imageUrl}
                    alt={ad.title}
                    className="h-16 w-24 border border-stone-300 object-cover"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                          ad.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : ad.status === 'pending_review'
                              ? 'bg-purple-100 text-purple-900'
                              : ad.status === 'pending_payment'
                                ? 'bg-sky-100 text-sky-900'
                                : ad.status === 'paused'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-stone-200 text-stone-700'
                        }`}
                      >
                        {ad.status === 'active'
                          ? 'Ativo'
                          : ad.status === 'pending_review'
                            ? 'Aguardando Aprovação'
                            : ad.status === 'pending_payment'
                              ? 'Aguardando Pix'
                              : ad.status === 'paused'
                                ? 'Pausado'
                                : 'Expirado'}
                      </span>
                      <span className="text-xs font-semibold text-stone-500">
                        {ad.advertiserName} •{' '}
                        {settings.adSizes.find((s) => s.id === ad.sizeId)?.name ||
                          ad.sizeId}{' '}
                        • {ad.days} dias • R${' '}
                        {ad.pricePaid.toFixed(2).replace('.', ',')}
                        {ad.couponCode ? ` • Cupom ${ad.couponCode}` : ''}
                      </span>
                    </div>
                    <h4 className="font-newspaper-title mt-1 text-base font-bold text-stone-900">
                      {ad.title}
                    </h4>
                    {ad.moderationNote && (
                      <p className="mt-0.5 text-xs font-medium text-purple-800">
                        {ad.moderationNote}
                      </p>
                    )}
                    <p className="text-xs text-stone-500">
                      Expira em:{' '}
                      {new Date(ad.expiresAt).toLocaleDateString('pt-BR')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {ad.status !== 'expired' && (
                    <button
                      type="button"
                      onClick={() => handleToggleAd(ad)}
                      className="inline-flex items-center gap-1 border border-stone-300 px-3 py-1.5 text-xs font-semibold hover:border-stone-900"
                    >
                      {ad.status === 'active' ? (
                        <>
                          <PauseCircle className="h-3.5 w-3.5 text-amber-700" />
                          Pausar
                        </>
                      ) : (
                        <>
                          <PlayCircle className="h-3.5 w-3.5 text-emerald-700" />
                          {ad.status === 'pending_review' ? 'Aprovar' : 'Ativar'}
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteAd(ad.id)}
                    className="inline-flex items-center gap-1 border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Excluir
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ABA USUÁRIOS */}
      {tab === 'users' && (
        <div className="mt-6 space-y-3">
          <div className="flex items-center justify-between border-b border-stone-200 pb-3">
            <h3 className="font-newspaper-title text-lg font-bold text-stone-900">
              Anunciantes e Leitores Cadastrados ({usersList.length})
            </h3>
          </div>

          {loadingUsers ? (
            <div className="flex items-center gap-2 py-6 text-sm text-stone-600">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando usuários...
            </div>
          ) : usersList.length === 0 ? (
            <p className="text-sm text-stone-600">
              Nenhum usuário cadastrado com CPF ainda.
            </p>
          ) : (
            usersList.map((u) => {
              const userAdsCount = ads.filter(
                (a) => a.ownerUid === u.uid || (u.cpf && a.ownerCpf === u.cpf)
              ).length;
              const isNewsletterSubscriber = Boolean(
                u.email &&
                  nlSubscribers.some(
                    (s) =>
                      s.status === 'active' &&
                      s.email.trim().toLowerCase() === u.email.trim().toLowerCase()
                  )
              );
              return (
                <div
                  key={u.uid}
                  className="flex flex-wrap items-center justify-between gap-4 border border-stone-300 bg-white p-4"
                >
                  <div className="flex items-center gap-3">
                    {u.photoURL && (
                      <img
                        src={u.photoURL}
                        alt={u.displayName}
                        className="h-10 w-10 rounded-full border border-stone-300"
                      />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-stone-900">
                          {u.displayName}
                        </span>
                        {isNewsletterSubscriber && (
                          <span
                            className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-800"
                            title="Assinante ativo da newsletter"
                          >
                            <Check className="h-3 w-3" />
                            Newsletter
                          </span>
                        )}
                        {u.blocked && (
                          <span className="rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold uppercase text-red-800">
                            Bloqueado
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-stone-600">
                        {u.email} • CPF: <strong>{formatCpf(u.cpf)}</strong> •{' '}
                        {userAdsCount} anúncio(s)
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-1 border border-stone-300 bg-[#fdfbf3] px-2 py-1 text-xs">
                      <span className="text-stone-600">Grátis/CPF:</span>
                      <button
                        type="button"
                        onClick={() => handleChangeUserFreeLimit(u, -1)}
                        className="px-1.5 font-bold text-[#0f2342] hover:bg-stone-200"
                      >
                        −
                      </button>
                      <strong className="min-w-[16px] text-center text-[#0f2342]">
                        {u.customFreeAdsLimit ??
                          (draftSettings.freeAdsLimitPerCpf ?? 0)}
                      </strong>
                      <button
                        type="button"
                        onClick={() => handleChangeUserFreeLimit(u, 1)}
                        className="px-1.5 font-bold text-[#0f2342] hover:bg-stone-200"
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleUserBlocked(u)}
                      className={`border px-3 py-1.5 text-xs font-bold uppercase ${
                        u.blocked
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          : 'border-red-200 text-red-700 hover:bg-red-50'
                      }`}
                    >
                      {u.blocked ? 'Desbloquear' : 'Bloquear'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveUser(u)}
                      className="inline-flex items-center gap-1 border border-red-200 px-3 py-1.5 text-xs font-bold uppercase text-red-700 hover:bg-red-50"
                      title="Remover cadastro do usuário"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remover
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ABA CONFIGURAÇÕES DINÂMICAS */}
      {tab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="mt-6 space-y-6">
          <div className="grid gap-4 border border-stone-300 bg-[#fbf8f1] p-4 sm:grid-cols-2">
            <h3 className="font-newspaper-title text-lg font-bold text-stone-900 sm:col-span-2">
              Identidade do Jornal
            </h3>
            <div>
              <label className="block text-xs font-bold uppercase text-stone-700">
                Nome do Jornal
              </label>
              <input
                type="text"
                value={draftSettings.title}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, title: e.target.value })
                }
                className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-stone-700">
                Edição
              </label>
              <input
                type="text"
                value={draftSettings.editionLabel}
                onChange={(e) =>
                  setDraftSettings({
                    ...draftSettings,
                    editionLabel: e.target.value,
                  })
                }
                className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold uppercase text-stone-700">
                Subtítulo / Slogan
              </label>
              <input
                type="text"
                value={draftSettings.subtitle}
                onChange={(e) =>
                  setDraftSettings({
                    ...draftSettings,
                    subtitle: e.target.value,
                  })
                }
                className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-stone-700">
                Editorias / Categorias (separadas por vírgula)
              </label>
              <input
                type="text"
                value={categoriesText}
                onChange={(e) => setCategoriesText(e.target.value)}
                className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-stone-700">
                Palavras bloqueadas na moderação (vírgula)
              </label>
              <input
                type="text"
                value={forbiddenText}
                onChange={(e) => setForbiddenText(e.target.value)}
                className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-stone-700">
                Anúncios gratuitos ativos por CPF (padrão global)
              </label>
              <input
                type="number"
                min={0}
                max={20}
                value={draftSettings.freeAdsLimitPerCpf ?? 0}
                onChange={(e) =>
                  setDraftSettings({
                    ...draftSettings,
                    freeAdsLimitPerCpf: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="mt-1 w-32 border border-stone-400 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="border border-stone-300 bg-[#fbf8f1] p-4">
            <h3 className="font-newspaper-title text-lg font-bold text-stone-900">
              Quantidade de Itens na Capa
            </h3>
            <p className="mt-0.5 text-xs text-stone-600">
              Escolha quantos blocos aparecem na página inicial de cada seção.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {(
                [
                  { key: 'newsCount', label: 'Últimas Notícias', fallback: 6, max: 18 },
                  { key: 'classifiedsCount', label: 'Classificados', fallback: 4, max: 12 },
                  { key: 'autosCount', label: 'Autos & Motos', fallback: 3, max: 9 },
                  { key: 'imoveisCount', label: 'Imóveis', fallback: 2, max: 6 },
                  { key: 'guiaCount', label: 'Guia Comercial', fallback: 2, max: 6 },
                ] as const
              ).map((item) => {
                const currentLimits = draftSettings.coverLimits || {
                  newsCount: 6,
                  classifiedsCount: 4,
                  autosCount: 3,
                  imoveisCount: 2,
                  guiaCount: 2,
                };
                return (
                  <label key={item.key} className="block text-xs font-bold text-stone-700">
                    {item.label}
                    <input
                      type="number"
                      min={0}
                      max={item.max}
                      value={currentLimits[item.key] ?? item.fallback}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          coverLimits: {
                            ...currentLimits,
                            [item.key]: Math.max(0, Number(e.target.value) || 0),
                          },
                        })
                      }
                      className="mt-1 w-full border border-stone-400 bg-white px-2.5 py-1.5 text-sm font-normal"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          <div className="border border-stone-300 bg-[#fbf8f1] p-4">
            <h3 className="font-newspaper-title text-lg font-bold text-stone-900">
              Tamanhos e Preços Base dos Anúncios
            </h3>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {draftSettings.adSizes.map((sz, idx) => (
                <div key={sz.id} className="space-y-2 border border-stone-300 bg-white p-3">
                  <input
                    type="text"
                    value={sz.name}
                    onChange={(e) => {
                      const next = [...draftSettings.adSizes];
                      next[idx] = { ...sz, name: e.target.value };
                      setDraftSettings({ ...draftSettings, adSizes: next });
                    }}
                    className="w-full border border-stone-300 px-2 py-1 text-xs font-bold"
                  />
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label>
                      Preço Base (R$)
                      <input
                        type="number"
                        step="0.1"
                        value={sz.basePrice}
                        onChange={(e) => {
                          const next = [...draftSettings.adSizes];
                          next[idx] = {
                            ...sz,
                            basePrice: Number(e.target.value),
                          };
                          setDraftSettings({ ...draftSettings, adSizes: next });
                        }}
                        className="mt-0.5 w-full border border-stone-300 px-2 py-1"
                      />
                    </label>
                    <label>
                      Máx. Caracteres
                      <input
                        type="number"
                        value={sz.maxBodyChars}
                        onChange={(e) => {
                          const next = [...draftSettings.adSizes];
                          next[idx] = {
                            ...sz,
                            maxBodyChars: Number(e.target.value),
                          };
                          setDraftSettings({ ...draftSettings, adSizes: next });
                        }}
                        className="mt-0.5 w-full border border-stone-300 px-2 py-1"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border border-stone-300 bg-[#fbf8f1] p-4">
            <h3 className="font-newspaper-title text-lg font-bold text-stone-900">
              Períodos e Multiplicadores
            </h3>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {draftSettings.adDurations.map((dur, idx) => (
                <div key={dur.id} className="space-y-2 border border-stone-300 bg-white p-3 text-xs">
                  <label className="block font-bold">
                    Rótulo
                    <input
                      type="text"
                      value={dur.label}
                      onChange={(e) => {
                        const next = [...draftSettings.adDurations];
                        next[idx] = { ...dur, label: e.target.value };
                        setDraftSettings({ ...draftSettings, adDurations: next });
                      }}
                      className="mt-0.5 w-full border border-stone-300 px-2 py-1 font-normal"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label>
                      Dias
                      <input
                        type="number"
                        value={dur.days}
                        onChange={(e) => {
                          const next = [...draftSettings.adDurations];
                          next[idx] = { ...dur, days: Number(e.target.value) };
                          setDraftSettings({ ...draftSettings, adDurations: next });
                        }}
                        className="mt-0.5 w-full border border-stone-300 px-2 py-1"
                      />
                    </label>
                    <label>
                      Multiplicador
                      <input
                        type="number"
                        step="0.1"
                        value={dur.multiplier}
                        onChange={(e) => {
                          const next = [...draftSettings.adDurations];
                          next[idx] = {
                            ...dur,
                            multiplier: Number(e.target.value),
                          };
                          setDraftSettings({ ...draftSettings, adDurations: next });
                        }}
                        className="mt-0.5 w-full border border-stone-300 px-2 py-1"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border border-stone-300 bg-[#fbf8f1] p-4">
            <div className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-amber-800" />
              <h3 className="font-newspaper-title text-lg font-bold text-stone-900">
                Cupons Promocionais
              </h3>
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div>
                <label className="block text-[11px] font-bold uppercase text-stone-700">
                  Código do Cupom
                </label>
                <input
                  type="text"
                  value={newCouponCode}
                  onChange={(e) => setNewCouponCode(e.target.value)}
                  placeholder="EX: IPIRANGA30"
                  className="mt-1 border border-stone-400 bg-white px-3 py-1.5 text-sm uppercase"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-stone-700">
                  Desconto (%)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={newCouponDiscount}
                  onChange={(e) => setNewCouponDiscount(e.target.value)}
                  className="mt-1 w-24 border border-stone-400 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={handleAddCoupon}
                className="inline-flex items-center gap-1 bg-amber-700 px-3 py-2 text-xs font-bold uppercase text-white hover:bg-amber-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Adicionar Cupom
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {(draftSettings.coupons || []).map((coupon, idx) => (
                <div
                  key={coupon.code}
                  className="flex flex-wrap items-center justify-between gap-2 border border-stone-300 bg-white px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <strong className="font-mono text-sm text-[#0f2342]">
                      {coupon.code}
                    </strong>
                    <span className="font-semibold text-amber-800">
                      -{coupon.discountPercent}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...(draftSettings.coupons || [])];
                        next[idx] = { ...coupon, active: !coupon.active };
                        setDraftSettings({ ...draftSettings, coupons: next });
                      }}
                      className={`px-2.5 py-1 font-bold uppercase ${
                        coupon.active
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      {coupon.active ? 'Ativo' : 'Inativo'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = (draftSettings.coupons || []).filter(
                          (_, i) => i !== idx
                        );
                        setDraftSettings({ ...draftSettings, coupons: next });
                      }}
                      className="border border-red-200 p-1 text-red-700 hover:bg-red-50"
                      title="Remover cupom"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="bg-stone-900 px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-amber-700"
          >
            Salvar Configurações Dinâmicas
          </button>
        </form>
      )}

      {/* ABA NEWSLETTER */}
      {tab === 'newsletter' && (
        <div className="mt-6 grid gap-6 lg:grid-cols-5">
          <div className="space-y-4 border border-stone-300 bg-[#fbf8f1] p-4 lg:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-newspaper-title text-lg font-bold text-stone-900">
                  Disparar Newsletter (Resend)
                </h3>
                <p className="text-xs text-stone-600">
                  Envio autenticado por <strong>diariodoipiranga.online</strong> com
                  link de descadastro automático.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadNewsletterData()}
                disabled={loadingNewsletter}
                className="inline-flex items-center gap-1.5 border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:border-stone-900"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingNewsletter ? 'animate-spin' : ''}`}
                />
                Atualizar
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="border border-emerald-200 bg-emerald-50 p-3">
                <div className="font-bold uppercase text-emerald-800">
                  Ativos
                </div>
                <div className="mt-1 text-2xl font-bold text-emerald-950">
                  {nlActiveCount}
                </div>
              </div>
              <div className="border border-amber-200 bg-amber-50 p-3">
                <div className="font-bold uppercase text-amber-800">
                  Pendentes
                </div>
                <div className="mt-1 text-2xl font-bold text-amber-950">
                  {nlPendingCount}
                </div>
              </div>
              <div className="border border-stone-200 bg-white p-3">
                <div className="font-bold uppercase text-stone-600">
                  Descadastrados
                </div>
                <div className="mt-1 text-2xl font-bold text-stone-800">
                  {nlUnsubCount}
                </div>
              </div>
            </div>

            <div className="border border-amber-300 bg-amber-50 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold uppercase text-amber-900">
                    Resumo Automático (Principais Notícias do Dia)
                  </div>
                  <p className="mt-0.5 text-amber-800">
                    {activeNewsletterHours.length > 0 ? (
                      <>
                        Envio automático ativo às{' '}
                        <strong>
                          {activeNewsletterHours
                            .map((h) => `${String(h).padStart(2, '0')}:00`)
                            .join(', ')}
                        </strong>{' '}
                        (Brasília) com as 5 principais matérias publicadas em
                        layout adaptado para celular.
                      </>
                    ) : (
                      <>
                        Envio automático <strong>pausado</strong>. Selecione ao
                        menos um horário abaixo para reativar.
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="font-bold uppercase text-amber-900">
                  Horários de envio (0–23h):
                </span>
                {[0, 1, 2].map((idx) => (
                  <label
                    key={idx}
                    className="inline-flex items-center gap-1 border border-amber-400 bg-white px-2 py-1 text-xs font-semibold text-amber-950"
                  >
                    <span className="text-[11px] uppercase text-amber-700">
                      #{idx + 1}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      step={1}
                      placeholder="--"
                      value={nlHourSlots[idx]}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNlHourSlots((prev) => {
                          const next: [string, string, string] = [...prev] as [
                            string,
                            string,
                            string,
                          ];
                          next[idx] = val;
                          return next;
                        });
                      }}
                      className="w-12 bg-transparent text-center font-bold text-amber-950 outline-none"
                    />
                    <span className="text-amber-700">:00</span>
                  </label>
                ))}
                <button
                  type="button"
                  disabled={savingScheduleHours}
                  onClick={() => void handleSaveScheduleHours('newsletter')}
                  className="border border-amber-900 bg-amber-900 px-3 py-1 text-xs font-bold text-white transition hover:bg-amber-800 disabled:opacity-60"
                >
                  {savingScheduleHours ? 'Salvando...' : 'Salvar horários'}
                </button>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={sendingNewsletter}
                  onClick={async () => {
                    if (!nlTestEmail.trim()) {
                      showMessage('Informe o e-mail de teste abaixo.');
                      return;
                    }
                    setSendingNewsletter(true);
                    try {
                      const res = await sendDailyNewsletterDigest(
                        nlTestEmail.trim()
                      );
                      showMessage(
                        `Resumo do dia (${res.articlesCount} matérias) enviado para ${nlTestEmail.trim()}!`
                      );
                    } catch (err) {
                      showMessage(
                        err instanceof Error
                          ? err.message
                          : 'Erro ao testar resumo do dia.'
                      );
                    } finally {
                      setSendingNewsletter(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 border border-amber-800 bg-white px-3 py-1.5 text-xs font-bold uppercase text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Testar Resumo no meu e-mail
                </button>
                <button
                  type="button"
                  disabled={sendingNewsletter || nlActiveCount === 0}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        `Disparar agora o Resumo das Principais Notícias do Dia para ${nlActiveCount} assinante(s) ativo(s)?`
                      )
                    ) {
                      return;
                    }
                    setSendingNewsletter(true);
                    try {
                      const res = await sendDailyNewsletterDigest();
                      showMessage(
                        `Resumo do dia (${res.articlesCount} matérias) disparado para ${res.sentCount} assinante(s)!`
                      );
                      await loadNewsletterData();
                    } catch (err) {
                      showMessage(
                        err instanceof Error
                          ? err.message
                          : 'Erro ao disparar resumo do dia.'
                      );
                    } finally {
                      setSendingNewsletter(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 bg-amber-800 px-3 py-1.5 text-xs font-bold uppercase text-white hover:bg-amber-900 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  Disparar Resumo do Dia Agora
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-stone-700">
                  Assunto do E-mail *
                </label>
                <input
                  type="text"
                  value={nlSubject}
                  onChange={(e) => setNlSubject(e.target.value)}
                  placeholder="Ex.: Destaques da semana no Ipiranga"
                  className="w-full border border-stone-300 bg-white px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-stone-700">
                  Título da Edição *
                </label>
                <input
                  type="text"
                  value={nlTitle}
                  onChange={(e) => setNlTitle(e.target.value)}
                  placeholder="Ex.: Edição #1 — O que aconteceu no bairro"
                  className="w-full border border-stone-300 bg-white px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-stone-700">
                  Conteúdo *
                </label>
                <textarea
                  rows={8}
                  value={nlContent}
                  onChange={(e) => setNlContent(e.target.value)}
                  placeholder="Escreva os parágrafos da newsletter aqui. Separe parágrafos com uma linha em branco."
                  className="w-full border border-stone-300 bg-white px-3 py-2 text-sm"
                />
              </div>

              <div className="border-t border-stone-200 pt-3">
                <label className="mb-1 block text-xs font-bold uppercase text-stone-700">
                  E-mail para envio de teste
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="email"
                    value={nlTestEmail}
                    onChange={(e) => setNlTestEmail(e.target.value)}
                    placeholder="seuemail@exemplo.com"
                    className="flex-1 border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={sendingNewsletter}
                    onClick={async () => {
                      if (!nlSubject.trim() || !nlTitle.trim() || !nlContent.trim()) {
                        showMessage('Preencha assunto, título e conteúdo.');
                        return;
                      }
                      if (!nlTestEmail.trim()) {
                        showMessage('Informe um e-mail para o teste.');
                        return;
                      }
                      setSendingNewsletter(true);
                      try {
                        await sendNewsletterCampaign({
                          subject: nlSubject.trim(),
                          title: nlTitle.trim(),
                          content: nlContent.trim(),
                          testEmail: nlTestEmail.trim(),
                        });
                        showMessage(`E-mail de teste enviado para ${nlTestEmail.trim()}!`);
                      } catch (err) {
                        showMessage(
                          err instanceof Error ? err.message : 'Erro no envio de teste.'
                        );
                      } finally {
                        setSendingNewsletter(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 border border-stone-900 bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-stone-900 hover:bg-stone-100 disabled:opacity-60"
                  >
                    {sendingNewsletter ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Mail className="h-3.5 w-3.5" />
                    )}
                    Enviar Teste
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  disabled={sendingNewsletter || nlActiveCount === 0}
                  onClick={async () => {
                    if (!nlSubject.trim() || !nlTitle.trim() || !nlContent.trim()) {
                      showMessage('Preencha assunto, título e conteúdo.');
                      return;
                    }
                    if (
                      !window.confirm(
                        `Confirmar disparo desta newsletter para ${nlActiveCount} assinante(s) ativo(s)?`
                      )
                    ) {
                      return;
                    }
                    setSendingNewsletter(true);
                    try {
                      const res = await sendNewsletterCampaign({
                        subject: nlSubject.trim(),
                        title: nlTitle.trim(),
                        content: nlContent.trim(),
                      });
                      showMessage(
                        `Newsletter disparada com sucesso para ${res.sentCount} assinante(s)!`
                      );
                      setNlSubject('');
                      setNlTitle('');
                      setNlContent('');
                      await loadNewsletterData();
                    } catch (err) {
                      showMessage(
                        err instanceof Error ? err.message : 'Erro ao disparar newsletter.'
                      );
                    } finally {
                      setSendingNewsletter(false);
                    }
                  }}
                  className="inline-flex items-center gap-2 bg-stone-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {sendingNewsletter ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Disparar para {nlActiveCount} inscrito(s)
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-2">
            <div className="border border-stone-300 bg-white p-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-800">
                Últimos Inscritos ({nlSubscribers.length})
              </h4>
              {loadingNewsletter ? (
                <p className="mt-3 text-xs text-stone-500">Carregando...</p>
              ) : nlSubscribers.length === 0 ? (
                <p className="mt-3 text-xs text-stone-500">
                  Nenhum inscrito ainda. Use o formulário no rodapé do site para
                  testar.
                </p>
              ) : (
                <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
                  {nlSubscribers.map((sub) => (
                    <div
                      key={sub.id}
                      className="flex items-center justify-between gap-2 border-b border-stone-100 pb-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-stone-900">
                          {sub.email}
                        </div>
                        {sub.name && (
                          <div className="truncate text-[11px] text-stone-500">
                            {sub.name}
                          </div>
                        )}
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 text-[10px] font-bold uppercase ${
                          sub.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : sub.status === 'pending'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-stone-200 text-stone-600'
                        }`}
                      >
                        {sub.status === 'active'
                          ? 'Ativo'
                          : sub.status === 'pending'
                            ? 'Pendente'
                            : 'Saiu'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border border-stone-300 bg-white p-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-800">
                Histórico de Disparos ({nlCampaigns.length})
              </h4>
              {nlCampaigns.length === 0 ? (
                <p className="mt-3 text-xs text-stone-500">
                  Nenhuma campanha disparada ainda.
                </p>
              ) : (
                <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
                  {nlCampaigns.map((camp) => (
                    <div
                      key={camp.id}
                      className="border-b border-stone-100 pb-2 text-xs"
                    >
                      <div className="font-semibold text-stone-900">
                        {camp.subject}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[11px] text-stone-500">
                        <span>{camp.sentCount} envio(s)</span>
                        <span>
                          {camp.sentAt
                            ? new Date(camp.sentAt).toLocaleString('pt-BR')
                            : ''}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ABA REDES SOCIAIS */}
      {tab === 'social' && (
        <div className="mt-6 space-y-5">
          <div className="border border-stone-300 bg-[#fbf8f1] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-newspaper-title text-lg font-bold text-stone-900">
                  Redes Sociais &amp; Log de Envios
                </h3>
                <p className="mt-0.5 text-xs text-stone-600">
                  {activeSocialHours.length > 0 ? (
                    <>
                      No <strong>X (Twitter)</strong>, o robô publica as
                      principais notícias do dia automaticamente às{' '}
                      <strong>
                        {activeSocialHours
                          .map((h) => `${String(h).padStart(2, '0')}:00`)
                          .join(', ')}
                      </strong>{' '}
                      (horário de Brasília).
                    </>
                  ) : (
                    <>
                      Envio automático nas redes sociais{' '}
                      <strong>pausado</strong>. Defina ao menos um horário
                      abaixo para reativar.
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadSocialLogsData()}
                disabled={loadingSocialLogs}
                className="inline-flex items-center gap-1.5 border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:border-stone-900"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingSocialLogs ? 'animate-spin' : ''}`}
                />
                Atualizar Log
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-200 pt-3 text-xs">
              <span className="font-bold uppercase text-stone-800">
                Horários de envio (0–23h):
              </span>
              {[0, 1, 2].map((idx) => (
                <label
                  key={idx}
                  className="inline-flex items-center gap-1 border border-stone-300 bg-white px-2 py-1 text-xs font-semibold text-stone-900"
                >
                  <span className="text-[11px] uppercase text-stone-500">
                    #{idx + 1}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    step={1}
                    placeholder="--"
                    value={socialHourSlots[idx]}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSocialHourSlots((prev) => {
                        const next: [string, string, string] = [...prev] as [
                          string,
                          string,
                          string,
                        ];
                        next[idx] = val;
                        return next;
                      });
                    }}
                    className="w-12 bg-transparent text-center font-bold text-stone-900 outline-none"
                  />
                  <span className="text-stone-500">:00</span>
                </label>
              ))}
              <button
                type="button"
                disabled={savingSocialScheduleHours}
                onClick={() => void handleSaveScheduleHours('social')}
                className="border border-stone-900 bg-stone-900 px-3 py-1 text-xs font-bold text-white transition hover:bg-stone-800 disabled:opacity-60"
              >
                {savingSocialScheduleHours ? 'Salvando...' : 'Salvar horários'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div className="border border-stone-300 bg-white p-3">
              <div className="font-bold uppercase text-stone-600">Total</div>
              <div className="mt-1 text-2xl font-bold text-stone-900">
                {socialLogs.length}
              </div>
            </div>
            <div className="border border-sky-200 bg-sky-50 p-3">
              <div className="font-bold uppercase text-sky-800">X (Twitter)</div>
              <div className="mt-1 text-2xl font-bold text-sky-950">
                {socialLogs.filter((l) => l.channel === 'x' && l.status === 'sent').length}
              </div>
            </div>
            <div className="border border-amber-200 bg-amber-50 p-3">
              <div className="font-bold uppercase text-amber-800">Newsletter</div>
              <div className="mt-1 text-2xl font-bold text-amber-950">
                {socialLogs.filter((l) => l.channel === 'newsletter').length}
              </div>
            </div>
            <div className="border border-red-200 bg-red-50 p-3">
              <div className="font-bold uppercase text-red-800">Falhas</div>
              <div className="mt-1 text-2xl font-bold text-red-950">
                {socialLogs.filter((l) => l.status === 'error').length}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'x', label: 'X (Twitter)' },
                { id: 'newsletter', label: 'Newsletter' },
                { id: 'instagram', label: 'Instagram' },
                { id: 'tiktok', label: 'TikTok' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSocialFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-bold uppercase ${
                  socialFilter === opt.id
                    ? 'bg-stone-900 text-white'
                    : 'border border-stone-300 bg-white text-stone-700 hover:border-stone-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="border border-stone-300 bg-white">
            {loadingSocialLogs ? (
              <div className="flex items-center justify-center gap-2 p-8 text-xs text-stone-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando histórico de envios...
              </div>
            ) : (
              (() => {
                const filtered = socialLogs.filter((item) =>
                  socialFilter === 'all' ? true : item.channel === socialFilter
                );
                if (filtered.length === 0) {
                  return (
                    <p className="p-6 text-center text-xs text-stone-500">
                      Nenhum envio registrado para este filtro ainda.
                    </p>
                  );
                }
                return (
                  <div className="divide-y divide-stone-200">
                    {filtered.map((item) => {
                      const channelLabel =
                        item.channel === 'x'
                          ? 'X'
                          : item.channel === 'newsletter'
                            ? 'Newsletter'
                            : item.channel === 'instagram'
                              ? 'Instagram'
                              : 'TikTok';
                      const channelStyle =
                        item.channel === 'x'
                          ? 'bg-stone-900 text-white'
                          : item.channel === 'newsletter'
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-pink-100 text-pink-900';

                      return (
                        <div
                          key={item.id}
                          className="flex flex-col gap-2 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 text-[10px] font-bold uppercase ${channelStyle}`}
                              >
                                {channelLabel}
                              </span>
                              {item.slotLabel && (
                                <span className="border border-stone-300 bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700">
                                  {item.slotLabel}
                                </span>
                              )}
                              {item.category && (
                                <span className="text-[10px] font-semibold uppercase text-stone-500">
                                  {item.category}
                                </span>
                              )}
                              <span
                                className={`px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                  item.status === 'sent'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-red-100 text-red-800'
                                }`}
                              >
                                {item.status === 'sent' ? 'Enviado' : 'Erro'}
                              </span>
                            </div>

                            <div className="font-semibold text-stone-900">
                              {item.title || 'Sem título'}
                            </div>

                            {item.extraInfo && (
                              <div className="text-[11px] text-stone-500">
                                {item.extraInfo}
                              </div>
                            )}

                            {item.errorMessage && (
                              <div className="text-[11px] text-red-700">
                                {item.errorMessage}
                              </div>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-3 text-[11px] text-stone-500">
                            <span>
                              {item.sentAt
                                ? new Date(item.sentAt).toLocaleString('pt-BR', {
                                    timeZone: 'America/Sao_Paulo',
                                  })
                                : ''}
                            </span>
                            {item.externalUrl && (
                              <a
                                href={item.externalUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-bold text-sky-700 hover:underline"
                              >
                                Ver post
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                            {item.articleUrl && (
                              <a
                                href={item.articleUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-stone-700 hover:underline"
                              >
                                Matéria
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}
    </section>
  );
}
