export type AiProvider = 'gemini' | 'claude';

export interface AiSettings {
  provider: AiProvider;
  geminiApiKey: string;
  claudeApiKey: string;
  geminiModel: string;
  claudeModel: string;
  /** みんなのAI(サーバー)を使うためのあいことば */
  passcode: string;
}

export const DEFAULT_MODELS: Record<AiProvider, string> = {
  gemini: 'gemini-3.8-flash',
  claude: 'claude-opus-5-5',
};

export const PROVIDER_LABELS: Record<AiProvider, string> = {
  gemini: 'Gemini',
  claude: 'Claude',
};

const STORAGE_KEY = 'omosa_ai_settings_v3';
const V2_STORAGE_KEY = 'omosa_ai_settings_v2';
/** v2 は選ばなくても既定モデルを保存していた。この値のままなら、いまの既定モデルに移す。 */
const V2_DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const LEGACY_MODEL_KEY = 'omosa_ai_model_v1';

const DEFAULT_SETTINGS: AiSettings = {
  provider: 'gemini',
  geminiApiKey: '',
  claudeApiKey: '',
  geminiModel: DEFAULT_MODELS.gemini,
  claudeModel: DEFAULT_MODELS.claude,
  passcode: '',
};

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

export function loadAiSettings(): AiSettings {
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    const raw = current ?? localStorage.getItem(V2_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AiSettings>;
      if (current === null && parsed.geminiModel === V2_DEFAULT_GEMINI_MODEL) parsed.geminiModel = '';
      return {
        provider: parsed.provider === 'claude' ? 'claude' : 'gemini',
        geminiApiKey: str(parsed.geminiApiKey, ''),
        claudeApiKey: str(parsed.claudeApiKey, ''),
        geminiModel: str(parsed.geminiModel, '') || DEFAULT_MODELS.gemini,
        claudeModel: str(parsed.claudeModel, '') || DEFAULT_MODELS.claude,
        passcode: str(parsed.passcode, ''),
      };
    }
    const legacyModel = localStorage.getItem(LEGACY_MODEL_KEY)?.trim();
    if (legacyModel) return { ...DEFAULT_SETTINGS, geminiModel: legacyModel };
  } catch {
    // localStorage が使えない環境では既定値で動かす
  }
  return DEFAULT_SETTINGS;
}

export function saveAiSettings(settings: AiSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    localStorage.removeItem(V2_STORAGE_KEY);
    localStorage.removeItem(LEGACY_MODEL_KEY);
  } catch {
    // 容量超過などは無視する
  }
}

export function apiKeyOf(settings: AiSettings, provider = settings.provider): string {
  return provider === 'claude' ? settings.claudeApiKey : settings.geminiApiKey;
}

export function modelOf(settings: AiSettings, provider = settings.provider): string {
  return provider === 'claude' ? settings.claudeModel : settings.geminiModel;
}
