import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallAppButtonProps {
  compact?: boolean;
}

/**
 * Botão singelo e minimalista para instalar o jornal como aplicativo (PWA).
 * Só aparece quando o navegador permite instalação e o app ainda não está instalado.
 */
export function InstallAppButton({ compact = false }: InstallAppButtonProps) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isIosInstallable, setIsIosInstallable] = useState(false);
  const [showIosTip, setShowIosTip] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

    if (isStandalone) {
      setInstalled(true);
      return;
    }

    const ua = window.navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua);
    const isSafari = /safari/.test(ua) && !/crios|fxios|edgios/.test(ua);
    if (isIos && isSafari) {
      setIsIosInstallable(true);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (installed || (!deferredPrompt && !isIosInstallable)) {
    return null;
  }

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    if (isIosInstallable) {
      setShowIosTip((v) => !v);
    }
  };

  return (
    <div className="relative inline-flex">
      <button
        type="button"
        onClick={handleClick}
        aria-label="Instalar aplicativo"
        title="Instalar Diário do Ipiranga no celular"
        className={
          compact
            ? 'inline-flex items-center justify-center rounded border border-[#0f2342]/25 bg-white/80 p-1.5 text-[#0f2342] transition hover:border-[#0f2342]'
            : 'inline-flex items-center gap-1 rounded border border-[#0f2342]/25 bg-white/80 px-2 py-1 text-[11px] font-semibold text-[#0f2342] transition hover:border-[#0f2342]'
        }
      >
        <Download className="h-3.5 w-3.5 text-amber-800" />
        {!compact && <span>Instalar</span>}
      </button>

      {showIosTip && (
        <div className="absolute top-full right-0 z-50 mt-1.5 w-56 border border-[#0f2342] bg-[#fdfbf3] p-2.5 text-[11px] leading-snug text-[#0f2342] shadow-lg">
          No Safari, toque em <strong>Compartilhar</strong> e depois em{' '}
          <strong>Adicionar à Tela de Início</strong>.
        </div>
      )}
    </div>
  );
}
