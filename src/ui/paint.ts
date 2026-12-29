import { startupAppearance } from './appearance'
document.documentElement.dataset.theme = startupAppearance().dark ? 'dark' : 'light'
