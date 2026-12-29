// GitHub Pages has no setting for single-page sites. It shows 404.html for any
// address it has no file for, so a copy of the app there makes links like
// /movie/12 open.
import { copyFileSync } from 'node:fs';

copyFileSync('dist/index.html', 'dist/404.html');
