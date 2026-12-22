import { DARK_UNTIL_DRAWN, THEME_STORAGE_KEY, type Theme } from './themeInit'

export { THEME_STORAGE_KEY, type Theme } from './themeInit'

export function getStoredTheme(): Theme {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme)
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Storage can be blocked; the choice then lasts until the page reloads.
  }
}

/**
 * Puts a stored dark choice on the page as the app is first drawn, in place of the head's own (themeInit.ts). Light is
 * the default and needs no attribute. Called from the app, not before it: React has then taken over `<html>`.
 */
export function showStoredTheme(): void {
  if (getStoredTheme() === 'dark') document.documentElement.setAttribute('data-theme', 'dark')
  document.getElementById(DARK_UNTIL_DRAWN)?.remove()
}
