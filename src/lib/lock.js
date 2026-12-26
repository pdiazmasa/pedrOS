/**
 * Face ID para una pantalla, en este iPhone. Tapa la pantalla y no carga sus datos hasta que el móvil
 * confirma que eres tú; la sesión de Supabase no cambia. En otros dispositivos no se pide.
 * Si Face ID falla, se sale cerrando sesión y entrando con la contraseña.
 */
const KEY = 'pedros_finance_lock'
const random = (size) => crypto.getRandomValues(new Uint8Array(size))
const encode = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)))
const decode = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

const stored = () => { try { return localStorage.getItem(KEY) } catch { return null } }

export const isEnrolled = () => Boolean(stored())
export const forgetLock = () => { try { localStorage.removeItem(KEY) } catch { /* sin almacenamiento no hay nada que borrar */ } }

export const IS_IPHONE = /iPad|iPhone|iPod/.test(navigator.userAgent)
export async function canLock() {
  return Boolean(await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.())
}

export async function enroll() {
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

const ask = (signal) => navigator.credentials.get({
  signal,
  publicKey: { challenge: random(32), allowCredentials: [{ type: 'public-key', id: decode(stored()), transports: ['internal'] }], userVerification: 'required', timeout: 60000 },
})
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Pide Face ID y lanza un error si no se confirma.
 * Con `auto` se pide sin tocar nada: el iPhone lo rechaza al momento si la app aún no tiene el foco,
 * así que se espera a tenerlo y se reintenta. Si tarda en fallar, es que lo has cancelado tú.
 */
export async function unlock({ auto = false, signal } = {}) {
  for (let tries = 1; ; tries++) {
    if (auto) {
      for (let i = 0; i < 30 && !(document.visibilityState === 'visible' && document.hasFocus()); i++) {
        window.focus()
        await wait(100)
      }
    }
    signal?.throwIfAborted()
    const started = performance.now()
    try {
      return await ask(signal)
    } catch (error) {
      if (!auto || signal?.aborted || tries === 5 || performance.now() - started > 500) throw error
      await wait(300)
    }
  }
}
