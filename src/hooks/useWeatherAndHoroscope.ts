import { useEffect, useMemo, useState } from 'react';

export interface WeatherState {
  temp: number;
  min: number;
  max: number;
  code: number;
  loaded: boolean;
}

export const SIGNS = [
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

export function describeWeatherCode(code: number): {
  label: string;
  kind: 'sun' | 'partly' | 'cloud' | 'rain';
} {
  if (code === 0) return { label: 'Céu limpo', kind: 'sun' };
  if (code <= 3) return { label: 'Parcialmente nublado', kind: 'partly' };
  if (code <= 48) return { label: 'Nublado / Neblina', kind: 'cloud' };
  return { label: 'Possibilidade de chuva', kind: 'rain' };
}

export function getSignIdForDate(date = new Date()): string {
  const month = date.getMonth() + 1;
  const day = date.getDate();

  if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return 'capricornio';
  if ((month === 1 && day >= 20) || (month === 2 && day <= 18)) return 'aquario';
  if ((month === 2 && day >= 19) || (month === 3 && day <= 20)) return 'peixes';
  if ((month === 3 && day >= 21) || (month === 4 && day <= 19)) return 'aries';
  if ((month === 4 && day >= 20) || (month === 5 && day <= 20)) return 'touro';
  if ((month === 5 && day >= 21) || (month === 6 && day <= 20)) return 'gemeos';
  if ((month === 6 && day >= 21) || (month === 7 && day <= 22)) return 'cancer';
  if ((month === 7 && day >= 23) || (month === 8 && day <= 22)) return 'leao';
  if ((month === 8 && day >= 23) || (month === 9 && day <= 22)) return 'virgem';
  if ((month === 9 && day >= 23) || (month === 10 && day <= 22)) return 'libra';
  if ((month === 10 && day >= 23) || (month === 11 && day <= 21)) return 'escorpiao';
  return 'sagitario';
}

/**
 * Shared hook for São Paulo / Ipiranga live weather and daily horoscope state.
 */
export function useWeatherAndHoroscope() {
  const [weather, setWeather] = useState<WeatherState>({
    temp: 24,
    min: 18,
    max: 27,
    code: 1,
    loaded: false,
  });
  const [selectedSign, setSelectedSign] = useState<string>(() => getSignIdForDate());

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
    const daySeed =
      today.getFullYear() * 366 + today.getMonth() * 31 + today.getDate();
    const signIndex = Math.max(
      0,
      SIGNS.findIndex((s) => s.id === selectedSign)
    );
    return HOROSCOPE_MESSAGES[(daySeed + signIndex) % HOROSCOPE_MESSAGES.length];
  }, [selectedSign]);

  const currentSign = SIGNS.find((s) => s.id === selectedSign) || SIGNS[0];

  return {
    weather,
    weatherInfo,
    selectedSign,
    setSelectedSign,
    currentSign,
    horoscopeText,
  };
}
