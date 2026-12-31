/** Secciones plegables de los paneles. */
export const closed = new Set() // cerradas, por su nombre
export const onScreen = new Set() // las que hay en pantalla
/** Abre las secciones con esos nombres. */
export const openGroups = (titles) => { for (const title of titles) closed.delete(title); for (const show of onScreen) show(titles) }
