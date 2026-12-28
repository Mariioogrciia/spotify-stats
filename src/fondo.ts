// Escuchas en segundo plano: la nube (api/fondo.ts y api/recoger.ts) apunta cada hora lo que suena en tu Spotify,
// aunque no abras Escuchas. Para eso necesita una llave de Spotify propia: se pide con otra entrada (loginFondo) y,
// al volver, se le entrega. Al apagarlo, la nube la olvida.
import { getAccessToken, loginFondo, tomarLlaveFondo } from './auth';
import { hayNube, URL_ADMIN } from './nube';
import { state } from './store';
import { icon } from './ui';

const URL_FONDO = URL_ADMIN.replace(/\/admin$/, '/fondo');

export interface EstadoFondo { disponible: boolean; activo: boolean; caducada?: boolean; alta?: number; visto?: number; total?: number }

async function pedir(metodo: 'GET' | 'PUT' | 'DELETE', cuerpo?: unknown): Promise<Response | null> {
  if (!hayNube()) return null;
  const token = await getAccessToken();
  if (!token) return null;
  try {
    return await fetch(URL_FONDO, {
      method: metodo,
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch {
    return null;
  }
}

let estado: Promise<EstadoFondo | null> | null = null;
/** Cómo está el segundo plano de tu cuenta (null si no se puede saber: sin nube o sin red). */
export function estadoFondo(fresco = false): Promise<EstadoFondo | null> {
  if (!estado || fresco) {
    estado = pedir('GET').then(async (r) => (r?.ok ? ((await r.json()) as EstadoFondo) : null)).catch(() => null);
  }
  return estado;
}

let entregando: Promise<boolean> | null = null;
/** Si se acaba de volver de Spotify con la llave para la nube, se le da. true si quedó activado. */
export function entregarLlave(): Promise<boolean> {
  const llave = tomarLlaveFondo();
  if (!llave) return entregando ?? Promise.resolve(false);
  entregando = (async () => {
    const r = await pedir('PUT', llave);
    if (!r?.ok) return false;
    estado = Promise.resolve((await r.json()) as EstadoFondo);
    // Lo que acaba de apuntar la nube lo trae la próxima sincronización.
    dispatchEvent(new CustomEvent('fondo'));
    return true;
  })();
  return entregando;
}

// Se activa solo una vez por cuenta y dispositivo: si luego lo apagas, no vuelve a encenderse por su cuenta. La clave
// es la «2» porque al pasar la nube a Firestore (22-dic-2026) no pasaron las llaves: así se vuelve a activar una vez.
// Quien lo apaga a mano queda apuntado aparte (`claveNo`) y no se le vuelve a encender aunque cambie la clave.
const claveAuto = (cuenta: string) => `ss.fondo.auto2:${cuenta}`;
const claveNo = (cuenta: string) => `ss.fondo.no:${cuenta}`;

/**
 * Al entrar, si la nube lo ofrece y esta cuenta aún no lo tiene, se activa solo: es otra entrada en Spotify, que
 * ya tiene el permiso y vuelve al momento. true si se ha ido a Spotify (la página se va).
 */
export async function activarSolo(cuenta: string): Promise<boolean> {
  if (!cuenta || !hayNube()) return false;
  try {
    if (localStorage.getItem(claveAuto(cuenta)) || localStorage.getItem(claveNo(cuenta))) return false;
  } catch {
    return false; // sin almacenamiento no se puede recordar: mejor no rebotar cada vez
  }
  const e = await Promise.race([estadoFondo(), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
  if (!e) return false; // sin red o la nube tarda: ya se probará al volver a abrir
  localStorage.setItem(claveAuto(cuenta), String(Date.now()));
  if (!e.disponible || e.activo || e.caducada) return false;
  await loginFondo();
  return true;
}

export async function apagarFondo(cuenta?: string): Promise<void> {
  if (cuenta) try { localStorage.setItem(claveNo(cuenta), String(Date.now())); } catch { /* nada */ }
  await pedir('DELETE');
  estado = Promise.resolve({ disponible: true, activo: false });
  dispatchEvent(new CustomEvent('fondo'));
}

const hace = (t: number) => {
  const min = Math.round((Date.now() - t) / 60_000);
  if (min < 1) return 'ahora mismo';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `hace ${h} h` : `hace ${Math.round(h / 24)} d`;
};

/** El interruptor, en una zona del Historial. Se pinta solo si la nube lo tiene disponible. */
export async function pintarFondo(zona: HTMLElement): Promise<void> {
  await entregando;
  const e = await estadoFondo();
  if (!zona.isConnected) return;
  if (!e?.disponible) { zona.hidden = true; return; }
  zona.hidden = false;
  const texto = e.activo
    ? `<strong>Contando aunque no abras Escuchas.</strong> La nube mira tu Spotify cada hora y apunta lo que suena${e.visto ? `; última vez ${hace(e.visto)}` : ''}.`
    : e.caducada
      ? '<strong>Se dejó de contar en segundo plano:</strong> Spotify retira el permiso a los 6 meses. Vuelve a activarlo para seguir.'
      : 'Si lo activas, la nube de Escuchas mira tu Spotify cada hora y apunta lo que suena, aunque no abras la app. Guarda para ello un permiso de Spotify, cifrado; lo puedes quitar cuando quieras.';
  const nota = e.activo ? ' Se activa solo al entrar; si no lo quieres, quítalo aquí.' : '';
  zona.innerHTML = `<p>${icon('clock')}<span>${texto}${nota}</span></p>
    <button type="button" class="enlace" id="fondo-btn">${e.activo ? 'Dejar de contar en segundo plano' : e.caducada ? 'Volver a activarlo' : 'Contar aunque no abra Escuchas'}</button>`;
  const b = zona.querySelector<HTMLButtonElement>('#fondo-btn')!;
  b.addEventListener('click', async () => {
    b.disabled = true;
    if (e.activo) { await apagarFondo(state.user?.account_id || state.user?.id); void pintarFondo(zona); }
    else await loginFondo();
  });
}
