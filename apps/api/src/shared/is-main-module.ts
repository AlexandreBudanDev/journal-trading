import { pathToFileURL } from 'node:url'

/** Vrai si le module est le point d'entrée du processus. pathToFileURL garde le test fiable sous Windows. */
export const isMainModule = (moduleUrl: string): boolean =>
  process.argv[1] !== undefined && moduleUrl === pathToFileURL(process.argv[1]).href
