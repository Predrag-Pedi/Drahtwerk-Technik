const inbox='info@schaltbase.ch';

// Only the server can select the SMTP account and the destination. Visitor
// data is plain text, except for the single validated Reply-To mailbox.
export function demoMailer(env=process.env,createTransport){
 const user=env.SCHALTBASE_DEMO_SMTP_USER?.trim()||inbox;
 const pass=env.SCHALTBASE_DEMO_SMTP_PASSWORD;
 if(!pass||!pass.trim())return null;
 const options={
  host:'mail.infomaniak.com',port:465,secure:true,auth:{user,pass},
  connectionTimeout:8000,greetingTimeout:8000,socketTimeout:15000,
  disableFileAccess:true,disableUrlAccess:true
 };
 let transport;
 return async ({company,email,message})=>{
  // Keep the public form and fallback inbox available during package updates.
  if(!transport){
   const open=createTransport||(await import('nodemailer')).default.createTransport;
   transport=open(options);
  }
  const heading=message.startsWith('Offertanfrage aus der Demo\n\n')?'Offertanfrage':'Demo-Anfrage';
  const result=await transport.sendMail({
   envelope:{from:user,to:[inbox]},
   from:{name:'SchaltBase',address:user},to:{address:inbox},
   replyTo:{address:email},subject:'Neue '+heading+' über SchaltBase',
   text:[heading+' über schaltbase.ch','','Firma: '+company,'E-Mail: '+email,'',message].join('\n')
  });
  if(!result.accepted?.some(address=>address.toLowerCase()===inbox))throw Error('Mail wurde nicht angenommen.');
 };
}
