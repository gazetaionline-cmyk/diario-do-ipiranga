import { Cloud, CloudRain, CloudSun, Sparkles, Sun } from 'lucide-react';
import { SIGNS, useWeatherAndHoroscope } from '../hooks/useWeatherAndHoroscope';

export function WeatherIcon({
  kind,
  className = 'h-5 w-5',
}: {
  kind: 'sun' | 'partly' | 'cloud' | 'rain';
  className?: string;
}) {
  switch (kind) {
    case 'sun':
      return <Sun className={`${className} text-amber-600`} />;
    case 'partly':
      return <CloudSun className={`${className} text-amber-700`} />;
    case 'rain':
      return <CloudRain className={`${className} text-[#1e3a5f]`} />;
    default:
      return <Cloud className={`${className} text-[#486581]`} />;
  }
}

export function WeatherHoroscopeBar() {
  const {
    weather,
    weatherInfo,
    selectedSign,
    setSelectedSign,
    currentSign,
    horoscopeText,
  } = useWeatherAndHoroscope();

  return (
    <section
      aria-label="Previsão do tempo e horóscopo"
      className="mb-6 hidden gap-3 border-b border-[#0f2342]/25 pb-5 sm:grid sm:grid-cols-3"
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
