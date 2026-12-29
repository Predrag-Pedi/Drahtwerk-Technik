import {readCatalog,writeCatalog} from '../platform/catalog-client.mjs';
import {account,serverMode,readRecord,writeRecord} from '../platform/client.mjs';
const db=serverMode?null:new Promise((resolve,reject)=>{const r=indexedDB.open('drahtwerk-offerten',1);r.onupgradeneeded=()=>{r.result.createObjectStore('data');};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
export async function read(key){if(serverMode)return key==='catalog'?readCatalog():readRecord('offers',key,{timeoutMs:15000});const d=await db;return new Promise((resolve,reject)=>{const r=d.transaction('data').objectStore('data').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function write(key,value){if(serverMode)return key==='catalog'?writeCatalog(value):writeRecord('offers',key,value);const d=await db;return new Promise((resolve,reject)=>{const t=d.transaction('data','readwrite');t.objectStore('data').put(value,key);t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}

export const patchOffers=serverMode&&!account?.practice?
 changes=>writeRecord('offers','offers',undefined,undefined,changes):null;
