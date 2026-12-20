import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {exportCompany} from './export-data.mjs';

process.umask(0o077);
const root=fileURLToPath(new URL('../runtime/',import.meta.url));
const company=process.argv[2];
if(!company)throw Error('Betriebs-ID angeben.');
const folder=exportCompany(process.env.DATABASE_PATH||resolve(root,'platform.sqlite'),company,resolve(process.argv[3]||resolve(root,'exports')));
console.log('Firmenexport erstellt · '+folder);
