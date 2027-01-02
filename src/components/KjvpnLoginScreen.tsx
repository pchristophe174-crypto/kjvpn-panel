import { FormEvent, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import kjvpnGlobeIcon from '../assets/images/kjvpn_icon_globe_1798549342280.jpg';
import { getKjvpnApiBase, isLiveKjvpnDomain, kjvpnLogin, type KjvpnAuthUser } from '../lib/kjvpnApi';

interface KjvpnLoginScreenProps {
  onAuthenticated: (user: KjvpnAuthUser) => void;
}

export function KjvpnLoginScreen({ onAuthenticated }: KjvpnLoginScreenProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isLiveDomain = isLiveKjvpnDomain();

  const apiHost = (() => {
    try {
      return new URL(getKjvpnApiBase()).host;
    } catch {
      return 'kjvpn.kjfbtech.xyz:8443';
    }
  })();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const result = await kjvpnLogin(identifier, password);
    setLoading(false);
    if (!result.user) {
      setError(result.error || 'Identifiants invalides.');
      return;
    }
    onAuthenticated(result.user);
  };

  return (
    <div className="min-h-screen bg-[#0B0F14] text-[#F1F5F9] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-3">
          <div className="mx-auto w-16 h-16 rounded-2xl overflow-hidden border border-[#10B981]/40 bg-[#0D1219]">
            <img
              src={kjvpnGlobeIcon}
              alt="KJVPN"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#F1F5F9]">KJVPN Panel</h1>
            <p className="text-xs text-[#94A3B8] mt-1">
              Connexion sécurisée — Super Admin, Sous-Admin &amp; Revendeur
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-[#121821] border border-[#1E293B] p-6 space-y-4"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="kjvpn-login-id"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Email ou nom d’utilisateur
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="kjvpn-login-id"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="ex. admin@kjfbtech.xyz"
                className="w-full h-11 pl-10 pr-3 rounded-lg bg-[#0D1219] border border-[#1E293B] focus:border-[#10B981] focus:outline-none text-sm text-[#F1F5F9] placeholder:text-[#475569]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="kjvpn-login-pwd"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Mot de passe
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="kjvpn-login-pwd"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-11 pl-10 pr-10 rounded-lg bg-[#0D1219] border border-[#1E293B] focus:border-[#10B981] focus:outline-none text-sm text-[#F1F5F9] placeholder:text-[#475569]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-[#64748B] hover:text-[#CBD5E1]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-[#2B1215] border border-[#EF4444]/40 px-3 py-2.5 text-xs text-[#FCA5A5]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-lg bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-[#04130E] font-semibold text-sm transition-colors"
          >
            {loading ? 'Connexion en cours…' : 'Se connecter'}
          </button>

          {!isLiveDomain && (
            <div className="pt-2 space-y-2 border-t border-[#1E293B]">
              <button
                type="button"
                onClick={() =>
                  onAuthenticated({
                    id: 'preview-admin',
                    email: 'admin@kjfbtech.xyz',
                    nom: 'Aperçu KJVPN',
                    role: 'admin',
                    rawRole: 'super_admin',
                    isPreview: true,
                  })
                }
                className="w-full h-10 rounded-lg border border-[#334155] hover:border-[#10B981]/60 bg-[#0D1219] text-[#E2E8F0] hover:text-[#10B981] font-medium text-xs transition-colors"
              >
                Ouvrir en mode aperçu (test)
              </button>
              <p className="text-[11px] text-[#94A3B8] text-center leading-relaxed">
                Depuis AI Studio, les cookies du VPS sont bloqués par le navigateur. Utilisez
                l’aperçu pour tester vos modifications avant la mise en ligne.
              </p>
            </div>
          )}

          <div className="pt-2 border-t border-[#1E293B] flex items-center justify-center gap-1.5 text-[11px] text-[#64748B]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
            <span>
              Serveur vérifié : <span className="font-mono text-[#94A3B8]">{apiHost}</span>
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}
