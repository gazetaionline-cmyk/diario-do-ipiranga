import type { Ad, Article, NewspaperSettings } from '../types/newspaper';

export const DEFAULT_SETTINGS: NewspaperSettings = {
  title: 'Diário do Ipiranga',
  subtitle: 'Notícias locais, classificados, imóveis, autos e negócios',
  editionLabel: 'Edição Nº 001 • Ano I',
  cityLabel: 'Ipiranga • São Paulo - SP',
  categories: ['Cidade', 'Economia', 'Cultura', 'Esportes', 'Tecnologia'],
  forbiddenWords: ['golpe', 'fraude', 'ilícito'],
  minImageWidthPx: 600,
  adSizes: [
    {
      id: 'small',
      name: 'Classificado Compacto',
      description: 'Ideal para serviços rápidos, avisos e promoções locais.',
      aspectWidth: 4,
      aspectHeight: 3,
      outputWidthPx: 800,
      outputHeightPx: 600,
      maxTitleChars: 45,
      maxBodyChars: 140,
      basePrice: 29.9,
      colSpan: 1,
    },
    {
      id: 'medium',
      name: 'Anúncio Destaque',
      description: 'Formato equilibrado com imagem ampla e texto completo.',
      aspectWidth: 16,
      aspectHeight: 9,
      outputWidthPx: 1280,
      outputHeightPx: 720,
      maxTitleChars: 65,
      maxBodyChars: 220,
      basePrice: 49.9,
      colSpan: 1,
    },
    {
      id: 'large',
      name: 'Capa / Meia Página',
      description:
        'Máxima visibilidade entre as manchetes e destaque na Newsletter diária das 8h.',
      aspectWidth: 21,
      aspectHeight: 9,
      outputWidthPx: 1680,
      outputHeightPx: 720,
      maxTitleChars: 80,
      maxBodyChars: 320,
      basePrice: 89.9,
      colSpan: 2,
    },
  ],
  adDurations: [
    { id: '7d', label: '7 dias', days: 7, multiplier: 1 },
    { id: '14d', label: '14 dias', days: 14, multiplier: 1.8 },
    { id: '30d', label: '30 dias', days: 30, multiplier: 3.5 },
  ],
  coupons: [
    { code: 'IPIRANGA50', discountPercent: 50, active: true },
    { code: 'LANCAMENTO100', discountPercent: 100, active: true },
  ],
  regions: ['Ipiranga', 'Sacomã', 'Vila Prudente', 'Mooca', 'Cambuci'],
  freeAdsLimitPerCpf: 0,
  coverLimits: {
    newsCount: 6,
    classifiedsCount: 4,
    autosCount: 3,
    imoveisCount: 2,
    guiaCount: 2,
  },
};

export const DEFAULT_ARTICLES: Article[] = [
  {
    id: 'art-1',
    title: 'Comércio local registra alta de 18% com digitalização de vitrines e anúncios',
    subtitle:
      'Pequenos empreendedores adotam publicidade instantânea para alcançar leitores da região no mesmo dia.',
    category: 'Economia',
    author: 'Redação Central',
    content:
      'Levantamento realizado nesta semana mostra que lojistas, prestadores de serviço e produtores independentes estão migrando para formatos híbridos de divulgação. A possibilidade de publicar um anúncio em poucos minutos, com pré-visualização imediata e foco no público local, tem gerado retorno mais rápido do que campanhas genéricas.\n\nSegundo especialistas do setor, a estética editorial aliada à praticidade digital aumenta a confiança do leitor e fortalece a economia de bairro.',
    imageUrl:
      'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=1200&q=80',
    featured: true,
    publishedAt: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
    status: 'published',
  },
  {
    id: 'art-2',
    title: 'Festival de Gastronomia e Arte ocupa a praça central neste fim de semana',
    subtitle:
      'Evento gratuito reúne mais de 30 expositores, música ao vivo e oficinas abertas ao público.',
    category: 'Cultura',
    author: 'Marina Silva',
    content:
      'A programação começa às 10h de sábado e segue até domingo à noite. Além das barracas de culinária artesanal, o público poderá conferir apresentações de artistas locais e feira de livros independentes.',
    imageUrl:
      'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=900&q=80',
    featured: false,
    publishedAt: new Date(Date.now() - 1000 * 60 * 60 * 8).toISOString(),
    status: 'published',
  },
  {
    id: 'art-3',
    title: 'Parque linear ganha nova pista de caminhada e iluminação solar',
    subtitle:
      'Obra entregue pela prefeitura amplia horário de lazer noturno com mais segurança para moradores.',
    category: 'Cidade',
    author: 'Carlos Eduardo',
    content:
      'Foram instalados 120 novos pontos de iluminação em LED alimentados por energia solar ao longo de 3,5 quilômetros de trajeto. A área também recebeu bebedouros e bicicletários.',
    imageUrl:
      'https://images.unsplash.com/photo-1449824913935-59a10b8d2000?auto=format&fit=crop&w=900&q=80',
    featured: false,
    publishedAt: new Date(Date.now() - 1000 * 60 * 60 * 16).toISOString(),
    status: 'published',
  },
  {
    id: 'art-4',
    title: 'Escolas municipais iniciam oficinas de robótica e programação para jovens',
    subtitle:
      'Projeto piloto atende 400 estudantes no contraturno escolar com foco em tecnologia prática.',
    category: 'Tecnologia',
    author: 'Ana Paula Costa',
    content:
      'Os alunos aprendem lógica, montagem de circuitos e desenvolvimento web básico. As inscrições para a próxima turma abrem no início do próximo mês.',
    imageUrl:
      'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=80',
    featured: false,
    publishedAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
    status: 'published',
  },
];

export const DEFAULT_ADS: Ad[] = [
  {
    id: 'ad-demo-1',
    title: 'Padaria & Café Artesanal Grão Nobre',
    body: 'Pães de fermentação natural quentinhos às 7h e às 16h. Encomendas para eventos e cestas de café da manhã.',
    contact: 'WhatsApp (11) 99999-0001 • Rua das Flores, 140',
    advertiserName: 'Grão Nobre',
    imageUrl:
      'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1200&q=80',
    sizeId: 'medium',
    durationId: '7d',
    days: 7,
    pricePaid: 64.87,
    status: 'active',
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString(),
    expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 6).toISOString(),
  },
];
