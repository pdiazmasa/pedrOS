/**
 * Bloqueo con Face ID (o huella) de este dispositivo.
 * Tapa la app hasta que el móvil confirma que eres tú; la sesión de Supabase no cambia.
 * Si Face ID falla, se sale cerrando sesión y entrando con la contraseña.
 */
const KEY = 'pedros_lock'
const random = (size) => crypto.getRandomValues(new Uint8Array(size))
const encode = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)))
const decode = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

const stored = () => { try { return localStorage.getItem(KEY) } catch { return null } }

export const isLockOn = () => Boolean(stored())
export const disableLock = () => { try { localStorage.removeItem(KEY) } catch { /* sin almacenamiento no hay bloqueo */ } }

export async function canLock() {
  return Boolean(await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.())
}

export async function enableLock() {
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: 'pedrOS' },
      user: { id: random(16), name: 'pedrOS', displayName: 'pedrOS' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
    },
  })
  localStorage.setItem(KEY, encode(credential.rawId))
}

/** Lanza un error si no se confirma. */
export async function unlock() {
  await navigator.credentials.get({
    publicKey: { challenge: random(32), allowCredentials: [{ type: 'public-key', id: decode(stored()), transports: ['internal'] }], userVerification: 'required', timeout: 60000 },
  })
}
