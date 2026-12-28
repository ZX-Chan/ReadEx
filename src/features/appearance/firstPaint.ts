// The initial page can paint before the React module graph has loaded.
// This small, blocking entry only reads local appearance settings.
import { applyTheme, readAppearance, readMode } from './applyTheme';

applyTheme(readMode(), readAppearance(), null, new Date());
performance.mark('readex-theme-ready');
