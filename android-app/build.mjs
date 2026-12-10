// Gradi www/app.js. Zadanu adresu poslužitelja možete "ugraditi" u aplikaciju:
//   SERVER_URL=https://evidencija.vasa-firma.hr npm run build
import { build } from 'esbuild';
const serverUrl = (process.env.SERVER_URL || '').trim().replace(/\/+$/, '');
await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  format: 'iife',
  target: 'chrome90',
  outfile: 'www/app.js',
  define: { __SERVER_URL__: JSON.stringify(serverUrl) },
  logLevel: 'info',
});
console.log(serverUrl ? `Ugrađena adresa poslužitelja: ${serverUrl}` : 'Adresa poslužitelja nije ugrađena – djelatnik je upisuje pri prvoj prijavi.');
