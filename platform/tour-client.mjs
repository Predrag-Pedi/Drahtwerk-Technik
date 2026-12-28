// Import map for the isolated practice document only. This module never imports
// the company client, reads credentials or opens a persistent store.
import {memoryClient} from './tour-data.mjs';
const data=window.frameElement?.practice;
if(!data)throw Error('Übung nicht verfügbar.');
export const {api,can,listRecords,readRecord,writeRecord}=memoryClient(data);
export const account={practice:true,permissions:data.permissions,user:{id:'example',name:data.member},company:{id:'example',name:'SchaltBase Demo'}};
export const serverMode=true,companyProfile=()=>({name:'SchaltBase Demo'});
export const addressLines=p=>[p.name],footerLines=addressLines;
export const mayMail=()=>false,rememberDocument=()=>{},savedLabel=()=>'Übung';
export const localScope=()=>'practice:';
export function deleteRecord(){throw Error('In der Übung nicht verfügbar.');}
