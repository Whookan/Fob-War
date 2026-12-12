// Copia o jogo (../www) para desktop/www antes de rodar ou empacotar.
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'www');
const dst = path.join(__dirname, 'www');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log('www copiado para', dst);
