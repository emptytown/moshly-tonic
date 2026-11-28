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

/** The Complicated waveform look needs this plan or higher. */
export const COMPLICATED_MIN_PLAN: Plan = 'solo';
export const canUseComplicated = (plan: Plan) => planAtLeast(plan, COMPLICATED_MIN_PLAN);

export type Look = 'simple' | 'complex';
const LOOK_KEY = 'tonic.look.v1';
export function loadLook(plan: Plan): Look {
  try { return localStorage.getItem(LOOK_KEY) === 'complex' && canUseComplicated(plan) ? 'complex' : 'simple'; } catch { return 'simple'; }
}
export function saveLook(look: Look): void { try { localStorage.setItem(LOOK_KEY, look); } catch { /* private mode */ } }

const isDevHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h.endsWith('.pages.dev');

/**
 * The current plan. Until the Moshly shell or SSO hands the app a verified plan (the hub's SSO verify returns user.plan),
 * the app runs as "free". On localhost and on Pages previews only, ?plan=solo lets us test the paid look.
 */
export function getPlan(): Plan {
  try {
    if (typeof location !== 'undefined' && isDevHost(location.hostname)) {
      const q = new URLSearchParams(location.search).get('plan');
      if (q) return normalisePlan(q);
    }
    const v = sessionStorage.getItem('moshly.plan');
    if (v) return normalisePlan(v);
  } catch { /* storage unavailable */ }
  return 'free';
}

/** The only page allowed to tell us the plan: Browshly, the Moshly frame, on moshly.io. */
export const HUB_ORIGIN = 'https://moshly.io';

/**
 * Browshly knows who is signed in, so it can hand the plan to the app it frames:
 * `window.postMessage({ type: 'moshly:plan', plan: 'solo' }, '<app origin>')`. We accept it only from the hub's origin and from the
 * parent window itself, and read it as a plan name (anything unknown is "free"). Returns null for any other message.
 * Still a product nudge, not security (see the note at the top of this file).
 */
export function planFromMessage(e: { origin: string; source: unknown; data: unknown }, parent: unknown): Plan | null {
  if (e.origin !== HUB_ORIGIN || e.source !== parent || parent == null) return null;
  const d = e.data as { type?: unknown; plan?: unknown } | null;
  if (!d || typeof d !== 'object' || d.type !== 'moshly:plan') return null;
  return normalisePlan(typeof d.plan === 'string' ? d.plan.toLowerCase() : d.plan);
}

export function rememberPlan(plan: Plan): void { try { sessionStorage.setItem('moshly.plan', plan); } catch { /* storage unavailable */ } }
