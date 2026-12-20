import {fileURLToPath} from 'node:url';
import {restoreTest} from './snapshots.mjs';
process.umask(0o077);
if(!process.argv[2])throw Error('Pfad einer Sicherung angeben.');
const counts=await restoreTest(process.argv[2],fileURLToPath(new URL('../runtime/checks',import.meta.url)));
console.log('Testwiederherstellung erfolgreich. Betriebe und Datensätze',counts.companies,counts.records);
