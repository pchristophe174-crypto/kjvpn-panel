import type {
  AppSettings,
  RoutingConfig,
  Subscription,
  VlessBackupPayload,
  VlessProfile,
} from '../types/vpn';
import { DEFAULT_ROUTING, DEFAULT_SETTINGS, DEMO_PROFILES } from './defaults';

const STORAGE_KEY = 'veltro_vless_state_v1';

export interface StoredState {
  profiles: VlessProfile[];
  activeProfileId: string | null;
  subscriptions: Subscription[];
  routing: RoutingConfig;
  settings: AppSettings;
}

export function loadStoredState(): StoredState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        profiles: DEMO_PROFILES,
        activeProfileId: DEMO_PROFILES[0].id,
        subscriptions: [],
        routing: DEFAULT_ROUTING,
        settings: DEFAULT_SETTINGS,
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    const profiles =
      Array.isArray(parsed.profiles) && parsed.profiles.length > 0 ? parsed.profiles : DEMO_PROFILES;
    const activeExists = profiles.some((p) => p.id === parsed.activeProfileId);
    return {
      profiles,
      activeProfileId: activeExists ? parsed.activeProfileId! : profiles[0].id,
      subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
      routing: {
        ...DEFAULT_ROUTING,
        ...(parsed.routing || {}),
        apps: Array.isArray(parsed.routing?.apps) ? parsed.routing.apps : DEFAULT_ROUTING.apps,
        customRules: Array.isArray(parsed.routing?.customRules)
          ? parsed.routing.customRules
          : DEFAULT_ROUTING.customRules,
      },
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings || {}),
      },
    };
  } catch {
    return {
      profiles: DEMO_PROFILES,
      activeProfileId: DEMO_PROFILES[0].id,
      subscriptions: [],
      routing: DEFAULT_ROUTING,
      settings: DEFAULT_SETTINGS,
    };
  }
}

export function saveStoredState(state: StoredState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createBackupJson(state: StoredState): string {
  const payload: VlessBackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    profiles: state.profiles,
    activeProfileId: state.activeProfileId,
    subscriptions: state.subscriptions,
    routing: state.routing,
    settings: state.settings,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(raw: string): { state?: StoredState; error?: string } {
  try {
    const parsed = JSON.parse(raw) as Partial<VlessBackupPayload>;
    if (!Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
      return { error: 'Le fichier de sauvegarde ne contient aucun profil VLESS valide.' };
    }
    const activeExists = parsed.profiles.some((p) => p.id === parsed.activeProfileId);
    return {
      state: {
        profiles: parsed.profiles,
        activeProfileId: activeExists ? parsed.activeProfileId! : parsed.profiles[0].id,
        subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
        routing: {
          ...DEFAULT_ROUTING,
          ...(parsed.routing || {}),
        },
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings || {}),
        },
      },
    };
  } catch {
    return { error: 'JSON invalide ou corrompu.' };
  }
}
