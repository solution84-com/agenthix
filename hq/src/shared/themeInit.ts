export type Theme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'agenthix-theme'

/** The id of the style that keeps the empty page dark until the app is drawn. */
export const DARK_UNTIL_DRAWN = 'dark-until-drawn'

/**
 * Run in the page's head, before anything is painted. The page arrives empty and light, and React takes it over expecting
 * the `<html>` that was sent: an attribute set on it before then is reported as a mismatch. So a stored dark choice only
 * adds a style to the head, where React passes over what it did not write; `showStoredTheme` puts the theme in its place.
 */
const SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})==="dark"){const s=document.createElement("style");s.id=${JSON.stringify(DARK_UNTIL_DRAWN)};s.textContent=":root{color-scheme:dark!important}body{background:Canvas!important}";document.head.append(s)}}catch{}`

/**
 * Vite's part of it (`vite.config.ts`): the script goes into the finished page, not into the head Wasp renders, where
 * React would compare it with the first script Vite adds in development and report that.
 */
export const storedThemePlugin = () => ({
  name: 'agenthix:stored-theme',
  transformIndexHtml: () => [{ tag: 'script', children: SCRIPT, injectTo: 'head-prepend' as const }],
})
