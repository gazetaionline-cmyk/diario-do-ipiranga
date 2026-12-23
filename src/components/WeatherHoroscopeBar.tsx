import { Cloud, CloudRain, CloudSun, Sparkles, Sun } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

interface WeatherState {
  temp: number;
  min: number;
  max: number;
  code: number;
  loaded: boolean;
}

const SIGNS = [
  { id: 'aries', name: 'Áries', symbol: '♈' },
  { id: 'touro', name: 'Touro', symbol: '♉' },
  { id: 'gemeos', name: 'Gêmeos', symbol: '♊' },
  { id: 'cancer', name: 'Câncer', symbol: '♋' },
  { id: 'leao', name: 'Leão', symbol: '♌' },
  { id: 'virgem', name: 'Virgem', symbol: '♍' },
  { id: 'libra', name: 'Libra', symbol: '♎' },
  { id: 'escorpiao', name: 'Escorpião', symbol: '♏' },
  { id: 'sagitario', name: 'Sagitário', symbol: '♐' },
  { id: 'capricornio', name: 'Capricórnio', symbol: '♑' },
  { id: 'aquario', name: 'Aquário', symbol: '♒' },
  { id: 'peixes', name: 'Peixes', symbol: '♓' },
] as const;

const HOROSCOPE_MESSAGES = [
  'Dia favorável para organizar finanças e fechar parcerias locais com objetividade.',
  'Boas notícias podem surgir em conversas de trabalho. Mantenha o foco nas prioridades.',
  'Momento positivo para resolver pendências práticas e valorizar contatos da vizinhança.',
  'Criatividade em alta: aproveite para tirar ideias do papel e divulgar seus projetos.',
  'Equilíbrio entre razão e intuição ajuda você a tomar uma decisão importante hoje.',
  'Atenção aos detalhes fará diferença em acordos comerciais e compromissos familiares.',
  'Energia renovada para retomar planos antigos e fortalecer laços de confiança.',
  'Comunicação clara abre portas. Evite pressa ao avaliar novas oportunidades.',
  'Bom momento para cuidar da saúde, caminhar pelo bairro e colocar a agenda em dia.',
  'Persistência traz resultados concretos; confie no ritmo do seu trabalho.',
  'Encontros inesperados podem render boas ideias para negócios ou estudos.',
  'Dia propício para planejamento tranquilo e decisões seguras no campo pessoal.',
];

function describeWeatherCode(code: number): { label: string; kind: 'sun' | 'partly' | 'cloud' | 'rain' } {
  if (code === 0) return { label: 'Céu limpo', kind: 'sun' };
  if (code <= 3) return { label: 'Parcialmente nublado', kind: 'partly' };
  if (code <= 48) return { label: 'Nublado / Neblina', kind: 'cloud' };
  return { label: 'Possibilidade de chuva', kind: 'rain' };
}

function WeatherIcon({ kind }: { kind: 'sun' | 'partly' | 'cloud' | 'rain' }) {
  switch (kind) {
    case 'sun':
      return <Sun className="h-5 w-5 text-amber-600" />;
    case 'partly':
      return <CloudSun className="h-5 w-5 text-amber-700" />;
    case 'rain':
      return <CloudRain className="h-5 w-5 text-[#1e3a5f]" />;
    default:
      return <Cloud className="h-5 w-5 text-[#486581]" />;
  }
}

export function WeatherHoroscopeBar() {
  const [weather, setWeather] = useState<WeatherState>({
    temp: 24,
    min: 18,
    max: 27,
    code: 1,
    loaded: false,
  });
  const [selectedSign, setSelectedSign] = useState<string>('aries');

  useEffect(() => {
    let active = true;
    const url =
      'https://api.open-meteo.com/v1/forecast?latitude=-23.5882&longitude=-46.6096&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=America%2FSao_Paulo&forecast_days=1';

    fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.current || !data?.daily) return;
        setWeather({
          temp: Math.round(data.current.temperature_2m),
          code: Number(data.current.weather_code ?? 1),
          max: Math.round(data.daily.temperature_2m_max?.[0] ?? 27),
          min: Math.round(data.daily.temperature_2m_min?.[0] ?? 18),
          loaded: true,
        });
      })
      .catch(() => {
        // Mantém valores padrão de fallback se offline
      });

    return () => {
      active = false;
    };
  }, []);

  const weatherInfo = describeWeatherCode(weather.code);

  const horoscopeText = useMemo(() => {
    const today = new Date();
    const daySeed = today.getFullYear() * 366 + today.getMonth() * 31 + today.getDate();
    const signIndex = Math.max(
      0,
      SIGNS.findIndex((s) => s.id === selectedSign)
    );
    return HOROSCOPE_MESSAGES[(daySeed + signIndex) % HOROSCOPE_MESSAGES.length];
  }, [selectedSign]);

  const currentSign = SIGNS.find((s) => s.id === selectedSign) || SIGNS[0];

  return (
    <section
      aria-label="Previsão do tempo e horóscopo"
      className="mb-6 grid gap-3 border-b border-[#0f2342]/25 pb-5 md:grid-cols-3"
    >
      {/* Previsão do Tempo SP / Ipiranga */}
      <div className="flex items-center justify-between gap-3 border border-[#0f2342]/20 bg-white/75 px-3.5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-50 border border-amber-200">
            <WeatherIcon kind={weatherInfo.kind} />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-amber-800">
              Tempo • Ipiranga / SP
            </div>
            <div className="text-sm font-bold text-[#0f2342]">
              {weatherInfo.label}
            </div>
            <div className="text-[11px] text-[#486581]">
              Mín {weather.min}° • Máx {weather.max}°
              {!weather.loaded && ' (estimado)'}
            </div>
          </div>
        </div>
        <div className="font-newspaper-title text-3xl font-extrabold text-[#0f2342]">
          {weather.temp}°C
        </div>
      </div>

      {/* Horóscopo do Dia */}
      <div className="border border-[#0f2342]/20 bg-white/75 px-3.5 py-3 md:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-amber-800">
            <Sparkles className="h-3.5 w-3.5" />
            Horóscopo do Dia • {currentSign.symbol} {currentSign.name}
          </div>

          <label className="flex items-center gap-1.5 text-xs">
            <span className="sr-only">Escolher signo</span>
            <select
              value={selectedSign}
              onChange={(e) => setSelectedSign(e.target.value)}
              className="min-h-[34px] rounded border border-[#0f2342]/25 bg-[#fdfbf3] px-2.5 py-1 text-xs font-semibold text-[#0f2342] focus:border-[#0f2342] focus:outline-none"
            >
              {SIGNS.map((sign) => (
                <option key={sign.id} value={sign.id}>
                  {sign.symbol} {sign.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="font-newspaper-body mt-1.5 text-sm leading-snug text-[#1e3a5f]">
          {horoscopeText}
        </p>
      </div>
    </section>
  );
}
