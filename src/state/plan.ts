/**
 * Which Moshly plan the user is on, and what it unlocks in Tonic.
 *
 * IMPORTANT: Tonic is a static app and all of its code runs in the user's browser, so any check here is a product
 * nudge, not security: someone who edits the page can switch a look on. That is acceptable for a visual option. Anything
 * that costs us money or must be enforced belongs on moshly.io, which already meters AI credits and exports server-side.
 */
export const PLAN_ORDER = ['free', 'solo', 'collective', 'business', 'major'] as const;
export type Plan = (typeof PLAN_ORDER)[number];

/** The plan names the Moshly site uses (functions/api/_plans.js); god and semi_god get major-tier limits there. */
export function normalisePlan(x: unknown): Plan {
  if (x === 'god' || x === 'semi_god') return 'major';
  return (PLAN_ORDER as readonly string[]).includes(x as string) ? (x as Plan) : 'free';
}

export const planAtLeast = (plan: Plan, min: Plan) => PLAN_ORDER.indexOf(plan) >= PLAN_ORDER.indexOf(min);

/** The Complicated look is on every paid plan: Solo is the cheapest, so Solo and above. */
export const COMPLICATED_MIN_PLAN: Plan = 'solo';
export const canUseComplicated = (plan: Plan) => planAtLeast(plan, COMPLICATED_MIN_PLAN);

export type Look = 'simple' | 'complex';
const LOOK_KEY = 'tonic.look.v1';
export function loadLook(plan: Plan): Look {
  try { return localStorage.getItem(LOOK_KEY) === 'complex' && canUseComplicated(plan) ? 'complex' : 'simple'; } catch { return 'simple'; }
}
export function saveLook(look: Look): void { try { localStorage.setItem(LOOK_KEY, look); } catch { /* private mode */ } }

/** What the Complicated chart shows: the spectrogram, the waveform envelope, or both laid over each other. */
export type Layers = 'spectrum' | 'wave' | 'both';
export const LAYERS: readonly Layers[] = ['spectrum', 'wave', 'both'];
const LAYERS_KEY = 'tonic.layers.v1';
/** Spectrum alone by default: the two readings laid over each other look like a glitch until you ask for them. */
export function loadLayers(): Layers {
  try { const v = localStorage.getItem(LAYERS_KEY); return (LAYERS as readonly string[]).includes(v as string) ? (v as Layers) : 'spectrum'; } catch { return 'spectrum'; }
}
export function saveLayers(l: Layers): void { try { localStorage.setItem(LAYERS_KEY, l); } catch { /* private mode */ } }

export const isDevHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h.endsWith('.pages.dev');

/**
 * Sign-in, the same way as the other Moshly apps (see Days): Browshly opens https://tonic.moshly.io/auth/callback?token=<one-time>,
 * the browser trades the token at the hub for the user (`/api/auth/sso/verify`, which returns `user.plan`) and keeps it here.
 * A Moshly login is needed to use Tonic, like every Moshly app (see `signInNeeded`); the plan decides the look.
 */
export const HUB_URL = 'https://moshly.io';
export const USER_KEY = 'tonic.user';
export type MoshlyUser = { id: string; plan?: string };

export function storedUser(): MoshlyUser | null {
  try {
    const u = JSON.parse(localStorage.getItem(USER_KEY) ?? 'null');
    return u && typeof u.id === 'string' && u.id ? u : null;
  } catch { return null; }
}

/** Trade a one-time SSO token for the user and keep it. Returns the user, or null if the token is missing, used or expired. */
export async function signInWithToken(token: string | null, fetchFn: typeof fetch = fetch): Promise<MoshlyUser | null> {
  if (!token) return null;
  try {
    const res = await fetchFn(`${HUB_URL}/api/auth/sso/verify`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
    });
    const data = await res.json().catch(() => null) as { success?: boolean; app?: unknown; user?: { id?: unknown; plan?: unknown } } | null;
    if (!res.ok || !data?.success || data.user?.id == null) return null;
    // The hub says which app the token was issued for; refuse one meant for another app.
    if (data.app !== 'tonic') return null;
    const user: MoshlyUser = { id: String(data.user.id), plan: typeof data.user.plan === 'string' ? data.user.plan : undefined };
    try { localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch { /* private mode: this visit only */ }
    return user;
  } catch { return null; }
}

/**
 * The current plan: the signed-in user's (see above), else "free". On localhost and on Pages previews only, ?plan=<name> wins,
 * to test the looks.
 */
export function getPlan(): Plan {
  try {
    if (typeof location !== 'undefined' && isDevHost(location.hostname)) {
      const q = new URLSearchParams(location.search).get('plan');
      if (q) return normalisePlan(q.toLowerCase());
    }
  } catch { /* no location */ }
  return normalisePlan(storedUser()?.plan?.toLowerCase());
}

/** True when nobody is signed in on this device. Localhost and Pages previews run without an account. */
export function signInNeeded(): boolean {
  try {
    if (typeof location !== 'undefined' && isDevHost(location.hostname)) return false;
  } catch { /* no location */ }
  return storedUser() === null;
}
