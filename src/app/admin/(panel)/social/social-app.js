// @ts-nocheck
/* Admin → Social, the front end. A port of the Giles CMS social section (D Giles Ltd, Oct 2026): the same plain-JS
   rendering into one element, with helpers for this site. "Books" are our courses and workshops (BOOT.items). */
export function mountSocial(app, BOOT){
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const state={books:BOOT.items||[]};
/* 20 Dec (Social upgrade §4, house rule): *asterisks* in words set on a picture are drawn in the font's real italic;
   in post text for Facebook, Instagram, LinkedIn, X, Threads and Bluesky the asterisks are taken out (they can't show italics) */
const unStar=t=>String(t==null?'':t).replace(/\*([^*\n]+)\*/g,'$1').replace(/==([^=\n]+)==/g,'$1').replace(/__([^_\n]+)__/g,'$1');
let kitItalP=null;function kitItal(){if(!kitItalP)kitItalP=new Promise(ok=>{let l=document.getElementById('ose-jost-ital');if(l){ok();return}l=document.createElement('link');l.id='ose-jost-ital';l.rel='stylesheet';l.href='https://fonts.googleapis.com/css2?family=Jost:ital,wght@1,400;1,500;1,600&display=swap';l.onload=()=>ok();l.onerror=()=>ok();document.head.appendChild(l);setTimeout(ok,4000)});return kitItalP}
const bookById=id=>state.books.find(b=>b.id===id)||null;
const emSiteBase=()=>BOOT.base+'/';
const emAbs=p=>!p?'':/^(https?:|data:|blob:)/.test(p)?p:BOOT.base+p;
function fmtDate(d,long){if(!d)return '';const x=new Date(String(d).length<=10?d+'T12:00:00':d);if(isNaN(x))return '';return x.toLocaleDateString('en-GB',{day:'numeric',month:long?'long':'short',year:'numeric'})}
function fmtStamp(s){if(!s)return '';const x=new Date(s);if(isNaN(x))return '';return x.toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}
let toastT=0;function toast(m){let t=document.getElementById('soc-toast');if(!t){t=document.createElement('div');t.id='soc-toast';t.className='soc-toast';t.setAttribute('role','status');t.setAttribute('aria-live','polite');document.body.appendChild(t)}t.textContent=m;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),4000)}
async function api(action,body,isForm){
  const opt=body===undefined?{credentials:'same-origin'}:{method:'POST',credentials:'same-origin',body:isForm?body:JSON.stringify(body),headers:isForm?{}:{'content-type':'application/json'}};
  let r;try{r=await fetch('/admin/social-api?action='+action,opt)}catch(_){throw new Error('Couldn’t reach the server. Check the connection and try again.')}
  const j=await r.json().catch(()=>({error:r.status===401?'Sign in to the admin again.':'Unexpected reply ('+r.status+')'}));
  if(!r.ok||j.error)throw new Error(j.error||('Error '+r.status));return j}
/* pictures for posting: made into JPEGs in the browser, then kept on the server for Facebook and Instagram to fetch */
function socBlob(cv,q){return new Promise((ok,no)=>cv.toBlob(b=>b?ok(b):no(new Error('Couldn’t make the picture.')),'image/jpeg',q||.9))}
async function socFileJpeg(f){
  if(!/^image\/(jpeg|png|webp|gif)$/.test(f.type))throw new Error('Choose a JPEG, PNG or WebP picture.');
  if(f.size>20*1024*1024)throw new Error('That picture is over 20MB.');
  const u=URL.createObjectURL(f);try{const im=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error('That picture couldn’t be read.'));i.src=u});
    const s=Math.min(1,2000/Math.max(im.naturalWidth,im.naturalHeight)),cv=document.createElement('canvas');cv.width=Math.round(im.naturalWidth*s);cv.height=Math.round(im.naturalHeight*s);
    const x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.drawImage(im,0,0,cv.width,cv.height);return await socBlob(cv,.9)}finally{URL.revokeObjectURL(u)}}
/** The picture as Instagram takes it (a JPEG between 4:5 and 1.91:1): on a coloured card (4:5 or square), or as it is, padded only if its shape won't do. */
async function socPrep(src,frame,bg){
  const im=await kitLoadImg(emAbs(src)).catch(()=>{throw new Error('That picture couldn’t be loaded.')});
  const w=im.naturalWidth,h=im.naturalHeight,r=w/Math.max(1,h);
  if(/^\/social-img\//.test(src)&&frame==='none'&&r>=.8&&r<=1.91)return src;
  const cv=document.createElement('canvas'),x=cv.getContext('2d');
  if(frame==='none'&&r>=.8&&r<=1.91){cv.width=Math.min(1440,w);cv.height=Math.round(cv.width/r);x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.drawImage(im,0,0,cv.width,cv.height)}
  else{if(frame==='none'){frame=r<.8?'4:5':'1.91:1';bg=bg||'#FFFFFF'}
    const [cw,ch]=frame==='1:1'?[1080,1080]:frame==='1.91:1'?[1440,754]:[1080,1350];cv.width=cw;cv.height=ch;
    x.fillStyle=/^#[0-9a-f]{6}$/i.test(bg||'')?bg:'#F3F4FA';x.fillRect(0,0,cw,ch);
    const pad=Math.round(Math.min(cw,ch)*.12),s=Math.min((cw-2*pad)/w,(ch-2*pad)/h),nw=Math.round(w*s),nh=Math.round(h*s),px=Math.round((cw-nw)/2),py=Math.round((ch-nh)/2);
    x.save();x.shadowColor='rgba(0,0,0,.25)';x.shadowBlur=Math.round(nw*.06);x.shadowOffsetY=Math.round(nw*.03);x.fillStyle='#fff';x.fillRect(px,py,nw,nh);x.restore();x.drawImage(im,px,py,nw,nh)}
  const fd=new FormData();fd.append('file',await socBlob(cv,.9),'post.jpg');return (await api('upload',fd,true)).path}
/* the Anthropic key for the AI searches, in the Connect to Social pop-up */
function socAiCard(){const a=(SOC.cfg||{}).ai||{};
  return `<form class="em-card so-conn so-ai" id="aiForm" novalidate><b>AI searches (Upcoming moments)</b>
    <p class="hint" style="margin:0">Claude searches the web for timely hooks for posts: birthdays and anniversaries, awareness days and exam dates. It needs an Anthropic API key from <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a>. Each search uses a little API credit.</p>
    <div class="so-row"><div class="field"><label for="aiKey">API key ${a.hasKey?`<span class="hint">saved (ends ${esc(a.keyEnd)}). Leave empty to keep it.</span>`:''}</label><input id="aiKey" name="anthropic-api-key" type="password" autocomplete="new-password" data-lpignore="true" data-1p-ignore placeholder="sk-ant-…"></div></div>
    <details class="so-adv"${a.model?' open':''}><summary>Claude model (optional)</summary><div class="field"><label for="aiModel">Model</label><input id="aiModel" autocomplete="off" data-lpignore="true" data-1p-ignore value="${esc(a.model||'')}" placeholder="claude-sonnet-5-5"><span class="hint">Leave empty for the default.</span></div></details>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn solid small" type="submit">Save</button>${a.hasKey?'<button class="linkbtn" type="button" data-so-ai="forget" style="margin-left:auto">Remove the key</button>':''}<span class="hint" id="aiMsg" role="alert"></span></div></form>`}
app.addEventListener('submit',async e=>{if(e.target.id!=='aiForm')return;e.preventDefault();const m=document.getElementById('aiMsg');m.textContent='Saving…';
  try{await api('aiconfig',{key:document.getElementById('aiKey').value.trim(),model:document.getElementById('aiModel').value.trim()});SOC.cfg=await api('metaconfig');KIT.ai=!!(SOC.cfg.ai||{}).hasKey;toast('Saved. The AI searches are switched on.');socPaint()}catch(err){m.textContent=err.message}});
app.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-so-ai]');if(!t)return;
  if(t.dataset.sure!=='1'){t.dataset.sure='1';t.textContent='Remove for good?';return}
  try{await api('aiconfig',{forget:true});SOC.cfg=await api('metaconfig');KIT.ai=false;toast('Key removed');socPaint()}catch(err){toast(err.message)}});
/* ---------- Social: post to the Facebook Page and Instagram ---------- */
const SOC={cfg:null,posts:null,err:'',setup:false,c:null,confirm:null,busy:false};
const SOC_BG=[['#F3F4FA','Mist'],['#FFFFFF','White'],['#0F1747','Navy'],['#E3CD4B','Mustard']];
async function socLoad(stats){SOC.err='';try{const [a,b,c]=await Promise.all([api('metaconfig'),api('socialposts'+(stats?'&stats=1':'')),api('socialplan').catch(()=>({plan:[]}))]);SOC.cfg=a;SOC.posts=b.posts||[];KIT.plan=c.plan||[];KIT.moments=c.moments||KIT.moments||null;KIT.sources=c.sources||KIT.sources||[];if(KIT.pendingMoment){const s=((KIT.moments||{}).items||[]).find(x=>x.id===KIT.pendingMoment),bk=s&&bookById(s.bookId);KIT.pendingMoment=null;if(bk){kitOpenMoment(bk,s)}else{SOC.drawer=true;setTimeout(()=>toast('That moment is no longer on the list'),300)}}KIT.handles=c.handles||{};KIT.ai=!!c.ai;if(c.template&&JSON.stringify(kitMigrate(c.template))!==JSON.stringify(KIT.tpl)){KIT.tpl=kitMigrate(c.template);KIT.pics={}}}catch(e){SOC.err=e.message;SOC.posts=SOC.posts||[]}SOC.loading=false;socPaint()}
function socView(){if(SOC.posts===null&&!SOC.loading){SOC.loading=true;setTimeout(()=>socLoad(true))}return `<div id="soc">${socInner()}</div>`}
function socPaint(){const el=document.getElementById('soc');if(el)el.innerHTML=socInner()}
function socBoot(){const q=new URLSearchParams(location.search);if(q.has('kit')&&!q.has('social')){const id=q.get('kit');if(bookById(id))KIT.book=id}if(!q.has('social'))return;const what=q.get('social'),mid=q.get('m');history.replaceState(null,'',location.pathname);SOC.posts=null;

  if(what==='moments'){SOC.drawer=!mid&&BOOT.view!=='moments';KIT.pendingMoment=mid||null}
  if(what==='compose'){const img=q.get('img')||'',t=(q.get('text')||'').slice(0,3000),it=q.has('igtext')?(q.get('igtext')||'').slice(0,2200):t;SOC.c=socNew({image:/^\/social-img\/[0-9a-f-]{36}\.jpg$/.test(img)?img:'',text:t,igText:it,same:it===t,frame:'none'});setTimeout(()=>window.scrollTo(0,0),50)}
  if(what==='newcourse'){SOC.c=socNew({ig:true});SOC.pickCourse=true}
  if(what==='connected')setTimeout(()=>toast('Facebook connected'),400)}
const socNew=(o)=>Object.assign({bookId:'',text:'',igText:'',same:true,link:'',image:'',images:null,frame:'4:5',bg:'#F3F4FA',fb:true,ig:true,when:'now',at:''},o||{});
function socFromBook(b){const lines=[b.title+(b.subtitle?' ('+b.subtitle+')':''),b.summary||'',b.partner?`Taught by ${b.partner}.`:'',b.status==='next'&&b.pubDate?`Starts ${kitMonth(b.pubDate)}.`:b.status==='workshop'&&b.pubDate?`On ${fmtDate(b.pubDate,true)}.`:''].filter(Boolean);
  return {bookId:b.id,text:lines.join('\n\n'),link:kitLink(b,'facebook'),image:b.cover||'',bg:b.tileColor||'#F3F4FA'}}
const socTags=t=>(String(t).match(/(^|\s)#\w/gu)||[]).length;
const socImgSrc=p=>p?emAbs(p):'';

function socConnCard(){
  const c=SOC.cfg;if(!c)return '';
  if((SOC.setup||!c.hasApp)&&c.canEdit){
    return `<form class="em-card so-conn" id="metaForm" novalidate><b>Connect Facebook and Instagram</b>
      <ol class="so-steps">
        <li>Go to <a href="https://developers.facebook.com/apps" target="_blank" rel="noopener">developers.facebook.com/apps</a> (log in as someone who manages the OH-SO ED Facebook Page) and create an app. Choose <i>Other</i>, then <i>Business</i>.</li>
        <li>Add the product <b>Facebook Login</b>. Under its Settings, paste this into <b>Valid OAuth Redirect URIs</b> and save:<div class="so-copy"><code>${esc(c.redirectUri)}</code><button class="linkbtn" type="button" data-so="copyuri">Copy</button></div></li>
        <li>Make sure the Instagram account is a <b>Business</b> (or Creator) account and is linked to the Facebook Page (Instagram app › Settings › Accounts Centre).</li>
        <li>From <b>App settings › Basic</b>, copy the App ID and App Secret into the boxes below.</li>
      </ol>
      <div class="so-row"><div class="field"><label for="mtId">App ID</label><input id="mtId" name="meta-app-id" inputmode="numeric" autocomplete="off" data-lpignore="true" data-1p-ignore placeholder="e.g. 1234567890123456" value="${esc(c.appId||'')}"></div>
      <div class="field"><label for="mtSec">App Secret ${c.hasApp?'<span class="hint">saved. Leave empty to keep it.</span>':''}</label><input id="mtSec" name="meta-app-secret" type="password" autocomplete="new-password" data-lpignore="true" data-1p-ignore placeholder="32 letters and numbers"></div></div>
      <details class="so-adv"${c.configId?' open':''}><summary>Using “Facebook Login for Business”?</summary><div class="field"><label for="mtCfg">Configuration ID</label><input id="mtCfg" inputmode="numeric" autocomplete="off" value="${esc(c.configId||'')}"><span class="hint">Only if your app uses Facebook Login for Business: create a configuration with the Page and Instagram permissions and paste its ID here. Otherwise leave it empty.</span></div></details>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn solid small" type="submit">Save and continue</button>${c.hasApp?'<button class="linkbtn" type="button" data-so="setupcancel">Cancel</button><button class="linkbtn" type="button" data-so="forget" style="margin-left:auto">Remove the app</button>':''}<span class="hint" id="mtMsg" role="alert"></span></div></form>`}
  if(!c.hasApp)return `<div class="em-card so-conn"><b>Facebook and Instagram</b><p class="hint" style="margin:0">Not connected yet. Ask an admin to connect the OH-SO ED Page.</p></div>`;
  if(!c.connected)return `<div class="em-card so-conn"><b>Facebook and Instagram</b><p class="hint" style="margin:0">${c.canEdit?'The app is set up. Now log in with Facebook and give it access to the OH-SO ED Page and its Instagram account.':'Not connected yet. Ask an admin to connect the OH-SO ED Page.'}</p>${c.canEdit?`<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><a class="btn solid small so-fbbtn" href="/admin/social-api?action=metalogin">Connect with Facebook</a><button class="linkbtn" type="button" data-so="setup">Change app details</button></div>`:''}</div>`;
  const pages=c.pages||[];
  return `<div class="em-card so-conn on"><div class="so-acct">${c.page.picture?`<img src="${esc(c.page.picture)}" alt="">`:''}<div><b>${esc(c.page.name)}</b> <span class="pill sub-subscribed">Facebook connected</span><br>${c.ig?`<span class="hint">Instagram <b>@${esc(c.ig.username)}</b> <span class="pill sub-subscribed">Connected</span></span>`:'<span class="hint">No Instagram business account is linked to this Page, so only Facebook is available. Link it in Instagram › Accounts Centre, then reconnect.</span>'}</div></div>
    ${c.canEdit?`<div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">${pages.length>1?`<label class="hint" style="display:flex;gap:6px;align-items:center">Post as <select id="soPage">${pages.map(p=>`<option value="${esc(p.id)}"${p.id===c.page.id?' selected':''}>${esc(p.name)}${p.ig?' + @'+esc(p.ig):''}</option>`).join('')}</select></label>`:''}<a class="linkbtn" href="/admin/social-api?action=metalogin">Reconnect</a><button class="linkbtn" type="button" data-so="setup">Change app</button><button class="linkbtn" type="button" data-so="disconnect" style="margin-left:auto">Disconnect</button></div>`:''}
    <p class="hint" style="margin:0;font-size:13px">Connected${c.by?' by '+esc(c.by):''}${c.at?' on '+esc(fmtStamp(c.at)):''}.</p></div>`}

/* ---- In-situ preview (23 Nov): a lifelike mock-up of the post as it shows in the Facebook or Instagram feed, between other
   posts, on a phone or a computer, in the app's light or dark look. Nothing is sent anywhere. ---- */
const PV={pl:'facebook',device:'phone',theme:'light'};
function pvRich(t){return esc(t||'').replace(/(https?:\/\/[^\s<]+)/g,'<span class="pv-a">$1</span>').replace(/(^|\s)(#[\p{L}\p{N}_]+|@[\w.]+)/gu,'$1<span class="pv-a">$2</span>').replace(/\n/g,'<br>')}
function pvImg(src,n,ig){return src?`<div class="pv-media"><img src="${esc(src)}" alt="" data-pv-r>${n>1?`<span class="pv-n">${ig?'1/'+n:'+'+(n-1)}</span>`:''}</div>`:''}
function pvFb(f,page){const host=(String(f.link||'').match(/^https?:\/\/([^/]+)/)||[])[1]||'';
  const card=!f.media&&f.link?`<div class="pv-link"><div class="pv-lkimg"></div><div class="pv-lktxt"><span>${esc(host)}</span><b>${esc(f.linkTitle||f.link)}</b></div></div>`:'';
  return `<article class="pv-post"><header>${page.picture?`<img src="${esc(page.picture)}" alt="">`:'<i></i>'}<div><b>${esc(page.name||'OH-SO ED')}</b><span>${esc(f.when||'Just now')} · Public</span></div><em aria-hidden="true">···</em></header>
    <div class="pv-txt" data-pv-clamp style="--l:${PV.device==='phone'?3:5}">${pvRich(f.text)}</div><button type="button" class="pv-more" data-pv-more hidden>See more</button>${f.media||''}${card}
    <div class="pv-counts"><span>0 reactions</span><span>0 comments</span></div><footer><span>Like</span><span>Comment</span><span>Share</span></footer></article>`}
function pvIg(g,user){return `<article class="pv-post"><header>${user.picture?`<img src="${esc(user.picture)}" alt="">`:'<i></i>'}<div><b>${esc(user.username||'ohsoed')}</b></div><em aria-hidden="true">···</em></header>
    ${g.media||'<div class="pv-noimg">Instagram needs a picture</div>'}<footer class="ig"><span>♡</span><span>◯</span><span>➤</span><span class="pv-save">▢</span></footer>
    <div class="pv-txt" data-pv-clamp style="--l:2"><b>${esc(user.username||'ohsoed')}</b> ${pvRich(g.text)}</div><button type="button" class="pv-more" data-pv-more hidden>more</button><p class="pv-when">${esc(g.when||'Just now')}</p></article>`}
/** o: {fb:{text,media,link,linkTitle,when}|null, ig:{text,media,when}|null} */
function pvView(o){const cfg=SOC.cfg||{};const pls=[o.fb&&['facebook','Facebook'],o.ig&&['instagram','Instagram']].filter(Boolean);
  if(!pls.length)return '<p class="hint">Choose Facebook or Instagram to see a preview.</p>';
  const pl=pls.some(x=>x[0]===PV.pl)?PV.pl:pls[0][0];
  const seg=(k,opts,cur)=>`<div class="em-seg">${opts.map(([v,l])=>`<button type="button" data-pv-set="${k}" data-v="${v}" aria-pressed="${cur===v}">${l}</button>`).join('')}</div>`;
  const ghost=top=>`<div class="pv-ghost${top?' top':''}" aria-hidden="true">${top?'':'<header><i></i><b></b></header>'}<s></s><s></s>${top?'<footer><b></b><b></b><b></b></footer>':'<div class="pv-gimg"></div>'}</div>`;
  const post=pl==='facebook'?pvFb(o.fb,cfg.page||{}):pvIg(o.ig,cfg.ig||{});
  setTimeout(pvFit);
  return `<div class="pv-ctl">${pls.length>1?seg('pl',pls,pl):''}${seg('device',[['phone','Phone'],['desktop','Computer']],PV.device)}${seg('theme',[['light','Light'],['dark','Dark']],PV.theme)}</div>
    <div class="pv pv-${pl} pv-${PV.device} pv-${PV.theme}"><div class="pv-bar" aria-hidden="true"><b></b><i></i><i></i><i></i></div><div class="pv-feed">${ghost(true)}${post}${ghost(false)}</div></div>
    <p class="hint pv-note">${pl==='facebook'?'Facebook shortens long posts with “See more” (about 3 lines on a phone, 5 on a computer), so the first line has to do the work. Press See more to open it.':'Instagram shows the first 2 lines of the caption before “more”. Links in captions can’t be clicked.'} A mock-up: Facebook and Instagram change their look from time to time.</p>`}
function pvFit(){document.querySelectorAll('[data-pv-clamp]').forEach(el=>{const b=el.nextElementSibling;if(!b||!b.matches('[data-pv-more]'))return;b.hidden=el.classList.contains('open')||el.scrollHeight<=el.clientHeight+2});
  document.querySelectorAll('img[data-pv-r]').forEach(i=>{if(i.complete&&i.naturalWidth)pvRatio(i)})}
function pvRatio(i){const r=i.naturalWidth/i.naturalHeight;if(r)i.style.aspectRatio=String(Math.min(1.91,Math.max(.8,r)))}
app.addEventListener('load',e=>{if(e.target&&e.target.matches&&e.target.matches('img[data-pv-r]'))pvRatio(e.target)},true);
app.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-pv-set],[data-pv-more]');if(!t)return;
  if(t.dataset.pvMore!==undefined){const x=t.previousElementSibling;if(x)x.classList.add('open');t.hidden=true;return}
  PV[t.dataset.pvSet]=t.dataset.v;pvRepaint()});
function pvRepaint(){if(SOC.c&&document.getElementById('soPrev'))socPaintPrev();if(document.getElementById('kitPv'))kitPvPaint()}
function socPrevImg(c,forIg){
  if(!c.image)return '';const src=socImgSrc(c.image);
  if(c.images&&c.images.length>1)return `<div class="so-raw so-car"><img src="${esc(src)}" alt=""><span class="so-carn">1/${c.images.length}</span><div class="so-dots">${c.images.map((_,i)=>`<i${i?'':' class="on"'}></i>`).join('')}</div></div>`;
  if(c.frame==='none')return `<div class="so-raw"><img src="${esc(src)}" alt="" data-so-ratio></div>`;
  return `<div class="so-frame" style="aspect-ratio:${c.frame==='1:1'?'1/1':'4/5'};background:${esc(c.bg)}"><img src="${esc(src)}" alt=""></div>`}
function socPreviews(){
  const c=SOC.c,cfg=SOC.cfg||{};const igT=c.same?c.text:c.igText;
  const media=c.image?(c.frame==='none'&&!(c.images&&c.images.length>1)?pvImg(socImgSrc(c.image)):socPrevImg(c)):'';
  const when=c.when==='later'&&c.at?fmtStamp(c.at):'Just now';
  const fbText=c.text+(c.image&&c.link&&!c.text.includes(c.link)?'\n\n'+c.link:'');
  return pvView({fb:c.fb?{text:fbText,media,link:c.link,linkTitle:c.bookId?(bookById(c.bookId)||{}).title||'':'',when}:null,ig:c.ig&&(cfg.ig||!cfg.connected)?{text:igT,media,when}:null})}
function socCounts(){const c=SOC.c,t=c.same?c.text:c.igText,n=t.length,h=socTags(t);return c.ig?`Instagram caption: <b class="${n>2200?'so-over':''}">${n.toLocaleString('en-GB')}</b> / 2,200 · hashtags <b class="${h>30?'so-over':''}">${h}</b> / 30`:''}
const SOC_PURPOSES=[['hiring','Hiring'],['holiday','Holiday / term dates'],['school','School announcement'],['subject','Subject announcement'],['reward','Rewards & celebrations'],['event','Event or key date'],['enrol','Tasters & enrolment'],['teacher','Meet the teacher'],['other','Something else']];
function socPicker(){return `<div class="em-card so-pick"><h2 class="em-h" style="margin:0 0 4px">Build the post</h2><p class="hint" style="margin:0 0 12px">What’s the post for? Every post uses your picture template. For anything other than a course, Claude drafts the words on the picture and the Facebook and Instagram text, and the picture can come from Canva or an upload.</p>
  <div class="so-pickrow"><button class="btn solid small" type="button" data-so="newc">A course or workshop</button>${SOC_PURPOSES.map(([k,l])=>`<button class="btn small" type="button" data-sb-start="${k}">${esc(l)}</button>`).join('')}</div>
  <p style="margin:12px 0 0"><a class="linkbtn" href="/admin/designs">More designs (the Facebook-style looks)</a> · <button class="linkbtn" type="button" data-so="newblank">Just write a post with my own picture</button> · <button class="linkbtn" type="button" data-so="close">Cancel</button></p></div>`}
const socCoursePics={};
async function socCoursePic(b){if(socCoursePics[b.id])return socCoursePics[b.id];const cv=await kitRender(b,'portrait');const fd=new FormData();fd.append('file',await socBlob(cv,.9),'course.jpg');const p=(await api('upload',fd,true)).path;socCoursePics[b.id]=p;return p}
async function socUseCoursePic(c,b){const m=document.getElementById('soMsg');if(m)m.textContent='Making the course picture…';try{const p=await socCoursePic(b);if(SOC.c===c&&c.bookId===b.id){c.image=p;c.frame='none';c.images=null;socPaint()}}catch(err){const m2=document.getElementById('soMsg');if(m2)m2.textContent=err.message||'Couldn’t make the picture.'}}
/* ---- Sketch Studio drawings as a post's picture (23 Nov). The Studio keeps a picture of every drawing it saves. ---- */
function kitDrawns(){if(!KIT.covers){try{KIT.covers=JSON.parse(localStorage.getItem('ose-social-covers')||'{}')||{}}catch(_){KIT.covers={}}}return KIT.covers}
function kitDrawn(id){const c=kitDrawns()[id];return c&&c.path?c:null}
/* 20 Dec (Social upgrade §4): this post's own picture choices, kept per course on this computer: the layout (picture + text,
   title on the picture, image only), a picture pasted, uploaded or suggested, what goes in the corner, and the words on the picture */
function kitPos(){if(!KIT.po){try{KIT.po=JSON.parse(localStorage.getItem('ose-social-picopts')||'{}')||{}}catch(_){KIT.po={}}}return KIT.po}
function kitPo(id){return kitPos()[id]||{}}
function kitSetPo(id,patch){const all=kitPos(),cur=Object.assign({},all[id]||{},patch);Object.keys(cur).forEach(k=>{if(cur[k]===''||cur[k]==null)delete cur[k]});if(Object.keys(cur).length)all[id]=cur;else delete all[id];try{localStorage.setItem('ose-social-picopts',JSON.stringify(all))}catch(_){}for(const k of Object.keys(KIT.pics))if(k.startsWith(id+'/'))delete KIT.pics[k];delete socCoursePics[id]}
function kitSetDrawn(id,c){if(c&&kitPo(id).src)kitSetPo(id,{src:'',srcName:'',credit:''});const all=kitDrawns();if(c)all[id]=c;else delete all[id];try{localStorage.setItem('ose-social-covers',JSON.stringify(all))}catch(_){}for(const k of Object.keys(KIT.pics))if(k.startsWith(id+'/'))delete KIT.pics[k];delete socCoursePics[id]}
function kitSrcRow(b){const ov=kitDrawn(b.id),usual=b.status==='workshop'?'the workshop picture':'the teacher’s photo',S=KIT.studio&&KIT.studio.book===b.id?KIT.studio:null;
  return `<div class="so-row kit-src"><span class="hint">Picture: ${ov?`the Sketch Studio drawing “${esc(ov.title||'Drawing')}”`:esc(usual)}</span><button class="btn small${S?' solid':''}" type="button" data-studio-act="open" data-where="kit">${ov?'Choose another drawing':'Use a Sketch Studio drawing'}</button><button class="btn small" type="button" data-studio-act="draw" data-where="kit" title="Sketch Studio draws a picture from this post's details, its draft and the link for more details">Draw one in Sketch Studio</button>${ov?`<button class="linkbtn" type="button" data-studio-act="reset" data-where="kit">Back to ${esc(usual)}</button>`:''}</div>${S?studioPanel(S,'kit'):''}`}
const KIT_MODES=[['cover','Picture + text'],['over','Title on the picture'],['image','Image only']];
const kitPicBtns=()=>{const F=KIT.fold||{};return `<button class="btn small${F.src?' solid':''}" type="button" data-kit-fold="src" aria-expanded="${!!F.src}">Change picture</button><button class="btn small${F.style?' solid':''}" type="button" data-kit-fold="style" aria-expanded="${!!F.style}">All-sizes style</button><button class="btn small${F.fun?' solid':''}" type="button" data-kit-fold="fun" aria-expanded="${!!F.fun}">Fun layer</button>`};
function kitPicTools(b,extra){const P=kitPo(b.id),mode=P.mode||'cover',ov=kitDrawn(b.id),usual=b.status==='workshop'?'the workshop picture':'the teacher’s photo',S=KIT.studio&&KIT.studio.book===b.id?KIT.studio:null,G=KIT.sugg&&KIT.sugg.book===b.id&&KIT.sugg.slide==null?KIT.sugg:null;
  const now=P.src?(P.srcName?`“${esc(P.srcName)}”`:'a picture you added'):ov?`the Sketch Studio drawing “${esc(ov.title||'Drawing')}”`:esc(usual);
  const sel=(k,l,opts)=>`<label class="kit-po"><span>${l}</span><select data-kpo="${k}">${opts.map(([v,t])=>`<option value="${v}"${String(P[k]||'')===v?' selected':''}>${t}</option>`).join('')}</select></label>`;
  const wf=(k,l,ph)=>`<div class="field kit-wf"><input id="kpo_${k}" data-kpw="${k}" value="${esc(P[k]||'')}" placeholder="${esc(ph||l)}" aria-label="${l}" title="${l}"></div>`;
  const hint=mode==='over'?'One picture fills the frame, with the title over its lower part on a soft shade so it stays readable.':mode==='image'?'One picture fills the frame, with only your logo or social media icon in a corner. No words on it: they go in the post.':'The picture shown whole, with the title set beside or below it (never over the picture), using the picture template on the Social page.';
  const F=KIT.fold||{},kh=kbHeadFor(b);
  const bar=`<div class="kit-pbar"><div class="kit-pfield"><div class="em-seg kit-modes" role="group" aria-label="Picture layout">${KIT_MODES.map(([v,l])=>`<button type="button" data-kpo-mode="${v}" aria-pressed="${mode===v}">${l}</button>`).join('')}</div></div>
    ${mode==='image'?'':wf('wTitle','Title on the picture',kh||b.title)+wf('wSub','Second line',kh?b.title:(b.subtitle||''))+wf('wLabel','Small label',kitEyebrow(b))}<span class="kit-pbtns">${kitPicBtns()}</span>${extra||''}</div>`;
  const src=F.src?`<div class="kit-panel"><span class="hint">Picture now: ${now}</span><div class="so-row kit-src"><button class="btn small" type="button" data-kpo-act="paste">Paste a picture</button><label class="btn small kit-up">Upload a picture<input type="file" data-kpo-file accept="image/jpeg,image/png,image/webp" hidden></label><button class="btn small${G?' solid':''}" type="button" data-kpo-act="sugg">${G?'Hide suggestions':'Suggest pictures'}</button><button class="btn small${S?' solid':''}" type="button" data-studio-act="open" data-where="kit">${ov?'Choose another drawing':'Use a Sketch Studio drawing'}</button><button class="btn small" type="button" data-studio-act="draw" data-where="kit" title="Sketch Studio draws a picture from this post's details, its draft and the link for more details">Draw one in Sketch Studio</button>${P.src||ov?`<button class="linkbtn" type="button" data-studio-act="reset" data-where="kit">Back to ${esc(usual)}</button>`:''}</div>${mode==='cover'?kitFitRow(b,P):''}</div>`:'';
  const style=F.style?`<div class="kit-panel"><p class="hint" style="margin:0">${hint} These settings apply to every size.</p>
    ${mode==='over'?`<div class="kit-poro">${sel('opos','Text',[['','Default'],['bottom','At the bottom'],['top','At the top']])}${sel('oal','Alignment',[['','Default'],['auto','Opposite the logo'],['left','Left'],['center','Centre'],['right','Right']])}<label class="kit-po kit-porng"><span>Title size</span><input type="range" min="40" max="300" step="5" value="${P.ots||100}" data-kpo-rng="ots"><output>${P.ots?P.ots+'%':'Default'}</output></label></div>`:''}
    <div class="kit-poro">${mode==='image'?'':sel('tcase','Title letters',[['','As in the template'],['typed','As typed'],['sentence','Sentence case'],['caps','FULL CAPS']])+sel('tone','Text colour',[['','As in the template'],['auto','Automatic'],['dark','Dark'],['light','White']])}${sel('corner','In the corner',[['','Default'],['logo','Logo'],['icon','Social media icon'],['none','Nothing']])}${P.corner==='none'?'':sel('cpos','Position',mode==='cover'?[['','Default'],['br','Right'],['bl','Left']]:[['','Default'],['br','Bottom right'],['bl','Bottom left'],['tr','Top right'],['tl','Top left']])}${P.corner==='none'||P.corner==='icon'?'':sel('lcol','Logo colour',[['','Default'],['auto','Same as the text'],['white','White'],['black','Black'],['brand','OH-SO ED colours'],['uploaded','Your uploaded logos']])}</div>
    <p class="hint" style="margin:0">${mode==='image'?'':(kh?'An empty title box uses the post title and the course name. ':'An empty title box uses the course’s own words. ')+'Use *asterisks* for italics. '}${Object.keys(P).length?'<button class="linkbtn" type="button" data-kpo-act="clear" title="Back to the course’s own words and the template’s settings">Reset this post’s picture</button>':''}</p></div>`:'';
  return bar+src+style+(F.fun?kitFunPanel(b):'')+`${P.credit?`<p class="hint kit-credit">Credit to add to the post: ${esc(P.credit)} <button class="linkbtn" type="button" data-kpo-act="credit">Copy</button></p>`:''}${S?studioPanel(S,'kit'):''}${G?kitSuggPanel(G):''}`}
function kitSuggPanel(G){return `<div class="sb-canva kit-sugg"><form class="so-row" data-kpo-sform><input type="search" name="q" value="${esc(G.q||'')}" placeholder="Search for pictures" aria-label="Search for pictures"><button class="btn small" type="submit">Search</button><label class="check"><input type="checkbox" data-kpo-cred${G.cred?' checked':''}> Include pictures that need a credit</label></form>
  ${G.err?`<p class="hint">${esc(G.err)}</p>`:G.loading?'<p class="hint"><span class="spin"></span>Looking for pictures…</p>':G.list&&G.list.length?`<div class="sb-cgrid">${G.list.map((r,i)=>`<button type="button" data-kpo-use="${i}" title="${esc(r.title+(r.credit?' · '+r.credit:''))}"${G.busy?' disabled':''}><img src="${esc(r.thumb)}" alt="" loading="lazy"><span>${G.busy===i+1?'Adding…':r.credit?'Needs a credit':'Free to use'}</span></button>`).join('')}</div>`:G.list?'<p class="hint">Nothing found. Try other words.</p>':''}
  <p class="hint" style="margin:6px 0 0">From Wikimedia Commons: public domain or CC0 pictures, plus ones that need a credit if you tick the box.</p></div>`}
async function kitCommons(q,cred){const u='https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=40&gsrsearch='+encodeURIComponent(q+' filetype:bitmap')+'&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1280';
  let j;try{j=await (await fetch(u)).json()}catch(_){throw new Error('Wikimedia Commons didn’t answer. Try again in a minute.')}if(j.error)throw new Error('Wikimedia Commons said: '+(j.error.info||'error'));
  const out=[];for(const p of Object.values((j.query||{}).pages||{}).sort((a,c)=>(a.index||0)-(c.index||0))){const ii=(p.imageinfo||[])[0];if(!ii)continue;const md=ii.extmetadata||{},lic=String((md.LicenseShortName||{}).value||'').replace(/<[^>]+>/g,'').trim(),free=/public domain|^pd\b|cc0/i.test(lic),cc=/^cc[- ]by/i.test(lic);if(!free&&!(cred&&cc))continue;
    const artist=String((md.Artist||{}).value||'').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim().slice(0,80),big=ii.thumburl||ii.url,thumb=big.replace(/\/\d+px-/,'/330px-'); // Wikimedia only serves its standard thumbnail widths (330, 1280…)
    out.push({thumb,url:big,title:String(p.title||'').replace(/^File:/,'').replace(/\.[a-z]+$/i,''),credit:free?'':`${artist?artist+', ':''}${lic}, via Wikimedia Commons`})}
  return out.slice(0,30)}
async function kitSuggRun(){const G=KIT.sugg;if(!G)return;G.loading=true;G.err='';G.list=null;socPaint();try{G.list=await kitCommons(G.q||'',G.cred)}catch(err){G.err=err.message}G.loading=false;if(KIT.sugg===G)socPaint()}
async function kitAddFile(b,f,name,credit,slide){toast('Adding the picture…');try{const fd=new FormData();fd.append('file',await socFileJpeg(f),'picture.jpg');const p=(await api('upload',fd,true)).path;if(slide!=null&&slide>=0&&kitSlides(b)[slide]){const po=kitPo(b.id);kitSetPo(b.id,{pics:[...new Set([p,...(Array.isArray(po.pics)?po.pics:[])])].slice(0,12)});kitSlEdit(b,slide,{src:p,px:null,py:null,zoom:null,credit:credit||''});if(KIT.sugg&&KIT.sugg.slide!=null)KIT.sugg=null;socPaint();toast('The slide now uses it.');return true}kitSetPo(b.id,{src:p,srcName:name||'',credit:credit||''});socPaint();toast('The pictures now use it.');return true}catch(err){toast(err.message||'Couldn’t add the picture.');return false}}
let kitPoT=0;
app.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-kpo-mode],[data-kpo-act],[data-kpo-use],[data-kpo-words]');if(!t)return;const b=bookById(KIT.book);if(!b)return;const D=t.dataset;
  if(D.kpoWords!==undefined){const d=t.closest('details');KIT.wordsShut=!!(d&&d.open);return}
  if(D.kpoMode){kitSetPo(b.id,{mode:D.kpoMode==='cover'?'':D.kpoMode});socPaint();return}
  if(D.kpoAct==='clear'){kitSetPo(b.id,{mode:'',corner:'',cpos:'',lcol:'',wTitle:'',wSub:'',wLabel:'',tcase:'',tone:'',fun:'',fit:'',opos:'',oal:'',ots:''});socPaint();return}
  if(D.kpoAct==='credit'){copyText(kitPo(b.id).credit||'','Credit copied');return}
  if(D.kpoAct==='paste'){try{const items=await navigator.clipboard.read();for(const ci of items){const ty=ci.types.find(x=>x.startsWith('image/'));if(ty){await kitAddFile(b,new File([await ci.getType(ty)],'pasted.'+ty.split('/')[1],{type:ty}),'a pasted picture');return}}toast('There’s no picture on the clipboard. Copy one first.')}catch(_){toast('Press ⌘V (Ctrl+V on Windows) to paste the picture here.')}return}
  if(D.kpoAct==='sugg'){if(KIT.sugg&&KIT.sugg.book===b.id&&KIT.sugg.slide==null){KIT.sugg=null;socPaint();return}KIT.sugg={book:b.id,q:b.subject||b.title,cred:false};kitSuggRun();return}
  if(D.kpoUse!=null){const G=KIT.sugg;if(!G||G.busy)return;const r=(G.list||[])[+D.kpoUse];if(!r)return;G.busy=+D.kpoUse+1;socPaint();
    try{const res=await fetch(r.url);if(!res.ok)throw new Error();const bl=await res.blob();if(await kitAddFile(b,new File([bl],'picture.jpg',{type:bl.type||'image/jpeg'}),r.title,r.credit,G.slide))KIT.sugg=null}catch(_){toast('That picture couldn’t be fetched. Try another one.')}if(KIT.sugg)KIT.sugg.busy=0;socPaint()}});
app.addEventListener('change',async e=>{const D=e.target.dataset||{};if(D.kpo===undefined&&D.kpoFile===undefined&&D.kpoCred===undefined)return;const b=bookById(KIT.book);if(!b)return;
  if(D.kpo!==undefined){kitSetPo(b.id,{[D.kpo]:e.target.value});socPaint();return}
  if(D.kpoFile!==undefined){const f=e.target.files&&e.target.files[0];e.target.value='';if(f)await kitAddFile(b,f,f.name);return}
  if(D.kpoCred!==undefined&&KIT.sugg){KIT.sugg.cred=e.target.checked;kitSuggRun()}});
app.addEventListener('input',e=>{const r=e.target.dataset&&e.target.dataset.kpoRng;if(!r)return;const b=bookById(KIT.book);if(!b)return;kitSetPo(b.id,{[r]:+e.target.value});const o=e.target.nextElementSibling;if(o)o.textContent=e.target.value+'%';clearTimeout(kitPoT);kitPoT=setTimeout(()=>kitPics(b),250)});
app.addEventListener('input',e=>{const k=e.target.dataset&&e.target.dataset.kpw;if(!k)return;const b=bookById(KIT.book);if(!b)return;kitSetPo(b.id,{[k]:e.target.value});clearTimeout(kitPoT);kitPoT=setTimeout(()=>kitPics(b),300)});
app.addEventListener('submit',e=>{if(!e.target.matches||!e.target.matches('[data-kpo-sform]'))return;e.preventDefault();if(!KIT.sugg)return;KIT.sugg.q=String(new FormData(e.target).get('q')||'');kitSuggRun()});
const kitOnPaste=e=>{if(!document.body.contains(app)){document.removeEventListener('paste',kitOnPaste);return}const b=bookById(KIT.book);if(!b||!document.querySelector('#soc .kit-pics'))return;if(e.target.closest&&e.target.closest('input,textarea,[contenteditable]'))return;
  const f=[...((e.clipboardData&&e.clipboardData.files)||[])].find(x=>/^image\//.test(x.type));if(!f)return;e.preventDefault();kitAddFile(b,f,'a pasted picture','',KIT.slFocus)};
document.addEventListener('paste',kitOnPaste);
function studioState(where){return where==='sb'?(SOC.build&&SOC.build.studio):KIT.studio}
function studioPanel(S,where){const pic=it=>`/admin/social-api?action=studiopic&small=1&id=${encodeURIComponent(it.id)}&v=${encodeURIComponent(it.at||'')}`;
  return `<div class="sb-canva sb-studio">${S.err?`<p class="hint">${esc(S.err)}</p>`:!S.items?'<p class="hint"><span class="spin"></span>Loading your drawings…</p>':S.items.length?`<p class="hint" style="margin:0 0 6px">Pick a drawing.</p><div class="sb-cgrid">${S.items.map(it=>`<button type="button" data-studio-pick="${esc(it.id)}" data-where="${where}" data-t="${esc(it.title)}" title="${esc(it.title)}"${S.busy?' disabled':''}><img src="${pic(it)}" alt="" loading="lazy"><span>${S.busy===it.id?'Adding…':esc(it.title)}</span></button>`).join('')}</div>`:'<p class="hint">No drawings with a picture yet. Make one in Sketch Studio, or open it once so it adds pictures to drawings made before 23 November, then press Refresh.</p>'}
    <div class="so-row" style="margin-top:6px"><a class="linkbtn" href="/studio" target="_blank" rel="noopener">Open Sketch Studio (new tab)</a><button class="linkbtn" type="button" data-studio-act="refresh" data-where="${where}">Refresh</button><button class="linkbtn" type="button" data-studio-act="close" data-where="${where}">Close</button></div></div>`}
/* Draw in Sketch Studio (23 Nov): the Studio opens in a new tab, draws a picture from the post's words and its source link
   (the linked page's title and description), and sends the finished drawing back here as the picture */
const STUDIO_PAL=[[/english/i,'english'],[/math/i,'maths'],[/geograph/i,'geography'],[/histor/i,'history'],[/science|biolog|chemist|physic/i,'science'],[/business/i,'business'],[/media|film/i,'media'],[/econom/i,'economics'],[/comput|technolog|\bict\b/i,'technology']];
function studioPalOf(t){return (STUDIO_PAL.find(([re])=>re.test(t||''))||[0,'house'])[1]}
let studioJob=null;
async function studioDraw(job){const say=t=>{if(job.where==='sb'&&SOC.build)sbMsg(t);else toast(t)};
  kitWorkSave(); // the post is saved before the Studio opens
  const w=window.open('about:blank','ose-studio');   // opened during the click, so the browser allows it
  if(!w){say('The browser blocked the new tab. Allow pop-ups for this site, then try again.');return}
  say('Opening Sketch Studio…');
  try{await api('studiopass',{})}catch(_){}
  let src='';if(job.link){try{const i=(await api('linkinfo',{url:job.link})).info;if(i)src=[i.title,i.description].filter(Boolean).join(' — ')+(i.site?` (${i.site})`:'')}catch(_){}}
  // the words without web addresses (tracking links mean nothing to the drawing) and without repeated lines
  const seen=new Set(),words=job.words.join('\n').replace(/https?:\/\/\S+/g,'').split('\n').map(x=>x.replace(/\s+/g,' ').trim()).filter(x=>x&&!/^[^:]{0,30}:$/.test(x)&&!seen.has(x.toLowerCase())&&seen.add(x.toLowerCase())).join('\n').slice(0,1500);
  const brief=['Topic: '+String(job.topic||'').slice(0,120),'A picture for an OH-SO ED social media post (OH-SO ED is an online school for home-educated secondary students).',
    words?'The post is about:\n'+words:'',src?'It links to a page about: '+src:'','Draw one object or a simple scene that sums this up. No words, letters or logos in the picture.','Sketch the surface the subject sits on as rough pencil strokes for its far edge, a little higher than where the things stand (about 8 to 12 percent of the height above floorY), so the objects sit in front of the line, never on it: on each side of the subject, two or three "line" parts in ink (width 1.5 to 3, smooth false) of different lengths, broken and slightly overlapping, with points every 20 to 45 px that wander a few px up and down, the longest running off the edge (to x = -40 on the left and the canvas width + 40 on the right; this overrides keeping parts inside the edges). Make the left and right different. Just the strokes: no table, band or filled floor. Make the subject big: it should fill most of the space above the strokes.'].filter(Boolean).join('\n\n');
  studioJob=Object.assign({},job,{brief,win:w,sent:false});
  try{w.location.href='/studio?from=social'}catch(_){}
  say('Sketch Studio is drawing it in the other tab (a minute or two). It comes back here as the picture when it’s done. Your post is saved, so nothing is lost if this page reloads.')}
const studioMsg=async e=>{const J=studioJob;if(!J||e.origin!==location.origin||e.source!==J.win||!e.data)return;
  if(e.data.studioReady){if(!J.sent){J.sent=true;J.win.postMessage({studioBrief:J.brief,pal:J.pal},location.origin)}return}
  if(!e.data.studioDrawing)return;studioJob=null;
  try{const r=await api('studiouse',{id:String(e.data.studioDrawing)}),title=String(e.data.title||'Drawing').slice(0,120);
    if(J.where==='sb'){const B=SOC.build;if(!B)return;B.image=r.path;B.autoPic=false;B.filtered='';B.studio=null;B.msg='Drawn in Sketch Studio. Add an effect if you like.';sbPaint();sbApplyFx()}
    else{kitSetDrawn(J.book,{path:r.path,title});if(KIT.book===J.book){KIT.studio=null;socPaint()}}
    toast('The Sketch Studio drawing is now the picture.')}catch(err){toast(err.message||'Couldn’t bring the drawing in.')}};
if(window.__oseStudioMsg)window.removeEventListener('message',window.__oseStudioMsg);window.__oseStudioMsg=studioMsg;window.addEventListener('message',studioMsg);
function studioRepaint(where){if(where==='sb')sbPaint();else socPaint()}
async function studioLoad(where){const S=studioState(where);if(!S)return;S.items=null;S.err='';studioRepaint(where);
  try{const j=await api('studiolist');S.items=j.items||[]}catch(err){S.err=err.message||'Couldn’t load the drawings.'}if(studioState(where)===S)studioRepaint(where)}
app.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-studio-pick],[data-studio-act]');if(!t)return;const where=t.dataset.where,act=t.dataset.studioAct;
  if(where==='sb'&&!SOC.build)return;const b=where==='kit'?bookById(KIT.book):null;if(where==='kit'&&!b)return;
  if(act==='open'){if(KIT.studio&&KIT.studio.book===b.id){KIT.studio=null;socPaint();return}KIT.studio={book:b.id,items:null};studioLoad('kit');return}
  if(act==='reset'){kitSetDrawn(b.id,null);kitSetPo(b.id,{src:'',srcName:'',credit:''});KIT.studio=null;socPaint();return}
  if(act==='draw'){const B=kbB(b),D=KIT.drafts[b.id]||{},x=B.ex||{},f=B.fact||{};
    const words=[b.title+(b.subtitle?' ('+b.subtitle+')':''),
      B.type==='exhibition'&&x.name?['Event: '+x.name,x.venue,x.city,x.starts?'Date: '+fmtDate(x.starts,true):'',x.details].filter(Boolean).join(' · '):'',
      B.type==='fact'&&(f.text||f.person)?['Fact: '+(f.text||''),f.person,f.date].filter(Boolean).join(' · '):'',
      B.opener,D.facebook||D.instagram||''];
    studioDraw({where:'kit',book:b.id,topic:B.type==='exhibition'&&x.name?x.name:B.type==='fact'&&f.person?f.person:b.title,words,link:B.type==='exhibition'?x.url||'':'',pal:studioPalOf(b.subject||b.title)});return}
  if(act==='refresh'){studioLoad(where);return}
  if(act==='close'){if(where==='sb')SOC.build.studio=null;else KIT.studio=null;studioRepaint(where);return}
  const S=studioState(where),id=t.dataset.studioPick;if(!S||S.busy||!id)return;S.busy=id;studioRepaint(where);
  try{const r=await api('studiouse',{id});
    if(where==='sb'){const B=SOC.build;if(!B||B.studio!==S)return;B.image=r.path;B.autoPic=false;B.filtered='';B.studio=null;B.msg='';sbPaint();sbApplyFx()}
    else{kitSetDrawn(b.id,{path:r.path,title:t.dataset.t||'Drawing'});KIT.studio=null;socPaint();toast('The pictures now use the drawing.')}}
  catch(err){S.busy='';toast(err.message||'Couldn’t use that drawing.');if(studioState(where)===S)studioRepaint(where)}});
/* ---- Build the post: any purpose, in the picture template's design ---- */
const SB_LABEL={hiring:'We’re hiring',holiday:'Holidays',school:'News',subject:'New',reward:'Well done',event:'Save the date',enrol:'Now booking',teacher:'Meet the teacher',other:''};
const SB_HINT={hiring:'The subject and level, hours, start date, and how and by when to apply.',holiday:'Which holiday or term, when you break up and come back, anything families need to do.',school:'What’s new, who it’s for, and when it starts.',subject:'The subject and level, what’s new, and any dates.',reward:'Who or what you’re celebrating. First names only, and only with permission.',event:'The day or event, the date, and how it links to your courses.',enrol:'Which courses, the dates, and any offer.',teacher:'Who they are, what they teach, and something about them.',other:'Say what the post is about.'};
const SB_SIZES=['square','portrait','story'];
function sbNew(k){return {purpose:k,notes:'',label:SB_LABEL[k]||'',title:'',line:'',by:'',image:'',colour:'#141a5c',size:'portrait',fb:'',ig:'',same:true,busy:'',msg:'',canva:null,draw:false,dprompt:'',dstyle:'line',dshape:'landscape',filter:'none',fcol:'#ffffff',filtered:'',contrast:0,courses:[],autoPic:false,autoBy:false,colourSet:false}}
const SB_FX=[['none','None'],['mono','Black & white'],['duo','Duotone'],['tint','Tint'],['contrast','High contrast']];
const SB_FCOL=[['#ffffff','White'],['#f2df4c','Yellow'],['#e8338c','Pink'],['#63b3ea','Sky'],['#e9c46a','Gold']];
const SB_DSTYLE=[['line','Line drawing'],['sketch','Sketch'],['flat','Flat illustration'],['icon','Icon']];
function sbCourseField(){const B=SOC.build,L=[...state.books].sort((a,b)=>(a.kind===b.kind?0:a.kind==='workshop'?1:-1)||String(a.title).localeCompare(String(b.title)));
  const sel=B.courses.map(id=>bookById(id)).filter(Boolean);
  return `<div class="field"><span class="em-lbl">Courses <span class="hint">optional: pick the ones this post is about. The first sets the colour, teacher and photo; Claude uses their levels, teachers and lesson times.</span></span>
  ${sel.length?`<div class="so-row sb-sel">${sel.map(b=>`<span class="sb-tag" style="--c:${esc(b.tileColor||'#888')}">${esc(b.title)}<button type="button" data-sb-uncourse="${esc(b.id)}" aria-label="Remove ${esc(b.title)}">×</button></span>`).join('')}</div>`:''}
  <select id="sbCourse"><option value="">Add a course or workshop…</option>${L.filter(b=>!B.courses.includes(b.id)).map(b=>`<option value="${esc(b.id)}">${esc(b.title)}${b.kind==='workshop'?' (workshop)':''}${b.partner?' · '+esc(b.partner):''}</option>`).join('')}</select></div>`}
function sbCoursesChanged(){const B=SOC.build,first=bookById(B.courses[0]);
  if(!first){if(B.autoPic){B.image='';B.filtered='';B.autoPic=false}if(B.autoBy){B.by='';B.autoBy=false}sbPaint();return}
  if(!B.colourSet)B.colour=String(first.tileColor||B.colour).toLowerCase();
  const teachers=[...new Set(B.courses.map(id=>(bookById(id)||{}).partner).filter(Boolean))];
  if(!B.by||B.autoBy){B.by=teachers.length===1?'Taught by '+teachers[0]:'';B.autoBy=!!B.by}
  if((!B.image||B.autoPic)&&first.cover){B.image=first.cover;B.autoPic=true}
  sbPaint();sbApplyFx()}
function sbCourseContext(){return SOC.build.courses.map(id=>bookById(id)).filter(Boolean).map(b=>`- ${b.title}${b.kind==='workshop'?' (one-off workshop'+(b.pubDate?' on '+b.pubDate:'')+')':''}: level ${b.level||b.category||''}, subject ${b.subject||''}${b.partner?', teacher '+b.partner:''}${b.times?', lessons '+b.times:''}${b.specs?', '+b.specs:''}${b.status==='space'?', places available'+(b.places?' ('+b.places+' left)':''):b.status==='next'?', starts next school year'+(b.pubDate?' ('+b.pubDate+')':''):b.status==='full'?', full (waiting list)':''}${b.price?', '+b.price:''}`).join('\n')}
function sbTermsContext(){const T=BOOT.terms||[];return T.length?'Term dates:\n'+T.map(t=>`- ${t.name}: ${t.starts} to ${t.ends}${t.breakStart?` (then a break ${t.breakStart} to ${t.breakEnd})`:''}`).join('\n'):''}
function sbPhotos(){const seen=new Set(),out=[];for(const b of state.books){if(b.partner&&b.cover&&!seen.has(b.partner)&&!/^\/social-img\//.test(b.cover)){seen.add(b.partner);out.push([b.partner,b.cover])}}return out.sort((a,b)=>a[0].localeCompare(b[0]))}
function sbDrawPanel(){const B=SOC.build;return `<div class="sb-draw"><div class="field"><label for="sb_dprompt">What should it show? <span class="hint">optional: Claude reads the post and picks something if you leave this empty</span></label><input id="sb_dprompt" data-sb-in="dprompt" value="${esc(B.dprompt)}" placeholder="e.g. a stack of books with a laptop"></div>
  <div class="em-seg">${SB_DSTYLE.map(([k,l])=>`<button type="button" data-sb-dstyle="${k}" aria-pressed="${B.dstyle===k}">${l}</button>`).join('')}</div>
  <div class="em-seg">${[['landscape','Landscape'],['square','Square']].map(([k,l])=>`<button type="button" data-sb-dshape="${k}" aria-pressed="${B.dshape===k}">${l}</button>`).join('')}</div>
  <div class="so-row"><button class="btn solid small" type="button" data-sb="drawgo"${B.busy||!KIT.ai?' disabled':''}>${B.busy==='draw'?'Claude is drawing… (up to a minute)':'Draw it'}</button>${KIT.ai?'':'<span class="hint">Needs the Anthropic API key.</span>'}</div></div>`}
let sbCT=0;
function sbHex(h){const n=parseInt(String(h).slice(1),16)||0;return [n>>16&255,n>>8&255,n&255]}
async function sbApplyFx(){const B=SOC.build;if(!B)return;if(!B.image||B.filter==='none'){B.filtered='';sbPreview();return}
  const src=B.image,fx=B.filter,fc=B.fcol,bg=B.colour,con=B.contrast,kc=1+con/50;let im;try{im=await kitLoadImg(socImgSrc(src))}catch(_){sbMsg('That picture couldn’t be loaded for the effect.');return}
  const sc=Math.min(1,1600/Math.max(im.naturalWidth,im.naturalHeight)),cv=document.createElement('canvas');cv.width=Math.round(im.naturalWidth*sc);cv.height=Math.round(im.naturalHeight*sc);const x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.drawImage(im,0,0,cv.width,cv.height);
  const d=x.getImageData(0,0,cv.width,cv.height),p=d.data,dk=sbHex(bg).map(v=>v*.55),lt=sbHex(fc),tn=sbHex(fc);
  for(let i=0;i<p.length;i+=4){let l=(.299*p[i]+.587*p[i+1]+.114*p[i+2])/255;if(con&&fx!=='contrast')l=Math.min(1,Math.max(0,(l-.5)*kc+.5));
    if(fx==='mono'){p[i]=p[i+1]=p[i+2]=l*255}
    else if(fx==='contrast'){l=l<.5?2*l*l:1-2*(1-l)*(1-l);l=Math.min(1,Math.max(0,(l-.5)*1.6+.5));p[i]=p[i+1]=p[i+2]=l*255}
    else if(fx==='duo'){for(let k=0;k<3;k++)p[i+k]=dk[k]+(lt[k]-dk[k])*l}
    else if(fx==='tint'){for(let k=0;k<3;k++)p[i+k]=l*255*(.3+.7*tn[k]/255)}}
  x.putImageData(d,0,0);if(SOC.build!==B||B.image!==src||B.filter!==fx||B.contrast!==con||B.fcol!==fc)return;B.filtered=cv.toDataURL('image/jpeg',.9);sbPreview()}
function sbPostText(){const B=SOC.build;const cs=B.courses.map(id=>(bookById(id)||{}).title).filter(Boolean);return [B.label,B.title,B.line,B.by,cs.length?'Courses: '+cs.join(', '):'',B.notes,B.fb].filter(Boolean).join('\n')}
function sbColours(){const seen=new Set(['#141a5c']);const out=[['#141a5c','Navy']];for(const b of state.books){const c=String(b.tileColor||'').toLowerCase();if(/^#[0-9a-f]{6}$/.test(c)&&!seen.has(c)){seen.add(c);out.push([c,b.subject||b.title])}}return out.slice(0,12)}
function sbBook(){const B=SOC.build;return {id:'post',title:B.title||'Your title',subtitle:B.line,byline:B.by,eyebrow:B.label,cover:B.filtered||B.image,tileColor:B.colour,status:'post'}}
function sbView(){const B=SOC.build,name=(SOC_PURPOSES.find(x=>x[0]===B.purpose)||[])[1]||'Post';
  const f=(k,l,ph,area)=>`<div class="field"><label for="sb_${k}">${l}</label>${area?`<textarea id="sb_${k}" data-sb-in="${k}" rows="${area}" placeholder="${esc(ph||'')}">${esc(B[k])}</textarea>`:`<input id="sb_${k}" data-sb-in="${k}" value="${esc(B[k])}" placeholder="${esc(ph||'')}">`}</div>`;
  const canva=B.canva?`<div class="sb-canva">${B.canva.err?`<p class="hint">${esc(B.canva.err)}</p>`:!B.canva.items?'<p class="hint"><span class="spin"></span>Opening Canva…</p>':B.canva.items.length?`<div class="sb-cgrid">${B.canva.items.map(it=>`<button type="button" data-sb-canva="${esc(it.id)}" data-t="${esc(it.title)}" title="${esc(it.title)}">${it.thumb?`<img src="${esc(it.thumb)}" alt="">`:''}<span>${esc(it.title)}</span></button>`).join('')}</div>`:'<p class="hint">No designs found in Canva.</p>'}<button class="linkbtn" type="button" data-sb="canvaclose">Close Canva</button></div>`:'';
  return `<div class="em-card so-build"><div class="sb-top"><div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline;flex-wrap:wrap"><h2 class="em-h" style="margin:0">Build the post</h2><a class="linkbtn" href="/admin/designs">More designs: the Facebook-style looks →</a></div><div class="so-pickrow">${SOC_PURPOSES.map(([k,l])=>`<button type="button" class="btn small${k===B.purpose?' solid':''}" data-sb-start="${k}">${esc(l)}</button>`).join('')}</div></div>
  <div class="sb-grid"><div class="sb-form">
    <div class="field"><label for="sb_notes">The details <span class="hint">${esc(SB_HINT[B.purpose]||'')}</span></label><textarea id="sb_notes" data-sb-in="notes" rows="3" placeholder="Write it as notes. Claude only uses what you put here, and marks anything missing in [brackets].">${esc(B.notes)}</textarea></div>
    ${sbCourseField()}
    <div class="so-row"><button class="btn solid small" type="button" data-sb="draft"${B.busy||!KIT.ai?' disabled':''}>${B.busy==='draft'?'Claude is writing…':B.fb?'Draft again':'Draft with Claude'}</button>${KIT.ai?'':'<span class="hint">Add the Anthropic API key (Connect to Social › AI searches) to turn this on. You can fill in the words yourself meanwhile.</span>'}</div>
    <h3 class="sb-h">On the picture</h3>
    ${f('label','Small label (capitals)','e.g. We’re hiring')}${f('title','Title','e.g. GCSE Computer Science teacher',2)}${f('line','Line under','e.g. Part-time, from January')}${f('by','Small line at the bottom','optional')}
    <div class="field"><span class="em-lbl">Picture</span>${B.image?`<div class="so-pic"><img src="${esc(socImgSrc(B.image))}" alt=""><button class="linkbtn" type="button" data-sb="noimg">Remove</button></div>`:'<p class="hint" style="margin:0">None yet: the OH-SO ED icon is used.</p>'}
      <div class="so-row"><button class="btn small${B.draw?' solid':''}" type="button" data-sb="drawopen">Draw with Claude</button><button class="btn small" type="button" data-sb="canva">From Canva</button><button class="btn small${B.studio?' solid':''}" type="button" data-sb="studio">From Sketch Studio</button><button class="btn small" type="button" data-sb="studiodraw" title="Sketch Studio draws a picture from the words on the picture and the details">Draw in Sketch Studio</button><label class="btn small so-up">Upload a picture<input type="file" id="sbFile" accept="image/jpeg,image/png,image/webp" hidden></label>${sbPhotos().length?`<select id="sbPhoto" aria-label="Teacher photo"><option value="">Teacher photo…</option>${sbPhotos().map(([n,u])=>`<option value="${esc(u)}">${esc(n)}</option>`).join('')}</select>`:''}</div>${canva}${B.studio?studioPanel(B.studio,'sb'):''}${B.draw?sbDrawPanel():''}
      ${B.image?`<div class="sb-fx"><span class="hint">Effect</span><div class="em-seg">${SB_FX.map(([k,l])=>`<button type="button" data-sb-fx="${k}" aria-pressed="${B.filter===k}">${l}</button>`).join('')}</div>${['mono','duo','tint'].includes(B.filter)?`<label class="sb-con"><span class="hint">Contrast</span><input type="range" id="sbCon" min="-40" max="100" step="5" value="${B.contrast}"><output>${B.contrast>0?'+':''}${B.contrast}</output></label>`:''}${B.filter==='duo'||B.filter==='tint'?`<div class="so-row so-bgs"><span class="hint">${B.filter==='duo'?'Light colour':'Tint'}</span>${SB_FCOL.map(([v,l])=>`<button type="button" class="so-sw" data-sb-fcol="${v}" title="${l}" aria-pressed="${B.fcol===v}" style="background:${v}"></button>`).join('')}</div>`:''}</div>`:''}</div>
    <div class="field"><span class="em-lbl">Background</span><div class="so-row so-bgs">${sbColours().map(([v,l])=>`<button type="button" class="so-sw" data-sb-bg="${esc(v)}" title="${esc(l)}" aria-pressed="${B.colour===v}" style="background:${esc(v)}"></button>`).join('')}<input type="color" id="sbBg" value="${esc(B.colour)}" aria-label="Other colour"></div></div>
    <h3 class="sb-h">The text</h3>
    ${f('fb','Facebook text','',6)}
    <label class="check so-small"><input type="checkbox" id="sbSame"${B.same?' checked':''}> Use the same text on Instagram</label>${B.same?'':f('ig','Instagram caption','',6)}
    <div class="so-row" style="margin-top:12px"><button class="btn solid small" type="button" data-sb="use"${B.busy?' disabled':''}>${B.busy==='use'?'Preparing…':'Use this in a post'}</button><button class="btn small" type="button" data-sb="dl">Download picture</button><button class="linkbtn" type="button" data-sb="close">Cancel</button><span class="hint" id="sbMsg" role="alert">${esc(B.msg||'')}</span></div>
  </div><div class="sb-prev"><div class="em-prevbar"><span>${esc(name)}</span><span>Pick the size to post</span></div><div class="sb-pics">${SB_SIZES.map(k=>`<button type="button" class="sb-pic" data-sb-size="${k}" aria-pressed="${B.size===k}"><img data-sb-pic="${k}" alt="${esc(KIT_SIZES[k].n)}"><span><b>${esc(KIT_SIZES[k].n)}</b> ${KIT_SIZES[k].w} × ${KIT_SIZES[k].h}</span></button>`).join('')}</div></div></div></div>`}
let sbT=0;function sbPreview(){clearTimeout(sbT);sbT=setTimeout(async()=>{if(!SOC.build)return;const b=sbBook();for(const k of SB_SIZES){try{const cv=await kitRender(b,k);const el=document.querySelector(`[data-sb-pic="${k}"]`);if(el)el.src=cv.toDataURL('image/jpeg',.85)}catch(_){}}},150)}
function sbMsg(t){if(SOC.build)SOC.build.msg=t;const m=document.getElementById('sbMsg');if(m)m.textContent=t}
function sbPaint(){socPaint();sbPreview()}
app.addEventListener('input',e=>{const k=e.target.dataset&&e.target.dataset.sbIn;if(k&&SOC.build){SOC.build[k]=e.target.value;if(k==='by')SOC.build.autoBy=false;if(k==='fb'&&SOC.build.same)SOC.build.ig=e.target.value;if(['label','title','line','by'].includes(k))sbPreview();return}
  if(e.target.id==='sbCon'&&SOC.build){SOC.build.contrast=Number(e.target.value)||0;const o=e.target.nextElementSibling;if(o)o.textContent=(SOC.build.contrast>0?'+':'')+SOC.build.contrast;clearTimeout(sbCT);sbCT=setTimeout(sbApplyFx,120);return}
  if(e.target.id==='sbBg'&&SOC.build){SOC.build.colour=e.target.value;SOC.build.colourSet=true;sbPreview()}});
app.addEventListener('change',async e=>{if(!SOC.build)return;
  if(e.target.id==='sbSame'){SOC.build.same=e.target.checked;if(!SOC.build.same&&!SOC.build.ig)SOC.build.ig=SOC.build.fb;sbPaint();return}
  if(e.target.id==='sbCourse'&&e.target.value){const B=SOC.build;if(!B.courses.includes(e.target.value))B.courses.push(e.target.value);sbCoursesChanged();return}
  if(e.target.id==='sbPhoto'&&e.target.value){SOC.build.autoPic=false;SOC.build.image=e.target.value;SOC.build.msg='';sbPaint();sbApplyFx();return}
  if(e.target.id==='sbFile'){const f=e.target.files[0];if(!f)return;sbMsg('Uploading…');try{const bl=await socFileJpeg(f);const fd=new FormData();fd.append('file',bl,'upload.jpg');const r=await api('upload',fd,true);SOC.build.image=r.path;SOC.build.autoPic=false;SOC.build.msg='';sbPaint();sbApplyFx()}catch(err){sbMsg(err.message)}}});
app.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-sb-uncourse],[data-sb],[data-sb-start],[data-sb-bg],[data-sb-size],[data-sb-canva],[data-sb-fx],[data-sb-fcol],[data-sb-dstyle],[data-sb-dshape]');if(!t)return;const D=t.dataset;
  if(D.sbStart){const old=SOC.build;SOC.pick=false;SOC.c=null;SOC.build=sbNew(D.sbStart);if(old){Object.assign(SOC.build,{notes:old.notes,image:old.image,colour:old.colour,size:old.size,courses:old.courses,autoPic:old.autoPic,filter:old.filter,fcol:old.fcol,contrast:old.contrast,colourSet:old.colourSet})}sbPaint();window.scrollTo(0,0);return}
  const B=SOC.build;if(!B)return;
  if(D.sbBg){B.colour=D.sbBg;B.colourSet=true;document.querySelectorAll('[data-sb-bg]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.sbBg===B.colour)));const c=document.getElementById('sbBg');if(c)c.value=B.colour;sbPreview();return}
  if(D.sbUncourse){B.courses=B.courses.filter(x=>x!==D.sbUncourse);sbCoursesChanged();return}
  if(D.sbFx){B.filter=D.sbFx;socPaint();sbApplyFx();return}
  if(D.sbFcol){B.fcol=D.sbFcol;socPaint();sbApplyFx();return}
  if(D.sbDstyle){B.dstyle=D.sbDstyle;sbPaint();return}
  if(D.sbDshape){B.dshape=D.sbDshape;sbPaint();return}
  if(D.sbSize){B.size=D.sbSize;document.querySelectorAll('[data-sb-size]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.sbSize===B.size)));return}
  if(D.sbCanva){sbMsg('Bringing it in from Canva…');try{const r=await fetch('/admin/design-api?action=canvaimport',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({id:D.sbCanva,title:D.t||'Canva design',kind:'illustration'})});const j=await r.json();if(!r.ok||j.error)throw new Error(j.error||'Couldn’t bring that in.');B.autoPic=false;B.image='/admin/design-api?action=asset&id='+encodeURIComponent(j.id);B.canva=null;B.msg='';sbPaint();sbApplyFx()}catch(err){sbMsg(err.message)}return}
  const a=D.sb;
  if(a==='close'){SOC.build=null;socPaint();return}
  if(a==='noimg'){B.image='';B.filtered='';B.autoPic=false;sbPaint();return}
  if(a==='drawopen'){B.draw=!B.draw;sbPaint();return}
  if(a==='drawgo'){B.busy='draw';B.msg='';sbPaint();try{
      const j=await api('drawpicture',{prompt:B.dprompt,post:sbPostText(),style:B.dstyle,shape:B.dshape,ink:B.colour});
      const u=URL.createObjectURL(new Blob([j.svg],{type:'image/svg+xml'}));let im;try{im=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error('That drawing couldn’t be shown. Try again.'));i.src=u})}finally{setTimeout(()=>URL.revokeObjectURL(u),1000)}
      const sc=1600/j.w,cv=document.createElement('canvas');cv.width=1600;cv.height=Math.round(j.h*sc);const x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.drawImage(im,0,0,cv.width,cv.height);
      const fd=new FormData();fd.append('file',await socBlob(cv,.92),'drawing.jpg');const r=await api('upload',fd,true);B.image=r.path;B.autoPic=false;B.filtered='';B.draw=false;B.msg='Drawn by Claude. Draw again for another version, or add an effect.'}
    catch(err){B.msg=err.message}finally{B.busy='';sbPaint();sbApplyFx()}return}
  if(a==='canvaclose'){B.canva=null;sbPaint();return}
  if(a==='studiodraw'){const cs=B.courses.map(id=>bookById(id)).filter(Boolean);studioDraw({where:'sb',topic:B.title||(SOC_PURPOSES.find(x=>x[0]===B.purpose)||[])[1]||'News',
    words:[B.label,B.title,B.line,B.by,B.notes,cs.length?'Courses: '+cs.map(x=>x.title).join(', '):'',B.fb],link:'',pal:cs[0]?studioPalOf(cs[0].subject||cs[0].title):'house'});return}
  if(a==='studio'){if(B.studio){B.studio=null;sbPaint();return}B.studio={items:null};B.canva=null;studioLoad('sb');return}
  if(a==='canva'){B.canva={items:null};sbPaint();try{const r=await fetch('/admin/design-api?action=canvalist',{credentials:'same-origin'});const j=await r.json();if(!r.ok||j.error)throw new Error(j.error||'Couldn’t open Canva.');if(SOC.build===B&&B.canva){B.canva={items:j.items||[]};sbPaint()}}catch(err){if(SOC.build===B&&B.canva){B.canva={err:/connect/i.test(err.message)?err.message:'Canva isn’t connected yet. Connect it under Social › Pictures & Canva (top right of the Social page), then try again. ('+err.message+')'};sbPaint()}}return}
  if(a==='draft'){B.busy='draft';sbPaint();try{
      const fields=[{k:'label',label:'Small label in capitals above the title (1-3 words)',def:SB_LABEL[B.purpose]||'News'},{k:'title',label:'Big title (2-6 words)',def:'GCSE Computer Science teacher'},{k:'line',label:'One line under the title',def:'Part-time, starting January'},{k:'by',label:'Small line at the bottom (a date, a deadline or a name; may be empty)',def:'Apply by 30 November'}];
      const cc=sbCourseContext(),context=[cc?'The post is about these courses (from the school timetable):\n'+cc:'',sbTermsContext()].filter(Boolean).join('\n\n');
      const j=await api('draftpost',{purpose:(SOC_PURPOSES.find(x=>x[0]===B.purpose)||[])[1]||'Post',template:'Picture with a small label, a big title, a line under it and a small bottom line',fields,notes:B.notes,context});
      const F=j.fields||{};for(const k of ['label','title','line','by'])if(typeof F[k]==='string')B[k]=F[k].replace(/\*/g,'');B.fb=j.facebook||B.fb;B.ig=j.instagram||B.ig;B.same=!j.instagram||j.instagram===j.facebook;B.msg='Drafted by Claude. Check every word and fill in anything in [brackets] before posting.'}
    catch(err){B.msg=err.message}finally{B.busy='';sbPaint()}return}
  if(a==='dl'){try{const cv=await kitRender(sbBook(),B.size);const bl=await socBlob(cv,.92);const u=URL.createObjectURL(bl);const el=document.createElement('a');el.href=u;el.download=`ohsoed-${B.purpose}-${B.size}.jpg`;document.body.appendChild(el);el.click();el.remove();setTimeout(()=>URL.revokeObjectURL(u),4000)}catch(err){sbMsg(err.message||'Couldn’t make the picture.')}return}
  if(a==='use'){if(B.busy)return;if(!B.title.trim()){sbMsg('Add a title first.');return}if(/\[[^\]]+\]/.test(B.title+B.line+B.by+B.fb+(B.same?'':B.ig))){sbMsg('Fill in the parts in [brackets] first.');return}
    B.busy='use';sbMsg('Preparing the picture…');try{const cv=await kitRender(sbBook(),B.size);const fd=new FormData();fd.append('file',await socBlob(cv,.9),'post.jpg');const p=(await api('upload',fd,true)).path;
      const ig=B.same?B.fb:B.ig;SOC.c=socNew({image:p,text:B.fb,igText:ig,same:ig===B.fb,frame:'none',ig:!!SOC.cfg.ig||!SOC.cfg.connected});SOC.build=null;socPaint();window.scrollTo(0,0)}
    catch(err){B.busy='';sbMsg(err.message)}return}});
function socComposer(){
  const c=SOC.c,cfg=SOC.cfg,hasIg=!!cfg.ig||!cfg.connected,b=c.bookId?bookById(c.bookId):null;
  const books=[...state.books].sort((x,y)=>String(x.title).localeCompare(String(y.title)));
  const grp=(l,f)=>{const L=books.filter(f);return L.length?`<optgroup label="${l}">${L.map(x=>`<option value="${esc(x.id)}"${x.id===c.bookId?' selected':''}>${esc(x.title)}</option>`).join('')}</optgroup>`:''};
  const warn=cfg.connected?'':`<p class="so-warn">Facebook isn’t connected yet, so you can write the post, change the picture and see the preview, but not post it. Connect to Social (top right) to post.</p>`;
  return `<form class="so-grid" id="soForm" novalidate><div class="em-card so-side">
    <div class="so-row"><label class="check"><input type="checkbox" id="soFb"${c.fb?' checked':''}> Facebook</label><label class="check"><input type="checkbox" id="soIg"${c.ig&&hasIg?' checked':''}${hasIg?'':' disabled'}> Instagram${hasIg?'':' (not linked)'}</label></div>
    <div class="field"><label for="soBook">Start from a course or workshop <span class="hint">(optional)</span></label><select id="soBook"><option value="">None</option>${grp('Space available',x=>x.status==='space')}${grp('Next year',x=>x.status==='next')}${grp('Workshops',x=>x.status==='workshop')}${grp('Other courses',x=>x.status==='full')}</select></div>
    <div class="field"><label for="soText">${c.ig&&!c.same?'Facebook text':'Text'}</label><textarea id="soText" rows="7">${esc(c.text)}</textarea></div>
    ${c.ig&&hasIg?`<label class="check so-small"><input type="checkbox" id="soSame"${c.same?' checked':''}> Use the same text on Instagram</label>${c.same?'':`<div class="field"><label for="soIgText">Instagram caption</label><textarea id="soIgText" rows="6">${esc(c.igText)}</textarea></div>`}<p class="hint so-count" id="soCount">${socCounts()}</p>`:''}
    <div class="field"><label for="soLink">Link <span class="hint">(Facebook only: links in Instagram captions can’t be clicked)</span></label><input id="soLink" type="url" placeholder="https://" value="${esc(c.link)}"></div>
    ${c.images&&c.images.length>1?`<div class="field"><span class="em-lbl">Carousel: ${c.images.length} pictures</span><div class="so-pics">${c.images.map(p=>`<img src="${esc(socImgSrc(p))}" alt="">`).join('')}</div><button class="linkbtn" type="button" data-so="nocar" style="justify-self:start">Use the first picture only</button></div>`:`<div class="field"><span class="em-lbl">Picture</span>${c.image?`<div class="so-pic"><img src="${esc(socImgSrc(c.image))}" alt=""><button class="linkbtn" type="button" data-so="noimg">Remove</button></div>`:''}
      <div class="so-row">${b&&c.image!==socCoursePics[b.id]?'<button class="btn small" type="button" data-so="cover">Use the course picture</button>':''}<label class="btn small so-up">Upload a picture<input type="file" id="soFile" accept="image/jpeg,image/png,image/webp" hidden></label></div></div>`}
    ${c.image&&!(c.images&&c.images.length>1)?`<div class="field"><span class="em-lbl">Shape</span><div class="em-seg">${[['4:5','Card 4:5'],['1:1','Card square'],['none','Picture as it is']].map(([k,l])=>`<button type="button" data-so-frame="${k}" aria-pressed="${c.frame===k}">${l}</button>`).join('')}</div>
      ${c.frame!=='none'?`<div class="so-row so-bgs"><span class="hint">Background</span>${[...(b&&b.tileColor?[[b.tileColor,'Subject colour']]:[]),...SOC_BG].map(([v,l])=>`<button type="button" class="so-sw" data-so-bg="${esc(v)}" title="${esc(l)}" aria-pressed="${c.bg.toLowerCase()===v.toLowerCase()}" style="background:${esc(v)}"></button>`).join('')}<input type="color" id="soBg" value="${esc(c.bg)}" aria-label="Other colour"></div>`:'<p class="hint" style="margin:6px 0 0">Instagram only takes pictures between 4:5 (portrait) and 1.91:1 (landscape). Anything taller or wider gets a plain border added.</p>'}</div>`:''}
    <div class="em-when"><label class="check"><input type="radio" name="soWhen" value="now"${c.when==='now'?' checked':''}> Post now</label><label class="check"><input type="radio" name="soWhen" value="later"${c.when==='later'?' checked':''}> Schedule for</label><input type="datetime-local" id="soAt" value="${esc(c.at)}" aria-label="Post date and time"></div>
    ${warn}
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn solid small" type="submit"${SOC.busy||!cfg.connected?' disabled':''}>${SOC.busy?'Posting…':c.when==='later'?'Schedule':'Post now'}</button><button class="linkbtn" type="button" data-so="close">Cancel</button><span class="hint" id="soMsg" role="alert"></span></div>
  </div><div class="so-prevwrap"><div class="em-prevbar"><span>Preview</span><span>How it will look in the feed</span></div><div id="soPrev">${socPreviews()}</div></div></form>`}
function socChan(p,ch){const x=p.channels&&p.channels[ch];if(!x)return '';const L=ch==='facebook'?'Facebook':'Instagram';
  const s=x.status;let h='';
  if(s==='posted')h=`<span class="pill sub-subscribed">${L}</span> ${x.url?`<a href="${esc(x.url)}" target="_blank" rel="noopener">View</a>`:'Posted'}`;
  else if(s==='scheduled')h=`<span class="pill sub-pending">${L}</span> scheduled`;
  else if(s==='processing')h=`<span class="pill sub-pending">${L}</span> still processing`;
  else if(s==='cancelled')h=`<span class="pill">${L}</span> cancelled`;
  else h=`<span class="pill so-bad">${L}</span> didn’t post<div class="so-err">${esc(x.error||'')}</div>`;
  const st=p.stats&&p.stats[ch];
  if(s==='posted'&&st)h+=`<div class="so-nums">${ch==='facebook'?`${st.reactions} reaction${st.reactions===1?'':'s'} · ${st.comments} comments · ${st.shares} share${st.shares===1?'':'s'}`:`${st.likes} like${st.likes===1?'':'s'} · ${st.comments} comments`}</div>`;
  return `<div class="so-ch">${h}</div>`}
function socInner(){
  const cfg=SOC.cfg;
  const conn=cfg?(cfg.connected?`<button class="btn small so-connbtn on" type="button" data-so="modal" title="Facebook and Instagram settings"><i></i>${esc(cfg.page.name)}${cfg.ig?' + @'+esc(cfg.ig.username):''}</button>`:`<button class="btn solid small so-connbtn" type="button" data-so="modal">Connect to Social</button>`):'';
  const head=`<div class="cms-bar"><h1>Social</h1><a class="btn small" href="/admin/social?view=pictures">Pictures &amp; Canva</a>${cfg&&!SOC.c&&!SOC.pick&&!SOC.build?(cfg.connected?'<button class="btn small" type="button" data-so="reload">Refresh numbers</button>':'')+'<button class="btn solid small" type="button" data-so="new">New post</button>':''}${cfg?kbMomBtn():''}${conn}</div>`+(SOC.drawer&&cfg?kbMoments():'')+(SOC.modal&&cfg?`<div class="so-modal" data-so-backdrop><div class="so-dialog" role="dialog" aria-modal="true" aria-label="Connect to Social"><button class="so-x" type="button" data-so="modalclose" aria-label="Close">×</button>${socConnCard()}${socAiCard()}</div></div>`:'');
  if(SOC.err&&!cfg)return head+`<div class="empty"><b>Couldn’t load Social.</b>${esc(SOC.err)}</div>`;
  if(!cfg)return head+'<p class="hint"><span class="spin"></span>Loading…</p>';
  if(SOC.c)return head+socComposer();
  if(SOC.pick)return head+socPicker();
  if(SOC.build)return head+sbView();
  if(KIT.book)return kitBookView();
  if(BOOT.view==='moments')return momView();
  const P=[...(SOC.posts||[])].sort((a,b)=>String(b.at||b.created).localeCompare(String(a.at||a.created)));
  const list=P.length?`<div class="tbl-wrap"><table class="tbl so-tbl"><thead><tr><th>Post</th><th>Where</th><th>When</th><th></th></tr></thead><tbody>${P.map(p=>{const sch=Object.values(p.channels||{}).some(x=>x.status==='scheduled'||x.status==='processing');const img=p.igImage||p.image;
    return `<tr><td><div class="so-post">${img?`<img src="${esc(socImgSrc(img))}" alt="">`:'<i></i>'}<span>${esc((p.text||p.link||'').slice(0,160))}${(p.text||'').length>160?'…':''}</span></div></td><td>${socChan(p,'facebook')}${socChan(p,'instagram')}</td><td class="mono" style="white-space:nowrap">${esc(fmtStamp(p.at||p.created))}</td>
    <td style="white-space:nowrap;text-align:right">${sch?`<button class="linkbtn" type="button" data-so-cancel="${esc(p.id)}">Cancel</button> &nbsp; `:''}<button class="linkbtn" type="button" data-so-again="${esc(p.id)}">Post again</button> &nbsp; ${sch?'':SOC.confirm===p.id?`<button class="linkbtn" style="color:#A33A12" type="button" data-so-rm="${esc(p.id)}">Remove from list?</button>`:`<button class="linkbtn" type="button" data-so-ask="${esc(p.id)}" title="Takes it off this list only. It stays on Facebook and Instagram.">Remove</button>`}</td></tr>`}).join('')}</tbody></table></div>`
    :`<div class="empty"><b>No posts yet.</b>${cfg.connected?'Use “New post” to write one, or start from a course.':'Once Facebook is connected, posts you publish from here are listed with their likes and comments.'}</div>`;
  if(KIT.tplOpen)setTimeout(ktPreview);
  return head+kitTplCard()+kitGrid()+'<div id="socCal">'+kitCal()+'</div>'+`<h2 class="em-h" id="socPosted">Posted from here</h2>`+list+`<p class="hint" style="max-width:760px;margin-top:14px">Facebook schedules its own posts. Instagram can’t, so the platform posts scheduled Instagram posts itself: it checks three times a day (around 7am, midday and 5pm) and whenever someone opens the admin, so a post goes out at whichever comes first after its time. Choose one of those times when you schedule, or move the hosting to Vercel Pro for checks every 5 minutes. Numbers refresh at most every 10 minutes.</p>`}
function socSync(){const c=SOC.c;if(!c)return;const v=id=>{const e=document.getElementById(id);return e?e.value:null};
  const t=v('soText');if(t!==null)c.text=t;const it=v('soIgText');if(it!==null)c.igText=it;const l=v('soLink');if(l!==null)c.link=l.trim();const at=v('soAt');if(at!==null)c.at=at;
  const w=document.querySelector('#soForm input[name=soWhen]:checked');if(w)c.when=w.value}
function socPaintPrev(){const p=document.getElementById('soPrev');if(p)p.innerHTML=socPreviews();const n=document.getElementById('soCount');if(n)n.innerHTML=socCounts();
  const s=document.querySelector('#soForm button[type=submit]');if(s&&!SOC.busy)s.textContent=SOC.c.when==='later'?'Schedule':'Post now'}
function socRepaint(){socSync();socPaint()}
app.addEventListener('input',e=>{if(!e.target.closest('#soForm'))return;const id=e.target.id;
  if(id==='soBg'){SOC.c.bg=e.target.value;socPaintPrev();document.querySelectorAll('[data-so-bg]').forEach(x=>x.setAttribute('aria-pressed','false'));return}
  socSync();socPaintPrev()});
app.addEventListener('change',async e=>{
  if(e.target.id==='soPage'){try{await api('metaconfig',{pageId:e.target.value});SOC.cfg=await api('metaconfig');toast('Now posting as '+SOC.cfg.page.name);socPaint()}catch(err){toast(err.message)}return}
  if(!e.target.closest('#soForm'))return;const c=SOC.c,id=e.target.id;
  if(id==='soFb'){c.fb=e.target.checked;socRepaint();return}
  if(id==='soIg'){c.ig=e.target.checked;socRepaint();return}
  if(id==='soSame'){socSync();c.same=e.target.checked;if(!c.same&&!c.igText)c.igText=c.text;socPaint();return}
  if(id==='soBook'){socSync();const b=bookById(e.target.value);if(b){Object.assign(c,socFromBook(b),{igText:'',image:''});socPaint();socUseCoursePic(c,b)}else{c.bookId='';socPaint()}return}
  if(id==='soSpread'&&e.target.value){socSync();c.image=e.target.value;c.frame='none';socPaint();return}
  if(id==='soFile'){const f=e.target.files[0];if(!f)return;socSync();const m=document.getElementById('soMsg');if(m)m.textContent='Uploading…';
    try{const bl=await socFileJpeg(f);const fd=new FormData();fd.append('file',bl,'upload.jpg');const r=await api('upload',fd,true);c.image=r.path;socPaint()}catch(err){if(m)m.textContent=err.message}return}
  if(e.target.name==='soWhen'){socSync();socPaintPrev();if(c.when==='later'){const a=document.getElementById('soAt');if(a&&!a.value)a.focus()}}
});
app.addEventListener('click',async e=>{
  if(!e.target.closest('#soc'))return;if(e.target.matches&&e.target.matches('[data-so-backdrop]')){SOC.modal=false;SOC.setup=false;socPaint();return}
  const t=e.target.closest('[data-so],[data-so-frame],[data-so-bg],[data-so-cancel],[data-so-again],[data-so-ask],[data-so-rm]');if(!t)return;const D=t.dataset,a=D.so;
  if(a==='modal'){SOC.modal=true;socPaint();setTimeout(()=>{const f=document.querySelector('.so-dialog input,.so-dialog .btn');if(f)f.focus()});return}
  if(a==='modalclose'){SOC.modal=false;SOC.setup=false;socPaint();return}
  if(a==='setup'){SOC.setup=true;socPaint();return}
  if(a==='setupcancel'){SOC.setup=false;socPaint();return}
  if(a==='copyuri'){try{await navigator.clipboard.writeText(SOC.cfg.redirectUri);toast('Copied')}catch(_){toast('Select the address and copy it')}return}
  if(a==='forget'||a==='disconnect'){if(D.sure!=='1'){t.dataset.sure='1';t.textContent=a==='forget'?'Remove for good?':'Disconnect for good?';return}
    try{await api('metaconfig',a==='forget'?{forget:true}:{disconnect:true});SOC.cfg=await api('metaconfig');SOC.setup=false;toast(a==='forget'?'App removed':'Disconnected');socPaint()}catch(err){toast(err.message)}return}
  if(a==='reload'){t.disabled=true;t.textContent='Refreshing…';await socLoad(true);return}
  if(a==='new'){SOC.pick=true;socPaint();window.scrollTo(0,0);return}
  if(a==='newc'||a==='newblank'){SOC.pick=false;SOC.c=socNew({ig:!!SOC.cfg.ig||!SOC.cfg.connected});socPaint();if(a==='newc')setTimeout(()=>{const el=document.getElementById('soBook');if(el)el.focus()},50);return}
  if(a==='close'){SOC.c=null;SOC.pick=false;socPaint();return}
  if(a==='cover'){socSync();const b=bookById(SOC.c.bookId);if(b)socUseCoursePic(SOC.c,b);return}
  if(a==='noimg'){socSync();SOC.c.image='';socPaint();return}
  if(a==='nocar'){socSync();SOC.c.images=null;socPaint();return}
  if(D.soFrame){socSync();SOC.c.frame=D.soFrame;socPaint();return}
  if(D.soBg){SOC.c.bg=D.soBg;const i=document.getElementById('soBg');if(i)i.value=/^#[0-9a-f]{6}$/i.test(D.soBg)?D.soBg:'#ffffff';document.querySelectorAll('[data-so-bg]').forEach(x=>x.setAttribute('aria-pressed',String(x===t)));socPaintPrev();return}
  if(D.soAgain){const p=(SOC.posts||[]).find(x=>x.id===D.soAgain);if(p){SOC.c=socNew({bookId:p.bookId||'',text:p.text||'',igText:p.igText||'',same:(p.igText||p.text)===p.text,link:p.link||'',image:p.image||'',frame:p.frame||'none',fb:!!p.channels.facebook,ig:!!p.channels.instagram&&!!SOC.cfg.ig});socPaint();window.scrollTo(0,0)}return}
  if(D.soAsk){SOC.confirm=D.soAsk;socPaint();return}
  if(D.soRm){try{await api('socialremove',{id:D.soRm});SOC.posts=SOC.posts.filter(x=>x.id!==D.soRm);SOC.confirm=null;socPaint()}catch(err){toast(err.message)}return}
  if(D.soCancel){t.disabled=true;try{const r=await api('socialcancel',{id:D.soCancel});const i=SOC.posts.findIndex(x=>x.id===D.soCancel);if(i>=0)SOC.posts[i]=r.post;toast('Cancelled. It won’t be posted.');socPaint()}catch(err){toast(err.message);t.disabled=false}return}
});
app.addEventListener('submit',async e=>{
  if(e.target.id==='metaForm'){e.preventDefault();const m=document.getElementById('mtMsg');m.textContent='Checking with Meta…';
    try{await api('metaconfig',{appId:document.getElementById('mtId').value,appSecret:document.getElementById('mtSec').value.trim(),configId:(document.getElementById('mtCfg')||{}).value||''});SOC.cfg=await api('metaconfig');SOC.setup=false;toast('Saved. Now connect with Facebook.');socPaint()}catch(err){m.textContent=err.message}return}
  if(e.target.id!=='soForm')return;e.preventDefault();socSync();const c=SOC.c,m=document.getElementById('soMsg');
  const ig=c.ig&&!!SOC.cfg.ig;
  if(!c.fb&&!ig){m.textContent='Choose Facebook, Instagram or both.';return}
  if(!SOC.cfg||!SOC.cfg.connected){m.textContent='Connect to Social first.';return}if(ig&&!c.image){m.textContent='Instagram needs a picture.';return}
  let when='now';if(c.when==='later'){if(!c.at){m.textContent='Choose the date and time.';return}when=new Date(c.at).toISOString()}
  SOC.busy=true;const btn=e.target.querySelector('button[type=submit]');btn.disabled=true;btn.textContent='Preparing the picture…';m.textContent='';let image='',images;try{if(c.images&&c.images.length>1)images=c.images;else if(c.image)image=await socPrep(c.image,c.frame,c.bg)}catch(err){SOC.busy=false;m.textContent=err.message;btn.disabled=false;btn.textContent=when==='now'?'Post now':'Schedule';return}btn.textContent=when==='now'?'Posting…':'Scheduling…';m.textContent=ig&&when==='now'?'Instagram can take up to half a minute…':'';
  try{const r=await api('socialpost',{text:c.text,igText:c.same?c.text:c.igText,link:c.link,image,images,bookId:c.bookId,facebook:c.fb,instagram:ig,when});
    SOC.busy=false;const ch=Object.entries(r.post.channels);const bad=ch.filter(([,x])=>x.status==='failed');
    if(r.saved)SOC.posts=[r.post,...(SOC.posts||[])];
    if(bad.length===ch.length){m.textContent='Didn’t post: '+bad.map(([k,x])=>(k==='facebook'?'Facebook':'Instagram')+': '+x.error).join(' · ');btn.disabled=false;btn.textContent=when==='now'?'Post now':'Schedule';return}
    SOC.c=null;socPaint();toast(bad.length?'Posted, but '+(bad[0][0]==='facebook'?'Facebook':'Instagram')+' didn’t work. See the list.':when==='now'?'Posted':'Scheduled')}
  catch(err){SOC.busy=false;m.textContent=err.message;btn.disabled=false;btn.textContent=when==='now'?'Post now':'Schedule'}
});
/* ---------- Social kit: posts, pictures and the content calendar for each book ---------- */
const KIT={book:null,plan:null,q:'',f:'space',month:0,drafts:{},sizes:{},pics:{},markId:null};
const KIT_PL=[
  {k:'instagram',n:'Instagram',max:2200,size:'portrait',tip:'Links in captions don’t click: say “link in bio” and put the link in your bio or a story link sticker.'},
  {k:'facebook',n:'Facebook',max:2000,size:'landscape',tip:'The link makes its own preview card from the course page.'},
  {k:'linkedin',n:'LinkedIn',max:3000,size:'landscape',tip:'Professional tone: the teacher, the qualification, why it matters to families.'},
  {k:'x',n:'X',max:280,size:'landscape',tip:'280 characters; every link counts as 23.'},
  {k:'threads',n:'Threads',max:500,size:'portrait',tip:'500 characters. Links click, and add a preview card.'},
  {k:'bluesky',n:'Bluesky',max:300,size:'landscape',tip:'300 characters. Paste the link and wait for the card before posting.'}];
const KIT_SIZES={square:{n:'Instagram, Facebook & Threads post (square)',w:1080,h:1080},portrait:{n:'Instagram & Threads post (portrait)',w:1080,h:1350},story:{n:'Instagram & Facebook Story, Reel, TikTok',w:1080,h:1920},landscape:{n:'Link card: Facebook, LinkedIn, X, Bluesky',w:1200,h:630}}; // 20 Dec: named by the platforms each size is made for
// 20 Dec: only the sizes for the platforms ticked in "Where to post" (plus each one's chosen picture size)
// 21 Dec (handover §5): short size names and platform icons for the captions under each picture
const KIT_CAP={square:'Post · square',portrait:'Post · portrait',story:'Story · Reel',landscape:'Link card'};
const KIT_PL_ICO=(()=>{const p={instagram:'<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r=".9" fill="currentColor"/>',
  facebook:'<path d="M14.5 8.5h2.5V5h-2.5a4 4 0 0 0-4 4v2.5H8V15h2.5v6H14v-6h2.6l.6-3.5H14V9.2c0-.4.2-.7.5-.7z"/>',
  threads:'<path d="M16.8 11.2c-.5-2.8-2.3-4.3-4.8-4.3-3.1 0-5 2.3-5 5.6 0 3.4 1.9 5.6 5.2 5.6 2.9 0 4.8-1.7 4.8-4 0-2-1.6-3.2-4.2-3.2-2 0-3.2.9-3.2 2.2 0 1.2 1 2 2.4 2 2.4 0 3.5-1.9 3.5-4.6"/>',
  linkedin:'<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M8 10.5V17M8 7.4v.1M11.8 17v-6.5M11.8 13.5a2.8 2.8 0 0 1 5.6 0V17"/>',
  x:'<path d="M5 4.5h3.6L19 19.5h-3.6zM18.6 4.5l-5.7 6.4M5.4 19.5l5.7-6.4"/>',
  bluesky:'<path d="M12 11.3C10.6 8.4 7.4 5.6 5.4 5.6c-1.5 0-1.6 1.9-1.1 3.8.5 1.9 2 3.3 4.7 2.9-2.8.7-2.9 2.8-1 4.2 2.3 1.8 3.5-.9 4-2.4.5 1.5 1.7 4.2 4 2.4 1.9-1.4 1.8-3.5-1-4.2 2.7.4 4.2-1 4.7-2.9.5-1.9.4-3.8-1.1-3.8-2 0-5.2 2.8-6.6 5.7z"/>'};
  const o={};for(const k in p)o[k]=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p[k]}</svg>`;return o})();
function kitCapIcons(k){const on=kitWhere(),pl=pk=>KIT_PL.find(x=>x.k===pk)||{n:pk},ch=on.filter(pk=>((KIT.sizes||{})[pk]||pl(pk).size)===k),use=ch.length?ch:on.filter(pk=>(KIT_PL_SIZES[pk]||[]).includes(k));
  return use.map(pk=>`<span class="kit-pico" title="${esc(pl(pk).n)}">${KIT_PL_ICO[pk]||''}<span class="sr-only">${esc(pl(pk).n)}</span></span>`).join('')}
// 21 Dec (handover §3): each size shows the whole picture (Full) or fills its frame (Crop); unset follows the layout as before
function kitFitOf(b,k,P){const v=((P||kitPo(b.id)).fit||{})[k];if(v)return v;const p=P||kitPo(b.id);if(!p.src&&kitDrawn(b.id))return k==='landscape'?'full':'crop';return String(kitSaved().hang)!=='false'&&kitCoverSrc(b)?'crop':'full'}
function kitFitRow(b,P){const Z=kitSizesOn();if(!Z.length)return '';return `<div class="kit-fitrow"><span class="hint">Full or crop</span>${Z.map(k=>{const v=kitFitOf(b,k,P);return `<span class="kit-fit"><span>${KIT_CAP[k]}</span><span class="em-seg" role="group" aria-label="${KIT_CAP[k]}: full or crop"><button type="button" data-kit-fit="${k}" data-v="full" aria-pressed="${v==='full'}" title="Show the whole picture, uncropped">Full</button><button type="button" data-kit-fit="${k}" data-v="crop" aria-pressed="${v==='crop'}" title="Fill the frame">Crop</button></span></span>`}).join('')}</div>`}
app.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-kit-fit]');if(!t)return;const b=bookById(KIT.book);if(!b)return;const P=kitPo(b.id);kitSetPo(b.id,{fit:Object.assign({},P.fit||{},{[t.dataset.kitFit]:t.dataset.v})});socPaint()});
// 21 Dec (handover §1): the pinned header row's height, so the picture row pins just under it
function kitHeadH(){const h=document.querySelector('#soc .kit-head'),r=document.getElementById('soc');if(h&&r)r.style.setProperty('--kith',h.offsetHeight+'px')}
window.addEventListener('resize',()=>kitHeadH());
const KIT_PL_SIZES={instagram:['square','portrait','story'],facebook:['square','story','landscape'],threads:['square','portrait'],linkedin:['landscape'],x:['landscape'],bluesky:['landscape']};
function kitSizesOn(){const on=new Set();kitWhere().forEach(k=>{(KIT_PL_SIZES[k]||[]).forEach(z=>on.add(z));const p=KIT_PL.find(x=>x.k===k);const c=(KIT.sizes||{})[k]||(p&&p.size);if(c)on.add(c)});return Object.keys(KIT_SIZES).filter(k=>on.has(k))}
const kitPl=k=>KIT_PL.find(p=>p.k===k)||{n:k};
const kitTag=s=>'#'+String(s||'').replace(/&/g,' and ').replace(/^the\s+/i,'').normalize('NFD').replace(/[̀-ͯ]/g,'').split(/[^A-Za-z0-9]+/).filter(Boolean).map(w=>w[0].toUpperCase()+w.slice(1)).join('');
const KIT_LVL={'KS3':'#KS3','Pre-GCSE':'#PreGCSE','GCSE':'#GCSE','iGCSE':'#IGCSE','IGCSE':'#IGCSE','A-Level':'#ALevel','A Level':'#ALevel','Workshop':'#Workshop'};
function kitTags(b){const t=['#OHSOED','#HomeEducation'];if(b.category)t.push(KIT_LVL[b.category]||kitTag(b.category));if(b.subject)t.push(kitTag(b.subject));if(b.status==='next')t.push('#NowEnrolling');return [...new Set(t)].join(' ')}
const kitBase=()=>emSiteBase();
function kitLink(b,pl){return kitBase()+'s/'+encodeURIComponent(b.id)+'?utm_source='+pl+'&utm_medium=social&utm_campaign='+encodeURIComponent(b.id)}
const kitMonth=d=>d?MONTHS[+d.slice(5,7)-1]+' '+d.slice(0,4):'';
function kitSpec(b){return b.specs||''}
const KIT_WHERE_DEF=['instagram','x','threads','bluesky'];
const kitWhereDefault=()=>{let w=null;try{w=JSON.parse(localStorage.getItem('ose-social-where')||'null')}catch(_){}return Array.isArray(w)&&w.length?w.filter(k=>KIT_PL.some(p=>p.k===k)):KIT_WHERE_DEF.slice()};
const kitWhere=()=>{if(!KIT.where)KIT.where=kitWhereDefault();return KIT.where};
const kitOrder=()=>{if(!KIT.order){let o=null;try{o=JSON.parse(localStorage.getItem('ose-social-order')||'null')}catch(_){}o=Array.isArray(o)?o.filter(k=>KIT_PL.some(p=>p.k===k)):[];KIT.order=[...o,...KIT_PL.map(p=>p.k).filter(k=>!o.includes(k))]}return KIT.order};
const kitOrdered=()=>kitOrder().map(k=>KIT_PL.find(p=>p.k===k));
function kitSetOrder(o){KIT.order=o;try{localStorage.setItem('ose-social-order',JSON.stringify(o))}catch(_){}}
const kitShown=()=>kitOrdered().filter(p=>kitWhere().includes(p.k));
const kitMaster=()=>(kitShown()[0]||KIT_PL[0]).k;
const kitDate=pl=>{const d=KIT.dates||{},m=kitMaster();return KIT.dateAll&&pl!==m&&!(KIT.dateOv||{})[pl]?(d[m]||''):(d[pl]||'')};
const kitCount=(pl,t)=>pl==='x'?String(t).replace(/https?:\/\/\S+/g,'x'.repeat(23)).length:String(t).length;

/* ---- pictures: the cover whole, with the title beside or below it in the book's colour (never over the picture) ---- */
const kitImg={};
function kitLoadImg(src){if(!kitImg[src])kitImg[src]=new Promise((ok,no)=>{const i=new Image();if(/^https?:/.test(src)&&!src.startsWith(location.origin))i.crossOrigin='anonymous';i.onload=()=>ok(i);i.onerror=no;i.src=src});return kitImg[src]}
function kitHex(h){const m=/^#?([0-9a-f]{6})$/i.exec(h||'');return m?[0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)):[230,234,233]}
function kitLum([r,g,b]){const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(r)+.7152*f(g)+.0722*f(b)}
function kitWrap(ctx,text,maxW){const words=String(text).split(/\s+/).filter(Boolean),lines=[];let cur='';for(const w of words){const t=cur?cur+' '+w:w;if(ctx.measureText(t).width<=maxW||!cur)cur=t;else{lines.push(cur);cur=w}}if(cur)lines.push(cur);return lines}
// lay text blocks into a box, shrinking the title until everything fits; returns the drawing plan
/* ---------- 21 Dec: Fun layer (from Attimo's fun-layer.js): script words, hand-drawn doodles and stickers over a post picture,
   and ==highlight== / __underline__ in titles. Everything is drawn on the canvas, placed as a share of the frame so one placement
   works for every picture size: x and y from 0 to 1, s as a share of the shorter side, r in degrees.
   Items: {t:'s', txt, c, x, y, s, r}  a script word
          {t:'d', k, c, x, y, s, r}    a doodle (k is a key of FUN_DOODLES)
          {t:'k', k, txt, c, x, y, s, r}   a sticker (k is a key of FUN_STICKERS)
   c is a colour: 0, 1 or 2 (the template's fun colours), 'w' white or 'k' ink. Kept per post as po.fun. */
const FUN_FONTS = ['Caveat Brush', 'Permanent Marker', 'Kalam', 'Yellowtail', 'Pacifico', 'Rock Salt', 'Shadows Into Light'];
const FUN_DEF = {funFont: 'Caveat Brush', fun1: '#CF65A6', fun2: '#E3CD4B', fun3: '#09A6FF'}; // OH-SO ED: Media pink, mustard, English blue
let RICH_FX = null; // {hl, ul}: colours for ==highlight== and __underline__ in titles, while a picture is drawn
const funCols = T => [T.fun1 || FUN_DEF.fun1, T.fun2 || FUN_DEF.fun2, T.fun3 || FUN_DEF.fun3];
const funCol = (c, cols, ink) => c === 'w' ? '#FFFFFF' : c === 'k' ? (ink || '#1D2126') : cols[+c || 0] || cols[0];
let funCss = null;
function funFontsLink() {
  if (funCss) return funCss;
  const l = document.createElement('link'); l.id = 'funFonts'; l.rel = 'stylesheet';
  funCss = new Promise(ok => { l.onload = l.onerror = () => ok(); setTimeout(ok, 4000) });
  l.href = 'https://fonts.googleapis.com/css2?' + FUN_FONTS.map(f => 'family=' + f.replace(/ /g, '+') ).join('&') + '&display=block';
  document.head.appendChild(l); return funCss;
}
const funFam = f => /[",]/.test(f || '') ? f : `"${f || FUN_DEF.funFont}"`;
const funFontOK = fam => { const n = String(funFam(fam)).split(',')[0].replace(/["']/g, '').trim(); return [...document.fonts].some(f => f.family.replace(/["']/g, '') === n && f.status === 'loaded') };
async function funFontsReady(fam) {
  if (funFontOK(fam)) return;
  try { await Promise.race([(async () => { await funFontsLink(); await document.fonts.load(`80px ${funFam(fam)}`, 'Abc') })(), new Promise(r => setTimeout(r, 5000))]) } catch (_) {}
}
function funRnd(seed) { let s = 0; for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 } }
function funPath(x, pts) { x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)) }
function funSmooth(x, pts) {
  x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; x.quadraticCurveTo(pts[i][0], pts[i][1], mx, my) }
  const L = pts[pts.length - 1]; x.lineTo(L[0], L[1]);
}
function funHead(x, from, to, s) {
  const a = Math.atan2(to[1] - from[1], to[0] - from[0]), h = s * .16;
  funPath(x, [[to[0] - h * Math.cos(a - .5), to[1] - h * Math.sin(a - .5)], to, [to[0] - h * Math.cos(a + .5), to[1] - h * Math.sin(a + .5)]]); x.stroke();
}
const FUN_DOODLES = {
  oval: {n: 'Circle around', w: 1.25, h: .75, d(x, s, R) { const p = []; for (let i = 0; i <= 70; i++) { const a = -2.2 + i / 70 * Math.PI * 2.25, r = 1 + (R() - .5) * .04 + i / 70 * .06; p.push([Math.cos(a) * s * .6 * r, Math.sin(a) * s * .34 * r]) } funSmooth(x, p); x.stroke() }},
  underline: {n: 'Underline', w: 1.2, h: .3, d(x, s) { funSmooth(x, [[-s * .58, s * .04], [-s * .1, -s * .05], [s * .3, -s * .02], [s * .58, -s * .08]]); x.stroke(); funSmooth(x, [[-s * .4, s * .12], [0, s * .06], [s * .45, s * .07]]); x.stroke() }},
  curly: {n: 'Curly arrow', w: 1.1, h: .9, d(x, s) { const p = [[-s * .5, -s * .3], [-s * .2, -s * .38], [s * .05, -s * .2], [-s * .05, 0], [-s * .22, -s * .08], [-s * .1, s * .14], [s * .2, s * .26], [s * .48, s * .28]]; funSmooth(x, p); x.stroke(); funHead(x, p[6], p[7], s) }},
  arrow: {n: 'Arrow', w: 1.15, h: .5, d(x, s) { const p = [[-s * .55, s * .14], [-s * .1, -s * .04], [s * .2, -s * .08], [s * .52, -s * .02]]; funSmooth(x, p); x.stroke(); funHead(x, p[2], p[3], s * 1.2) }},
  rays: {n: 'Sparkle lines', w: .9, h: .8, d(x, s) { [[-.62, .5], [0, .62], [.62, .5]].forEach(([dx, dy], i) => { const a = Math.atan2(-dy, dx); funPath(x, [[Math.cos(a) * s * .14, -Math.sin(a) * s * .14 + s * .2], [Math.cos(a) * s * (.42 + (i === 1 ? .06 : 0)), -Math.sin(a) * s * (.42 + (i === 1 ? .06 : 0)) + s * .2]]); x.stroke() }) }},
  sparkle: {n: 'Sparkle', w: .9, h: .9, fill: true, d(x, s) { const r = s * .45, q = s * .09; x.beginPath(); x.moveTo(0, -r); x.quadraticCurveTo(q, -q, r, 0); x.quadraticCurveTo(q, q, 0, r); x.quadraticCurveTo(-q, q, -r, 0); x.quadraticCurveTo(-q, -q, 0, -r); x.fill(); x.beginPath(); const r2 = r * .38, o = [r * .78, -r * .72]; x.moveTo(o[0], o[1] - r2); x.quadraticCurveTo(o[0] + q * .4, o[1] - q * .4, o[0] + r2, o[1]); x.quadraticCurveTo(o[0] + q * .4, o[1] + q * .4, o[0], o[1] + r2); x.quadraticCurveTo(o[0] - q * .4, o[1] + q * .4, o[0] - r2, o[1]); x.quadraticCurveTo(o[0] - q * .4, o[1] - q * .4, o[0], o[1] - r2); x.fill() }},
  burst: {n: 'Burst', w: 1, h: 1, d(x, s, R) { for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + R() * .1, r0 = s * .18, r1 = s * (.4 + (i % 2) * .08); funPath(x, [[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1]]); x.stroke() } }},
  bang: {n: '!!', w: .6, h: 1, d(x, s) { [-.13, .13].forEach((dx, i) => { funPath(x, [[s * (dx + .04 * (i ? 1 : -1) * .5), -s * .42], [s * dx, s * .16]]); x.stroke(); x.beginPath(); x.arc(s * dx, s * .34, s * .045, 0, Math.PI * 2); x.fill() }) }},
  squiggle: {n: 'Squiggle', w: 1.2, h: .35, d(x, s) { const p = []; for (let i = 0; i <= 48; i++) p.push([-s * .58 + i / 48 * s * 1.16, Math.sin(i / 48 * Math.PI * 6) * s * .1]); funSmooth(x, p); x.stroke() }},
  wave: {n: 'Double wave', w: 1.2, h: .45, d(x, s) { [-.08, .1].forEach(o => { const p = []; for (let i = 0; i <= 40; i++) p.push([-s * .56 + i / 40 * s * 1.12, s * o + Math.sin(i / 40 * Math.PI * 4) * s * .05]); funSmooth(x, p); x.stroke() }) }},
  heart: {n: 'Heart', w: 1, h: .95, d(x, s) { x.beginPath(); x.moveTo(0, s * .38); x.bezierCurveTo(-s * .62, -s * .02, -s * .34, -s * .52, 0, -s * .18); x.bezierCurveTo(s * .34, -s * .52, s * .64, -s * .02, s * .02, s * .4); x.stroke() }},
  tick: {n: 'Tick', w: .9, h: .75, d(x, s) { funSmooth(x, [[-s * .4, 0], [-s * .25, s * .12], [-s * .12, s * .26], [s * .1, -s * .05], [s * .42, -s * .32]]); x.stroke() }},
  star: {n: 'Star', w: 1, h: 1, d(x, s) { const p = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI * 2, r = i % 2 ? s * .2 : s * .46; p.push([Math.cos(a) * r, Math.sin(a) * r]) } funPath(x, p); x.closePath(); x.stroke() }},
  bubble: {n: 'Speech bubble', w: 1.2, h: .95, d(x, s) { const w = s * 1.1, h = s * .62, r = s * .2; x.beginPath(); x.moveTo(-w / 2 + r, -h / 2); x.arcTo(w / 2, -h / 2, w / 2, h / 2, r); x.arcTo(w / 2, h / 2, -w / 2, h / 2, r); x.lineTo(-s * .12, h / 2); x.lineTo(-s * .3, h / 2 + s * .22); x.lineTo(-s * .28, h / 2); x.arcTo(-w / 2, h / 2, -w / 2, -h / 2, r); x.arcTo(-w / 2, -h / 2, w / 2, -h / 2, r); x.closePath(); x.stroke() }},
  flower: {n: 'Asterisk', w: .9, h: .9, d(x, s) { for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI; funPath(x, [[Math.cos(a) * s * .42, Math.sin(a) * s * .42], [-Math.cos(a) * s * .42, -Math.sin(a) * s * .42]]); x.stroke() } }},
  swirl: {n: 'Swirl', w: 1, h: 1, d(x, s) { const p = []; for (let i = 0; i <= 80; i++) { const a = i / 80 * Math.PI * 5, r = s * .04 + i / 80 * s * .42; p.push([Math.cos(a) * r, Math.sin(a) * r]) } funSmooth(x, p); x.stroke() }},
};
function funDraw(x, W, H, items, cols, font, ink) {
  const u = Math.min(W, H), boxes = [];
  (items || []).forEach((it, i) => {
    const cx = (it.x ?? .5) * W, cy = (it.y ?? .5) * H, col = funCol(it.c, cols, ink); x.save(); x.translate(cx, cy); x.rotate((it.r || 0) * Math.PI / 180);
    x.strokeStyle = col; x.fillStyle = col; x.lineCap = 'round'; x.lineJoin = 'round';
    let bw, bh;
    if (it.t === 's') {
      const fs = (it.s || .1) * u; x.font = `${fs}px ${funFam(font)}`; x.textAlign = 'center'; x.textBaseline = 'middle';
      const txt = String(it.txt || '').slice(0, 60); x.fillText(txt, 0, 0); bw = Math.max(x.measureText(txt).width, fs); bh = fs * 1.2;
    } else if (it.t === 'k') {
      const D = FUN_STICKERS[it.k] || FUN_STICKERS.burst, s = (it.s || .26) * u; D.d(x, s, col, ink, it.txt ?? D.txt, font); bw = s * D.w; bh = s * D.h;
    } else {
      const D = FUN_DOODLES[it.k] || FUN_DOODLES.oval, s = (it.s || .22) * u; x.lineWidth = Math.max(2, s * .055 * (it.w || 1)); D.d(x, s, funRnd(it.k + i)); bw = s * D.w; bh = s * D.h;
    }
    x.restore(); boxes.push({i, x0: cx - bw / 2, y0: cy - bh / 2, x1: cx + bw / 2, y1: cy + bh / 2});
  });
  return boxes;
}
const FUN_ICONS = {}; let FUN_STALE = false;
function funIcon(k, col) {
  const key = k + (col || ''); if (FUN_ICONS[key]) return FUN_ICONS[key];
  const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d');
  x.translate(48, 48); x.strokeStyle = x.fillStyle = col || '#1D2126'; x.lineCap = 'round'; x.lineJoin = 'round';
  const D = FUN_DOODLES[k], s = 70 / Math.max(D.w, D.h); x.lineWidth = 5; D.d(x, s, funRnd(k + 0));
  return (FUN_ICONS[key] = c.toDataURL());
}
function funMarks(x, segs, lx, y, fs) {
  if (!RICH_FX) return; let cx = lx; const spans = [];
  segs.forEach(sg => { const a = cx; cx += sg.ww; ['hl', 'ul'].forEach(k => { if (!sg[k]) return; const L = spans.find(sp => sp.k === k && Math.abs(sp.b - a) < .5); if (L) L.b = cx; else if (!sg.sp) spans.push({k, a, b: cx}) }) });
  spans.forEach(sp => funSpan(x, sp.k, sp.a, sp.b, y, fs));
}
function funSpan(x, k, a, b, y, fs) {
  if (!RICH_FX) return; x.save();
  if (k === 'hl') { x.fillStyle = RICH_FX.hl; const p = fs * .12; x.beginPath(); x.moveTo(a - p, y - fs * .78); x.lineTo(b + p, y - fs * .82); x.lineTo(b + p * .6, y + fs * .16); x.lineTo(a - p * .6, y + fs * .2); x.closePath(); x.fill() }
  else { x.strokeStyle = RICH_FX.ul; x.lineWidth = Math.max(2, fs * .07); x.lineCap = 'round'; const pts = []; for (let i = 0; i <= 24; i++) pts.push([a + (b - a) * i / 24, y + fs * .2 + Math.sin(i / 24 * Math.PI * 3) * fs * .03 - i / 24 * fs * .03]); funSmooth(x, pts); x.stroke() }
  x.restore();
}
const funLum = h => { const m = String(h).replace('#', ''), v = [0, 2, 4].map(i => parseInt(m.substr(i, 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4)); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2] };
const funOn = (fill, ink) => funLum(fill) > .45 ? (ink || '#1D2126') : '#FFFFFF';
function funWords(x, txt, fam, w, h, col, up) {
  const t = String(txt || '').slice(0, 40); if (!t) return; const T = up ? t.toUpperCase() : t; const words = T.split(/\s+/);
  let best = null;
  for (const lines of [[T], words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : null].filter(Boolean)) {
    x.font = `100px ${funFam(fam)}`; const mw = Math.max(...lines.map(l => x.measureText(l).width)); const fs = Math.min(100 * w / mw, h / (lines.length * 1.05));
    if (!best || fs > best.fs) best = {lines, fs};
  }
  x.font = `${best.fs}px ${funFam(fam)}`; x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle';
  const lh = best.fs * 1.02; best.lines.forEach((l, i) => x.fillText(l, 0, (i - (best.lines.length - 1) / 2) * lh + best.fs * .04));
}
const FUN_STICKERS = {
  burst: {n: 'Starburst', txt: 'New!', w: 1, h: 1, d(x, s, f, ink, txt, fam) { x.beginPath(); for (let i = 0; i <= 32; i++) { const a = -Math.PI / 2 + i / 32 * Math.PI * 2, r = s * (i % 2 ? .41 : .5); i ? x.lineTo(Math.cos(a) * r, Math.sin(a) * r) : x.moveTo(Math.cos(a) * r, Math.sin(a) * r) } x.closePath(); x.fillStyle = f; x.fill(); funWords(x, txt, fam, s * .58, s * .44, funOn(f, ink)) }},
  pill: {n: 'Pill', txt: 'Spaces left', w: 1.25, h: .46, d(x, s, f, ink, txt, fam) { const w = s * 1.25, h = s * .46; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, h / 2); x.fillStyle = f; x.fill(); funWords(x, txt, fam, w * .78, h * .62, funOn(f, ink)) }},
  circle: {n: 'Round badge', txt: 'Starts soon', w: 1, h: 1, d(x, s, f, ink, txt, fam) { x.beginPath(); x.arc(0, 0, s * .5, 0, Math.PI * 2); x.fillStyle = f; x.fill(); x.strokeStyle = funOn(f, ink); x.globalAlpha = .55; x.lineWidth = s * .018; x.setLineDash([s * .035, s * .03]); x.beginPath(); x.arc(0, 0, s * .43, 0, Math.PI * 2); x.stroke(); x.setLineDash([]); x.globalAlpha = 1; funWords(x, txt, fam, s * .64, s * .46, funOn(f, ink)) }},
  tag: {n: 'Tag', txt: 'Free taster', w: 1.2, h: .56, d(x, s, f, ink, txt, fam) { const w = s * 1.2, h = s * .56, p = h * .5; x.beginPath(); x.moveTo(-w / 2, 0); x.lineTo(-w / 2 + p, -h / 2); x.lineTo(w / 2, -h / 2); x.lineTo(w / 2, h / 2); x.lineTo(-w / 2 + p, h / 2); x.closePath(); x.fillStyle = f; x.fill(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(-w / 2 + p * .72, 0, h * .09, 0, Math.PI * 2); x.fill(); x.globalCompositeOperation = 'source-over'; funWords(x, txt, fam, w * .62, h * .66, funOn(f, ink)) }},
  rosette: {n: 'Rosette', txt: 'Small groups', w: .9, h: 1.15, d(x, s, f, ink, txt, fam) { const r = s * .4, cy = -s * .1; x.fillStyle = f; [[-1, .62], [1, .62]].forEach(([d]) => { x.beginPath(); x.moveTo(d * r * .15, cy); x.lineTo(d * r * .62, cy + r * 1.6); x.lineTo(d * r * .38, cy + r * 1.42); x.lineTo(d * r * .18, cy + r * 1.66); x.lineTo(d * r * -.25, cy + r * .2); x.closePath(); x.globalAlpha = .82; x.fill(); x.globalAlpha = 1 }); x.beginPath(); for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2, rr = r * (1 + (i % 2 ? .07 : 0)); i ? x.lineTo(Math.cos(a) * rr, cy + Math.sin(a) * rr) : x.moveTo(Math.cos(a) * rr, cy + Math.sin(a) * rr) } x.closePath(); x.fill(); x.save(); x.translate(0, cy); funWords(x, txt, fam, r * 1.45, r * 1.05, funOn(f, ink)); x.restore() }},
  ribbon: {n: 'Ribbon', txt: 'Last few places', w: 1.5, h: .42, d(x, s, f, ink, txt, fam) { const w = s * 1.5, h = s * .36, n = h * .45; x.fillStyle = f; x.beginPath(); x.moveTo(-w / 2, -h / 2); x.lineTo(w / 2, -h / 2); x.lineTo(w / 2 - n, 0); x.lineTo(w / 2, h / 2); x.lineTo(-w / 2, h / 2); x.lineTo(-w / 2 + n, 0); x.closePath(); x.fill(); funWords(x, txt, fam, w * .72, h * .7, funOn(f, ink)) }},
  stamp: {n: 'Stamp', txt: 'Live lessons', w: 1, h: 1, d(x, s, f, ink, txt, fam) { x.strokeStyle = f; x.lineWidth = s * .045; x.beginPath(); x.arc(0, 0, s * .46, 0, Math.PI * 2); x.stroke(); x.lineWidth = s * .018; x.beginPath(); x.arc(0, 0, s * .39, 0, Math.PI * 2); x.stroke(); funWords(x, txt, fam, s * .6, s * .44, f, true) }},
  note: {n: 'Sticky note', txt: 'Don’t miss it!', w: .95, h: .95, d(x, s, f, ink, txt, fam) { const w = s * .9; x.save(); x.shadowColor = 'rgba(0,0,0,.25)'; x.shadowBlur = s * .05; x.shadowOffsetY = s * .02; x.fillStyle = f; x.beginPath(); x.moveTo(-w / 2, -w / 2); x.lineTo(w / 2, -w / 2); x.lineTo(w / 2, w / 2 - w * .12); x.lineTo(w / 2 - w * .12, w / 2); x.lineTo(-w / 2, w / 2); x.closePath(); x.fill(); x.restore(); x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(-w * .2, -w / 2 - w * .06, w * .4, w * .12); funWords(x, txt, fam, w * .78, w * .62, funOn(f, ink)) }},
};
function funStickerIcon(k, col, fam) {
  const key = 'k' + k + col + fam, done = funFontOK(fam); if (FUN_ICONS[key]) return FUN_ICONS[key];
  const c = document.createElement('canvas'); c.width = 132; c.height = 96; const x = c.getContext('2d'); x.translate(66, 48);
  const D = FUN_STICKERS[k], s = Math.min(120 / D.w, 86 / D.h); D.d(x, s, col, '#1D2126', D.txt, fam);
  const u = c.toDataURL(); if (done) FUN_ICONS[key] = u; else FUN_STALE = true; return u;
}
function funAct(L, act, D, txt) {
  const n = L.length, f = L[+D.i];
  if (act === 'AddS' || act === 'Phr') { L.push({t: 's', txt: String((act === 'Phr' ? D.p : txt) || 'Hello!').slice(0, 60), c: String(n % 3), x: .5, y: .22 + ((n * .13) % .5), s: .11, r: -6}); return L.length - 1 }
  if (act === 'AddD') { L.push({t: 'd', k: D.k, c: String(n % 3), x: .5 + ((n % 3) - 1) * .18, y: .45, s: .24, r: 0}); return L.length - 1 }
  if (act === 'AddK') { const m = L.filter(f => f.t === 'k').length % 4, P = [[.76, .2, -8], [.24, .2, 7], [.76, .72, 6], [.24, .72, -7]][m]; L.push({t: 'k', k: D.k, txt: FUN_STICKERS[D.k].txt, c: String(n % 3), x: P[0], y: P[1], s: .26, r: P[2]}); return L.length - 1 }
  if (!f) return -1;
  if (act === 'Col') { f.c = D.c; return +D.i }
  if (act === 'Del') { L.splice(+D.i, 1); return -1 }
  if (act === 'Dup') { L.push(Object.assign({}, f, {x: Math.min(.95, f.x + .06), y: Math.min(.95, f.y + .06)})); return L.length - 1 }
  if (act === 'Flip') { f.w = !f.w || f.w === 1 ? 1.8 : f.w > 1 ? .6 : 1; return +D.i }
  if (act === 'Front') { L.splice(+D.i, 1); L.push(f); return L.length - 1 }
  return -1;
}
const funFill = (c, g, t, x, y) => { if (g.hl && RICH_FX && RICH_FX.hlInk) { const o = c.fillStyle, sh = c.shadowColor; c.fillStyle = RICH_FX.hlInk; c.shadowColor = 'transparent'; c.fillText(t, x, y); c.fillStyle = o; c.shadowColor = sh } else c.fillText(t, x, y) };
const funClone = L => JSON.parse(JSON.stringify(Array.isArray(L) ? L : []));

const KIT_TPL_DEF={funFont:'Caveat Brush',fun1:'#CF65A6',fun2:'#E3CD4B',fun3:'#09A6FF',funDefault:[],titleCase:'typed',sizes:null,over:null,bg:'book',bgColor:'#F3F4FA',tone:'auto',coverAlign:'left',textAlign:'top',coverSize:100,titleSize:120,shadow:true,eyebrow:true,subtitle:true,partner:true,url:false,urlText:'',logo:'auto',logoSize:150,v:2,pos:'top',side:'left',logoSide:'right',hang:true};
const kitMigrate=t=>!t||t.v>=2?t:Object.assign({},t,{url:false,logoSize:Math.max(150,Number(t.logoSize)||100),titleSize:Math.max(120,Number(t.titleSize)||100),v:2});
const kitT=()=>Object.assign({},KIT_TPL_DEF,KIT.tpl||{},KIT.tplDraft||{});
const kitSaved=()=>Object.assign({},KIT_TPL_DEF,KIT.tpl||{});
function kitEyebrow(b){return (b.status==='next'?'Starts '+(b.pubDate?kitMonth(b.pubDate):'next year'):b.status==='space'?'Space available'+(b.places&&b.places<=3?' · '+b.places+(b.places===1?' place left':' places left'):''):b.status==='workshop'?'Workshop'+(b.pubDate?' · '+fmtDate(b.pubDate,false):''):(b.category||'OH-SO ED'))}
/** Words into lines, keeping *italic* runs: each line is a list of pieces drawn one after another in the plain or italic face. */
function kitRich(ctx,txt,maxW,f,fi,ls){let s=String(txt==null?'':txt);if((s.match(/\*/g)||[]).length%2)s=s.replace(/\*(?=[^*]*$)/,'');
  const toks=[];let tI=false,tH=false,tU=false;s.split(/(==|__|\*)/).forEach(p=>{if(p==='*'){tI=!tI;return}if(p==='=='){tH=!tH;return}if(p==='__'){tU=!tU;return}p.split(/(\s+)/).forEach(w=>{if(w)toks.push({w,i:tI,hl:tH,ul:tU})})}); // 21 Dec: ==highlight==, __underline__
  const LS=ls&&'letterSpacing' in ctx?ls+'px':'';const meas=(w,it)=>{ctx.font=it?fi:f;if(LS)ctx.letterSpacing=LS;const m=ctx.measureText(w).width;if(LS)ctx.letterSpacing='0px';return m};
  const lines=[];let cur=[],cw=0;const end=()=>{while(cur.length&&cur[cur.length-1].sp)cw-=cur.pop().ww;if(cur.length)lines.push({segs:cur,w:cw});cur=[];cw=0};
  for(const t of toks){if(/^\s+$/.test(t.w)){if(/\n/.test(t.w)){end();continue}if(cur.length){const ww=meas(' ',t.i);cur.push({w:' ',i:t.i,ww,sp:true,hl:t.hl,ul:t.ul});cw+=ww}continue}
    const ww=meas(t.w,t.i);if(cw+ww>maxW&&cur.length)end();cur.push({w:t.w,i:t.i,ww,hl:t.hl,ul:t.ul});cw+=ww}
  end();return lines}
const kitIt=f=>'italic '+f;
/* 20 Dec: a title of two or more words, split into two even lines (at the space that makes them closest in width), so it can be set bigger */
// 20 Dec: title letters. Sentence case keeps capitals on short codes (KS3, GCSE), "I" and common names (English, Shakespeare, Frankenstein…)
const KIT_KEEP=new Set('I English French Spanish German Italian Latin Greek Mandarin British Britain England English Scotland Scottish Wales Welsh Ireland Irish Europe European America American Africa African Asia Asian Christmas Easter Victorian Elizabethan Shakespeare Dickens Shelley Frankenstein Macbeth Romeo Juliet Jekyll Hyde Scrooge Priestley Stevenson Orwell Austen Bronte Brontë Owen Sassoon Brooke Duffy Armitage Heaney Agard Nichols Tennyson Blake Wordsworth Keats Byron Hamlet Othello Lear Prospero Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December OH-SO ED'.split(' '));
function kitCase(t,m){t=String(t||'');if(m==='caps')return t.toUpperCase();if(m!=='sentence')return t;let start=true;
  return t.replace(/\S+/g,w=>{const c=w.replace(/[^A-Za-zÀ-ÿ0-9'’-]/g,'').replace(/['’]s$/,'');let o=w;
    if(start)o=w.replace(/[A-Za-zÀ-ÿ]/,x=>x.toUpperCase());else if(!(/\d/.test(c)||/[A-ZÀ-Þ]/.test(c.slice(1))||KIT_KEEP.has(c)))o=w.toLowerCase();
    start=/[.!?]\**$/.test(w);return o})}
function kitBalance(ctx,t){t=String(t||'').trim();if(/\n/.test(t))return null;const w=t.split(/ +/);if(w.length<2)return null;ctx.font='600 100px Jost, Arial, sans-serif';const m=x=>ctx.measureText(x.replace(/\*|==|__/g,'')).width;
  let best=null,bw=Infinity;for(let i=1;i<w.length;i++){const v=Math.max(m(w.slice(0,i).join(' ')),m(w.slice(i).join(' ')));if(v<bw){bw=v;best=w.slice(0,i).join(' ')+'\n'+w.slice(i).join(' ')}}return best}
function kitText(ctx,b,box,S,tone,T){
  const eyebrow=(b.eyebrow!=null?b.eyebrow:kitEyebrow(b)).toUpperCase();
  let last=null;const bal=kitBalance(ctx,b.title);
  for(let fs=S.title*(bal?1.3:1);fs>=S.title*.42;fs-=2){
    const plan=[];let y=0;const add=(lines,f,lh,c,ls,off)=>lines.forEach(r=>{plan.push({r,f,fi:kitIt(f),y:y+off,c,ls});y+=lh});
    if(T.eyebrow&&eyebrow){const f=`600 ${S.eye}px Jost, Arial, sans-serif`;add(kitRich(ctx,eyebrow,box.w,f,kitIt(f),.12*S.eye),f,S.eye*1.35,tone.muted,.12,S.eye);y+=S.eye*.9}
    const tf=`600 ${fs}px Jost, Arial, sans-serif`;let tL=bal?kitRich(ctx,bal,box.w,tf,kitIt(tf)):null; // bigger, on two even lines, when that fits
    if(!tL||tL.length>2||tL.some(l=>l.w>box.w)){if(fs>S.title)continue;tL=kitRich(ctx,b.title,box.w,tf,kitIt(tf));if(tL.some(l=>l.w>box.w))continue}add(tL,tf,fs*1.04,tone.ink,0,fs*.9);
    if(T.subtitle&&b.subtitle){y+=fs*.22;const sf=Math.max(S.sub*.75,Math.min(S.sub,fs*.5)),f=`500 ${sf}px Jost, Arial, sans-serif`;add(kitRich(ctx,b.subtitle,box.w,f,kitIt(f)),f,sf*1.25,tone.ink,0,sf)}
    const byl=b.byline!=null?b.byline:b.partner?'Taught by '+b.partner:'';if(T.partner&&byl){y+=S.small*.9;const f=`400 ${S.small}px Jost, Arial, sans-serif`;add(kitRich(ctx,byl,box.w,f,kitIt(f)).slice(0,3),f,S.small*1.35,tone.muted,0,S.small)}
    last={plan,h:y};if(y<=box.h)return last}
  return last} // never lose the title: the smallest try if nothing fits
const kitTfs=res=>Math.max(0,...(res?res.plan:[]).filter(p=>/^600 /.test(p.f)&&!p.ls).map(p=>parseFloat(p.f.slice(4))));
const kitLogoW=h=>!kitLogoI||!h?0:h*.55*((kitLogoI.naturalWidth||773)/(kitLogoI.naturalHeight||224));
/** The text either sits above the logo at full width, or runs down beside the logo in a narrower column: whichever lets the title be bigger. */
function kitFit(ctx,b,w,hAbove,wBeside,hBottom,S,tone,T){const a=kitText(ctx,b,{w,h:hAbove},S,tone,T);if(!(wBeside>0&&hBottom>hAbove))return a;const c=kitText(ctx,b,{w:wBeside,h:hBottom},S,tone,T);return kitTfs(c)>kitTfs(a)*1.04?c:a}
function kitCrop(ctx,img,x,y,w,h,shadow){const s=Math.max(w/img.naturalWidth,h/img.naturalHeight),sw=w/s,sh=h/s,sx=(img.naturalWidth-sw)/2,sy=Math.max(0,(img.naturalHeight-sh)*.3);
  if(shadow){ctx.save();ctx.shadowColor='rgba(0,0,0,.28)';ctx.shadowBlur=Math.round(w*.08);ctx.shadowOffsetY=Math.round(w*.035);ctx.fillStyle='#fff';ctx.fillRect(x,y,w,h);ctx.restore()}
  ctx.drawImage(img,sx,sy,sw,sh,x,y,w,h);return {x,y,w,h}}
function kitDrawText(ctx,res,x,y,center){ctx.textAlign='left';res.plan.forEach(p=>{ctx.fillStyle=p.c;const LS=p.ls&&'letterSpacing' in ctx?(p.ls*parseFloat(p.f.match(/(\d+(\.\d+)?)px/)[1]))+'px':'';if(LS)ctx.letterSpacing=LS;
  let lx=center==='right'?x-p.r.w:center?x-p.r.w/2:x;if(RICH_FX&&p.r.segs.some(g=>g.hl||g.ul))funMarks(ctx,p.r.segs,lx,y+p.y,parseFloat(p.f.match(/(\d+(\.\d+)?)px/)[1]));p.r.segs.forEach(g=>{ctx.font=g.i?p.fi:p.f;funFill(ctx,g,g.w,lx,y+p.y);lx+=g.ww});if(LS)ctx.letterSpacing='0px'})}
/* 20 Dec: a Sketch Studio drawing has wide empty margins: find where the drawing actually is (pixels unlike its background), so it can fill its space */
const kitTrimC=new Map();function kitTrim(img){const k=img.src;if(kitTrimC.has(k))return kitTrimC.get(k);const iw=img.naturalWidth,ih=img.naturalHeight,f=Math.min(1,240/Math.max(iw,ih)),w=Math.max(1,Math.round(iw*f)),h=Math.max(1,Math.round(ih*f));let r={sx:0,sy:0,sw:iw,sh:ih};
  try{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.drawImage(img,0,0,w,h);const d=g.getImageData(0,0,w,h).data,b0=[d[0],d[1],d[2]];let x0=w,y0=h,x1=-1,y1=-1;const col=new Array(w).fill(0);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;if(Math.abs(d[i]-b0[0])+Math.abs(d[i+1]-b0[1])+Math.abs(d[i+2]-b0[2])>48){col[x]++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}}
    if(x1>x0&&y1>y0){const pad=Math.round(Math.max(x1-x0,y1-y0)*.06);x0=Math.max(0,x0-pad);y0=Math.max(0,y0-pad);x1=Math.min(w-1,x1+pad);y1=Math.min(h-1,y1+pad);r={sx:x0/f,sy:y0/f,sw:(x1-x0+1)/f,sh:(y1-y0+1)/f};const th=Math.max(5,h*.05);let c0=-1,c1=-1;col.forEach((n,x)=>{if(n>th){if(c0<0)c0=x;c1=x}});if(c0>=0){r.scx=(c0+c1+1)/2/f;r.ssw=(c1-c0+1)/f}}}catch(_){}
  if(r.scx==null){r.scx=r.sx+r.sw/2;r.ssw=r.sw}kitTrimC.set(k,r);return r}
function kitBleedDrawn(ctx,img,W,H,y,h,dp){const t=kitTrim(img),top=Math.round(W*.06),foot=y+h*1.2,cap=y+h*1.45,z=(dp&&dp[2]||100)/100;
  // wide formats: as wide as the picture, so the floor strokes run off both edges; tall formats: as tall as the space above the words, cropping the sides
  const sW=W*1.02/t.sw,base=Math.min(sW,(cap-top)/t.sh),tall=Math.min((foot-top)/t.sh,sW*1.9,W*.94/Math.max(1,t.ssw)),s=Math.max(base,tall)*z,dw=t.sw*s,dh=t.sh*s;
  let dx=W/2-(t.scx-t.sx)*s;dx=dw>=W?Math.min(0,Math.max(W-dw,dx)):(W-dw)/2;let dy=Math.max(top,foot-dh);if(dp){dx+=(dp[0]||0)*W;dy+=(dp[1]||0)*H}
  ctx.drawImage(img,t.sx,t.sy,t.sw,t.sh,dx,dy,dw,dh);return {x:0,y,w:W,h}} // 20 Dec: the layout keeps its own box, so the words go where they always do
function kitFitDrawn(ctx,img,x,y,w,h,dp,W,H){const t=kitTrim(img),z=(dp&&dp[2]||100)/100,s=Math.min(w/t.sw,h/t.sh)*z,cw=Math.round(t.sw*s),ch=Math.round(t.sh*s);let cx=Math.round(x+(w-cw)/2),cy=Math.round(y+(h-ch)/2);if(dp){cx+=(dp[0]||0)*W;cy+=(dp[1]||0)*H}ctx.drawImage(img,t.sx,t.sy,t.sw,t.sh,cx,cy,cw,ch);return {x,y,w,h}} // 20 Dec: the layout keeps its own box, so zooming never pushes the words or logo out of the margins
function kitCover(ctx,img,x,y,w,h,shadow,align){const s=Math.min(w/img.naturalWidth,h/img.naturalHeight),cw=Math.round(img.naturalWidth*s),ch=Math.round(img.naturalHeight*s),cx=Math.round(align==='left'||align==='lefttop'?x:align==='right'?x+w-cw:x+(w-cw)/2),cy=Math.round(align==='lefttop'?y:y+(h-ch)/2);
  if(shadow){ctx.save();ctx.shadowColor='rgba(0,0,0,.28)';ctx.shadowBlur=Math.round(cw*.08);ctx.shadowOffsetY=Math.round(cw*.035);ctx.fillStyle='#fff';ctx.fillRect(cx,cy,cw,ch);ctx.restore()}ctx.drawImage(img,cx,cy,cw,ch);return {x:cx,y:cy,w:cw,h:ch}}
let kitLogoI=null,kitIconI=null,kitLogoDarkI=null;
/* the two full-picture layouts (20 Dec): one picture fills the frame, with the title over a soft shade ("Title on the picture")
   or with only the logo or social media icon in a corner ("Image only") */
const KIT_OVER_DEF={pos:'bottom',align:'auto',shade:'soft',eyebrow:true,subtitle:true,corner:'logo',cpos:'br',logo:'white',logoSize:100,sizes:null};
function kitFill(ctx,img,W,H){if(!img)return;const s=Math.max(W/img.naturalWidth,H/img.naturalHeight),sw=W/s,sh=H/s;ctx.drawImage(img,(img.naturalWidth-sw)/2,Math.max(0,(img.naturalHeight-sh)*.35),sw,sh,0,0,W,H)}
function kitFull(ctx,cv,b,size,T,po,img,tone){const W=cv.width,H=cv.height,u=W/1080,M=Math.round(64*u),O=Object.assign({},KIT_OVER_DEF,T.over||{}),OS=(O.sizes||{})[size]||{};
  if(img)kitFill(ctx,img,W,H);
  const corner=po.corner||O.corner||'logo',cpos=po.cpos||O.cpos||'br',lmode=po.lcol||O.logo||'white',icon=corner==='icon'&&!!kitIconI,LH=corner==='none'||lmode==='none'?0:Math.round((size==='story'?150:size==='landscape'?92:120)*u*(O.logoSize||100)/100),LHH=LH*.55;
  const mw=!LH?0:icon?LHH*1.25:kitLogoW(LH),mh=!LH?0:icon?LHH*1.25:LHH,right=cpos==='br'||cpos==='tr',top=cpos==='tr'||cpos==='tl';
  if(po.mode==='over'){const pos=po.opos||O.pos,oal=po.oal||O.align,al=oal==='auto'?(!LH?'left':right?'left':'right'):oal,ts=(Number(po.ots)||OS.title||100)/100*(size==='story'?1.25:size==='landscape'?.8:1),lz=(OS.label||100)/100,sz=(OS.sub||100)/100;
    const lift=LH&&((pos==='bottom')!==top)?mh+24*u:0,edge=pos==='top'?M+lift:H-M-lift,tw=W-2*M,maxL=H>W*1.4?9:H>W*1.1?7:5;
    const eb=O.eyebrow?String(b.eyebrow!=null?b.eyebrow:kitEyebrow(b)).toUpperCase():'';
    const B=[eb&&{k:'label',t:eb,base:26*u*lz},{k:'title',t:b.title,base:92*u*ts},O.subtitle&&b.subtitle&&{k:'sub',t:b.subtitle,base:40*u*sz}].filter(x=>x&&String(x.t||'').trim());
    let k=1;const lay=()=>B.forEach(x=>{x.fs=Math.round(x.base*k);x.f=`${x.k==='sub'?400:600} ${x.fs}px Jost, Arial, sans-serif`;x.ls=x.k==='label'?.12*x.fs:0;x.lines=kitRich(ctx,x.t,tw,x.f,kitIt(x.f),x.ls)});
    const main=B.find(x=>x.k==='title')||B[0];lay();while(main&&(main.lines.length>maxL||main.lines.some(l=>l.w>tw))&&k>.4){k-=.05;lay()}
    const gap=x=>x.k==='label'?x.fs*.75:x.k==='title'?main.fs*.3:0;let th=0;B.forEach((x,n)=>{th+=x.lines.length*x.fs*1.12+(n<B.length-1?gap(x):0)});
    const y0=pos==='top'?edge:edge-th;
    if(O.shade!=='none'){const a=O.shade==='strong'?.82:.62,g=pos==='top'?ctx.createLinearGradient(0,0,0,Math.min(H,y0+th+M*2.6)):ctx.createLinearGradient(0,Math.max(0,y0-M*2.6),0,H);
      (pos==='top'?[[0,a],[.55,a*.6],[1,0]]:[[0,0],[.45,a*.6],[1,a]]).forEach(([o,v])=>g.addColorStop(o,`rgba(0,0,0,${v})`));ctx.fillStyle=g;if(pos==='top')ctx.fillRect(0,0,W,Math.min(H,y0+th+M*2.6));else ctx.fillRect(0,Math.max(0,y0-M*2.6),W,H)}
    let y=y0;const ax=al==='center'?W/2:al==='right'?W-M:M;ctx.textAlign='left';
    B.forEach((x,n)=>{x.lines.forEach(L=>{y+=x.fs*1.12;ctx.fillStyle=x.k==='label'?'rgba(255,255,255,.86)':'#FFFFFF';if(x.ls&&'letterSpacing' in ctx)ctx.letterSpacing=x.ls+'px';let lx=al==='center'?ax-L.w/2:al==='right'?ax-L.w:ax;if(RICH_FX&&L.segs.some(g=>g.hl||g.ul))funMarks(ctx,L.segs,lx,y-x.fs*.22,x.fs);L.segs.forEach(g=>{ctx.font=g.i?kitIt(x.f):x.f;funFill(ctx,g,g.w,lx,y-x.fs*.22);lx+=g.ww});if('letterSpacing' in ctx)ctx.letterSpacing='0px'});if(n<B.length-1)y+=gap(x)})}
  if(LH){const x1=right?W-M:M+mw,yb=top?M+mh:H-M;ctx.save();ctx.shadowColor='rgba(0,0,0,.35)';ctx.shadowBlur=Math.round(18*u);
    if(icon)ctx.drawImage(kitIconI,x1-mw,yb-mh,mw,mh);else kitLogo(ctx,x1,yb,LH,[0,0,0],lmode,'#FFFFFF');ctx.restore()}
  return cv}
/* 20 Dec (Social upgrade §5): carousels with words. After the cover (and any other courses in the slideshow), your own slides,
   each with its own picture, words (with *italics*), alignment, zoom and position, and text size. Kept with the post's picture options. */
const kitSeg=(attr,cur,opts,lbl)=>`<div class="em-seg" role="group"${lbl?` aria-label="${lbl}"`:''}>${opts.map(([v,l])=>`<button type="button" ${attr}="${v}" aria-pressed="${cur===v}">${l}</button>`).join('')}</div>`;
function kitSlides(b){const s=kitPo(b.id).slides;return Array.isArray(s)?s:[]}
function kitSetSlides(b,L){kitSetPo(b.id,{slides:L.length?L:''})}
function kitSlEdit(b,i,patch){const L=kitSlides(b).map(x=>Object.assign({},x));if(!L[i])return;Object.assign(L[i],patch);kitSetSlides(b,L)}
function kitCoverSrc(b){const po=kitPo(b.id),ov=kitDrawn(b.id);return po.src||(ov&&ov.path)||b.cover||''}
function kitSlPool(b){const po=kitPo(b.id),ov=kitDrawn(b.id);return [...new Set([po.src,ov&&ov.path,b.cover,...(Array.isArray(po.pics)?po.pics:[])].filter(Boolean))]}
async function kitPrep(){try{await kitItal();await Promise.all(['500 30px Jost','italic 500 30px Jost'].map(f=>document.fonts.load(f)))}catch(_){}
  if(!kitLogoI&&BOOT.logo){try{kitLogoI=await kitLoadImg(BOOT.logo)}catch(_){}}if(!kitIconI&&BOOT.icon){try{kitIconI=await kitLoadImg(BOOT.icon)}catch(_){}}if(!kitLogoDarkI&&BOOT.logoDark){try{kitLogoDarkI=await kitLoadImg(BOOT.logoDark)}catch(_){}}}
function kitFillZ(ctx,img,W,H,z,px,py){const iw=img.naturalWidth,ih=img.naturalHeight,s=Math.max(W/iw,H/ih)*Math.max(1,(Number(z)||100)/100),sw=W/s,sh=H/s,mx=iw-sw,my=ih-sh;
  ctx.drawImage(img,mx*(px??.5),my*(py??.35),sw,sh,0,0,W,H);return {sw,sh,mx,my}}
async function kitSlide(b,size,i,tpl){const po=kitPo(b.id),s=kitSlides(b)[i];if(!s)return null;await kitPrep();
  const T=Object.assign({},KIT_TPL_DEF,tpl||kitSaved()),O=Object.assign({},KIT_OVER_DEF,T.over||{}),Z=KIT_SIZES[size],W=Z.w,H=Z.h,cv=document.createElement('canvas');cv.width=W;cv.height=H;
  const ctx=cv.getContext('2d'),u=W/1080,M=Math.round(64*u);ctx.fillStyle=b.tileColor||'#0F1747';ctx.fillRect(0,0,W,H);
  const src=s.src||kitCoverSrc(b);let img=null;if(src){try{img=await kitLoadImg(src)}catch(_){}}cv._m=img?kitFillZ(ctx,img,W,H,s.zoom,s.px,s.py):null;
  const corner=po.corner||O.corner||'logo',cpos=po.cpos||O.cpos||'br',lmode=po.lcol||O.logo||'white',icon=corner==='icon'&&!!kitIconI;
  const LH=!po.slLogo||corner==='none'||lmode==='none'?0:Math.round((size==='story'?150:120)*u*(O.logoSize||100)/100),LHH=LH*.55,mw=!LH?0:icon?LHH*1.25:kitLogoW(LH),mh=!LH?0:icon?LHH*1.25:LHH,right=cpos==='br'||cpos==='tr',top=cpos==='tr'||cpos==='tl';
  const SZ=(T.sizes||{})[size]||{},ts=((SZ.slide??SZ.title??T.titleSize??100)/100)*((Number(s.ts)||100)/100),tw=W-2*M,txt=String(s.text||'').trim();
  if(txt){const al=s.align||'left',edge=H-M-(LH&&!top?mh+24*u:0),maxL=H>W*1.4?12:H>W*1.1?10:8;let k=1,fs=0,f='',lines=[];
    const lay=()=>{fs=Math.round(52*u*ts*k);f=`500 ${fs}px Jost, Arial, sans-serif`;lines=kitRich(ctx,txt,tw,f,kitIt(f),0)};lay();while((lines.length>maxL||lines.some(l=>l.w>tw))&&k>.4){k-=.05;lay()}
    const th=lines.length*fs*1.2,y0=edge-th,a=O.shade==='strong'?.82:.62,g=ctx.createLinearGradient(0,Math.max(0,y0-M*2.6),0,H);
    [[0,0],[.45,a*.6],[1,a]].forEach(([o,v])=>g.addColorStop(o,`rgba(0,0,0,${v})`));ctx.fillStyle=g;ctx.fillRect(0,Math.max(0,y0-M*2.6),W,H);
    let y=y0;ctx.textAlign='left';ctx.fillStyle='#FFFFFF';lines.forEach(Ln=>{y+=fs*1.2;let lx=al==='center'?(W-Ln.w)/2:al==='right'?W-M-Ln.w:M;Ln.segs.forEach(q=>{ctx.font=q.i?kitIt(f):f;ctx.fillText(q.w,lx,y-fs*.26);lx+=q.ww})})}
  if(LH){const x1=right?W-M:M+mw,yb=top?M+mh:H-M;ctx.save();ctx.shadowColor='rgba(0,0,0,.35)';ctx.shadowBlur=Math.round(18*u);
    if(icon)ctx.drawImage(kitIconI,x1-mw,yb-mh,mw,mh);else kitLogo(ctx,x1,yb,LH,[0,0,0],lmode,'#FFFFFF');ctx.restore()}
  return cv}
function kitSave(bl,name){const a=document.createElement('a');a.href=URL.createObjectURL(bl);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}
const kitCvBlob=(cv,type)=>new Promise(ok=>cv.toBlob(ok,type||'image/png',.92));
function kitCarousel(b){const Ls=kitSlides(b),n=Ls.length,po=kitPo(b.id),books=kbBooks(b,kbB(b)),off=books.length,used=off+n,size=KIT.slideSize||'portrait',pool=kitSlPool(b),Z=KIT_SIZES[size];
  const G=KIT.sugg&&KIT.sugg.book===b.id&&KIT.sugg.slide!=null?KIT.sugg:null;if(n)setTimeout(()=>kitSlPics(b));
  const row=(s,i)=>{const src=s.src||kitCoverSrc(b),N=off+i+1;
    return `<div class="ksl-row" data-ksl-row="${i}"><figure><div class="kit-picbox ksl-pv" style="aspect-ratio:${Z.w}/${Z.h}"><img data-ksl-pv="${i}" alt="Slide ${N}" draggable="false"></div><figcaption class="hint">Slide ${N}${s.zoom>100?' · drag the picture to move it':' · zoom in to move the picture'}</figcaption></figure>
    <div class="ksl-ed"><div class="field"><span class="em-lbl">Picture</span>${pool.length?`<div class="ksl-pick">${pool.map((p,j)=>`<button type="button" data-ksl-src="${esc(p)}" data-i="${i}" aria-pressed="${src===p}" aria-label="Use picture ${j+1}"><img src="${esc(p)}" alt="" loading="lazy"></button>`).join('')}</div>`:''}
      <div class="so-row"><button class="btn small" type="button" data-ksl-act="paste" data-i="${i}">Paste</button><label class="btn small kit-up">Upload<input type="file" data-ksl-file="${i}" accept="image/jpeg,image/png,image/webp" hidden></label><button class="btn small" type="button" data-ksl-act="sugg" data-i="${i}" aria-expanded="${!!(G&&G.slide===i)}">Suggest pictures</button></div>
      ${G&&G.slide===i?kitSuggPanel(G):''}${s.credit?`<p class="hint kit-credit">Credit to add to the post: ${esc(s.credit)}</p>`:''}</div>
    <div class="field"><label for="kslT${i}">Words <span class="hint">: use *asterisks* for italics</span></label><textarea id="kslT${i}" rows="3" data-ksl-t="${i}" placeholder="e.g. Shakespeare wrote *Macbeth* around 1606.">${esc(s.text||'')}</textarea></div>
    <div class="so-row ksl-ctl">${kitSeg(`data-i="${i}" data-ksl-al`,s.align||'left',[['left','Left'],['center','Centre'],['right','Right']],'Alignment for slide '+N)}
      <label class="ksl-rng">Zoom <input type="range" min="100" max="300" value="${s.zoom||100}" data-ksl-z="${i}" aria-label="Zoom for slide ${N}"></label>
      <label class="ksl-rng">Text size <input type="range" min="40" max="300" value="${s.ts||100}" data-ksl-ts="${i}" aria-label="Text size for slide ${N}"><output data-ksl-tsv="${i}">${s.ts||100}%</output></label>${n>1?`<button class="linkbtn" type="button" data-ksl-act="szall" data-i="${i}">Use for all slides</button>`:''}</div>
    <div class="so-row">${i?`<button class="btn small" type="button" data-ksl-act="up" data-i="${i}" aria-label="Move slide ${N} earlier">↑</button>`:''}${i<n-1?`<button class="btn small" type="button" data-ksl-act="down" data-i="${i}" aria-label="Move slide ${N} later">↓</button>`:''}<button class="btn small" type="button" data-ksl-act="dl" data-i="${i}">Download</button><button class="btn small" type="button" data-ksl-act="del" data-i="${i}">Remove</button></div></div></div>`};
  return `<div class="em-card kit-pics kit-car" style="margin-top:16px"><div class="kit-ph"><h2 class="em-h" style="margin:0">Carousel</h2>${n?`<button class="btn small" type="button" data-ksl-act="dlall">Download all ${Math.min(10,used)}</button>`:''}</div>
    <p class="hint" style="margin:0">The picture above is the cover, the first slide${off>1?`, followed by the ${off-1} other course${off===2?'':'s'} in the slideshow`:''}. Add your own slides after it, each with its own picture and words set over the bottom of the picture. Put *asterisks* around words to set them in italics. The text size starts from “Slide text size” in the picture template. Instagram and Facebook take up to 10 slides; this carousel has ${used}.</p>
    ${n?`<div class="so-row kit-slopts"><span class="em-lbl">Show slides as</span>${kitSeg('data-ksl-size',size,[['square','Square'],['portrait','Portrait']],'Slide size')}<span class="em-lbl">Logo on the slides</span>${kitSeg('data-ksl-logo',po.slLogo?'1':'0',[['0','No'],['1','Yes, as on the cover']],'Logo on the slides')}</div><div class="ksl">${Ls.map(row).join('')}</div>`:''}
    <div class="so-row">${used<10?`<button class="btn small solid" type="button" data-ksl-act="add">Add a slide</button>${pool.length>1?`<button class="btn small" type="button" data-ksl-act="addall">Add a slide for each picture</button>`:''}`:'<span class="hint">That’s the 10-slide limit.</span>'}</div></div>`}
async function kitSlPics(b,only){const Ls=kitSlides(b),size=KIT.slideSize||'portrait',po=kitPo(b.id);KIT.slc=KIT.slc||{};KIT.slm=KIT.slm||{};if(Object.keys(KIT.slc).length>60)KIT.slc={};
  const sig=JSON.stringify([size,po.slLogo,po.corner,po.cpos,po.lcol,po.src,kitDrawn(b.id),KIT.tpl&&KIT.tpl.over,KIT.tpl&&KIT.tpl.sizes]);
  for(let i=0;i<Ls.length;i++){if(only!=null&&i!==only)continue;if(!document.querySelector(`[data-ksl-pv="${i}"]`))continue;const key=b.id+'|'+JSON.stringify(Ls[i])+'|'+sig;
    if(!KIT.slc[key]){try{const cv=await kitSlide(b,size,i);KIT.slc[key]={u:cv.toDataURL('image/jpeg',.85),m:cv._m}}catch(_){continue}}
    const el=document.querySelector(`[data-ksl-pv="${i}"]`);if(el){el.src=KIT.slc[key].u;KIT.slm[i]=KIT.slc[key].m}}}
let kitSlT=0,kitSlPan=null;function kitSlLater(b,i,ms){clearTimeout(kitSlT);kitSlT=setTimeout(()=>kitSlPics(b,i),ms??200)}
app.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-ksl-act],[data-ksl-src],[data-ksl-size],[data-ksl-logo],[data-ksl-al]');if(!t)return;const b=bookById(KIT.book);if(!b)return;
  const D=t.dataset,i=+D.i,Ls=kitSlides(b),size=KIT.slideSize||'portrait',A=D.kslAct;
  if(D.kslSize){KIT.slideSize=D.kslSize;socPaint();return}
  if(D.kslLogo){kitSetPo(b.id,{slLogo:D.kslLogo==='1'?true:''});socPaint();return}
  if(D.kslSrc){kitSlEdit(b,i,{src:D.kslSrc,px:null,py:null,zoom:null,credit:''});socPaint();return}
  if(D.kslAl){kitSlEdit(b,i,{align:D.kslAl});socPaint();return}
  if(A==='add'||A==='addall'){const room=10-kbBooks(b,kbB(b)).length-Ls.length;if(room<1)return;const taken=new Set([kitCoverSrc(b),...Ls.map(s=>s.src||kitCoverSrc(b))]),fresh=kitSlPool(b).filter(p=>!taken.has(p));
    const add=A==='addall'?fresh.slice(0,room):[fresh[0]||''];if(!add.length){toast('Every picture already has a slide.');return}kitSetSlides(b,[...Ls.map(x=>Object.assign({},x)),...add.map(src=>({src,text:'',align:'left'}))]);socPaint();return}
  if(A==='del'){const M=Ls.slice();M.splice(i,1);kitSetSlides(b,M);if(KIT.sugg&&KIT.sugg.slide!=null)KIT.sugg=null;socPaint();return}
  if(A==='up'||A==='down'){const j=i+(A==='up'?-1:1),M=Ls.slice();if(!M[j])return;[M[i],M[j]]=[M[j],M[i]];kitSetSlides(b,M);socPaint();return}
  if(A==='szall'){const v=(Ls[i]||{}).ts||100;kitSetSlides(b,Ls.map(x=>Object.assign({},x,{ts:v})));socPaint();toast('Every slide’s text is now '+v+'%');return}
  if(A==='paste'){try{const items=await navigator.clipboard.read();for(const ci of items){const ty=ci.types.find(x=>x.startsWith('image/'));if(ty){await kitAddFile(b,new File([await ci.getType(ty)],'pasted.'+ty.split('/')[1],{type:ty}),'a pasted picture','',i);return}}toast('There’s no picture on the clipboard. Copy one first.')}catch(_){KIT.slFocus=i;toast('Press ⌘V (Ctrl+V on Windows) to paste the picture into this slide.')}return}
  if(A==='sugg'){if(KIT.sugg&&KIT.sugg.book===b.id&&KIT.sugg.slide===i){KIT.sugg=null;socPaint();return}KIT.sugg={book:b.id,q:b.subject||b.title,cred:false,slide:i};kitSuggRun();return}
  if(A==='dl'||A==='dlall'){t.disabled=true;try{const books=kbBooks(b,kbB(b)),off=books.length;
      if(A==='dlall'){for(let k=0;k<books.length;k++){kitSave(await kitBlob(books[k],size,'image/png'),`ohsoed-${b.id}-slide${k+1}-${size}.png`);await new Promise(r=>setTimeout(r,400))}}
      const idx=A==='dl'?[i]:Ls.map((_,k)=>k).slice(0,Math.max(0,10-off));for(const k of idx){const cv=await kitSlide(b,size,k);if(cv){kitSave(await kitCvBlob(cv),`ohsoed-${b.id}-slide${off+k+1}-${size}.png`);if(A==='dlall')await new Promise(r=>setTimeout(r,400))}}}
    catch(_){toast('Couldn’t make the picture')}t.disabled=false;return}});
app.addEventListener('input',e=>{const D=e.target.dataset||{};if(D.kslT===undefined&&D.kslZ===undefined&&D.kslTs===undefined)return;const b=bookById(KIT.book);if(!b)return;
  if(D.kslT!==undefined){kitSlEdit(b,+D.kslT,{text:e.target.value});kitSlLater(b,+D.kslT,300);return}
  if(D.kslZ!==undefined){kitSlEdit(b,+D.kslZ,{zoom:+e.target.value});kitSlLater(b,+D.kslZ);const fc=e.target.closest('.ksl-row');const c=fc&&fc.querySelector('figcaption');if(c)c.textContent=c.textContent.split(' · ')[0]+(+e.target.value>100?' · drag the picture to move it':' · zoom in to move the picture');return}
  if(D.kslTs!==undefined){kitSlEdit(b,+D.kslTs,{ts:+e.target.value});const o=document.querySelector(`[data-ksl-tsv="${D.kslTs}"]`);if(o)o.textContent=e.target.value+'%';kitSlLater(b,+D.kslTs)}});
app.addEventListener('change',async e=>{const D=e.target.dataset||{};if(D.kslFile===undefined)return;const b=bookById(KIT.book);if(!b)return;const f=e.target.files&&e.target.files[0];e.target.value='';if(f)await kitAddFile(b,f,f.name,'',+D.kslFile)});
app.addEventListener('pointerdown',e=>{const r=e.target.closest&&e.target.closest('[data-ksl-row]');KIT.slFocus=r?+r.dataset.kslRow:null;const im=e.target.closest&&e.target.closest('img[data-ksl-pv]');if(!im)return;
  const b=bookById(KIT.book);if(!b)return;e.preventDefault();try{im.setPointerCapture(e.pointerId)}catch(_){}const i=+im.dataset.kslPv,s=kitSlides(b)[i]||{};kitSlPan={b,i,im,x:e.clientX,y:e.clientY,id:e.pointerId,px:s.px??.5,py:s.py??.35}});
app.addEventListener('pointermove',e=>{const P=kitSlPan;if(!P||e.pointerId!==P.id)return;const m=(KIT.slm||{})[P.i];if(!m)return;const dx=e.clientX-P.x,dy=e.clientY-P.y;P.x=e.clientX;P.y=e.clientY;
  if(m.mx>0)P.px=Math.min(1,Math.max(0,P.px-dx*m.sw/P.im.clientWidth/m.mx));if(m.my>0)P.py=Math.min(1,Math.max(0,P.py-dy*m.sh/P.im.clientHeight/m.my));
  kitSlEdit(P.b,P.i,{px:Math.round(P.px*1000)/1000,py:Math.round(P.py*1000)/1000});if(!P.t)P.t=setTimeout(()=>{P.t=0;kitSlPics(P.b,P.i)},70)});
const kitSlUp=e=>{const P=kitSlPan;if(!P||e.pointerId!==P.id)return;kitSlPan=null;clearTimeout(P.t);kitSlPics(P.b,P.i)};
app.addEventListener('pointerup',kitSlUp);app.addEventListener('pointercancel',kitSlUp);
function kitTint(img,col){const c=document.createElement('canvas');c.width=img.naturalWidth||773;c.height=img.naturalHeight||224;const x=c.getContext('2d');x.drawImage(img,0,0,c.width,c.height);if(col){x.globalCompositeOperation='source-in';x.fillStyle=col;x.fillRect(0,0,c.width,c.height)}return c}
function kitLogo(ctx,right,bottom,h,bg,mode,ink){ // the site logo, right/bottom aligned
  if(mode==='none'||!kitLogoI)return 0;
  const L=kitLum(bg),auto=ink||((1.05/(L+.05))>=((L+.05)/.05)?'#FFFFFF':'#000000'); // auto: the same colour as the text
  let im=kitLogoI,col=mode==='white'?'#FFFFFF':mode==='black'?'#000000':mode==='brand'?(L<.32?'':'#0F1747'):auto; // brand: as the logo is on a dark background, navy on a light one
  // 20 Dec (§2) uploaded: the website logo (it sits on navy) on a dark background; on a light one, the "logo for light backgrounds" from Website › Logo, else navy
  if(mode==='uploaded'){if(L<.32)col='';else if(kitLogoDarkI){im=kitLogoDarkI;col=''}else col='#0F1747'}
  const ar=(im.naturalWidth||773)/(im.naturalHeight||224),lh=h*.55,w=lh*ar;
  ctx.drawImage(kitTint(im,col),right-w,bottom-lh,w,lh);return w}
let RICH_N=0;
async function kitRender(b,size,tpl,po){po=po||kitPo(b.id);const T=Object.assign({},KIT_TPL_DEF,tpl||kitSaved()),cols=funCols(T),fam=kitFunFam(T),fun=Array.isArray(po.fun)?po.fun:(T.funDefault||[]);
  if(fun.some(f=>f.t!=='d'))await funFontsReady(fam);
  RICH_N++;RICH_FX={hl:cols[1],ul:cols[0],hlInk:funOn(cols[1],'#1D2126')};let cv;
  try{cv=await kitRender0(b,size,tpl,po)}finally{if(--RICH_N<=0){RICH_N=0;RICH_FX=null}}
  (KIT.funBoxes=KIT.funBoxes||{})[(tpl?'tpl':b.id)+'/'+size]=fun.length&&cv?funDraw(cv.getContext('2d'),cv.width,cv.height,fun,cols,fam,'#1D2126'):[];return cv}
async function kitRender0(b,size,tpl,po){
  po=po||kitPo(b.id);const ov=kitDrawn(b.id);if(po.src)b=Object.assign({},b,{cover:po.src});else if(ov)b=Object.assign({},b,{cover:ov.path});
  {const H=kbHeadFor(b);if(H)b=Object.assign({},b,{title:H,subtitle:b.title})}
  if(po.wTitle||po.wSub||po.wLabel)b=Object.assign({},b,po.wTitle?{title:po.wTitle}:{},po.wSub?{subtitle:po.wSub}:{},po.wLabel?{eyebrow:po.wLabel}:{});
  const drawn=!po.src&&!!ov; // 20 Dec: a Sketch Studio drawing (not a photo)
  const T=Object.assign({},KIT_TPL_DEF,tpl||kitSaved());
  b=Object.assign({},b,{title:kitCase(b.title,po.tcase||T.titleCase)}); // 20 Dec: title letters (the post's choice, else the template's)
  if(po.tone)T.tone=po.tone; // 20 Dec: text colour for this post (the logo on Automatic follows it)
  // 20 Dec: with a drawing, no "Taught by", and the small label goes to the top left (on the link card it stays with the title)
  const topLabel=drawn&&T.eyebrow&&size!=='landscape'?String(b.eyebrow!=null?b.eyebrow:kitEyebrow(b)).toUpperCase().trim():'';const eyeOn=T.eyebrow;if(drawn){T.partner=false;if(size!=='landscape')T.eyebrow=false}
  if(po.corner==='none')T.logo='none';else if((po.corner==='logo'||po.corner==='icon')&&T.logo==='none')T.logo='auto';if(po.lcol)T.logo=po.lcol;
  if(po.cpos==='bl'||po.cpos==='tl')T.logoSide='left';else if(po.cpos==='br'||po.cpos==='tr')T.logoSide='right';
  const Z=KIT_SIZES[size],W=Z.w,H=Z.h,cv=document.createElement('canvas');cv.width=W;cv.height=H;const ctx=cv.getContext('2d');
  try{await kitItal();await Promise.all(['400 60px Jost','500 30px Jost','600 30px Jost','italic 400 60px Jost','italic 500 30px Jost','italic 600 30px Jost'].map(f=>document.fonts.load(f)))}catch(_){}if(!kitLogoI&&BOOT.logo){try{kitLogoI=await kitLoadImg(BOOT.logo)}catch(_){}}if(!kitIconI&&BOOT.icon){try{kitIconI=await kitLoadImg(BOOT.icon)}catch(_){}}if(!kitLogoDarkI&&BOOT.logoDark){try{kitLogoDarkI=await kitLoadImg(BOOT.logoDark)}catch(_){}}
  const rgb=kitHex(T.bg==='custom'?T.bgColor:b.tileColor),dark=T.tone==='light'?true:T.tone==='dark'?false:kitLum(rgb)<.32;
  const tone=dark?{ink:'#FFFFFF',muted:'rgba(255,255,255,.78)'}:{ink:'#1E2828',muted:'rgba(30,40,40,.72)'};
  ctx.fillStyle=`rgb(${rgb.join(',')})`;ctx.fillRect(0,0,W,H);
  let img=null;const cov=b.cover||BOOT.icon;if(cov){try{img=await kitLoadImg(cov)}catch(_){}}
  if(img&&drawn&&T.bg!=='custom'){try{const c0=document.createElement('canvas');c0.width=c0.height=1;const g0=c0.getContext('2d');g0.drawImage(img,2,2,1,1,0,0,1,1);const d=g0.getImageData(0,0,1,1).data;rgb[0]=d[0];rgb[1]=d[1];rgb[2]=d[2];ctx.fillStyle=`rgb(${rgb.join(',')})`;ctx.fillRect(0,0,W,H)}catch(_){}} // the drawing's own background, so it blends in
  if(po.mode==='image'||po.mode==='over')return kitFull(ctx,cv,b,size,T,po,img,tone);
  const SZ=(T.sizes||{})[size]||{},r=img?img.naturalWidth/img.naturalHeight:.75,u=W/1080,cs=(SZ.pic??T.coverSize)/100,ts=(SZ.title??T.titleSize)/100*(drawn?(Number(((po.tsz)||{})[size])||100)/100:1),lz=(SZ.label??100)/100; // 20 Dec (§1): sizes for each format
  const S={title:86*u*ts,sub:34*u,small:27*u,eye:24*u*lz};
  const urlTxt=(T.urlText||'').trim()||kitBase().replace(/^https?:\/\//,'').replace(/\/$/,'');
  const bz=size==='story'?1.4:1;const brand=(x,yb,small,center)=>{if(!T.url)return;ctx.font=`500 ${(small?17:21)*u*bz}px Jost, Arial, sans-serif`;ctx.fillStyle=tone.muted;ctx.textAlign=center?'center':'left';ctx.fillText(urlTxt,x,yb);ctx.textAlign='left'};
  const LH=T.logo==='none'?0:Math.round((size==='story'?150:size==='landscape'?92:120)*u*T.logoSize/100);
  const M=Math.round(84*u),LW=kitLogoW(LH),LHH=LH*.55,hang=String(T.hang)!=='false',bot=T.pos==='bottom',rightT=T.side==='right',logoL=T.logoSide==='left',center=T.coverAlign==='center';
  const icon=po.corner==='icon'&&!!kitIconI,IW=LHH*1.25,mark=(right,bottom)=>{if(!LH)return;if(icon)ctx.drawImage(kitIconI,right-IW,bottom-IW,IW,IW);else kitLogo(ctx,right,bottom,LH,rgb,T.logo,tone.ink)};
  const logo=yb=>mark(logoL?M+(icon?IW:LW):W-M,yb);
  const dp=((po.dpan)||{})[size];
  const topL=r=>{if(topLabel){const fs=Math.round(34*u*(((T.sizes||{})[size]||{}).label??100)/100*(size==='story'?1.25:1)),f=`600 ${fs}px Jost, Arial, sans-serif`;ctx.save();ctx.font=f;ctx.fillStyle=tone.muted;ctx.textAlign='left';if('letterSpacing' in ctx)ctx.letterSpacing=(fs*.12)+'px';ctx.fillText(topLabel,M,Math.round(M+fs*.74));ctx.restore()}return r};
  const toff=drawn?(((po.toff)||{})[size]||null):null; // 20 Dec: words dragged to a new place, kept inside the margins
  const kitDT=(c,res,x,y,al)=>{if(toff&&res){const bw=Math.max(0,...res.plan.map(q=>q.r.w)),l=al==='right'?x-bw:al?x-bw/2:x;x+=Math.max(M-l,Math.min(W-M-(l+bw),toff[0]*W));y+=Math.max(M-y,Math.min(H-M-(y+res.h),toff[1]*H))}kitDrawText(c,res,x,y,al)};
  const fitv=((po.fit)||{})[size],pic=(x,y,w,h)=>img?(drawn?((fitv?fitv==='full':size==='landscape')?kitFitDrawn(ctx,img,x,y,w,h,fitv==='full'&&dp?[dp[0],dp[1],100]:dp,W,H):topL(kitBleedDrawn(ctx,img,W,H,y,h,dp))):(fitv?fitv==='crop':hang&&b.cover)?kitCrop(ctx,img,x,y,w,h,T.shadow):kitCover(ctx,img,x,y,w,h,T.shadow,center?'center':rightT?'right':'lefttop')):{x,y,w,h};
  // 20 Dec: words where you choose them (a corner, or the middle on the left or right), over the drawing, inside the margins and clear of the logo
  const tpos=drawn&&img?String(((po.tpos)||{})[size]||''):'';
  if(/^(top|middle|bottom)-(left|right)$/.test(tpos)){const [vp,hp]=tpos.split('-'),mg=M;
    kitBleedDrawn(ctx,img,W,H,0,(H-mg)/1.2,dp);
    const TT=Object.assign({},T,{eyebrow:eyeOn}),S2=size==='landscape'?{title:58*ts,sub:26,small:21,eye:27*lz}:Object.assign({},S,{eye:S.eye*1.6}),tw=W*(size==='landscape'?.5:.66);
    const res=kitText(ctx,b,{w:tw,h:H*(size==='landscape'?.6:.42)},S2,tone,TT),rh=res?res.h:0,lift=vp==='bottom'&&LH?LHH+Math.round(72*u):0; // above the logo's line, whichever side the logo is on
    const ty=vp==='top'?mg:vp==='middle'?Math.round((H-rh)/2):H-mg-rh-lift;
    if(res)kitDT(ctx,res,hp==='right'?W-mg:mg,ty,hp==='right'?'right':false);
    mark(logoL?mg+(icon?IW:LW):W-mg,H-mg+8*u);return cv}
  if(size==='landscape'){ // picture on one side, hanging from the top (or standing on the bottom); text beside it
    const m=54,pw=Math.round(W*.44*cs),ph=H-2*m,px=rightT?m:W-m-pw,py=m; // the same margin on the three sides facing the edges
    const mg=M; // 20 Dec: one margin for the words, label and logo in every size
    const c=pic(px,py,pw,ph),tz=drawn?(Number(((po.tsz)||{})[size])||100)/100:1;let tx=rightT?c.x+c.w+50:mg,tw=rightT?W-mg-tx:c.x-50-mg;const st={title:58*ts,sub:26,small:21,eye:18*lz};
    if(tz>1){tw=Math.min(W-2*mg,Math.round(tw*(1+(tz-1)*2.2)));if(rightT)tx=W-mg-tw} // 20 Dec: a bigger Text size widens the words' column, over the drawing if need be
    const logoTop=bot?mg:H-mg-LHH,ty=bot?mg+LHH+34:mg;
    const res=bot?kitText(ctx,b,{w:tw,h:H-mg-ty},st,tone,T):kitFit(ctx,b,tw,logoTop-30-ty,logoL?0:tw-LW-30,H-mg-ty,st,tone,T);
    if(res)kitDT(ctx,res,rightT?tx:tx,ty,false);
    mark(rightT?W-mg:mg+(icon?IW:LW),bot?mg+LHH:H-mg+8*u); // 20 Dec: always in the corner on the words' side, on the same margin
    return cv}
  // square, portrait and story: the picture hangs from the top with the text below, or stands on the bottom with the text above
  const pw=W-2*M,ph=Math.round(H*(size==='story'?.5:size==='portrait'?.44:.4)*cs);
  const px=M,py=bot?H-M-ph:M; // the same margin on the three sides facing the edges
  const c=pic(px,py,pw,ph);
  const k2=size==='story'?1.4:1.15,S2={title:S.title*k2,sub:S.sub*k2,small:S.small*k2,eye:S.eye*k2};
  const tX=center?W/2:rightT?W-M:M,tAl=center?true:rightT?'right':false;
  if(!bot){
    const ty=drawn&&size==='square'?c.y+c.h*.8:c.y+c.h+64*u,lb=H-M+8*u,above=lb-LHH-40*u-ty; // 20 Dec: on a square drawing post the words may start over the drawing's foot, so the title can be bigger
    const res=center?kitText(ctx,b,{w:W-2*M,h:above},S2,tone,T):kitFit(ctx,b,W-2*M,above,rightT!==logoL?0:W-2*M-LW-40*u,H-M-ty,S2,tone,T);
    if(res)kitDT(ctx,res,tX,drawn?Math.max(ty,Math.round(lb-LHH-40*u-res.h)):ty,tAl);logo(lb);
  }else{
    const lb=M+LHH;logo(lb);const ty=lb+56*u,res=kitText(ctx,b,{w:W-2*M,h:c.y-50*u-ty},S2,tone,T);
    if(res)kitDT(ctx,res,tX,ty,tAl);
  }
  return cv}
/* ---- the shared picture template (one for the whole team) ---- */
const KT_FMTS=[['square','Square'],['portrait','Portrait'],['story','Story / Reel cover'],['landscape','Landscape / link card']];
const KT_LOGO=[['auto','Same as the text'],['white','White'],['black','Black'],['brand','OH-SO ED colours'],['uploaded','Your uploaded logos'],['none','None']];
function ktSizes(T,kind,fmt){if(kind==='over'){const z=((T.over||{}).sizes||{})[fmt]||{};return {title:z.title??100,label:z.label??100,sub:z.sub??100}}const z=(T.sizes||{})[fmt]||{};return {pic:z.pic??T.coverSize,title:z.title??T.titleSize,label:z.label??100,slide:z.slide??100}}
function kitTplCard(){
  const T=kitT(),dirty=!!KIT.tplDraft,b=bookById(KIT.tplBook)||[...state.books].find(x=>x.status==='space'&&x.cover)||state.books.find(x=>x.cover)||state.books[0];
  if(!KIT.tplOpen)return `<div class="em-card kit-tplbar"><div><b>Picture templates</b><p class="hint" style="margin:0">Two layouts for every course’s social pictures: picture + text, and title on the picture. Background, picture, text, sizes and logo. Changes apply for everyone.</p></div><button class="btn small" type="button" data-kt="open">Edit templates</button></div>`;
  const kind=KIT.tplKind||'cover',fmt=KIT.tplFmt||'square',O=Object.assign({},KIT_OVER_DEF,T.over||{}),Z=ktSizes(T,kind,fmt);
  const seg=(k,opts)=>`<div class="em-seg">${opts.map(([v,l])=>`<button type="button" data-kt-set="${k}" data-v="${v}" aria-pressed="${String(T[k])===String(v)}">${l}</button>`).join('')}</div>`;
  const oseg=(k,opts)=>`<div class="em-seg">${opts.map(([v,l])=>`<button type="button" data-kt-oset="${k}" data-v="${v}" aria-pressed="${String(O[k])===String(v)}">${l}</button>`).join('')}</div>`;
  const chk=(k,l)=>`<label class="check"><input type="checkbox" data-kt-chk="${k}"${T[k]?' checked':''}> ${l}</label>`;
  const ochk=(k,l)=>`<label class="check"><input type="checkbox" data-kt-ochk="${k}"${O[k]?' checked':''}> ${l}</label>`;
  const rng=(k,l,mn,mx)=>`<label class="kit-rng"><span>${l}</span><input type="range" min="${mn}" max="${mx}" step="5" value="${T[k]}" data-kt-rng="${k}"><output>${T[k]}%</output></label>`;
  const srng=(k,l,mn,mx)=>`<label class="kit-rng"><span>${l}</span><input type="range" min="${mn}" max="${mx}" step="5" value="${Z[k]}" data-kt-sz="${k}"><output>${Z[k]}%</output></label>`;
  const fmts=`<div class="field"><span class="em-lbl">Sizes for <span class="hint">(the preview on the right is highlighted)</span></span><div class="em-seg kt-fmts">${KT_FMTS.map(([v,l])=>`<button type="button" data-kt-fmt="${v}" aria-pressed="${fmt===v}">${l}</button>`).join('')}</div></div>`;
  const books=[...state.books].sort((a,c)=>String(a.title).localeCompare(String(c.title)));
  const coverCtl=`<div class="field"><span class="em-lbl">Background</span>${seg('bg',[['book','Subject colour'],['custom','One colour']])}${T.bg==='custom'?`<div class="so-row so-bgs">${[['#F3F4FA','Mist'],['#FFFFFF','White'],['#0F1747','Navy'],['#E3CD4B','Mustard'],['#171B2B','Ink']].map(([v,l])=>`<button type="button" class="so-sw" data-kt-set="bgColor" data-v="${v}" title="${l}" aria-pressed="${T.bgColor.toLowerCase()===v.toLowerCase()}" style="background:${v}"></button>`).join('')}<input type="color" data-kt-col="bgColor" value="${esc(T.bgColor)}" aria-label="Other colour"></div>`:''}</div>
      <div class="field"><span class="em-lbl">Text colour</span>${seg('tone',[['auto','Automatic'],['dark','Dark'],['light','White']])}</div>
      <div class="field"><span class="em-lbl">Fun layer (words, doodles, stickers, title highlights)</span><div class="so-row" style="gap:10px"><select data-kt-txt="funFont" aria-label="Fun font">${[...FUN_FONTS.map(f=>[f,f]),['@head','Heading font (Jost)']].map(([v,l])=>`<option value="${v}"${(T.funFont||FUN_DEF.funFont)===v?' selected':''}>${l}</option>`).join('')}</select>${['fun1','fun2','fun3'].map((k,i)=>`<input type="color" data-kt-col="${k}" value="${esc(T[k]||FUN_DEF[k])}" aria-label="Fun colour ${i+1}" title="Fun colour ${i+1}${i===0?': hand-drawn underlines':i===1?': title highlights':''}">`).join('')}</div>
        <p class="kit-fsample" style="font-family:${esc(funFam(kitFunFam(T)))},cursive"><span style="color:${esc(T.fun1||FUN_DEF.fun1)}">Spaces left!</span> <span style="color:${esc(T.fun2||FUN_DEF.fun2)}">Join us</span> <span style="color:${esc(T.fun3||FUN_DEF.fun3)}">New!</span></p>
        <details class="kt-fund" data-kt-fund${KIT.funTplOpen?' open':''}><summary>Start every new post with… (${(T.funDefault||[]).length})</summary>${kitFunPanel(b,'tpl')}</details></div>
      <div class="field"><span class="em-lbl">Title letters</span>${seg('titleCase',[['typed','As typed'],['sentence','Sentence case'],['caps','FULL CAPS']])}</div>
      <div class="field"><span class="em-lbl">Layout</span>${seg('pos',[['top','Picture at the top, text below'],['bottom','Text at the top, picture at the bottom']])}${seg('hang',[['true','Fill the space (cropped)'],['false','Whole picture']])}${seg('side',[['left','Text on the left'],['right','Text on the right']])}${seg('logoSide',[['right','Logo on the right'],['left','Logo on the left']])}${seg('coverAlign',[['left','Picture lined up with the text'],['center','Everything centred']])}</div>
      <div class="field"><span class="em-lbl">Text beside the picture (square and landscape)</span>${seg('textAlign',[['top','Level with the top'],['middle','Middle']])}</div>
      ${fmts}${srng('pic','Picture size',60,140)}${srng('title','Title size',40,400)}${srng('label','Label size',40,400)}${srng('slide','Slide text size (carousels)',40,400)}
      <div class="field"><span class="em-lbl">Show</span><div class="kit-chks">${chk('eyebrow','Label (Space available, Starts September…)')}${chk('subtitle','Exam board or level')}${chk('partner','Teacher')}${chk('url','Web address')}${chk('shadow','Shadow under the picture')}</div>${T.url?`<input type="text" data-kt-txt="urlText" value="${esc(T.urlText)}" placeholder="${esc(kitBase().replace(/^https?:\/\//,'').replace(/\/$/,''))}" aria-label="Web address text" style="margin-top:6px">`:''}</div>
      <div class="field"><span class="em-lbl">Logo colour</span>${seg('logo',KT_LOGO)}</div>
      ${T.logo!=='none'?rng('logoSize','Logo size',70,180):''}`;
  const overCtl=`<p class="hint" style="margin:0">One picture fills the frame, with the title over it on a shade so it stays readable. Posts can change the text position, alignment and title size.</p>
      <div class="field"><span class="em-lbl">Text</span>${oseg('pos',[['bottom','At the bottom'],['top','At the top']])}${oseg('align',[['auto','Opposite the logo'],['left','Left'],['center','Centre'],['right','Right']])}</div>
      <div class="field"><span class="em-lbl">Title letters</span>${seg('titleCase',[['typed','As typed'],['sentence','Sentence case'],['caps','FULL CAPS']])}</div>
      <div class="field"><span class="em-lbl">Shade behind the text</span>${oseg('shade',[['soft','Soft'],['strong','Strong'],['none','None']])}</div>
      <div class="field"><span class="em-lbl">Show</span><div class="kit-chks">${ochk('eyebrow','Label above the title')}${ochk('subtitle','Second line')}</div></div>
      ${fmts}${srng('title','Title size',40,300)}${srng('label','Label size',40,300)}${srng('sub','Second line size',40,300)}
      <div class="field"><span class="em-lbl">In the corner</span>${oseg('corner',[['logo','Logo'],['icon','Social media icon'],['none','Nothing']])}${O.corner==='none'?'':oseg('cpos',[['br','Bottom right'],['bl','Bottom left'],['tr','Top right'],['tl','Top left']])}</div>
      ${O.corner==='logo'?`<div class="field"><span class="em-lbl">Logo colour</span>${oseg('logo',KT_LOGO.filter(x=>x[0]!=='none'))}</div>`:''}
      ${O.corner==='none'?'':`<label class="kit-rng"><span>${O.corner==='icon'?'Icon size':'Logo size'}</span><input type="range" min="70" max="180" step="5" value="${O.logoSize}" data-kt-orng="logoSize"><output>${O.logoSize}%</output></label>`}`;
  setTimeout(ktPreview);
  return `<div class="em-card kit-tpl"><div class="kit-tplhead"><b>Picture templates</b>${dirty?'<span class="pill sub-pending">Not saved</span>':''}<span style="margin-left:auto"></span><label class="hint">Preview with <select id="ktBook">${books.map(x=>`<option value="${esc(x.id)}"${b&&x.id===b.id?' selected':''}>${esc(x.title)}</option>`).join('')}</select></label></div>
    <div class="em-seg kt-kind" role="group" aria-label="Template">${[['cover','Picture + text'],['over','Title on the picture']].map(([v,l])=>`<button type="button" data-kt-kind="${v}" aria-pressed="${kind===v}">${l}</button>`).join('')}</div>
    <div class="kit-tplgrid"><div class="kit-tplctl">${kind==='over'?overCtl:coverCtl}
      <div class="so-row" style="margin-top:4px"><button class="btn solid small" type="button" data-kt="save"${dirty?'':' disabled'}>Save templates</button><button class="linkbtn" type="button" data-kt="discard"${dirty?'':' disabled'}>Discard changes</button><button class="linkbtn" type="button" data-kt="default">Back to the original</button><button class="linkbtn" type="button" data-kt="close" style="margin-left:auto">Close</button></div>
    </div><div class="kit-tplprev">${Object.entries(KIT_SIZES).map(([k,z])=>`<figure class="kit-pic${k===fmt?' kt-on':''}" data-kt-fig="${k}"><div class="kit-picbox" style="aspect-ratio:${z.w}/${z.h}"><img data-kt-pic="${k}" alt="${esc(z.n)} preview"></div><figcaption><b>${z.n}</b></figcaption></figure>`).join('')}</div></div></div>`}
let ktTimer=0;
function ktPreview(){clearTimeout(ktTimer);ktTimer=setTimeout(async()=>{const b=bookById(KIT.tplBook)||[...state.books].find(x=>x.status==='space'&&x.cover)||state.books.find(x=>x.cover)||state.books[0];if(!b)return;const T=kitT();
  const po=KIT.tplKind==='over'?{mode:'over'}:{};for(const k of Object.keys(KIT_SIZES)){const el=document.querySelector(`[data-kt-pic="${k}"]`);if(!el)return;try{const cv=await kitRender(b,k,T,po);el.src=cv.toDataURL('image/jpeg',.85)}catch(_){}}},120)}
function ktSet(k,v){KIT.tplDraft=Object.assign({},KIT.tplDraft||{},{[k]:v});const base=Object.assign({},KIT_TPL_DEF,KIT.tpl||{});const eq=(a,c)=>(a&&typeof a==='object')||(c&&typeof c==='object')?JSON.stringify(a??null)===JSON.stringify(c??null):String(a)===String(c);if(Object.keys(KIT.tplDraft).every(x=>eq(KIT.tplDraft[x],base[x])))KIT.tplDraft=null}
function ktRepaint(){socPaint();ktPreview()}
function ktOver(patch){const cur=kitT();ktSet('over',Object.assign({},KIT_OVER_DEF,cur.over||{},patch))}
app.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-kt-kind],[data-kt-fmt],[data-kt-oset]');if(!t||!t.closest('.kit-tpl'))return;const D=t.dataset;
  if(D.ktKind){KIT.tplKind=D.ktKind;ktRepaint();return}
  if(D.ktFmt){KIT.tplFmt=D.ktFmt;socPaint();ktPreview();return}
  if(D.ktOset){ktOver({[D.ktOset]:D.v});ktRepaint()}});
app.addEventListener('input',e=>{const D=e.target.dataset||{};if((D.ktSz===undefined&&D.ktOrng===undefined)||!e.target.closest('.kit-tpl'))return;const v=+e.target.value,cur=kitT(),fmt=KIT.tplFmt||'square';
  if(D.ktOrng!==undefined)ktOver({[D.ktOrng]:v});
  else if((KIT.tplKind||'cover')==='over'){const o=Object.assign({},KIT_OVER_DEF,cur.over||{});o.sizes=Object.assign({},o.sizes||{});o.sizes[fmt]=Object.assign({},ktSizes(cur,'over',fmt),{[D.ktSz]:v});ktSet('over',o)}
  else{const z=JSON.parse(JSON.stringify(cur.sizes||{}));z[fmt]=Object.assign({},ktSizes(cur,'cover',fmt),{[D.ktSz]:v});ktSet('sizes',z)}
  const o=e.target.nextElementSibling;if(o)o.textContent=e.target.value+'%';ktPreview();ktBadge()});
app.addEventListener('change',e=>{const D=e.target.dataset||{};if(D.ktOchk===undefined)return;ktOver({[D.ktOchk]:e.target.checked});ktRepaint()});
app.addEventListener('click',async e=>{
  if(!e.target.closest('#soc'))return;const t=e.target.closest('[data-kt],[data-kt-set]');if(!t)return;
  if(t.dataset.ktSet){ktSet(t.dataset.ktSet,t.dataset.v);ktRepaint();return}
  const a=t.dataset.kt;
  if(a==='open'){KIT.tplOpen=true;ktRepaint();return}
  if(a==='close'){if(KIT.tplDraft&&t.dataset.sure!=='1'){t.dataset.sure='1';t.textContent='Close without saving?';return}KIT.tplDraft=null;KIT.tplOpen=false;socPaint();return}
  if(a==='discard'){KIT.tplDraft=null;ktRepaint();return}
  if(a==='default'){const base=kitSaved();KIT.tplDraft=Object.keys(KIT_TPL_DEF).every(x=>String(base[x])===String(KIT_TPL_DEF[x]))?null:Object.assign({},KIT_TPL_DEF);ktRepaint();return}
  if(a==='save'){t.disabled=true;try{const r=await api('socialtplsave',{template:kitT()});KIT.tpl=r.template;KIT.tplDraft=null;KIT.pics={};toast('Templates saved. Every course’s pictures now use them.');ktRepaint()}catch(err){toast(err.message);t.disabled=false}return}
});
app.addEventListener('input',e=>{const D=e.target.dataset||{};if(!e.target.closest||!e.target.closest('.kit-tpl'))return;
  if(D.ktRng){ktSet(D.ktRng,+e.target.value);const o=e.target.nextElementSibling;if(o)o.textContent=e.target.value+'%';ktPreview();ktBadge();return}
  if(D.ktCol){ktSet(D.ktCol,e.target.value);document.querySelectorAll('[data-kt-set="bgColor"]').forEach(x=>x.setAttribute('aria-pressed','false'));ktPreview();ktBadge();return}
  if(D.ktTxt){ktSet(D.ktTxt,e.target.value);ktPreview();ktBadge();return}});
app.addEventListener('change',e=>{if(e.target.id==='ktBook'){KIT.tplBook=e.target.value;ktPreview();return}const D=e.target.dataset||{};if(D.ktChk){ktSet(D.ktChk,e.target.checked);ktRepaint()}});
function ktBadge(){const h=document.querySelector('.kit-tplhead');if(!h)return;const p=h.querySelector('.pill');if(KIT.tplDraft&&!p)h.querySelector('b').insertAdjacentHTML('afterend','<span class="pill sub-pending">Not saved</span>');if(!KIT.tplDraft&&p)p.remove();const s=document.querySelector('[data-kt="save"]'),d=document.querySelector('[data-kt="discard"]');if(s)s.disabled=!KIT.tplDraft;if(d)d.disabled=!KIT.tplDraft}
async function kitPics(b){for(const k of kitSizesOn()){if(KIT.book!==b.id)return;if(KIT.pics[b.id+'/'+k])continue;try{const cv=await kitRender(b,k);KIT.pics[b.id+'/'+k]=cv.toDataURL('image/jpeg',.9);const el=document.querySelector(`[data-kit-pic="${k}"]`);if(el)el.src=KIT.pics[b.id+'/'+k]}catch(_){}}kitPvPaint()}
/* 20 Dec: move and zoom a Sketch Studio drawing in each picture size: [x, y] as a share of the picture, zoom in percent */
function kitDp(b,k){const v=((kitPo(b.id).dpan)||{})[k];return Array.isArray(v)?v:[0,0,100]}
function kitSetDp(b,k,v){const all=Object.assign({},kitPo(b.id).dpan||{});if(v)all[k]=v;else delete all[k];kitSetPo(b.id,{dpan:Object.keys(all).length?all:''})}
const kitPicBusy={};async function kitPic1(b,k){if(kitPicBusy[k]){kitPicBusy[k]=2;return}kitPicBusy[k]=1;try{const cv=await kitRender(b,k);KIT.pics[b.id+'/'+k]=cv.toDataURL('image/jpeg',.9);const el=document.querySelector(`[data-kit-pic="${k}"]`);if(el)el.src=KIT.pics[b.id+'/'+k]}catch(_){}const again=kitPicBusy[k]===2;kitPicBusy[k]=0;if(again)kitPic1(b,k);else kitPvPaint()}
app.addEventListener('change',e=>{const k=e.target.dataset&&e.target.dataset.kitTp;if(!k)return;const b=bookById(KIT.book);if(!b)return;const all=Object.assign({},kitPo(b.id).tpos||{});if(e.target.value)all[k]=e.target.value;else delete all[k];kitSetPo(b.id,{tpos:Object.keys(all).length?all:''});kitPic1(b,k)});
app.addEventListener('input',e=>{const k=e.target.dataset&&e.target.dataset.kitZ;if(!k)return;const b=bookById(KIT.book);if(!b)return;const d=kitDp(b,k);kitSetDp(b,k,[d[0],d[1],+e.target.value]);kitPic1(b,k)});
app.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-kit-zr]');if(!t)return;const b=bookById(KIT.book);if(!b)return;const k=t.dataset.kitZr;kitSetDp(b,k,null);
  const po=kitPo(b.id),drop=key=>{const o=Object.assign({},po[key]||{});delete o[k];return Object.keys(o).length?o:''};kitSetPo(b.id,{tsz:drop('tsz'),toff:drop('toff'),tpos:drop('tpos')}); // Reset: the drawing, the words' size and place, all back
  [['kitZ',100],['kitTs',100]].forEach(([a,v])=>{const r=document.querySelector(`[data-${a==='kitZ'?'kit-z':'kit-ts'}="${k}"]`);if(r)r.value=v});const sel=document.querySelector(`[data-kit-tp="${k}"]`);if(sel)sel.value='';kitPic1(b,k)});
app.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-kit-dragw]');if(!t)return;const v=t.dataset.kitDragw;KIT.dragWords=v==='w'?true:v==='f'?'f':false;document.querySelectorAll('[data-kit-dragw]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.kitDragw===v)))});
app.addEventListener('input',e=>{const k=e.target.dataset&&e.target.dataset.kitTs;if(!k)return;const b=bookById(KIT.book);if(!b)return;const o=Object.assign({},kitPo(b.id).tsz||{});if(+e.target.value===100)delete o[k];else o[k]=+e.target.value;kitSetPo(b.id,{tsz:Object.keys(o).length?o:''});kitPic1(b,k)});
let kitDrag=null;
// 20 Dec: post steps, and the picture's "Change picture" / "All-sizes style" panels
app.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-kit-step],[data-kit-fold]');if(!t||!t.closest('#soc'))return;
  if(t.dataset.kitStep){KIT.step=+t.dataset.kitStep;try{sessionStorage.setItem('ose-kit-step',KIT.book+'|'+KIT.step)}catch(_){}socPaint();const m=document.querySelector('#soc .kit-shell');if(m&&m.getBoundingClientRect().top<0)m.scrollIntoView({block:'start'});return}
  const k=t.dataset.kitFold;KIT.fold=Object.assign({},KIT.fold||{},{[k]:!(KIT.fold||{})[k]});socPaint()});

/* 21 Dec (post builder handover §7): the Fun layer panel, for a post ('post') or for the template's starting set ('tpl').
   One row per element: words or icon, colour, size, tilt, line (doodles), to front, copy, remove. Every change goes through funAct(). */
let kitFunDrag=null,kitFunT=0,kitFunLiveBusy=0;
const kitFunFam=T=>T.funFont==='@head'?'Jost, Arial, sans-serif':(T.funFont||FUN_DEF.funFont);
const kitFunOf=b=>{const p=kitPo(b.id);return Array.isArray(p.fun)?p.fun:(kitSaved().funDefault||[])};
const kitTplBook=()=>bookById(KIT.tplBook)||[...state.books].find(x=>x.status==='space'&&x.cover)||state.books.find(x=>x.cover)||state.books[0];
const kitFunGet=(tgt,b)=>tgt==='tpl'?(kitT().funDefault||[]):kitFunOf(b);
function kitFunRepaint(tgt,b){const P=document.querySelector(`#soc .kit-fun[data-tgt="${tgt}"]`);if(P)P.outerHTML=kitFunPanel(b,tgt);const n=document.querySelector('#soc [data-kt-fund] summary');if(n&&tgt==='tpl')n.textContent=`Start every new post with… (${(kitT().funDefault||[]).length})`}
function kitFunPut(tgt,b,L,quick){if(tgt==='tpl'){ktSet('funDefault',L);ktBadge();ktPreview();if(!quick)kitFunRepaint(tgt,b);return}
  kitSetPo(b.id,{fun:L});if(quick){clearTimeout(kitFunT);kitFunT=setTimeout(()=>kitPics(b),200)}else socPaint()}
function kitFunPanel(b,tgt){tgt=tgt||'post';const L=kitFunGet(tgt,b),T=kitT(),fam=kitFunFam(T),cols=funCols(T),selK=tgt==='tpl'?'funSelT':'funSel',sel=KIT[selK]!=null&&L[KIT[selK]]?KIT[selK]:-1;funFontsReady(fam);
  const sw=(it,i,c,lab)=>`<button type="button" class="kit-fsw${String(it.c)===c?' on':''}" data-kfun="Col" data-c="${c}" data-i="${i}" title="${lab}" aria-label="${lab}" aria-pressed="${String(it.c)===c}" style="background:${funCol(c,cols,'#1D2126')}"></button>`;
  const SG=KIT.funSugg&&KIT.funSugg.tgt===tgt?KIT.funSugg.list:['New!','Spaces left!','Starts soon','Don’t miss it','Join us!','Free taster'];
  const row=(it,i)=>{const D=(it.t==='d'?FUN_DOODLES[it.k]:it.t==='k'?FUN_STICKERS[it.k]:null)||{};
    return `<div class="kit-fitem${i===sel?' on':''}"><span class="kit-fwho">${it.t==='d'?`<img src="${funIcon(it.k,'#F3F4FA')}" alt=""><span>${esc(D.n||'Doodle')}</span>`:`${it.t==='k'?`<img class="kit-fst" src="${funStickerIcon(it.k,funCol(it.c,cols,'#1D2126'),fam)}" alt="">`:''}<input type="text" data-kfun-txt="${i}" value="${esc(it.txt||'')}" maxlength="60" aria-label="${it.t==='k'?esc(D.n||'Sticker')+': its words':'Script words'}" title="${it.t==='k'?esc(D.n||'Sticker'):'Script words'}">`}</span>
      <span class="kit-fsws" role="group" aria-label="Colour">${sw(it,i,'0','Fun colour 1')}${sw(it,i,'1','Fun colour 2')}${sw(it,i,'2','Fun colour 3')}${sw(it,i,'w','White')}${sw(it,i,'k','Ink')}</span>
      <label class="kit-frng"><span class="hint">Size</span><input type="range" min="4" max="60" value="${Math.round((it.s||.2)*100)}" data-kfun-rng="s" data-i="${i}" aria-label="Size"></label>
      <label class="kit-frng"><span class="hint">Tilt</span><input type="range" min="-45" max="45" value="${Math.round(it.r||0)}" data-kfun-rng="r" data-i="${i}" aria-label="Tilt"></label>
      ${it.t==='d'?`<span class="em-seg kit-fline" role="group" aria-label="Line">${[['0.6','Thin'],['1','Normal'],['1.8','Thick']].map(([v,l])=>`<button type="button" data-kfun="W" data-w="${v}" data-i="${i}" aria-pressed="${String(it.w||1)===String(+v)}">${l}</button>`).join('')}</span>`:''}
      <span class="kit-fbtns"><button class="btn small" type="button" data-kfun="Front" data-i="${i}">To front</button><button class="btn small" type="button" data-kfun="Dup" data-i="${i}">Copy</button><button class="btn small" type="button" data-kfun="Del" data-i="${i}">Remove</button></span></div>`};
  const own=tgt==='post'&&Array.isArray(kitPo(b.id).fun),tl=(kitSaved().funDefault||[]).length;
  return `<div class="kit-panel kit-fun" data-tgt="${tgt}"><p class="hint" style="margin:0">${tgt==='post'?`Hand-written words, doodles and stickers over the picture, in the same place in every size: drag them on any picture. In the title, ==words== get a highlight and __words__ a hand-drawn underline. The font and colours are in Edit templates.${!own&&tl?' This post starts with the template’s set; your first change makes it this post’s own.':''}`:'These go on every new post’s pictures. Drag them on the pictures here to place them.'}</p>
    <div class="kit-frow"><input type="text" class="kit-ftxt" maxlength="60" placeholder="A word or two" aria-label="Script words to add"><button class="btn small" type="button" data-kfun="AddS">Add script words</button><button class="btn small" type="button" data-kfun="Sugg"${KIT.funBusy?' disabled':''}>${KIT.funBusy?'Suggesting…':'Suggest words'}</button>${SG.map(p=>`<button class="cms-chip kit-fph" type="button" data-kfun="Phr" data-p="${esc(p)}" style="font-family:${esc(funFam(fam))},cursive">${esc(p)}</button>`).join('')}</div>
    <div class="kit-frow"><span class="hint">Doodles</span>${Object.entries(FUN_DOODLES).map(([k,d])=>`<button type="button" class="kit-fic" data-kfun="AddD" data-k="${k}" title="${esc(d.n)}" aria-label="Add a doodle: ${esc(d.n)}"><img src="${funIcon(k,'#F3F4FA')}" alt=""></button>`).join('')}</div>
    <div class="kit-frow"><span class="hint">Stickers</span>${Object.entries(FUN_STICKERS).map(([k,d])=>`<button type="button" class="kit-fic kit-fst" data-kfun="AddK" data-k="${k}" title="${esc(d.n)}" aria-label="Add a sticker: ${esc(d.n)}"><img src="${funStickerIcon(k,cols[0],fam)}" alt=""></button>`).join('')}</div>
    ${L.length?`<div class="kit-flist">${L.map(row).join('')}</div>`:''}
    ${own?`<p style="margin:0"><button class="linkbtn" type="button" data-kfun="Reset">Start again from the template’s set</button></p>`:''}</div>`}
app.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-kfun]');if(!t||!t.closest('#soc'))return;const P=t.closest('.kit-fun');if(!P)return;const tgt=P.dataset.tgt||'post',b=tgt==='tpl'?kitTplBook():bookById(KIT.book);if(!b)return;
  const D=Object.assign({},t.dataset),act=D.kfun,selK=tgt==='tpl'?'funSelT':'funSel';
  if(act==='Sugg'){KIT.funBusy=1;kitFunRepaint(tgt,b);try{const dr=KIT.drafts[b.id]||{},ctx=[b.title,b.subtitle,kitPo(b.id).wTitle,Object.values(dr).find(Boolean)].filter(Boolean).join('\n');const r=await api('socialfunwords',{context:ctx});KIT.funSugg={tgt,list:r.phrases||[]};if(!(r.phrases||[]).length)toast('No suggestions came back. Try again.')}catch(err){toast(err.message)}KIT.funBusy=0;kitFunRepaint(tgt,b);return}
  if(act==='Reset'){KIT[selK]=null;kitFunPut(tgt,b,'');return}
  const L=funClone(kitFunGet(tgt,b)),txt=(P.querySelector('.kit-ftxt')||{}).value;
  if(act==='AddS'&&!String(txt||'').trim()){toast('Type a word or two first');return}
  if(act==='W'){const f=L[+D.i];if(!f)return;f.w=+D.w;KIT[selK]=+D.i}else{const k=funAct(L,act,D,txt);KIT[selK]=k>=0?k:null}
  if(tgt==='post')KIT.dragWords='f';kitFunPut(tgt,b,L)});
app.addEventListener('input',e=>{const t=e.target;if(!t||!t.dataset)return;const P=t.closest&&t.closest('#soc .kit-fun');if(!P)return;const tgt=P.dataset.tgt||'post',b=tgt==='tpl'?kitTplBook():bookById(KIT.book);if(!b)return;
  let i=null,patch=null;if(t.dataset.kfunTxt!==undefined){i=+t.dataset.kfunTxt;patch={txt:t.value.slice(0,60)}}else if(t.dataset.kfunRng){i=+t.dataset.i;const k=t.dataset.kfunRng;patch={[k]:k==='s'?(+t.value)/100:+t.value}}if(!patch)return;
  const L=funClone(kitFunGet(tgt,b));if(!L[i])return;Object.assign(L[i],patch);KIT[tgt==='tpl'?'funSelT':'funSel']=i;kitFunPut(tgt,b,L,true)});
app.addEventListener('toggle',e=>{const d=e.target;if(d&&d.matches&&d.matches('[data-kt-fund]'))KIT.funTplOpen=d.open},true);
// dragging: a fun element on any post picture or template preview (topmost first); otherwise the drawing's own drag runs
app.addEventListener('pointerdown',e=>{const im=e.target.closest&&e.target.closest('img[data-kit-pic],img[data-kt-pic]');if(!im)return;const tpl=!!im.dataset.ktPic,tgt=tpl?'tpl':'post',b=tpl?kitTplBook():bookById(KIT.book);if(!b)return;
  const k=tpl?im.dataset.ktPic:im.dataset.kitPic,Z=KIT_SIZES[k];if(!Z)return;const L=kitFunGet(tgt,b),fmode=!tpl&&KIT.dragWords==='f';
  if(!tpl){const P=kitPo(b.id);if(!fmode&&!P.src&&kitDrawn(b.id))return}
  const r=im.getBoundingClientRect(),fx=(e.clientX-r.left)/r.width*Z.w,fy=(e.clientY-r.top)/r.height*Z.h,selK=tpl?'funSelT':'funSel';
  const hit=((KIT.funBoxes||{})[(tpl?'tpl':b.id)+'/'+k]||[]).slice().reverse().find(q=>fx>=q.x0&&fx<=q.x1&&fy>=q.y0&&fy<=q.y1),i=hit?hit.i:(fmode&&KIT[selK]!=null&&L[KIT[selK]]?KIT[selK]:-1);
  if(i<0||!L[i]){if(fmode)e.stopImmediatePropagation();return}
  e.stopImmediatePropagation();e.preventDefault();try{im.setPointerCapture(e.pointerId)}catch(_){}
  if(KIT[selK]!==i){KIT[selK]=i;kitFunRepaint(tgt,b)}
  kitFunDrag={tgt,b,k,im,id:e.pointerId,i,ox:fx/Z.w-L[i].x,oy:fy/Z.h-L[i].y}},true);
app.addEventListener('pointermove',e=>{const D=kitFunDrag;if(!D||e.pointerId!==D.id)return;const r=D.im.getBoundingClientRect(),L=funClone(kitFunGet(D.tgt,D.b)),f=L[D.i];if(!f)return;
  f.x=+Math.max(0,Math.min(1,(e.clientX-r.left)/r.width-D.ox)).toFixed(4);f.y=+Math.max(0,Math.min(1,(e.clientY-r.top)/r.height-D.oy)).toFixed(4);
  if(D.tgt==='tpl'){ktSet('funDefault',L);if(!kitFunLiveBusy){kitFunLiveBusy=1;kitRender(D.b,D.k,kitT(),KIT.tplKind==='over'?{mode:'over'}:{}).then(cv=>{D.im.src=cv.toDataURL('image/jpeg',.85)}).catch(()=>{}).finally(()=>{kitFunLiveBusy=0})}}
  else{kitSetPo(D.b.id,{fun:L});kitPic1(D.b,D.k)}});
const kitFunEnd=e=>{const D=kitFunDrag;if(D&&e.pointerId===D.id){kitFunDrag=null;if(D.tgt==='tpl'){ktBadge();ktPreview();kitFunRepaint('tpl',D.b)}else kitPics(D.b)}};app.addEventListener('pointerup',kitFunEnd);app.addEventListener('pointercancel',kitFunEnd);
// palette icons drawn before their font arrived are drawn again once it has
try{document.fonts.addEventListener('loadingdone',()=>{if(!FUN_STALE)return;FUN_STALE=false;Object.keys(FUN_ICONS).forEach(k=>{if(k[0]==='k')delete FUN_ICONS[k]});['post','tpl'].forEach(tg=>{const b=tg==='tpl'?kitTplBook():bookById(KIT.book);if(b&&document.querySelector(`#soc .kit-fun[data-tgt="${tg}"]`))kitFunRepaint(tg,b)})})}catch(_){}
app.addEventListener('pointerdown',e=>{const im=e.target.closest&&e.target.closest('img[data-kit-pic]');if(!im)return;const b=bookById(KIT.book);if(!b||kitPo(b.id).src||!kitDrawn(b.id))return;e.preventDefault();try{im.setPointerCapture(e.pointerId)}catch(_){}const kk=im.dataset.kitPic,wo=((kitPo(b.id).toff)||{})[kk]||[0,0];kitDrag={b,k:kk,im,x:e.clientX,y:e.clientY,id:e.pointerId,words:!!KIT.dragWords,d:KIT.dragWords?wo.slice():kitDp(b,kk).slice()}});
app.addEventListener('pointermove',e=>{const D=kitDrag;if(!D||e.pointerId!==D.id)return;D.d[0]+=(e.clientX-D.x)/Math.max(1,D.im.clientWidth);D.d[1]+=(e.clientY-D.y)/Math.max(1,D.im.clientHeight);D.x=e.clientX;D.y=e.clientY;D.d[0]=Math.max(-.8,Math.min(.8,D.d[0]));D.d[1]=Math.max(-.8,Math.min(.8,D.d[1]));
  if(D.words){const o=Object.assign({},kitPo(D.b.id).toff||{});o[D.k]=[+D.d[0].toFixed(4),+D.d[1].toFixed(4)];kitSetPo(D.b.id,{toff:o})}else kitSetDp(D.b,D.k,[+D.d[0].toFixed(4),+D.d[1].toFixed(4),D.d[2]]);kitPic1(D.b,D.k)});
const kitDragEnd=e=>{if(kitDrag&&e.pointerId===kitDrag.id)kitDrag=null};app.addEventListener('pointerup',kitDragEnd);app.addEventListener('pointercancel',kitDragEnd);
async function kitBlob(b,size,type){const cv=await kitRender(b,size);return new Promise(ok=>cv.toBlob(ok,type||'image/png',.92))}
async function kitDownload(b,size){const bl=await kitBlob(b,size,'image/png');const a=document.createElement('a');a.href=URL.createObjectURL(bl);a.download=`ohsoed-${b.id}-${size}-${KIT_SIZES[size].w}x${KIT_SIZES[size].h}.png`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}

/* ---- views ---- */
async function kitPlanLoad(){try{KIT.plan=(await api('socialplan')).plan||[]}catch(e){KIT.plan=[];toast(e.message)}socPaint()}
const kitStat=x=>x.status==='next'?'Next year':x.status==='space'?'Space available':x.status==='workshop'?'Workshop':'Full or waiting list';
/* 20 Dec: this week's post ideas at the top of Social, each with a picture drawn ahead as a Sketch Studio drawing (first drafts:
   check, change or redraw them in the Studio). The course grid (teacher photos) is folded away underneath. */
// 20 Dec: a subject's roundel in white (public/roundels/white; the same list as src/lib/roundels.ts), shown while a moment has no drawing
const ROUNDELS=[[/english|literature/i,'OSE English Roundel.png'],[/french|spanish|german|italian|latin|language/i,'OSE Language Roundel.png'],[/math/i,'OSE Maths Roundel.png'],[/science|biology|chemistry|physics/i,'OSE Science Roundel.png'],[/geography/i,'OSE Geography Roundel.png'],[/history/i,'OSE History Roundel.png'],[/business/i,'OSE Business Roundel.png'],[/economics/i,'OSE Economics Roundel.png'],[/media/i,'OSE Media Roundel.png'],[/religio/i,'OSE Religion Roundel.png'],[/computing|computer|\bict\b/i,'OSE Computing Roundel.png']];
const roundelW=b=>{const s=String((b&&(b.subject||b.title))||'');return '/roundels/white/'+encodeURIComponent((ROUNDELS.find(([re])=>re.test(s))||[,'OSE Roundel.png'])[1])};
const kitWeekPic=x=>`/admin/social-api?action=studiopic&id=${encodeURIComponent(x.pic)}&v=${encodeURIComponent(x.picAt||'')}`; // the full picture, so the fine pencil strokes show on sharp screens
function kitWeekItems(){const M=KIT.moments;if(!M)return [];const ids=M.week||[];return ids.map(id=>(M.items||[]).find(x=>x.id===id)).filter(x=>x&&bookById(x.bookId))}
function kitWeek(){const M=KIT.moments;if(!M)return '';const its=kitWeekItems(),missing=its.filter(x=>!x.pic),failed=missing.filter(x=>x.picErr).length;
  const btn=missing.length&&KIT.ai?`<button class="btn small${KIT.weekDrawing?'':' solid'}" type="button" data-week-draw${KIT.weekDrawing?' disabled':''}>${KIT.weekDrawing?'<span class="spin"></span>Drawing the pictures…':`Draw ${missing.length===1?'the missing picture':'the '+missing.length+' missing pictures'}`}</button>`:'';
  return `<div class="kit-weekhead"><h2 class="em-h" style="margin:0">This week’s post ideas</h2><span class="so-row">${btn}<a class="btn small" href="/studio" target="_blank" rel="noopener">Check them in Sketch Studio</a><a class="btn small" href="/admin/moments">All moments</a></span></div>
  <p class="hint" style="margin:4px 0 14px;max-width:860px">Moments coming up this week, each with a picture drawn ahead in the Sketch Studio style. They’re first drafts: open Sketch Studio to check one, change it or draw it again, then in the post choose it with “Choose another drawing”.${failed?` ${failed} couldn’t be drawn; press the button to try again.`:''}</p>
  ${its.length?`<div class="mgrid kit-week">${its.map(x=>{const b=bookById(x.bookId),busy=!x.pic&&!x.picErr&&x.picTry&&Date.now()-Date.parse(x.picTry)<12*60e3;
    return `<article class="mc"><div class="mc-pic mc-draw" style="background:${esc(b.tileColor||'#0f1747')}">${x.pic?`<img src="${kitWeekPic(x)}" alt="" loading="lazy">`:`<img class="mc-roundel" src="${roundelW(b)}" alt=""><span class="mc-wait">${busy?'<span class="spin"></span>Drawing…':'No picture yet'}</span>`}<span class="mc-kind">${esc(MOM_KIND[x.kind]||x.kind)}</span></div>
    <div class="mc-body"><p class="mc-date">${x.date?esc(fmtDate(x.date,true))+' · '+kbDays(x.date):''}</p><h3>${esc(x.title)}</h3><p class="hint" style="margin:0">For: ${esc(b.title)}</p>${x.why?`<p class="mc-why">Why: ${esc(x.why)}</p>`:''}
    <div class="so-row mc-acts"><button class="btn solid small" type="button" data-kb-mom="${esc(x.id)}">Make a post</button>${KIT.ai&&(x.pic||x.picErr)?`<button class="linkbtn" type="button" data-week-redraw="${esc(x.id)}"${KIT.weekDrawing?' disabled':''}>Draw again</button>`:''}</div></div></article>`}).join('')}</div>`
  :`<div class="empty"><b>No moments this week yet.</b>Update the list on the Moments page.</div>`}`}
app.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-week-redraw]');if(!t||KIT.weekDrawing)return;const id=t.dataset.weekRedraw;KIT.weekDrawing=true;
  const M=KIT.moments,x=M&&(M.items||[]).find(y=>y.id===id);if(x){delete x.pic;delete x.picErr;x.picTry=new Date().toISOString()}socPaint();toast('Drawing it again: a minute or two. The old drawing stays in Sketch Studio.');
  try{const r=await api('socialredraw',{id});if(r.moments)KIT.moments=r.moments;toast(r.drawn?'Drawn again':'It couldn’t be drawn this time. Try again in a minute.')}catch(err){toast(err.message)}KIT.weekDrawing=false;socPaint()});
app.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-week-draw],[data-kit-courses]');if(!t)return;
  if(t.dataset.kitCourses!==undefined){KIT.coursesOpen=!t.closest('details').open;return}
  if(KIT.weekDrawing)return;KIT.weekDrawing=true;socPaint();let force=true;
  try{for(let i=0;i<30;i++){const r=await api('socialdrawweek',{force});force=false;if(r.moments)KIT.moments=r.moments;socPaint();if(!r.left)break;if(!r.drawn){if(!r.busy)break;await new Promise(ok=>setTimeout(ok,20000))}}}
  catch(err){toast(err.message)}KIT.weekDrawing=false;socPaint()});
async function kitUseWeekPic(b,s){try{const r=await api('studiouse',{id:s.pic});kitSetDrawn(b.id,{path:r.path,title:s.title});if(KIT.book===b.id)socPaint()}catch(_){}}
function kitGrid(){
  const q=KIT.q.toLowerCase(),f=KIT.f;
  const L=[...state.books].filter(b=>f==='all'||b.status===f).filter(b=>!q||(b.title+' '+(b.subtitle||'')+' '+(b.partner||'')+' '+(b.subject||'')).toLowerCase().includes(q))
    .sort((a,b)=>(f==='next'||f==='workshop')?String(a.pubDate).localeCompare(String(b.pubDate)):0);
  const n=k=>state.books.filter(b=>k==='all'||b.status===k).length;
  const chips=[['space','Space available'],['next','Next year'],['workshop','Workshops'],['all','All']].map(([k,l])=>`<button type="button" class="cms-chip" data-kitf="${k}" aria-pressed="${f===k}">${l} <span>${n(k)}</span></button>`).join('');
  return `${kitWeek()}<details class="kit-courses"${KIT.coursesOpen||KIT.q?' open':''}><summary data-kit-courses><span class="em-h">Posts for a course</span> <span class="hint">for welcome posts and course posts, with the teacher’s photo</span></summary><p class="hint" style="margin:8px 0 14px;max-width:760px">Choose a course or workshop: you get post text for each platform, its link with tracking tags, hashtags, and pictures in every size.</p>
    <div class="cms-filters">${chips}<input id="kitQ" type="search" placeholder="Search courses" value="${esc(KIT.q)}" aria-label="Search courses" class="kit-q"></div>
    ${L.length?`<div class="kit-grid">${L.slice(0,KIT.all?120:12).map(b=>`<button type="button" class="kit-tile" data-kit-open="${esc(b.id)}"><span class="kit-th" style="background:${esc(b.tileColor||'#E6EAE9')}">${b.cover?`<img src="${esc(b.cover)}" alt="" loading="lazy">`:`<i>${esc(b.subject||b.title)}</i>`}</span><b>${esc(b.title)}</b><span>${esc([kitStat(b),b.status==='next'&&b.pubDate?kitMonth(b.pubDate):b.status==='workshop'&&b.pubDate?fmtDate(b.pubDate,false):b.partner].filter(Boolean).join(' · '))}</span></button>`).join('')}</div>${L.length>(KIT.all?120:12)?`<p style="margin-top:12px">${KIT.all?`<span class="hint">Showing 120 of ${L.length}. Search to find others.</span>`:`<button class="btn small" type="button" data-kit-all>Show all ${L.length}</button>`}</p>`:''}`:'<div class="empty"><b>Nothing here.</b> Try another filter.</div>'}</details>`}
function kitCal(){
  const P=KIT.plan;if(!P)return '<h2 class="em-h">Calendar</h2><p class="hint"><span class="spin"></span>Loading…</p>';
  const posts=(SOC.posts||[]).flatMap(p=>Object.entries(p.channels||{}).filter(([,c])=>['posted','scheduled','processing'].includes(c.status)).map(([k,c])=>({date:(c.at||p.at||p.created||'').slice(0,10),platform:k,live:c.status,url:c.url,bookId:p.bookId,text:p.text})));
  const items=[...P.map(x=>({...x,plan:true})),...posts];
  const d0=new Date();d0.setDate(1);d0.setMonth(d0.getMonth()+KIT.month);const first=new Date(d0);const dow=(first.getDay()+6)%7;first.setDate(first.getDate()-dow);
  const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const today=iso(new Date()),days=[];for(let i=0;i<42;i++){const d=new Date(first);d.setDate(first.getDate()+i);days.push(d)}
  const chip=x=>{const bk=x.bookId?bookById(x.bookId):null;const t=(bk?bk.title:(x.text||'').slice(0,40))||'Post';return `<span class="kit-chip pl-${esc(x.platform)}${x.plan&&x.status==='posted'||x.live==='posted'?' done':''}" title="${esc(kitPl(x.platform).n+': '+t)}">${esc(kitPl(x.platform).n)} · ${esc(t)}</span>`};
  const grid=days.map(d=>{const k=iso(d),its=items.filter(x=>x.date===k);return `<div class="kit-day${d.getMonth()!==d0.getMonth()?' out':''}${k===today?' today':''}"><span class="kit-dn">${d.getDate()}</span>${its.slice(0,4).map(chip).join('')}${its.length>4?`<span class="kit-more">+${its.length-4} more</span>`:''}</div>`}).join('');
  const todo=P.filter(x=>x.status!=='posted').sort((a,b)=>a.date.localeCompare(b.date)),done=P.filter(x=>x.status==='posted').sort((a,b)=>String(b.postedAt).localeCompare(String(a.postedAt)));
  const row=(x,isDone)=>{const bk=x.bookId?bookById(x.bookId):null;return `<tr><td class="mono" style="white-space:nowrap">${esc(fmtDate(x.date,true))}</td><td><span class="kit-chip pl-${esc(x.platform)}">${esc(kitPl(x.platform).n)}</span></td><td><b>${esc(bk?bk.title:'')}</b><div class="muted" style="font-size:12.5px">${esc((x.text||'').slice(0,110))}${(x.text||'').length>110?'…':''}</div></td><td class="muted" style="font-size:13px;white-space:nowrap">${esc((KIT_SIZES[x.size]||{}).n||'')}</td>
    <td style="text-align:right;white-space:nowrap">${isDone?(x.url?`<a href="${esc(x.url)}" target="_blank" rel="noopener">View</a> &nbsp; `:'')+`<button class="linkbtn" type="button" data-kit-undo="${esc(x.id)}">Not posted</button>`:KIT.markId===x.id?`<form class="kit-mark" data-kit-markf="${esc(x.id)}"><input type="url" placeholder="Link to the post (optional)" aria-label="Link to the post"><button class="btn solid small" type="submit">Mark posted</button><button class="linkbtn" type="button" data-kit-mark="">Cancel</button></form>`:`${bk?`<button class="linkbtn" type="button" data-kit-open="${esc(bk.id)}">Open</button> &nbsp; `:''}<button class="linkbtn" type="button" data-kit-copyp="${esc(x.id)}">Copy text</button> &nbsp; <button class="linkbtn" type="button" data-kit-mark="${esc(x.id)}">Mark posted</button>`} &nbsp; <button class="linkbtn" type="button" data-kit-del="${esc(x.id)}" title="Remove from the calendar">✕</button></td></tr>`};
  return `<h2 class="em-h">Calendar</h2><div class="kit-cal"><div class="kit-calbar"><button class="btn small" type="button" data-kit-m="-1" aria-label="Previous month">‹</button><b>${MONTHS[d0.getMonth()]} ${d0.getFullYear()}</b><button class="btn small" type="button" data-kit-m="1" aria-label="Next month">›</button>${KIT.month?'<button class="linkbtn" type="button" data-kit-m="0">Today</button>':''}</div>
    <div class="kit-week">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>`<span>${d}</span>`).join('')}</div><div class="kit-days">${grid}</div></div>
    <h3 class="kit-h3">To post</h3>${todo.length?`<div class="tbl-wrap"><table class="tbl">${todo.map(x=>row(x,false)).join('')}</table></div>`:'<p class="hint">Nothing planned. Open a course above and use “Save to calendar”.</p>'}
    ${done.length?`<h3 class="kit-h3">Posted</h3><div class="tbl-wrap"><table class="tbl">${done.slice(0,30).map(x=>row(x,true)).join('')}</table></div>`:''}`}
function kitBookView(){
  const b=bookById(KIT.book);if(!b){KIT.book=null;return ''}
  const cfg=SOC.cfg||{};const tags=kbTagsNow(b);
  if(KIT.workFor!==b.id){KIT.workFor=b.id;kitWorkLoad(b)} // bring back this post's edits after a reload
  if(!KIT.drafts[b.id]){KIT.drafts[b.id]={};KIT_PL.forEach(p=>KIT.drafts[b.id][p.k]=kitBuild(b,p.k))}
  const ED=(KIT.edited||{})[b.id]||{};
  const D=KIT.drafts[b.id];
  const ZS=Object.entries(KIT_SIZES).filter(([k])=>kitSizesOn().includes(k)),maxH=Math.max(1,...ZS.map(([,z])=>z.h)); // 20 Dec: all sizes at one scale, side by side
  const PP=kitPo(b.id),dvv=!PP.src&&!!kitDrawn(b.id),ROWS=dvv?6:3;
  const pics=ZS.map(([k,z])=>{const cap=KIT_CAP[k]+' · '+z.w+' × '+z.h,full=(PP.fit||{})[k]==='full';
    const zoom=!dvv?'':full?`<div class="kit-zrow kit-ph" aria-hidden="true"><span class="hint">Zoom</span><input type="range" disabled tabindex="-1"><button class="linkbtn" type="button" disabled tabindex="-1">Reset</button></div>`
      :`<div class="kit-zrow"><span class="hint">Zoom</span><input type="range" min="60" max="220" value="${kitDp(b,k)[2]}" data-kit-z="${k}" aria-label="Zoom the drawing in the ${esc(z.n)}"><button class="linkbtn" type="button" data-kit-zr="${k}">Reset</button></div>`;
    const more=dvv?`<div class="kit-zrow"><span class="hint">Text size</span><input type="range" min="60" max="180" value="${((PP.tsz)||{})[k]||100}" data-kit-ts="${k}" aria-label="Size of the words in the ${esc(z.n)}"></div><label class="kit-zrow"><span class="hint">Text</span><select data-kit-tp="${k}" aria-label="Where the words go in the ${esc(z.n)}">${[['','As in the template'],['top-left','Top left'],['top-right','Top right'],['middle-left','Middle, left'],['middle-right','Middle, right'],['bottom-left','Bottom left'],['bottom-right','Bottom right']].map(([v,l])=>`<option value="${v}"${(((PP.tpos)||{})[k]||'')===v?' selected':''}>${l}</option>`).join('')}</select></label>`:'';
    return `<figure class="kit-pic" style="grid-row:span ${ROWS}"><div class="kit-stage" style="aspect-ratio:${z.w}/${maxH}"><div class="kit-picbox" style="aspect-ratio:${z.w}/${z.h}"><img data-kit-pic="${k}" alt="${esc(z.n)} picture for ${esc(b.title)}" src="${KIT.pics[b.id+'/'+k]||''}"></div></div><figcaption class="kit-cap" title="${esc(z.n)}"><div class="kit-capin"><span class="kit-picons">${kitCapIcons(k)}</span><span class="kit-csz">${cap}</span><span class="kit-ci" tabindex="0" role="note" aria-label="${esc(cap)}" data-tip="${esc(cap)}">i</span></div></figcaption>${zoom}${more}<button class="btn small" type="button" data-kit-dl="${k}">Download</button></figure>`}).join('');
  const many=kbBooks(b,kbB(b)).length>1;
  KIT.open=KIT.open||{instagram:true};KIT.inc=KIT.inc||{};
  const M=kitMaster(),Mn=kitPl(M).n;
  const dateCell=p=>p.k!==M&&KIT.dateAll&&!(KIT.dateOv||{})[p.k]
    ?`<span class="kit-shared" title="Same as ${Mn}">${kitDate(p.k)?esc(fmtDate(kitDate(p.k),true)):Mn+'’s date'} <button class="linkbtn" type="button" data-kit-ov="${p.k}">Change</button></span>`
    :`<input type="date" data-kit-d="${p.k}" value="${esc((KIT.dates||{})[p.k]||'')}" aria-label="${p.n} date">${p.k===M?(kitShown().length>1?`<label class="kit-all"><input type="checkbox" data-kit-dall${KIT.dateAll?' checked':''}> Use for all</label>`:''):KIT.dateAll?`<button class="linkbtn" type="button" data-kit-ov-off="${p.k}" title="Use ${Mn}’s date">Same as ${Mn}</button>`:''}`;
  const card=p=>{const t=D[p.k],n=kitCount(p.k,t),link=many?kbSectionLink(kbB(b),p.k):kitLink(b,p.k),api=(p.k==='facebook'&&cfg.connected)||(p.k==='instagram'&&cfg.ig),open=!!KIT.open[p.k],inc=true;
    return `<div class="kit-bar${open?' open':''}${inc?'':' off'}" data-kit-pl="${p.k}"><div class="kit-barhead">
      <span class="kit-drag" draggable="true" data-kit-drag="${p.k}" tabindex="0" role="button" aria-label="Move ${p.n}: drag, or use the up and down arrow keys" title="Drag to reorder">⋮⋮</span><button class="kit-tog" type="button" data-kit-tog="${p.k}" aria-expanded="${open}"><span class="kit-chev" aria-hidden="true"></span><b>${p.n}</b></button>
      ${ED[p.k]?`<button class="linkbtn kb-ed" type="button" data-kb-rewrite="${p.k}" title="You edited this draft, so the options above no longer change it">Edited · rewrite</button>`:'<span></span>'}
      <select class="kit-size" data-kit-s="${p.k}" aria-label="${p.n} picture">${Object.entries(KIT_SIZES).filter(([k])=>!(p.k==='instagram'&&k==='landscape')).map(([k,z])=>`<option value="${k}"${(KIT.sizes[p.k]||p.size)===k?' selected':''}>${z.n}</option>`).join('')}</select>
      <span class="mono kit-n ${n>p.max?'so-over':''}" data-kit-n="${p.k}">${n.toLocaleString('en-GB')} / ${p.max.toLocaleString('en-GB')}</span></div>
      ${open?`<div class="kit-barbody">
      <textarea rows="9" data-kit-t="${p.k}" aria-label="${p.n} post text">${esc(t)}</textarea>
      <p class="hint" style="margin:0">${esc(p.tip)}</p>
      <div class="so-row"><button class="btn solid small" type="button" data-kit-copy="${p.k}">Copy text</button><span class="kit-link"><span class="hint">Link</span> <button class="linkbtn" type="button" data-kit-copyl="${p.k}" title="${esc(link)}">Copy</button></span>${api?`<button class="btn small" type="button" data-kit-post="${p.k}">Post to ${p.n}…</button>`:''}</div>
      ${(p.k==='facebook'||p.k==='instagram')&&!api?`<p class="hint" style="margin:0">To post on ${p.n} from here, connect Facebook and Instagram with Connect to Social, top right of the Social page.</p>`:''}</div>`:''}</div>`};
  const shown=kitShown(),allOpen=shown.every(p=>KIT.open[p.k]);if(shown.length&&!shown.some(p=>KIT.open[p.k])&&!KIT.userClosed)KIT.open[shown[0].k]=true;
  setTimeout(()=>kitPics(b));

  // 20 Dec: four steps with a list on the left that ticks itself off (What and where, Words, Picture, When)
  if(KIT.stepFor!==b.id){KIT.stepFor=b.id;let st=1;try{const v=(sessionStorage.getItem('ose-kit-step')||'').split('|');if(v[0]===b.id)st=+v[1]||1}catch(_){}KIT.step=st}
  const step=KIT.step||1,P0=kitPo(b.id),dv=kitDrawn(b.id);
  const wOk=shown.length&&shown.every(p=>{const n=kitCount(p.k,D[p.k]||'');return n>0&&n<=p.max}),dOk=shown.length&&shown.every(p=>kitDate(p.k));
  const ST=[[1,'What and where',shown.length?shown.map(p=>p.n).join(', '):'Choose where to post',shown.length>0],
    [2,'Words',shown.length?'':'No platforms yet',wOk],
    [3,'Picture',(P0.src?'Your picture':dv?'Sketch Studio drawing':b.status==='workshop'?'Workshop picture':'Teacher’s photo')+' · '+ZS.length+(ZS.length===1?' size':' sizes'),ZS.length>0],
    [4,'When',dOk?esc(fmtDate(kitDate(M),true))+(shown.length>1&&!KIT.dateAll?' and others':''):'Not set yet',dOk]];
  const togo=ST.filter(x=>!x[3]).length;
  const wl=shown.length?`<span class="kit-wl">${shown.map(p=>{const n=kitCount(p.k,D[p.k]||'');return `<span>${p.n}</span><span class="${n>p.max?'so-over':''}">${n.toLocaleString('en-GB')} / ${p.max.toLocaleString('en-GB')}</span>`}).join('')}</span>`:'';
  const sub=[b.subtitle,kitStat(b)+(b.status==='next'&&b.pubDate?' ('+kitMonth(b.pubDate)+')':b.status==='workshop'&&b.pubDate?' ('+fmtDate(b.pubDate,true)+')':''),b.partner?'taught by '+b.partner:''].filter(Boolean).join(' · ');
  const nAll=shown.length,saveL=nAll===1?'Save it to the calendar':nAll===2?'Save both to the calendar':'Save all '+nAll+' to the calendar';
  const head=`<div class="kit-head"><button class="linkbtn kit-back" type="button" data-kit-close>${BOOT.view==='moments'?'← Moments':'← Social'}</button><span class="kit-tname" title="${esc(b.title+(sub?' · '+sub:''))}"><b>${esc(b.title)}</b>${sub?' · '+esc(sub):''}</span>
    <div class="kit-hr"><nav class="kit-steps" aria-label="Steps for this post">${ST.map(([n,t,sb,ok])=>`<button type="button" class="kit-pill${n===step?' on':''}" data-kit-step="${n}"${n===step?' aria-current="step"':''} title="${String(sb||'').replace(/<[^>]*>/g,'')}"><span class="kit-sdot ${n===step?'cur':ok?'ok':''}" aria-hidden="true">${ok&&n!==step?'✓':n}</span>${t}${ok?'<span class="sr-only"> (done)</span>':''}</button>`).join('')}</nav>
    <span class="kit-ur" id="kitUR">${kitURHtml()}</span>${nAll?`<button class="btn solid small kit-saveall" type="button" data-kit-saveall>${saveL}</button>`:''}<button class="linkbtn kit-over" type="button" data-kit-revert title="Back to the original suggestion">Start over</button></div></div>`;
  setTimeout(kitHeadH);
  const nav=`<div class="kit-nav">${step>1?`<button class="btn" type="button" data-kit-step="${step-1}">← ${ST[step-2][1]}</button>`:''}${step<4?`<button class="btn solid" type="button" data-kit-step="${step+1}">Next: ${ST[step][1]} →</button>`:''}</div>`;
  const hasFun=kitFunOf(b).length>0,dmode=hasFun&&(KIT.dragWords==='f'||!(!P0.src&&dv))?'f':KIT.dragWords?'w':'';
  const dragOpts=[...(!P0.src&&dv?[['','The drawing'],['w','The words']]:[]),...(hasFun?[['f','Fun items']]:[])];
  const dragSeg=dragOpts.length>1||hasFun?'<div class="so-row" style="gap:8px;margin:0"><span class="hint">Drag moves</span><div class="em-seg" role="group" aria-label="What dragging moves">'+dragOpts.map(([v,l])=>`<button type="button" data-kit-dragw="${v}" aria-pressed="${dmode===v}">${l}</button>`).join('')+'</div></div>':'';
  const WHERE=`<div class="em-card kit-where"><b>Where to post</b><div class="cms-filters" style="margin:0">${kitOrdered().map(p=>`<button type="button" class="cms-chip" data-kit-where="${p.k}" aria-pressed="${kitWhere().includes(p.k)}">${p.n}</button>`).join('')}</div>${kitWhere().join()!==kitWhereDefault().join()&&kitWhere().length?'<label class="kit-wdef"><input type="checkbox" data-kit-wdef> Make this my default</label>':''}</div>`;
  const S1=()=>`<h2 class="em-h" style="margin:0">What and where</h2>${WHERE}${kbCard(b)}`;
  const S2=()=>`<h2 class="em-h" style="margin:0">Words</h2><p class="hint" style="margin:-6px 0 0;max-width:900px">Drafts for each platform, built from step 1. Edit them here (an edited draft stops following step 1 until you rewrite it) and copy them into each app. Every link carries tracking tags (utm_source = the platform), so visits from each platform show up separately in website analytics.</p>
    ${shown.length?`<div class="kit-postbar"><button class="linkbtn" type="button" data-kit-expand="${allOpen?0:1}">${allOpen?'Collapse all':'Expand all'}</button></div><div class="kit-posts">${shown.map(card).join('')}</div>`:'<div class="empty"><b>No platforms chosen.</b>Pick where to post in step 1.</div>'}
    ${shown.some(p=>p.k==='facebook'||p.k==='instagram')?`<h2 class="em-h">Preview</h2><div class="em-card kit-pvcard"><div id="kitPv">${kitPvHtml(b)}</div></div>`:''}`;
  const pOpen=!!((KIT.fold||{}).src||(KIT.fold||{}).style||(KIT.fold||{}).fun||(KIT.studio&&KIT.studio.book===b.id)||(KIT.sugg&&KIT.sugg.book===b.id&&KIT.sugg.slide==null));
  const S3=()=>`<div class="kit-pstick${pOpen?'':' on'}"><h2 class="sr-only">The picture</h2><div class="em-card kit-pics">${kitPicTools(b)}</div></div>${dragSeg?`<div class="kit-dragbar">${dragSeg}</div>`:''}
    ${pics?`<div class="kit-picgrid" style="grid-template-columns:${ZS.map(([,z])=>z.w+'fr').join(' ')}">${pics}</div>`:'<p class="hint">Tick where to post in step 1 to see the pictures for those platforms.</p>'}
    ${kitCarousel(b)}${kbSlides(b)}`;
  const S4=()=>`<h2 class="em-h" style="margin:0">When</h2>${shown.length?`<div class="em-card kit-when"><p class="hint" style="margin:0">Pick a date for each platform, then save them to the calendar.</p>${shown.map(p=>`<div class="kit-wrow"><b>${p.n}</b><div class="kit-date">${dateCell(p)}</div><span style="flex:1"></span><button class="btn small" type="button" data-kit-save="${p.k}">Save to calendar</button></div>`).join('')}<div class="so-row" style="margin:6px 0 0"><span style="flex:1"></span><button class="btn solid small" type="button" data-kit-saveall>Save ${shown.length===1?'it':shown.length===2?'both':'all '+shown.length} to the calendar</button></div></div>`:'<div class="empty"><b>No platforms chosen.</b>Pick where to post in step 1.</div>'}`;
  return `${head}
    <p class="kit-tags"><span class="muted">Hashtags</span> <code>${esc(tags)}</code> <button class="linkbtn" type="button" data-kit-copyh>Copy</button></p>
    <div class="kit-shell"><div class="kit-main">${[S1,S2,S3,S4][step-1]()}${nav}</div></div>`}
function kitPvHtml(b){const D=KIT.drafts[b.id]||{},shown=kitShown().map(p=>p.k);
  const one=pl=>{if(!shown.includes(pl))return null;const size=KIT.sizes[pl]||kitPl(pl).size,src=KIT.pics[b.id+'/'+size]||'';
    return {text:D[pl]||'',media:src?pvImg(src):`<div class="pv-noimg">Making the picture…</div>`,when:kitDate(pl)?fmtDate(kitDate(pl),true):'Just now'}};
  return pvView({fb:one('facebook'),ig:one('instagram')})}
let kitPvT=0;function kitPvPaint(){clearTimeout(kitPvT);kitPvT=setTimeout(()=>{const el=document.getElementById('kitPv'),b=bookById(KIT.book);if(el&&b)el.innerHTML=kitPvHtml(b)},120)}
/* reorder the platform bars: drag the ⋮⋮ handle, or focus it and press the up/down arrows */
let kitDragK=null;
app.addEventListener('dragstart',e=>{const h=e.target.closest&&e.target.closest('[data-kit-drag]');if(!h)return;kitDragK=h.dataset.kitDrag;e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',kitDragK)}catch(_){}const bar=h.closest('.kit-bar');if(bar){bar.classList.add('dragging');try{e.dataTransfer.setDragImage(bar,20,20)}catch(_){}}});
app.addEventListener('dragover',e=>{if(!kitDragK)return;const bar=e.target.closest&&e.target.closest('.kit-bar');if(!bar)return;e.preventDefault();const r=bar.getBoundingClientRect(),after=e.clientY>r.top+r.height/2;document.querySelectorAll('.kit-bar.drop-before,.kit-bar.drop-after').forEach(x=>x.classList.remove('drop-before','drop-after'));if(bar.dataset.kitPl!==kitDragK)bar.classList.add(after?'drop-after':'drop-before')});
app.addEventListener('drop',e=>{if(!kitDragK)return;const bar=e.target.closest&&e.target.closest('.kit-bar');e.preventDefault();if(bar&&bar.dataset.kitPl!==kitDragK){const after=bar.classList.contains('drop-after'),o=kitOrder().filter(k=>k!==kitDragK);let i=o.indexOf(bar.dataset.kitPl);if(after)i++;o.splice(i,0,kitDragK);kitSetOrder(o)}kitDragK=null;socPaint()});
app.addEventListener('dragend',()=>{if(!kitDragK)return;kitDragK=null;document.querySelectorAll('.kit-bar.dragging,.kit-bar.drop-before,.kit-bar.drop-after').forEach(x=>x.classList.remove('dragging','drop-before','drop-after'))});
app.addEventListener('keydown',e=>{const h=e.target.closest&&e.target.closest('[data-kit-drag]');if(!h||(e.key!=='ArrowUp'&&e.key!=='ArrowDown'))return;e.preventDefault();const k=h.dataset.kitDrag,shown=kitShown().map(p=>p.k),i=shown.indexOf(k),j=i+(e.key==='ArrowUp'?-1:1);if(j<0||j>=shown.length)return;const o=kitOrder().filter(x=>x!==k);const ref=shown[j];let at=o.indexOf(ref);if(e.key==='ArrowDown')at++;o.splice(at,0,k);kitSetOrder(o);socPaint();const n=document.querySelector(`[data-kit-drag="${k}"]`);if(n)n.focus()});
function copyText(t,msg){(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>toast(msg||'Copied')).catch(()=>{const a=document.createElement('textarea');a.value=t;document.body.appendChild(a);a.select();try{document.execCommand('copy');toast(msg||'Copied')}catch(_){toast('Couldn’t copy')}a.remove()})}
app.addEventListener('input',e=>{
  if(e.target.id==='kitQ'){KIT.q=e.target.value;const pos=e.target.selectionStart;socPaint();const i=document.getElementById('kitQ');if(i){i.focus();try{i.setSelectionRange(pos,pos)}catch(_){}}return}
  const t=e.target.dataset&&e.target.dataset.kitT;if(t){const b=bookById(KIT.book);KIT.drafts[b.id][t]=e.target.value;if(t==='facebook'||t==='instagram')kitPvPaint();KIT.edited=KIT.edited||{};if(!(KIT.edited[b.id]||{})[t]){(KIT.edited[b.id]=KIT.edited[b.id]||{})[t]=true;const ph=e.target.closest('.kit-bar').querySelector('.kit-barhead > span:not(.kit-n):not(.kit-drag)');if(ph)ph.outerHTML=`<button class="linkbtn kb-ed" type="button" data-kb-rewrite="${t}">Edited · rewrite</button>`}const n=kitCount(t,e.target.value),p=kitPl(t),el=document.querySelector(`[data-kit-n="${t}"]`);if(el){el.textContent=n.toLocaleString('en-GB')+' / '+p.max.toLocaleString('en-GB');el.classList.toggle('so-over',n>p.max)}}});
app.addEventListener('change',e=>{const D=e.target.dataset||{};if(D.kitS){KIT.sizes[D.kitS]=e.target.value;kitPvPaint()}if(D.kitD){KIT.dates=KIT.dates||{};KIT.dates[D.kitD]=e.target.value;if(D.kitD===kitMaster()&&KIT.dateAll)socPaint()}
  if(D.kitWdef!==undefined&&e.target.checked){try{localStorage.setItem('ose-social-where',JSON.stringify(kitWhere()))}catch(_){}toast('Saved as your default: '+kitShown().map(p=>p.n).join(', '));socPaint();return}
  if(D.kitInc){KIT.inc=KIT.inc||{};KIT.inc[D.kitInc]=e.target.checked;const bar=e.target.closest('.kit-bar');if(bar)bar.classList.toggle('off',!e.target.checked);return}
  if(D.kitDall!==undefined){KIT.dateAll=e.target.checked;KIT.dateOv={};socPaint()}});
app.addEventListener('submit',async e=>{const f=e.target.closest('[data-kit-markf]');if(!f)return;e.preventDefault();
  try{await api('socialplansave',{id:f.dataset.kitMarkf,status:'posted',url:f.querySelector('input').value.trim()});KIT.markId=null;await kitPlanLoad();toast('Marked as posted')}catch(err){toast(err.message)}});
app.addEventListener('click',async e=>{
  if(!e.target.closest('#soc'))return;
  const t=e.target.closest('[data-kit-where],[data-kit-tog],[data-kit-expand],[data-kit-ov],[data-kit-ov-off],[data-kit-saveall],[data-kit-all],[data-kitf],[data-kit-open],[data-kit-close],[data-kit-m],[data-kit-dl],[data-kit-copy],[data-kit-copyl],[data-kit-copyh],[data-kit-save],[data-kit-post],[data-kit-mark],[data-kit-undo],[data-kit-del],[data-kit-copyp]');if(!t)return;const D=t.dataset;
  if(D.kitAll!==undefined){KIT.all=true;socPaint();return}
  if(D.kitf){KIT.f=D.kitf;KIT.all=false;socPaint();return}
  if(D.kitOpen!==undefined){KIT.book=D.kitOpen;socPaint();window.scrollTo(0,0);return}
  if(D.kitClose!==undefined){kitWorkSave();KIT.book=null;KIT.restored=null;socPaint();window.scrollTo(0,0);return}
  if(D.kitM!==undefined){KIT.month=D.kitM==='0'?0:KIT.month+(+D.kitM);socPaint();return}
  const b=bookById(KIT.book);
  if(D.kitDl){t.disabled=true;try{await kitDownload(b,D.kitDl)}catch(err){toast('Couldn’t make the picture')}t.disabled=false;return}
  if(D.kitCopy){copyText(KIT.drafts[b.id][D.kitCopy],kitPl(D.kitCopy).n+' text copied');return}
  if(D.kitCopyl){copyText(kbBooks(b,kbB(b)).length>1?kbSectionLink(kbB(b),D.kitCopyl):kitLink(b,D.kitCopyl),'Link copied');return}
  if(D.kitCopyh!==undefined){copyText(kbTagsNow(b),'Hashtags copied');return}
  if(D.kitCopyp){const x=(KIT.plan||[]).find(y=>y.id===D.kitCopyp);if(x)copyText(x.text||'','Text copied');return}
  if(D.kitWhere){const w=kitWhere(),k=D.kitWhere;KIT.where=w.includes(k)?w.filter(x=>x!==k):kitOrder().filter(x=>x===k||w.includes(x));socPaint();return}
  if(D.kitTog){KIT.open[D.kitTog]=!KIT.open[D.kitTog];if(!KIT.open[D.kitTog])KIT.userClosed=true;socPaint();return}
  if(D.kitExpand!==undefined){kitShown().forEach(p=>KIT.open[p.k]=D.kitExpand==='1');KIT.userClosed=D.kitExpand!=='1';socPaint();return}
  if(D.kitOv){(KIT.dateOv=KIT.dateOv||{})[D.kitOv]=true;KIT.dates=KIT.dates||{};KIT.dates[D.kitOv]=kitDate(kitMaster());socPaint();return}
  if(D.kitOvOff){(KIT.dateOv=KIT.dateOv||{})[D.kitOvOff]=false;socPaint();return}
  const planOne=pl=>api('socialplansave',{platform:pl,date:kitDate(pl),bookId:b.id,text:KIT.drafts[b.id][pl],link:kbBooks(b,kbB(b)).length>1?kbSectionLink(kbB(b),pl):kitLink(b,pl),size:KIT.sizes[pl]||kitPl(pl).size});
  if(D.kitSave){const pl=D.kitSave,dt=kitDate(pl);if(!dt){toast('Choose the date first');const i=document.querySelector(`[data-kit-d="${pl}"]`)||document.querySelector('[data-kit-d="instagram"]');if(i)i.focus();return}
    try{await planOne(pl);KIT.plan=null;kitPlanLoad();toast(`Saved: ${kitPl(pl).n} on ${fmtDate(dt,true)}`)}catch(err){toast(err.message)}return}
  if(D.kitSaveall!==undefined){const ticked=kitShown();const ready=ticked.filter(p=>kitDate(p.k));if(!ticked.length){toast('Tick at least one platform');return}if(!ready.length){toast('Choose the date first');const i=document.querySelector('[data-kit-d]');if(i)i.focus();return}if(ready.length<ticked.length)toast(`${ticked.length-ready.length} ticked platform${ticked.length-ready.length===1?' has':'s have'} no date and ${ticked.length-ready.length===1?'was':'were'} skipped`);t.disabled=true;
    try{for(const p of ready)await planOne(p.k);KIT.plan=null;kitPlanLoad();toast(`Saved ${ready.length} post${ready.length===1?'':'s'} to the calendar`)}catch(err){toast(err.message)}t.disabled=false;return}
  if(D.kitPost){const pl=D.kitPost,size=KIT.sizes[pl]||kitPl(pl).size;if(pl==='instagram'&&size==='story'){toast('Stories can’t be posted from here: choose another size');return}
    t.disabled=true;t.textContent='Preparing the picture…';
    try{const books=kbBooks(b,kbB(b)),SL=kitSlides(b),many=books.length>1||SL.length>0,sz=many?(KIT.slideSize||'portrait'):size,paths=[];
      for(const x of books){const bl=await kitBlob(x,sz,'image/jpeg');const fd=new FormData();fd.append('file',bl,`${x.id}-${sz}.jpg`);paths.push((await api('upload',fd,true)).path)}
      for(let i=0;i<SL.length&&paths.length<10;i++){const cv=await kitSlide(b,sz,i);if(!cv)continue;const fd=new FormData();fd.append('file',await kitCvBlob(cv,'image/jpeg'),`${b.id}-slide${i+2}-${sz}.jpg`);paths.push((await api('upload',fd,true)).path)}
      const txt=KIT.drafts[b.id][pl],link=pl==='facebook'&&!many?kitLink(b,'facebook'):'';
      SOC.c=socNew({bookId:b.id,text:txt,igText:txt,same:true,link,image:paths[0],images:many?paths:null,frame:'none',bg:b.tileColor||'#F4F5F4',fb:pl==='facebook',ig:pl==='instagram'});KIT.book=null;socPaint();window.scrollTo(0,0)}
    catch(err){toast(err.message);t.disabled=false;t.textContent='Post to '+kitPl(pl).n+'…'}return}
  if(D.kitMark!==undefined){KIT.markId=D.kitMark||null;socPaint();return}
  if(D.kitUndo){try{await api('socialplansave',{id:D.kitUndo,status:'planned'});await kitPlanLoad()}catch(err){toast(err.message)}return}
  if(D.kitDel){if(t.dataset.sure!=='1'){t.dataset.sure='1';t.textContent='Remove?';return}try{await api('socialplandelete',{id:D.kitDel});await kitPlanLoad()}catch(err){toast(err.message)}return}
});
/* ---- progress for the web searches (they take a minute or two) ---- */
const KB_STAGES={find:['Searching the web…','Reading what it found…','Checking dates and sources…','Writing the suggestions…'],scan:['Reading our courses…','Searching the web for birthdays and anniversaries…','Looking for exhibitions and events…','Checking dates and sources…','Writing the suggestions…']};
KIT.runs=KIT.runs||{};
function kbProg(key,kind){const r=KIT.runs[key];if(!r)return '';return `<div class="kb-prog" data-kb-prog="${esc(key)}" data-kind="${kind}" role="status" aria-live="polite"><div class="kb-bar"><i style="width:${kbPct(r)}%"></i></div><div class="kb-progtxt"><b>${esc(kbStage(r,kind))}</b><span>${kbSecs(r)}</span></div><p class="hint" style="margin:0">This usually takes ${kind==='scan'?'one to two minutes':'up to a minute'}. You can carry on working in Social: the results will be waiting here. Just don’t close or reload the page.</p></div>`}
const kbPct=r=>Math.min(95,Math.round(95*(1-Math.exp(-((Date.now()-r.t)/1000)/(r.est/2.2)))));
const kbStage=(r,kind)=>{const st=KB_STAGES[kind],f=Math.min(.999,((Date.now()-r.t)/1000)/r.est);return st[Math.min(st.length-1,Math.floor(f*st.length))]};
const kbSecs=r=>{const s=Math.round((Date.now()-r.t)/1000);return s<60?s+'s':Math.floor(s/60)+'m '+String(s%60).padStart(2,'0')+'s'};
function kbRunStart(key,est){KIT.runs[key]={t:Date.now(),est};if(!KIT.progTimer)KIT.progTimer=setInterval(()=>{const keys=Object.keys(KIT.runs);if(!keys.length){clearInterval(KIT.progTimer);KIT.progTimer=0;return}
  document.querySelectorAll('[data-kb-prog]').forEach(el=>{const r=KIT.runs[el.dataset.kbProg];if(!r)return;el.querySelector('.kb-bar i').style.width=kbPct(r)+'%';el.querySelector('.kb-progtxt b').textContent=kbStage(r,el.dataset.kind);el.querySelector('.kb-progtxt span').textContent=kbSecs(r)})},500)}
function kbRunEnd(key){delete KIT.runs[key]}
window.addEventListener('beforeunload',e=>{if(Object.keys(KIT.runs||{}).length){e.preventDefault();e.returnValue=''}});
/* ---- post builder: an optional opener (a fact, an exhibition, news) followed by the book or books ---- */
const KB_TYPES=[['book','Just the course'],['fact','Fact or anniversary'],['exhibition','Event or key date'],['new','Space available'],['forthcoming','Next year']];
const KB_EX=[['opening','Starts'],['now','On now'],['closing','Last chance'],['event','Event or webinar'],['announce','Announcement']];
const KB_OPTS=[['buy','“Link in bio” line, before the hashtags (Instagram)'],['summary','Course summary'],['partner','Teacher'],['date','Start date'],['specs','Course details (lessons a week, length, exam board)'],['tags','Hashtags'],['mentions','Mentions (@handles)']];
const kbBooks=(b,B)=>(B.type==='new'||B.type==='forthcoming')?[b,...(B.multi||[]).map(bookById).filter(x=>x&&x.id!==b.id)].slice(0,10):[b];
const KB_TERMS=[ // subject words found in a course's title, topics or summary, and the hashtag each gives
 [/english lit/i,'#EnglishLiterature'],[/english lang/i,'#EnglishLanguage'],[/shakespeare|macbeth|romeo|hamlet|tempest|othello/i,'#Shakespeare'],[/poetry|poems?\b|anthology/i,'#Poetry'],[/creative writing/i,'#CreativeWriting'],
 [/reading|novel|fiction/i,'#Reading'],[/grammar|punctuation|spelling/i,'#Grammar'],[/maths|mathematics|algebra|geometry|fractions/i,'#Maths'],[/statistics/i,'#Statistics'],
 [/biology|cells?\b|ecosystem|genetics/i,'#Biology'],[/chemistry|atoms?\b|periodic|reactions/i,'#Chemistry'],[/physics|forces|energy|electricity|waves/i,'#Physics'],[/science/i,'#Science'],
 [/history|medieval|tudor|victorian|world war|norman|magna carta|black death|cold war/i,'#History'],[/world war/i,'#WW2'],[/geograph|tectonic|volcano|earthquake|rivers?\b|coast|climate/i,'#Geography'],
 [/climate change/i,'#ClimateChange'],[/business|enterprise|entrepreneur|marketing|finance/i,'#Business'],[/media studies|\bmedia\b|film|advertising/i,'#MediaStudies'],[/computer|coding|programming|computing/i,'#Computing'],
 [/psychology/i,'#Psychology'],[/sociology/i,'#Sociology'],[/religio/i,'#RE'],[/french/i,'#French'],[/spanish/i,'#Spanish'],[/art\b|drawing|painting/i,'#Art'],[/music/i,'#Music'],
 [/exam technique|revision|past papers?/i,'#Revision'],[/\bexams?\b/i,'#Exams'],[/private candidate/i,'#PrivateCandidates'],[/sen\b|send\b|dyslexi|autis|adhd/i,'#SEN']];
const KB_ARTISTS=['Shakespeare','Dickens','Austen','Brontë','Orwell','Steinbeck','Priestley','Stevenson','Shelley','Tolkien','Lewis','Dahl','Golding','Ishiguro','Morpurgo','Agatha Christie','Wordsworth','Keats','Owen','Tennyson','Angelou','Zephaniah','Duffy','Armitage','Heaney','Darwin','Newton','Einstein','Curie','Faraday','Hawking','Franklin','Pythagoras','Euclid','Fibonacci','Turing','Lovelace','Babbage','Nightingale','Seacole','Churchill','Elizabeth I','Henry VIII','Victoria','Mandela','Luther King','Pankhurst'];
const kbTag=(s,max)=>{const t=kitTag(s);return t.length>2&&t.length<=(max||32)?t:''};
const kbLooksName=s=>/^(?!The\b|A\b|An\b)[A-ZÀ-Ý][a-zà-ÿ’'.-]+(?: (?:de |van |von |da |di |del |la |le )?[A-ZÀ-Ý][a-zà-ÿ’'.-]+){1,3}$/.test(String(s).trim());
function kitTagsFor(b,B){
  B=B||kbB(b);const books=kbBooks(b,B),multi=books.length>1,t=['#OHSOED','#HomeEducation','#HomeEd'];
  // what the post is about first: the person, the exhibition, the place
  if(B.type==='fact'&&B.fact.person)t.push(kbTag(B.fact.person));
  if(B.type==='exhibition'){t.push(kbTag(B.ex.name.replace(/[“”"]/g,'')),kbTag(B.ex.venue,36),kbTag(B.ex.city))}
  // the course(s): the level and subject, people named in it, subject words
  for(const x of books.slice(0,multi?10:1)){
    if(!multi&&x.kind==='course'){t.push(kbTag(x.title,26));if(x.category)t.push(KIT_LVL[x.category]||kbTag(x.category))}else if(!multi)t.push(kbTag(String(x.title).split(':')[0],26));
    if(x.subject)t.push(kbTag(x.subject));
    const txt=[x.title,x.subtitle,x.summary,(x.topics||[]).join(' ')].join(' ');
    if(!multi){KB_ARTISTS.forEach(a=>{if(new RegExp('\\b'+a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b').test(txt))t.push(kbTag(a))});
      let n=0;for(const [re,tag] of KB_TERMS){if(n<5&&re.test(txt)){t.push(tag);n++}}}
  }
  t.push(B.type==='forthcoming'||(!multi&&b.status==='next')?'#NowEnrolling':b.status==='workshop'?'#Workshop':'','#OnlineSchool',multi?'#Homeschooling':'');
  const seen=new Set();return t.filter(x=>{const k=(x||'').toLowerCase();if(!x||seen.has(k))return false;seen.add(k);return true}).slice(0,20).join(' ')}
const kbTagsNow=(b,B)=>{B=B||kbB(b);return B.tagsEdited?(B.tags||'').trim():kitTagsFor(b,B)};
function kbNew(b){return {type:b.status==='space'?'new':b.status==='next'?'forthcoming':'book',opener:'',openerAuto:true,fact:{person:'',date:'',text:''},ex:{kind:'opening',name:'',venue:'',city:'',starts:'',ends:'',url:'',details:''},multi:[],
  opts:{buy:true,summary:true,partner:true,date:true,specs:false,tags:true,mentions:true},handles:kbHandles((KIT.handles||{})[b.partner||'']).join(' ')}}
const kbPool=(b,B)=>[...state.books].filter(x=>x.status===(B.type==='new'?'space':'next')&&x.id!==b.id); // in the order of the course list
const pool9=(b,B)=>kbPool(b,B).slice(0,9).map(x=>x.id);
const kbHandles=h=>String(h||'').trim().split(/[\s,]+/).filter(x=>x&&!(x.indexOf('@')>0)).map(x=>x[0]==='@'?x:'@'+x); // handles only: anything that looks like an email address is dropped
const kbB=b=>{KIT.bld=KIT.bld||{};if(!KIT.bld[b.id]){KIT.bld[b.id]=kbNew(b);KIT.orig=KIT.orig||{};if(!KIT.orig[b.id])KIT.orig[b.id]=JSON.parse(JSON.stringify(KIT.bld[b.id]))}return KIT.bld[b.id]};
/* 20 Dec: a post can have its own title, the idea of the post (“Oliver Twist”, “World Book Day”). It is the big title on the pictures and the post’s first line; the course name moves under it. */
const kbHeadFor=b=>String(((KIT.bld||{})[b.id]||{}).head||'').trim();
function kbHeadPics(b){Object.keys(KIT.pics||{}).forEach(k=>{if(k.startsWith(b.id+'/'))delete KIT.pics[k]});clearTimeout(KIT.headT);KIT.headT=setTimeout(()=>kitPics(b),300)}
const kbD=d=>d?fmtDate(d,true):'';
const kbBare=u=>String(u||'').replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,'');
function kbAutoOpener(b,B){
  if(B.type==='fact')return (B.fact.text||'').trim();
  if(B.type!=='exhibition')return '';
  const x=B.ex,name=(x.name||'').trim()||b.title,at=[x.venue,x.city].map(s=>(s||'').trim()).filter(Boolean).join(', '),A=at?` at ${at}`:'';
  const s={opening:`${name} starts${x.starts?' on '+kbD(x.starts):''}${A}${x.ends?', running until '+kbD(x.ends):''}.`,
    now:`On now${A}: ${name}${x.ends?', until '+kbD(x.ends):''}.`,
    closing:`Last chance: ${name}${A}${x.ends?' closes on '+kbD(x.ends):''}.`,
    event:`${name}${A}${x.starts?' on '+kbD(x.starts):''}.`,
    announce:`We’re delighted to announce ${name}${A}${x.starts?', from '+kbD(x.starts):''}.`}[x.kind]||'';
  return [s,(x.details||'').trim(),x.url?`More details: ${kbBare(x.url)}`:''].filter(Boolean).join('\n\n')}
const kbOpener=(b,B)=>(B.openerAuto?kbAutoOpener(b,B):B.opener).trim();
function kbSectionLink(B,pl){const page=B.type==='forthcoming'?'next-year':'space-available';return kitBase()+'courses?utm_source='+pl+'&utm_medium=social&utm_campaign='+page}
function kitBuild(b,pl,B){return unStar(kitBuild0(b,pl,B))}
function kitBuild0(b,pl,B){
  B=B||kbB(b);const O=B.opts,books=kbBooks(b,B),multi=books.length>1,op=kbOpener(b,B),hasOp=!!op&&(B.type==='fact'||B.type==='exhibition'||!!B.opener);
  const L=multi?kbSectionLink(B,pl):kitLink(b,pl),fc=books.every(x=>x.status==='next'),ws=!multi&&b.status==='workshop';
  const T=x=>x.title+(x.subtitle?' ('+x.subtitle+')':''),J=a=>a.filter(Boolean).join('\n\n');
  const sum=x=>{const s=(x.summary||'').trim();return s?s.replace(/([^.!?…])$/,'$1.'):''};
  const when=x=>x.status==='next'&&x.pubDate?kitMonth(x.pubDate):'';
  const wsDate=ws&&b.pubDate?fmtDate(b.pubDate,true):'';
  // the course part
  let lead,body=[];
  if(multi){
    lead=B.type==='forthcoming'?`Now enrolling${when(b)?' for '+when(b):''}: live online courses for home-educated students:`:'Space available on these live online courses:';
    body.push(books.map(x=>`• ${T(x)}${O.partner&&x.partner?', with '+x.partner:''}${O.date&&when(x)&&B.type!=='forthcoming'?' (from '+when(x)+')':''}`).join('\n'));
    if(pl==='instagram'||pl==='facebook')body.push(pl==='instagram'?'Swipe through to see them all.':'');
  }else{
    const p=O.partner&&b.partner?b.partner:'';
    if(hasOp)lead=ws?`Join our workshop “${T(b)}”${wsDate?' on '+wsDate:''}.`:`Find out more in our ${T(b)} course${p?', taught by '+p:''}.`;
    else lead=ws?`New workshop: ${T(b)}${wsDate?', '+wsDate:''}`:B.type==='forthcoming'||(B.type==='book'&&b.status==='next')?`Now enrolling${when(b)?' for '+when(b):''}: ${T(b)}`:B.type==='new'||(B.type==='book'&&b.status==='space')?`Space available: ${T(b)}`:T(b);
    if(O.summary&&sum(b))body.push(sum(b));
    if(p&&!hasOp)body.push(`Taught by ${p}.`);
    if(O.specs&&kitSpec(b))body.push(kitSpec(b));
    if(O.date&&b.status==='next'&&b.pubDate)body.push(`Starts ${kitMonth(b.pubDate)}. Places are open now.`);
  }
  const tags=O.tags?kbTagsNow(b,B):'';
  const men=O.mentions?kbHandles(B.handles).join(' '):'';
  const buy=O.buy?(fc?'To enrol, visit the link in our bio.':multi?'To book a place, visit the link in our bio.':ws?'To book your place, visit the link in our bio.':'To book a place or a free taster, visit the link in our bio.'):'';
  // every draft is fitted to its platform's limit: the least important parts go first, then sentences are trimmed
  const max=kitPl(pl).max,P=(t,pri,kind,alts)=>({t:t||'',pri,kind:kind||'',alts:alts||null});
  const LA=multi?null:hasOp?[ws?`Join our workshop “${b.title}”.`:`Find out more in our ${b.title} course.`]:[lead.replace(T(b),b.title)].filter(x=>x!==lead);
  const sumP=body.map(t=>P(t,t===sum(b)?3:t.startsWith('•')?5:t.startsWith('Taught by')?2:t===kitSpec(b)?1:2,t===sum(b)?'sent':t.startsWith('•')?'lines':''));
  let parts;
  if(pl==='instagram')parts=[P(hasOp?op:'',7,'sent'),P(lead,8,'cut',LA),...sumP,P(men,3),P(buy,6),P(tags,4,'words')]; // the “link in bio” line comes last, just before the hashtags
  else if(pl==='facebook')parts=[P(hasOp?op:'',7,'sent'),P(lead,8,'cut',LA),...sumP,P(men,3),P((fc?'Enrol now: ':ws?'Book your place: ':'Find out more: ')+L,9)];
  else if(pl==='linkedin')parts=[P(hasOp?op:'',7,'sent'),P(lead,8,'cut',LA),...sumP,P(L,9),P(tags.split(' ').slice(0,3).join(' '),4,'words')];
  else if(pl==='threads')parts=[P(hasOp?op:'',7,'sent'),P(lead,8,'cut',LA),...(multi?sumP:sumP.slice(0,1)),P(men,3),P(L,9)];
  else parts=[P(hasOp?op:'',7,'sent'),P(multi?lead+' '+books.map(x=>x.title).join(', '):lead,8,'cut',LA),P(L,9)]; // X and Bluesky: short
  const HD=String(B.head||'').trim();if(HD)parts.unshift(P(HD,9));
  return kbFit(parts,max,pl)}
function kbFit(parts,max,pl){
  const J=()=>parts.map(p=>p.t).filter(Boolean).join(pl==='x'||pl==='bluesky'?'\n\n':'\n\n'),n=t=>kitCount(pl,t);
  for(let guard=0;guard<300;guard++){
    const text=J();if(n(text)<=max)return text;
    const c=parts.filter(p=>p.t&&p.pri<9).sort((a,b)=>a.pri-b.pri)[0];if(!c)return text;
    const sents=c.kind==='sent'?c.t.match(/[^.!?…]+[.!?…]+["”’)]*\s*|[^.!?…]+$/g)||[c.t]:null;
    if(sents&&sents.length>1&&c.pri>=7){const alt=parts.find(p=>p.alts&&p.alts.length);if(alt){alt.t=alt.alts.shift();continue}} // keep more of the opener: shorten the book line first
    if(sents&&sents.length>1){c.t=sents.slice(0,-1).join('').trim();continue}
    if(c.kind==='words'&&c.t.split(' ').length>2){c.t=c.t.split(' ').slice(0,-1).join(' ');continue}
    if(c.kind==='lines'&&c.t.split('\n').length>2){c.t=c.t.split('\n').slice(0,-1).join('\n');continue}
    const alt=parts.find(p=>p.alts&&p.alts.length);if(c.pri>=7&&alt){alt.t=alt.alts.shift();continue} // a shorter book line before cutting the opener or the lead
    if(c.pri>=7){ // the lead or the opener: shorten it to the room left, at a word
      const room=max-(n(text)-n(c.t))-1;if(room<40){c.t='';c.pri=0;continue}
      c.t=c.t.slice(0,room).replace(/\s+\S*$/,'').replace(/[,;:\s]+$/,'')+'…';c.pri=0;continue}
    c.t=''}
  return J()}
function kbRedraft(b,all){KIT.edited=KIT.edited||{};const E=KIT.edited[b.id]||{};KIT.drafts[b.id]=KIT.drafts[b.id]||{};
  KIT_PL.forEach(p=>{if(all||!E[p.k]){KIT.drafts[b.id][p.k]=kitBuild(b,p.k);const ta=document.querySelector(`[data-kit-t="${p.k}"]`);if(ta&&ta.value!==KIT.drafts[b.id][p.k]){ta.value=KIT.drafts[b.id][p.k];ta.dispatchEvent(new Event('kb-count'))}}});
  if(all)KIT.edited[b.id]={}}
function kbCountPaint(pl){const ta=document.querySelector(`[data-kit-t="${pl}"]`);const v=ta?ta.value:((KIT.drafts||{})[KIT.book]||{})[pl]||'';const n=kitCount(pl,v),p=kitPl(pl),el=document.querySelector(`[data-kit-n="${pl}"]`);if(el){el.textContent=n.toLocaleString('en-GB')+' / '+p.max.toLocaleString('en-GB');el.classList.toggle('so-over',n>p.max)}}
function kbFindList(b){const F=(KIT.find||{})[b.id];if(!F)return '';
  if(F.loading)return kbProg('find:'+b.id,'find');
  if(F.err)return `<p class="hint" style="color:#8A2F10">${esc(F.err)}</p>`;
  if(!F.items.length)return '<p class="hint">Nothing reliable found this time. Try the other search, or write the opener yourself.</p>';
  return `<div class="kb-sugs">${F.items.map((s,i)=>`<div class="kb-sug"><div><span class="pill">${esc(s.kind)}</span> ${s.date?`<span class="mono">${esc(kbD(s.date))}</span>`:''} <b>${esc(s.title)}</b></div><p>${esc(s.opener)}</p><div class="so-row">${s.url?`<a href="${esc(s.url)}" target="_blank" rel="noopener" class="hint">Source: ${esc(kbBare(s.url).split('/')[0])}</a>`:''}<button class="btn small" type="button" data-kb-use="${i}" style="margin-left:auto">Use this</button></div></div>`).join('')}</div>`}
function kbUse(b,s){const B=kbB(b);const ex=s.kind==='exhibition'||s.kind==='event';
  B.type=ex?'exhibition':'fact';
  if(ex){Object.assign(B.ex,{kind:s.kind==='event'?'event':(s.starts&&s.starts>new Date().toISOString().slice(0,10)?'opening':'now'),name:s.title||'',venue:s.venue||'',city:s.city||'',starts:s.starts||s.date||'',ends:s.ends||'',url:s.url||''})}
  else{Object.assign(B.fact,{person:s.person||'',date:s.date||'',text:s.opener||''})}
  B.opener=s.opener||'';B.openerAuto=!ex;B.mid=s.id||'';(KIT.orig=KIT.orig||{})[b.id]=JSON.parse(JSON.stringify(B));kbRedraft(b)}
function kbHeadField(b,B){const sug=[...new Set([B.type==='fact'?B.fact.person:'',B.type==='exhibition'?B.ex.name:''].map(x=>String(x||'').trim()).filter(x=>x&&x!==String(B.head||'').trim()))];
  return `<div class="field"><label for="kbHead">Post title <span class="hint">(optional): the idea of the post, such as *Oliver Twist* or World Book Day. It becomes the big title on the pictures and the first line of the post, and the course name moves under it. Use *asterisks* for italics.</span></label><input id="kbHead" type="text" data-kb-head value="${esc(B.head||'')}" placeholder="${esc(b.title)}" autocomplete="off">${sug.length?`<div class="so-row" style="margin-top:6px"><span class="hint">Use:</span>${sug.map(x=>`<button type="button" class="cms-chip" data-kb-headuse="${esc(x)}">${esc(x)}</button>`).join('')}${B.head?'<button type="button" class="linkbtn" data-kb-headuse="">Back to the course name</button>':''}</div>`:B.head?'<div class="so-row" style="margin-top:6px"><button type="button" class="linkbtn" data-kb-headuse="">Back to the course name</button></div>':''}</div>`}
app.addEventListener('change',e=>{if(e.target.matches&&e.target.matches('[data-kb-head]'))socPaint()}); // the Words on the picture placeholders follow it
app.addEventListener('input',e=>{if(!e.target.matches||!e.target.matches('[data-kb-head]'))return;const b=bookById(KIT.book);if(!b)return;kbB(b).head=e.target.value;kbRedraft(b);kbHeadPics(b)});
app.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-kb-headuse]');if(!t)return;const b=bookById(KIT.book);if(!b)return;kbB(b).head=t.dataset.kbHeaduse||'';kbRedraft(b);kbHeadPics(b);socPaint()});
/* 20 Dec: the post kit keeps a working copy of each post in this browser as you work, so nothing is lost if the page reloads
   (coming back from Sketch Studio, a new version of the site, the browser putting the tab to sleep). The address keeps ?kit=<course>
   so a reload opens the same post. "Back to the original suggestion" undoes every edit to the post's words and choices. */
const KIT_WK='ose-social-kits',kitClone=x=>JSON.parse(JSON.stringify(x));
function kitWorkAll(){try{return JSON.parse(localStorage.getItem(KIT_WK)||'{}')||{}}catch(_){return {}}}
function kitWorkSave(){const id=KIT.book;if(!id||!KIT.bld||!KIT.bld[id])return;
  const w={bld:KIT.bld[id],drafts:(KIT.drafts||{})[id]||{},edited:(KIT.edited||{})[id]||{},orig:(KIT.orig||{})[id]||null,dates:KIT.dates||{},dateAll:!!KIT.dateAll,dateOv:KIT.dateOv||{},sizes:KIT.sizes||{}};
  const sig=id+JSON.stringify(w);if(KIT.workSig===sig)return;KIT.workSig=sig;w.at=new Date().toISOString();
  const all=kitWorkAll();all[id]=w;Object.keys(all).sort((a,c)=>String(all[c].at).localeCompare(String(all[a].at))).slice(20).forEach(k=>delete all[k]);
  try{localStorage.setItem(KIT_WK,JSON.stringify(all))}catch(_){}}
function kitWorkLoad(b){const w=kitWorkAll()[b.id];if(!w||!w.bld||Date.now()-Date.parse(w.at||0)>30*864e5)return false;
  KIT.bld=KIT.bld||{};KIT.bld[b.id]=w.bld;KIT.drafts[b.id]=w.drafts||{};(KIT.edited=KIT.edited||{})[b.id]=w.edited||{};if(w.orig)(KIT.orig=KIT.orig||{})[b.id]=w.orig;
  KIT.dates=w.dates||{};KIT.dateAll=!!w.dateAll;KIT.dateOv=w.dateOv||{};KIT.sizes=w.sizes||{};
  KIT_PL.forEach(q=>{if(typeof KIT.drafts[b.id][q.k]!=='string')KIT.drafts[b.id][q.k]=kitBuild(b,q.k)});
  if(Object.values(KIT.edited[b.id]).some(Boolean)||JSON.stringify(w.bld)!==JSON.stringify(w.orig))KIT.restored={id:b.id,at:w.at};return true}
function kitOpenMoment(b,s){KIT.book=b.id;KIT.workFor=b.id;const w=kitWorkAll()[b.id];if(w&&w.bld&&w.bld.mid===s.id&&kitWorkLoad(b))return; // the same moment again: carry on where you left off
  KIT.bld=KIT.bld||{};delete KIT.bld[b.id];if(KIT.edited)delete KIT.edited[b.id];if(KIT.drafts)delete KIT.drafts[b.id];KIT.restored=null;kbB(b);kbUse(b,s);if(s.pic)kitUseWeekPic(b,s)}
function kitUrl(){if(/[?&]social=/.test(location.search))return;const want=KIT.book?'?kit='+encodeURIComponent(KIT.book):'';if(location.search!==want)history.replaceState(null,'',location.pathname+want)}

/* 20 Dec: Undo, Redo and History for a post. After each change (a click, a pause in typing, a drawing arriving) the post's state is
   compared with the last snapshot; if it differs, a new step is recorded with a plain-words label. Undo/Redo move along the list,
   History jumps to any step, and ⌘Z / ⇧⌘Z (Ctrl+Z / Ctrl+Y) work when you're not typing in a box. Kept for the open post while the page is open. */
var KIT_HMAX=40;
function kitSnap(id){return JSON.stringify({bld:(KIT.bld||{})[id]||null,drafts:(KIT.drafts||{})[id]||{},edited:(KIT.edited||{})[id]||{},dates:KIT.dates||{},dateAll:!!KIT.dateAll,dateOv:KIT.dateOv||{},sizes:KIT.sizes||{},where:kitWhere(),po:kitPos()[id]||null,cov:kitDrawns()[id]||null})}
var KIT_SZN={square:'square',portrait:'portrait',story:'story',landscape:'link card'};
function kitHLabel(a,c){try{a=JSON.parse(a);c=JSON.parse(c)}catch(_){return 'Change'}const J=JSON.stringify,pn=k=>(KIT_PL.find(p=>p.k===k)||{n:k}).n;
  if(J(a.where)!==J(c.where)){const add=c.where.filter(k=>!a.where.includes(k)),rem=a.where.filter(k=>!c.where.includes(k));return add.length?'Platforms: added '+add.map(pn).join(', '):'Platforms: removed '+rem.map(pn).join(', ')}
  if(J(a.cov)!==J(c.cov))return c.cov?'Picture: Sketch Studio drawing'+(c.cov.title?' “'+c.cov.title+'”':''):'Picture: back to the usual picture';
  const A=a.po||{},P=c.po||{},ch=k=>J(A[k])!==J(P[k]),sz=k=>{const x=Object.keys(Object.assign({},A[k]||{},P[k]||{})).find(z=>J((A[k]||{})[z])!==J((P[k]||{})[z]));return x?' ('+(KIT_SZN[x]||x)+')':''};
  if(ch('fun'))return (P.fun||[]).length>(A.fun||[]).length?'Fun: added '+({s:'words',d:'a doodle',k:'a sticker'}[P.fun[P.fun.length-1].t]||'an item'):(P.fun||[]).length<(A.fun||[]).length?'Fun: removed an item':'Fun: moved or changed an item';
  if(ch('fit'))return 'Full or crop'+sz('fit');
  if(ch('src'))return P.src?'Picture: '+(P.srcName?'“'+P.srcName+'”':'your own picture'):'Picture: back to the usual picture';
  if(ch('mode'))return 'Style: '+((KIT_MODES.find(m=>m[0]===(P.mode||'cover'))||[,''])[1]);
  if(ch('wTitle'))return P.wTitle?'Title on the picture: “'+P.wTitle+'”':'Title on the picture: the usual words';
  if(ch('wSub'))return 'Second line'+(P.wSub?': “'+P.wSub+'”':' cleared');
  if(ch('wLabel'))return 'Small label'+(P.wLabel?': “'+P.wLabel+'”':' cleared');
  if(ch('dpan'))return 'Moved or zoomed the drawing'+sz('dpan');
  if(ch('tsz'))return 'Text size'+sz('tsz');
  if(ch('tpos'))return 'Where the words go'+sz('tpos');
  if(ch('toff'))return 'Moved the words'+sz('toff');
  if(ch('tcase'))return 'Title letters';
  if(ch('tone'))return 'Text colour'+(P.tone?': '+({auto:'Automatic',dark:'Dark',light:'White'}[P.tone]||P.tone):'');
  if(ch('corner')||ch('cpos')||ch('lcol'))return 'Logo or corner';
  if(ch('slides'))return 'Carousel slides';
  if(J(A)!==J(P))return 'Picture settings';
  if(J(a.bld)!==J(c.bld)){const x=a.bld||{},y=c.bld||{};if(x.type!==y.type)return 'What the post is about';if(x.head!==y.head)return 'Post title'+(y.head?': “'+y.head+'”':' cleared');return 'Post details'}
  const dk=KIT_PL.map(p=>p.k).find(k=>J((a.drafts||{})[k])!==J((c.drafts||{})[k]));if(dk)return 'Edited the '+pn(dk)+' text';
  if(J(a.dates)!==J(c.dates)||a.dateAll!==c.dateAll||J(a.dateOv)!==J(c.dateOv))return 'Dates';
  if(J(a.sizes)!==J(c.sizes))return 'Picture size for a platform';
  return 'Change'}
function kitHist(){const id=KIT.book;if(!id)return null;if(!KIT.hist||KIT.hist.id!==id)KIT.hist={id,list:[{s:kitSnap(id),label:'When you opened this post',t:Date.now()}],i:0};return KIT.hist}
function kitHistTick(){if(!KIT.book||!document.getElementById('kitUR'))return;const H=kitHist(),cur=kitSnap(H.id);if(cur===H.list[H.i].s)return;
  const label=KIT.histNext||kitHLabel(H.list[H.i].s,cur);KIT.histNext=null;const top=H.list[H.i];
  if(H.i===H.list.length-1&&H.i>0&&top.label===label&&Date.now()-top.t<8000){top.s=cur;top.t=Date.now()} // keep typing in one step
  else{H.list=H.list.slice(0,H.i+1);H.list.push({s:cur,label,t:Date.now()});if(H.list.length>KIT_HMAX)H.list.splice(1,H.list.length-KIT_HMAX);H.i=H.list.length-1}
  kitURPaint()}
function kitHistGo(k){const H=kitHist();if(!H||k<0||k>=H.list.length||k===H.i)return;kitHistTick();const id=H.id,b=bookById(id);let w;try{w=JSON.parse(H.list[k].s)}catch(_){return}
  KIT.bld=KIT.bld||{};if(w.bld)KIT.bld[id]=kitClone(w.bld);else delete KIT.bld[id];KIT.drafts[id]=kitClone(w.drafts||{});(KIT.edited=KIT.edited||{})[id]=kitClone(w.edited||{});
  KIT.dates=kitClone(w.dates||{});KIT.dateAll=!!w.dateAll;KIT.dateOv=kitClone(w.dateOv||{});KIT.sizes=kitClone(w.sizes||{});KIT.where=(w.where||[]).slice();
  const po=kitPos();if(w.po)po[id]=kitClone(w.po);else delete po[id];try{localStorage.setItem('ose-social-picopts',JSON.stringify(po))}catch(_){}
  const cv=kitDrawns();if(w.cov)cv[id]=kitClone(w.cov);else delete cv[id];try{localStorage.setItem('ose-social-covers',JSON.stringify(cv))}catch(_){}
  Object.keys(KIT.pics||{}).forEach(x=>{if(x.startsWith(id+'/'))delete KIT.pics[x]});if(typeof socCoursePics!=='undefined')delete socCoursePics[id];
  H.i=k;KIT.histOpen=false;socPaint();H.list[k].s=kitSnap(id);if(b)kbHeadPics(b);toast(k<H.list.length-1?'Undone: '+H.list[k+1].label:'Back to: '+H.list[k].label)}
var kitAgo=t=>{const m=Math.round((Date.now()-t)/6e4);return m<1?'now':m<60?m+' min':new Date(t).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})};
var KIT_UI='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>';var KIT_RI='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/></svg>';
function kitURHtml(){const H=kitHist();if(!H)return '';const n=H.list.length,mac=/Mac|iP/.test(navigator.platform||'');
  const list=KIT.histOpen?`<div class="kit-hist" role="menu" aria-label="History"><p class="kit-hhead">History · click a step to go back to it</p>${H.list.map((x,k)=>({x,k})).reverse().map(({x,k})=>`<button type="button" role="menuitem" class="kit-hrow${k===H.i?' on':''}${k>H.i?' gone':''}" data-kit-hist="${k}"${k===H.i?' aria-current="true"':''}><span>${esc(x.label)}${k>H.i?' <em>(undone)</em>':''}</span><span class="hint">${k===0?'':kitAgo(x.t)}</span></button>`).join('')}</div>`:'';
  return `<button class="btn small kit-urb" type="button" data-kit-undo${H.i>0?'':' disabled'} title="Undo${H.i>0?': '+esc(H.list[H.i].label):''} (${mac?'⌘Z':'Ctrl+Z'})">${KIT_UI}Undo</button><button class="btn small kit-urb" type="button" data-kit-redo${H.i<n-1?'':' disabled'} title="Redo${H.i<n-1?': '+esc(H.list[H.i+1].label):''} (${mac?'⇧⌘Z':'Ctrl+Y'})">${KIT_RI}Redo</button><button class="btn small" type="button" data-kit-histbtn aria-expanded="${!!KIT.histOpen}" aria-haspopup="menu">History ▾</button>${list}`}
function kitURPaint(){const el=document.getElementById('kitUR');if(el)el.innerHTML=kitURHtml()}
app.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-kit-undo],[data-kit-redo],[data-kit-histbtn],[data-kit-hist]');
  if(!t){if(KIT.histOpen&&!(e.target.closest&&e.target.closest('.kit-hist'))){KIT.histOpen=false;kitURPaint()}return}
  const H=kitHist();if(!H)return;
  if(t.dataset.kitUndo!==undefined){kitHistTick();kitHistGo(H.i-1);return}
  if(t.dataset.kitRedo!==undefined){kitHistGo(H.i+1);return}
  if(t.dataset.kitHistbtn!==undefined){kitHistTick();KIT.histOpen=!KIT.histOpen;kitURPaint();return}
  kitHistGo(+t.dataset.kitHist)});
['click','change','input'].forEach(ev=>app.addEventListener(ev,()=>{if(!KIT.book)return;clearTimeout(KIT.histT);KIT.histT=setTimeout(kitHistTick,ev==='input'?700:250)}));
if(window.__oseKitKeys)document.removeEventListener('keydown',window.__oseKitKeys);
window.__oseKitKeys=e=>{if(!document.body.contains(app)||!KIT.book||!document.getElementById('kitUR'))return;if(!(e.metaKey||e.ctrlKey)||e.altKey)return;const k=(e.key||'').toLowerCase();if(k!=='z'&&k!=='y')return;
  const a=document.activeElement;if(a&&(a.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)&&!/^(range|checkbox|radio|button)$/.test(a.type||'')))return; // typing: the browser's own undo
  const H=kitHist();if(!H)return;e.preventDefault();if(k==='y'||e.shiftKey)kitHistGo(H.i+1);else{kitHistTick();kitHistGo(H.i-1)}};
document.addEventListener('keydown',window.__oseKitKeys);
if(window.__oseKitWork)clearInterval(window.__oseKitWork);window.__oseKitWork=setInterval(()=>{if(!document.body.contains(app)){clearInterval(window.__oseKitWork);return}kitWorkSave();kitUrl();kitHistTick()},1500);
if(window.__oseKitHide)window.removeEventListener('pagehide',window.__oseKitHide);window.__oseKitHide=()=>{if(document.body.contains(app))kitWorkSave()};window.addEventListener('pagehide',window.__oseKitHide);
app.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-kit-revert]');if(!t)return;const b=bookById(KIT.book);if(!b)return;
  if(t.dataset.sure!=='1'){t.dataset.sure='1';t.textContent='Undo all your edits to this post? Click again';return}
  kitHistTick();KIT.histNext='Back to the original suggestion';const o=(KIT.orig||{})[b.id];KIT.bld[b.id]=o?kitClone(o):kbNew(b);(KIT.edited=KIT.edited||{})[b.id]={};kbRedraft(b,true);KIT.restored=null;kbHeadPics(b);socPaint();toast('Back to the original suggestion')});
function kbCard(b){
  const B=kbB(b),O=B.opts,ai=!!KIT.ai;
  const chip=(k,l,cur,attr)=>`<button type="button" class="cms-chip" ${attr}="${k}" aria-pressed="${cur===k}">${l}</button>`;
  const inp=(path,l,type,ph)=>{const [g,k]=path.split('.');const v=k?B[g][k]:B[g];return `<div class="field"><label>${l}</label><input type="${type||'text'}" data-kb="${path}" value="${esc(v||'')}"${ph?` placeholder="${esc(ph)}"`:''}></div>`};
  const pool=B.type==='new'||B.type==='forthcoming'?kbPool(b,B):[];
  const busy=!!KIT.runs['find:'+b.id];const findBtn=k=>`<button class="btn small" type="button" data-kb-find="${k}"${ai&&!busy?'':' disabled'}>${busy?'Searching…':(k==='exhibition'?'Find events and key dates':'Find facts and anniversaries')+' with AI'}</button>${ai?'':'<span class="hint">To search the web, add the Anthropic API key under Connect to Social › AI searches.</span>'}`;
  let fields='';
  if(B.type==='fact')fields=`<div class="kb-row">${inp('fact.person','Person or subject <span class="hint">(for the post’s words; for italics on the picture, use “Words on the picture” below)</span>','text',b.subject||b.title)}${inp('fact.date','Date (optional)','date')}</div>
    <div class="field"><label>The fact or anniversary <span class="hint">(opens the post)</span></label><textarea rows="4" data-kb="fact.text" placeholder="e.g. On this day in 1616, William Shakespeare died. 410 years on, his plays are still on every GCSE English syllabus.">${esc(B.fact.text)}</textarea></div><div class="so-row">${findBtn('fact')}</div>${kbFindList(b)}`;
  if(B.type==='exhibition')fields=`<div class="field"><span class="em-lbl">What’s happening</span><div class="cms-filters" style="margin:0">${KB_EX.map(([k,l])=>chip(k,l,B.ex.kind,'data-kb-exk')).join('')}</div></div>
    <div class="kb-row">${inp('ex.name','Event or date <span class="hint">(for the post’s words; for italics on the picture, use “Words on the picture” below)</span>','text','e.g. World Book Day, GCSE results day')}${inp('ex.venue','Where (optional)','text','e.g. online')}${inp('ex.city','Town or city (optional)')}</div>
    <div class="kb-row">${inp('ex.starts',B.ex.kind==='event'?'Date':'Starts','date')}${B.ex.kind==='event'?'':inp('ex.ends',B.ex.kind==='closing'?'Deadline':'Ends','date')}${inp('ex.url','Link for more details','url','https://')}</div>
    <div class="field"><label>More details (optional)</label><textarea rows="3" data-kb="ex.details">${esc(B.ex.details)}</textarea></div><div class="so-row">${findBtn('exhibition')}</div>${kbFindList(b)}
    <div class="field"><label class="check"><input type="checkbox" data-kb-auto${B.openerAuto?' checked':''}> Write the opener from these details</label>${B.openerAuto?`<p class="kb-auto">${esc(kbAutoOpener(b,B)).replace(/\n/g,'<br>')||'<span class="hint">Fill in the details above.</span>'}</p>`:`<textarea rows="4" data-kb="opener">${esc(B.opener)}</textarea>`}</div>`;
  if(B.type==='book'||B.type==='new'||B.type==='forthcoming')fields=`<div class="field"><label>Opening line (optional) <span class="hint">: news, a quote, a season, anything that leads into the course. For the post’s words; for italics on the picture, use “Words on the picture” below.</span></label><textarea rows="3" data-kb="opener">${esc(B.opener)}</textarea></div>`
    +(pool.length?`<div class="field"><span class="em-lbl kb-sshead">Slideshow <span class="hint">: add more ${B.type==='new'?'courses with space':'next year’s courses'} (up to 10 in all)</span><label class="check"><input type="checkbox" data-kb-all${pool.slice(0,9).every(x=>B.multi.includes(x.id))?' checked':''}> Select all${pool.length>9?' (the first 9)':''}</label></span><div class="kb-multi">${pool.slice(0,30).map(x=>`<label class="check"><input type="checkbox" data-kb-multi="${esc(x.id)}"${B.multi.includes(x.id)?' checked':''}${!B.multi.includes(x.id)&&B.multi.length>=9?' disabled':''}> ${esc(x.title)}${x.partner?` <span class="hint">${esc(x.partner)}</span>`:''}</label>`).join('')}</div></div>`:'');
  return `<div class="em-card kb"><p class="hint" style="margin:0">Choose what the post is about. The pictures and the drafts for each platform below follow these choices.</p>
    <div class="cms-filters" style="margin:0">${KB_TYPES.map(([k,l])=>chip(k,l,B.type,'data-kb-type')).join('')}</div>
    ${fields}
    ${kbHeadField(b,B)}
    <div class="field"><span class="em-lbl">Include</span><div class="kb-opts">${KB_OPTS.map(([k,l])=>`<label class="check"><input type="checkbox" data-kb-opt="${k}"${O[k]?' checked':''}> ${l}</label>`).join('')}</div></div>
    ${O.tags?`<div class="field"><label>Hashtags <span class="hint">(made from the person, the event, the level and the subject${B.tagsEdited?'; edited':''})</span>${B.tagsEdited?' <button class="linkbtn" type="button" data-kb-tagreset>Back to the suggested ones</button>':''}</label><textarea rows="2" data-kb="tags">${esc(kbTagsNow(b,B))}</textarea></div>`:''}
    ${O.mentions?`<div class="field"><label>Mentions <span class="hint">(Instagram handles${b.partner?`, remembered for ${esc(b.partner)}`:''})</span></label><input type="text" data-kb="handles" name="ose-mentions" autocomplete="off" data-lpignore="true" data-1p-ignore value="${esc(B.handles)}" placeholder="@partner @teacher"></div>`:''}
  </div>`}
function kbSlides(b){const B=kbB(b),books=kbBooks(b,B);if(books.length<2)return '';
  const size=KIT.slideSize||'portrait';
  setTimeout(async()=>{for(const x of books){const k=x.id+'/'+size,el=document.querySelector(`[data-kb-slide="${x.id}"]`);if(!el)continue;if(!KIT.pics[k]){try{const cv=await kitRender(x,size);KIT.pics[k]=cv.toDataURL('image/jpeg',.85)}catch(_){}}if(el)el.src=KIT.pics[k]||''}});
  return `<div class="em-card kit-pics"><div class="kit-ph"><h2 class="em-h" style="margin:0">Slideshow</h2><span class="so-row"><select data-kb-ssize aria-label="Slide size">${['square','portrait'].map(k=>`<option value="${k}"${size===k?' selected':''}>${KIT_SIZES[k].n}</option>`).join('')}</select><button class="btn small" type="button" data-kb-dlall>Download all ${books.length}</button></span></div>
    <p class="hint" style="margin:0">One picture per course, in this order, for an Instagram or Facebook carousel.</p><div class="kb-slides">${books.map((x,i)=>`<figure><div class="kit-picbox" style="aspect-ratio:${KIT_SIZES[size].w}/${KIT_SIZES[size].h}"><img data-kb-slide="${esc(x.id)}" alt="Slide ${i+1}: ${esc(x.title)}"></div><figcaption>${i+1}. ${esc(x.title)}</figcaption></figure>`).join('')}</div></div>`}
function kbWeekly(){const M=KIT.moments||{},on=M.auto!==false,rc=M.recipients||[],next=M.lastAuto?new Date(Date.parse(M.lastAuto)+7*864e5):M.scannedAt?new Date(Date.parse(M.scannedAt)+7*864e5):null;
  return `<div class="kb-week"><label class="check"><input type="checkbox" data-kb-auto-week${on?' checked':''}> Update the list every week and email a report</label>
    ${on?`<p class="hint" style="margin:0">${next?`Next update: around ${esc(fmtDate(next.toISOString().slice(0,10),true))}, with the next automatic check (around 7am, midday or 5pm), or an earlier visit to the admin.`:'The first weekly update runs a week after the first look.'}</p>
    <div class="field"><label for="kbEmails">Send the report to</label><input id="kbEmails" type="text" value="${esc((M.emails||[]).join(', '))}" placeholder="${esc(rc.join(', ')||'every admin')}"><span class="hint">Leave empty to send it to every admin${rc.length&&!(M.emails||[]).length?` (${esc(rc.join(', '))})`:''}.</span></div>
    <div class="so-row"><button class="btn small" type="button" data-kb-wsave>Save</button><button class="linkbtn" type="button" data-kb-wtest>Send me a test email</button></div>`:''}</div>`}
/* 20 Dec (Social upgrade §6): Moments as a page of its own (Marketing › Moments): a picture grid by month, with filters by kind */
const MOM_KIND={fact:'Fact',birthday:'Birthday',anniversary:'Anniversary',news:'News',exhibition:'Exhibition',event:'Event'};
const kbDays=d=>{const n=Math.round((Date.parse(d+'T12:00:00')-Date.parse(new Date().toISOString().slice(0,10)+'T12:00:00'))/864e5);return n===0?'today':n===1?'tomorrow':n>1?`in ${n} days`:n===-1?'yesterday':`${-n} days ago`};
function momView(){const M=KIT.moments,ai=!!KIT.ai,its=kbMomItems().slice().sort((a,c)=>String(a.date||'9').localeCompare(String(c.date||'9'))),first=!(M&&M.scannedAt);
  const kinds={};its.forEach(x=>{kinds[x.kind]=(kinds[x.kind]||0)+1});const dis=((M&&M.dismissedItems)||[]).filter(x=>bookById(x.bookId)),showDis=KIT.momKind==='__dis'&&dis.length>0; // 20 Dec: dismissed moments can be brought back
  const f=!showDis&&KIT.momKind&&kinds[KIT.momKind]?KIT.momKind:'',shown=showDis?dis:f?its.filter(x=>x.kind===f):its;
  const groups=[];shown.forEach(x=>{const k=x.date?x.date.slice(0,7):'';let g=groups.find(y=>y.k===k);if(!g)groups.push(g={k,items:[]});g.items.push(x)});
  // 20 Dec: draw every upcoming moment's picture (four at a time on the server, a minute or two per four); also done weekly overnight
  const toDraw=its.filter(x=>!x.pic&&(!x.date||x.date>=new Date().toISOString().slice(0,10))).length;
  const drawBtn=KIT.allDrawing?`<button class="btn small" type="button" disabled><span class="spin"></span>Drawing… ${KIT.allDrawing.done} of ${KIT.allDrawing.total}</button>`:toDraw&&ai?`<button class="btn small" type="button" data-mom-drawall title="About ${Math.max(2,Math.ceil(toDraw/4)*2)} minutes. Keep this page open; the rest are drawn overnight on Monday if you close it.">Draw all the pictures (${toDraw})</button>`:'';
  const head=`<div class="cms-bar"><h1>Moments</h1><button class="btn ${first?'solid ':''}small" type="button" data-kb-scan${ai&&!KIT.scanning?'':' disabled'}>${KIT.scanning?'Searching…':first?'Look for moments':'Update the list'}</button>${drawBtn}<a class="btn small" href="/admin/social">Social</a></div>`;
  const intro=`<p class="hint" style="max-width:860px;margin:-4px 0 14px">Dates worth posting about in the next eight weeks, each linked to one of our courses or workshops: birthdays, anniversaries, awareness days, exam and results days. Claude finds them on the web and checks each one. Pick one and the post is half written.${M&&M.scannedAt?' Last updated '+esc(fmtStamp(M.scannedAt))+'.':''}${ai?'':' To switch this on, add the Anthropic API key in Social › Connect to Social › AI searches.'}</p>`;
  const filters=its.length||dis.length?`<div class="cms-filters">${[['','All',its.length],...Object.entries(kinds).sort((a,c)=>c[1]-a[1]).map(([k,n])=>[k,MOM_KIND[k]||k,n])].map(([k,l,n])=>`<button type="button" class="cms-chip" data-mom-kind="${esc(k)}" aria-pressed="${!showDis&&f===k}">${esc(l)} <span>${n}</span></button>`).join('')}${dis.length?`<button type="button" class="cms-chip" data-mom-kind="__dis" aria-pressed="${showDis}">Dismissed <span>${dis.length}</span></button>`:''}</div>`:'';
  const card=x=>{const b=bookById(x.bookId),isNew=x.addedAt&&Date.now()-Date.parse(x.addedAt)<7*864e5;return `<article class="mc"><div class="mc-pic${x.pic?' mc-draw':''}" style="background:${esc(b.tileColor||'#0f1747')}">${x.pic?`<img src="${kitWeekPic(x)}" alt="" loading="lazy">`:`<img class="mc-roundel" src="${roundelW(b)}" alt="">${!x.pic&&!x.picErr&&x.picTry&&Date.now()-Date.parse(x.picTry)<12*60e3?'<span class="mc-wait"><span class="spin"></span>Drawing…</span>':''}`}<span class="mc-kind">${esc(MOM_KIND[x.kind]||x.kind)}</span>${isNew?'<span class="mc-new">New</span>':''}</div>
    <div class="mc-body"><p class="mc-date">${x.date?esc(fmtDate(x.date,true))+' · '+kbDays(x.date):'No fixed date'}</p><h3>${esc(x.title)}</h3><p class="mc-op">${esc(x.opener)}</p><p class="hint" style="margin:0">For: ${esc(b.title)}</p>${x.why?`<p class="mc-why">Why: ${esc(x.why)}</p>`:''}
    <div class="so-row mc-acts">${showDis?`<button class="btn solid small" type="button" data-mom-restore="${esc(x.id)}">Bring back</button>`:`<button class="btn solid small" type="button" data-kb-mom="${esc(x.id)}">Make a post</button>`}${x.url?`<a class="linkbtn" href="${esc(x.url)}" target="_blank" rel="noopener">Source</a>`:''}${showDis?'':`<button class="linkbtn" type="button" data-kb-dismiss="${esc(x.id)}">Dismiss</button>`}</div></div></article>`};
  const grid=shown.length?groups.map(g=>`<h2 class="em-h mgrid-h">${g.k?MONTHS[+g.k.slice(5,7)-1]+' '+g.k.slice(0,4):'No fixed date'}</h2><div class="mgrid">${g.items.map(card).join('')}</div>`).join('')
    :(KIT.scanning?'':M?'<div class="empty"><b>Nothing to show yet.</b>Update the list, or check back in a few days.</div>':'');
  return head+intro+(KIT.scanning?kbProg('scan','scan'):'')+filters+grid+`<h2 class="em-h" style="margin-top:26px">The weekly email</h2><div class="em-card" style="max-width:860px">${kbWeekly()}</div><h2 class="em-h" style="margin-top:26px">Sources</h2><div class="em-card" style="max-width:860px">${kbSources()}</div>`}
app.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-mom-drawall]');if(!t||KIT.allDrawing)return;
  const today=new Date().toISOString().slice(0,10),left0=((KIT.moments||{}).items||[]).filter(x=>!x.pic&&(!x.date||x.date>=today)).length;KIT.allDrawing={done:0,total:left0};socPaint();
  toast('Drawing '+left0+' pictures, four at a time. Keep this page open; it takes about '+Math.max(2,Math.ceil(left0/4)*2)+' minutes.');let force=true;
  try{for(let i=0;i<60;i++){const r=await api('socialdrawall',{force});force=false;if(r.moments)KIT.moments=r.moments;KIT.allDrawing.done=Math.max(0,left0-(r.left||0));socPaint();if(!r.left)break;if(!r.drawn){if(!r.busy)break;await new Promise(ok=>setTimeout(ok,20000))}}}
  catch(err){toast(err.message)}const left=((KIT.moments||{}).items||[]).filter(x=>!x.pic&&(!x.date||x.date>=today)).length;KIT.allDrawing=null;socPaint();toast(left?left+' couldn’t be drawn this time. Press the button to try them again.':'All the pictures are drawn.')});

/* 20 Dec: the Social overview, after Attimo's Dashboard (Attimo_dashboard_handover/BRIEF.md): a greeting, what's left to set up,
   four numbers, today's posts and reminders, this week's drafts from Plan my week (or the week's ideas), what did best, and email marketing.
   Nothing posts from here without a click: Approve puts a draft on the calendar; Schedule and Edit open it in the post editor. */
const sdDay=(plus=0)=>new Date(Date.now()+plus*864e5).toLocaleDateString('en-CA',{timeZone:'Europe/London'});
const sdShort=d=>new Date(d+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
function sdLoad(){if(SOC.dashBusy)return;SOC.dashBusy=true;api('socialdash').then(d=>{SOC.dash=d;SOC.dashBusy=false;socPaint()}).catch(()=>{SOC.dash=SOC.dash||{drafts:[],setup:null,nl:null};SOC.dashBusy=false})}
function sdText(d,p,b){let t=p==='facebook'||p==='linkedin'?(d.text.facebook||d.text.instagram):p==='instagram'?(d.text.instagram||d.text.facebook):(d.text.short||d.text.facebook);t=String(t||'');
  if(b)t=t.replace(new RegExp('https?://[^\\s]*/s/'+b.id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\w.-])','g'),kitLink(b,p));return t}
function sdOpenDraft(d,step){const b=bookById(d.bookId);if(!b){toast('That course is no longer listed.');return}const s=((KIT.moments||{}).items||[]).find(x=>x.id===d.momentId);
  if(s)kitOpenMoment(b,s);else{KIT.book=b.id;KIT.workFor=b.id}
  KIT.drafts[b.id]=KIT.drafts[b.id]||{};KIT_PL.forEach(q=>{if(typeof KIT.drafts[b.id][q.k]!=='string')KIT.drafts[b.id][q.k]=kitBuild(b,q.k)});
  (KIT.edited=KIT.edited||{})[b.id]=KIT.edited[b.id]||{};d.platforms.forEach(p=>{KIT.drafts[b.id][p]=sdText(d,p,b);KIT.edited[b.id][p]=true});
  KIT.where=d.platforms.slice();KIT.dates=Object.fromEntries(d.platforms.map(p=>[p,d.date]));KIT.dateAll=false;KIT.dateOv={};
  KIT.step=step;KIT.stepFor=b.id;try{sessionStorage.setItem('ose-kit-step',b.id+'|'+step)}catch(_){}socPaint();window.scrollTo(0,0)}
function sdBestTimes(past,score){const B={};past.forEach(p=>{const d=new Date(p.at||p.created),k=d.toLocaleDateString('en-GB',{weekday:'short',timeZone:'Europe/London'})+' '+d.toLocaleTimeString('en-GB',{hour:'2-digit',hour12:false,timeZone:'Europe/London'}).slice(0,2)+':00';(B[k]=B[k]||[]).push(score(p))});
  return 'Best times so far: '+Object.entries(B).map(([k,v])=>[k,v.reduce((a,c)=>a+c,0)/v.length]).sort((a,b)=>b[1]-a[1]).slice(0,3).map(x=>x[0]).join(', ')+'.'}
function socDash(){
  const cfg=SOC.cfg||{},D=SOC.dash,today=sdDay(),h=new Date().getHours();if(!D)setTimeout(sdLoad);
  const greet=(h<12?'Good morning':h<18?'Good afternoon':'Good evening')+(BOOT.me?', '+esc(BOOT.me):'');
  // what's left to set up (gone once it's all done)
  const S=D&&D.setup;const steps=S?[['Connect Facebook and Instagram',!!(cfg.connected&&cfg.ig),'<button class="btn solid" type="button" data-so="modal">Carry on</button>'],['Add the AI key',!!(cfg.ai&&cfg.ai.hasKey),'<button class="btn solid" type="button" data-so="modal">Carry on</button>'],['Set the picture template',!!S.template,'<button class="btn solid" type="button" data-kt="open">Carry on</button>'],['Connect Brevo for emails',!!S.brevo,'<a class="btn solid" href="/admin/email-settings">Carry on</a>']]:[];
  const done=steps.filter(x=>x[1]).length,todo=steps.filter(x=>!x[1]);
  const setup=todo.length?`<div class="sd-setup"><div style="flex:1;min-width:240px"><b>Finish setting up Social</b><span>${done} of ${steps.length} done · still to do: ${todo.map(x=>esc(x[0])).join(', ')}</span><i class="sd-bar" aria-hidden="true"><i style="width:${Math.round(done/steps.length*100)}%"></i></i></div>${todo[0][2]}</div>`:'';
  // the four numbers
  const all=(D&&D.drafts)||[],drafts=all.filter(d=>d.status==='draft'),d7=sdDay(7);
  const planned=(KIT.plan||[]).filter(x=>x.status==='planned'&&x.date>=today&&x.date<=d7).length;
  const sched=(SOC.posts||[]).filter(p=>Object.entries(p.channels||{}).some(([k,c])=>(k==='facebook'||k==='instagram')&&(c.status==='scheduled'||c.status==='processing'))).length;
  const M=KIT.moments,upc=M?(M.items||[]).filter(x=>!x.date||x.date>=today).length:'…';
  const card=(n,l,go,attr,strong)=>`<button type="button" class="sd-card${strong?' strong':''}" ${attr}><span class="sd-n">${n}</span><span class="sd-l">${l}</span><span class="sd-go">${go}</span></button>`;
  const cards=`<div class="sd-cards"><button type="button" class="sd-card sd-new" data-sd-new><span class="sd-n">New post</span><span class="sd-l">Start from a course, a moment or a blank page →</span></button>
    ${D?(drafts.length?card(drafts.length,drafts.length===1?'draft to check':'drafts to check','Check them →','data-sd-go="sdWeek"',true):card(planned,'planned in the next 7 days','Calendar →','data-sd-go="socCal"')):card('…','drafts to check','','disabled')}
    ${cfg.connected?card(SOC.posts?sched:'…','scheduled to Facebook / Instagram','Posted from here →','data-sd-go="socPosted"'):card('—','scheduled to Facebook / Instagram','Connect them first →','data-so="modal"')}
    ${card(upc,'upcoming moments','Moments →','data-sd-href="/admin/moments"')}</div>`;
  // today: scheduled posts, and reminders to post by hand
  const ld=iso=>new Date(iso).toLocaleDateString('en-CA',{timeZone:'Europe/London'}),ST={scheduled:'Scheduled',processing:'Sending',posted:'Posted',failed:'Failed'};
  const tp=(SOC.posts||[]).filter(p=>p.at&&ld(p.at)===today).sort((a,b)=>String(a.at).localeCompare(String(b.at)));
  const thumb=b=>b?`<span class="sd-th" style="background:${esc(b.tileColor||'#0f1747')}"><img src="${roundelW(b)}" alt=""></span>`:'<span class="sd-th"></span>';
  const tpl=tp.length?`<ul class="sd-list">${tp.map(p=>{const b=bookById(p.bookId),img=p.igImage||p.image,ch=Object.entries(p.channels||{}).filter(([,c])=>c.status!=='cancelled');return `<li>${img?`<img class="sd-img" src="${esc(socImgSrc(img))}" alt="">`:thumb(b)}<div><span class="mono">${esc(new Date(p.at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'}))} · ${ch.map(([k])=>k==='facebook'?'Facebook':'Instagram').join(', ')}</span><b>${esc(b?b.title:String(p.text||'').slice(0,60))}</b><span>${ch.map(([,c])=>`<span class="sd-st st-${esc(c.status)}">${ST[c.status]||esc(c.status)}</span>`).join(' ')}</span></div></li>`}).join('')}</ul>`
    :'<div class="sd-empty"><b>Nothing scheduled for today.</b>Facebook and Instagram posts you schedule from here go out by themselves and show here.</div>';
  const hand=(KIT.plan||[]).filter(x=>x.status==='planned'&&x.date===today);
  const handl=hand.length?`<ul class="sd-list">${hand.map(x=>{const b=bookById(x.bookId);return `<li>${thumb(b)}<div><span class="mono">${esc(kitPl(x.platform).n)}</span><b>${esc(b?b.title:'A planned post')}</b></div>${b?`<button class="btn small" type="button" data-kit-open="${esc(b.id)}">Open</button>`:''}</li>`}).join('')}</ul>`:'<p class="hint" style="margin:0">Nothing to post by hand today.</p>';
  // this week: Plan my week's drafts, else the week's ideas
  const dcard=d=>{const b=bookById(d.bookId),op=String(d.text.facebook||d.text.instagram||'').split(/\n\s*\n/)[0];
    const pic=d.pic?`<img src="/admin/social-api?action=studiopic&id=${encodeURIComponent(d.pic)}&v=${encodeURIComponent(d.picAt||'')}" alt="" loading="lazy">`:`<img class="mc-roundel" src="${roundelW(b)}" alt="">`;
    return `<article class="sd-draft"><span class="mono">${esc(sdShort(d.date))} · ${esc(d.time)}</span><div class="mc-pic${d.pic?' mc-draw':''}" style="background:${esc((b&&b.tileColor)||'#0f1747')}">${pic}</div>
      <div><b class="sd-dt">${esc(d.title)}</b><span class="hint">${esc(b?b.title:'')}</span></div><div class="sd-pls">${d.platforms.map(k=>`<span class="sd-pl">${esc(kitPl(k).n)}</span>`).join('')}</div>
      <p class="sd-op">${esc(op)}</p>${d.platforms.includes('instagram')?'<p class="hint" style="margin:0">On Instagram the link becomes “Link in bio”, plus hashtags.</p>':''}
      ${d.platforms.includes('facebook')&&d.text.facebook?`<details class="sd-fb"><summary>Separate Facebook version</summary><p>${esc(d.text.facebook)}</p></details>`:''}
      ${d.why?`<p class="mc-why sd-why"><b>Why:</b> ${esc(d.why)}</p>`:''}
      <div class="sd-acts"><button class="btn solid small" type="button" data-sd-approve="${esc(d.id)}">Approve</button><button class="btn small" type="button" data-sd-open="${esc(d.id)}" data-step="4">Schedule</button><button class="linkbtn" type="button" data-sd-open="${esc(d.id)}" data-step="2">Edit</button><button class="linkbtn sd-x" type="button" data-sd-dismiss="${esc(d.id)}" aria-label="Dismiss this draft" title="Dismiss">✕</button></div></article>`};
  const planBtn=KIT.planning?'<button class="btn small" type="button" disabled><span class="spin"></span>Writing this week’s posts…</button>':KIT.ai&&D?`<button class="btn small${drafts.length?'':' solid'}" type="button" data-sd-plan>${all.length?'Plan the rest of the week':'Plan my week'}</button>`:'';
  const week=drafts.length?`<div class="sd-drafts">${drafts.map(dcard).join('')}</div><p class="hint" style="margin:0">Approved drafts go on the Calendar for their day, and show here under “To post by hand” on the day. Schedule and Edit open the post with the draft filled in.</p>`
    :`<p class="hint" style="margin:0 0 4px">${all.length?'All this week’s drafts are checked.':'Plan my week: Claude writes a post for each of the week’s ideas below, for the platforms you post to, ready for you to check.'}</p>${kitWeek()}`;
  // what did best: likes and comments in the last four months
  const since=Date.now()-120*864e5,score=p=>{const s=p.stats||{},f=s.facebook||{},i=s.instagram||{};return (f.reactions||0)+(f.comments||0)+(i.likes||0)+(i.comments||0)};
  const past=(SOC.posts||[]).filter(p=>{const t=Date.parse(p.at||p.created);return t>since&&t<Date.now()}),sc=past.map(p=>({p,s:score(p)})).filter(x=>x.s>0).sort((a,b)=>b.s-a.s);
  const med=(()=>{const v=past.map(score).sort((a,b)=>a-b);return v.length?Math.max(1,v[Math.floor(v.length/2)]):1})();
  const best=`<section class="em-card sd-best"><div class="sd-h"><h2 class="em-h" style="margin:0">What did best</h2>${cfg.connected?'<button class="linkbtn" type="button" data-so="reload">Refresh</button>':''}</div>
    ${sc.length?`<ul class="sd-list">${sc.slice(0,3).map(({p,s})=>{const b=bookById(p.bookId),img=p.igImage||p.image;return `<li>${img?`<img class="sd-img" src="${esc(socImgSrc(img))}" alt="">`:thumb(b)}<div><b>${esc(b?b.title:String(p.text||'').slice(0,60))}</b><span>${s} likes and comments · ${(s/med).toFixed(1)}× the usual</span></div></li>`}).join('')}</ul>`:'<p class="hint" style="margin:0">No posts with likes or comments in the last four months yet.</p>'}
    <p class="hint" style="margin:0">${past.length<10?'Best times appear once there are 10 or more past posts to learn from.':sdBestTimes(past,score)}</p></section>`;
  // email marketing
  const N=D&&D.nl,v=x=>x==null?'—':esc(String(x));
  const email=`<div class="sd-h sd-email"><h2 class="em-h" style="margin:0">Email marketing</h2><a class="linkbtn" href="/admin/email-stats">Email stats</a><span style="flex:1"></span><a class="btn small" href="/admin/newsletter">New email</a></div>
    <div class="sd-cards">${[[N?N.subscribers:D?'—':'…','subscribers','/admin/subscribers'],[N?(N.avgOpen==null?'—':N.avgOpen+'%'):D?'—':'…','average open rate','/admin/email-stats'],[N?(N.avgClick==null?'—':N.avgClick+'%'):D?'—':'…','average click rate','/admin/email-stats'],[N?v(N.sentYear):D?'—':'…','emails sent this year','/admin/newsletter']].map(([n,l,hr])=>`<a class="sd-card" href="${hr}"><span class="sd-n">${n}</span><span class="sd-l">${l}</span></a>`).join('')}</div>
    ${N&&N.rows&&N.rows.length?`<div class="tbl-wrap"><table class="tbl sd-tbl"><thead><tr><th>Email</th><th>Status</th><th>Sent to</th><th>Opened</th><th>Clicked</th><th>Unsubscribed</th><th><span class="sr-only">Open</span></th></tr></thead><tbody>${N.rows.map(r=>`<tr><td><b>${esc(r.subject)}</b></td><td><span class="sd-st">${esc(r.status)}</span></td><td>${v(r.sent)}</td><td>${v(r.opened)}</td><td>${v(r.clicked)}</td><td>${v(r.unsub)}</td><td style="text-align:right"><a class="linkbtn" href="/admin/newsletter">Open</a></td></tr>`).join('')}</tbody></table></div>`:''}`;
  return `<div class="sd"><h2 class="sd-hi">${greet}</h2>${setup}${cards}
    <div class="sd-cols"><section class="sd-left"><div class="sd-h"><h2 class="em-h" style="margin:0">Today’s scheduled posts</h2><button class="linkbtn" type="button" data-sd-go="socCal">Calendar</button></div>${tpl}
      <div class="sd-h" style="margin-top:14px"><h3 class="sd-h3">To post by hand</h3><span class="hint">reminders: these don’t go out by themselves</span></div>${handl}</section>
    <section class="sd-right" id="sdWeek"><div class="sd-h"><h2 class="em-h" style="margin:0">This week</h2>${drafts.length?`<span class="sd-pill">${drafts.length} draft${drafts.length===1?'':'s'} to check</span>`:''}<span style="flex:1"></span>${planBtn}</div>${week}${best}</section></div>
    ${email}</div>`}
app.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-sd-new],[data-sd-go],[data-sd-href],[data-sd-plan],[data-sd-approve],[data-sd-open],[data-sd-dismiss]');if(!t||!t.closest('#soc'))return;const D=t.dataset;
  if(D.sdNew!==undefined){KIT.coursesOpen=true;socPaint();const c=document.querySelector('#soc .kit-courses');if(c){c.open=true;c.scrollIntoView({block:'start',behavior:'smooth'})}return}
  if(D.sdGo){const el=document.getElementById(D.sdGo);if(el)el.scrollIntoView({block:'start',behavior:'smooth'});return}
  if(D.sdHref){location.href=D.sdHref;return}
  if(D.sdPlan!==undefined){if(KIT.planning)return;KIT.planning=true;socPaint();toast('Writing this week’s posts: about a minute.');
    try{const r=await api('socialplanweek',{platforms:kitWhereDefault()});SOC.dash=Object.assign({},SOC.dash||{},{drafts:r.drafts});toast(r.added?r.added+(r.added===1?' draft':' drafts')+' to check'+(r.failed?` (${r.failed} couldn’t be written: try again)`:''):r.failed?'The drafts couldn’t be written this time. Try again in a minute.':'Every idea this week already has a draft.')}catch(err){toast(err.message)}
    KIT.planning=false;socPaint();return}
  const d=((SOC.dash||{}).drafts||[]).find(x=>x.id===(D.sdApprove||D.sdOpen||D.sdDismiss));if(!d)return;
  if(D.sdDismiss){try{const r=await api('socialdraftset',{id:d.id,status:'dismissed'});SOC.dash.drafts=r.drafts;socPaint()}catch(err){toast(err.message)}return}
  if(D.sdApprove){const b=bookById(d.bookId);t.disabled=true;
    try{for(const p of d.platforms)await api('socialplansave',{platform:p,date:d.date,bookId:d.bookId,text:sdText(d,p,b),link:b?kitLink(b,p):''});
      const r=await api('socialdraftset',{id:d.id,status:'approved'});SOC.dash.drafts=r.drafts;try{const pr=await api('socialplan');if(pr.plan)KIT.plan=pr.plan}catch(_){}toast('On the calendar for '+sdShort(d.date))}
    catch(err){toast(err.message);t.disabled=false}socPaint();return}
  if(D.sdOpen)sdOpenDraft(d,+D.step||2)});
// 20 Dec: from the Marketing overview: ?draft=<id>&step=… opens that Plan my week draft in the post editor; #new opens the course list; #calendar goes to the calendar
(function(){const sp=new URLSearchParams(location.search),id=sp.get('draft'),hash=location.hash;if(!id&&hash!=='#new'&&hash!=='#calendar')return;let n=0;
  const go=()=>{if(!SOC.cfg||KIT.plan==null){if(++n<80)setTimeout(go,250);return}
    if(id){const st=+sp.get('step')||2;api('socialdash').then(D=>{SOC.dash=D;const d=(D.drafts||[]).find(x=>x.id===id);history.replaceState(null,'',location.pathname);if(d)sdOpenDraft(d,st);else toast('That draft is no longer there.')}).catch(e=>toast(e.message));return}
    if(hash==='#new'){KIT.coursesOpen=true;socPaint();const c=document.querySelector('#soc .kit-courses');if(c){c.open=true;c.scrollIntoView({block:'start'})}}
    else{const c=document.getElementById('socCal');if(c)c.scrollIntoView({block:'start'})}};
  setTimeout(go,300)})();
/* 20 Dec (Social upgrade §9): more sources for Moments. PDFs are read here in the browser with pdf.js (only the words and a picture of
   page 1 go to the server, so big files are fine), then Claude summarises them; and other pages to read at each update. */
function kbSources(){const L=KIT.sources||[],M=KIT.moments||{},pages=(M.pages||[]).join('\n'),busy=KIT.pdfNote;
  return `<p class="hint" style="margin:0 0 12px">Moments also works from these. Add the prospectus, course guides or exam board specifications as PDFs, and pages with key dates, such as an exam board’s key dates page. Claude reads them at the next update.</p>
  <div class="field"><span class="em-lbl">PDFs</span>${L.length?`<ul class="msrc">${L.map(s=>`<li>${s.cover?`<img src="${esc(socImgSrc(s.cover))}" alt="" loading="lazy">`:'<span class="msrc-ph" aria-hidden="true">PDF</span>'}<div><b>${esc(s.title)}</b><span class="hint">${esc(s.name)} · ${s.pages} page${s.pages===1?'':'s'}${s.dates&&s.dates.length?` · ${s.dates.length} date${s.dates.length===1?'':'s'} found`:''}</span>${s.summary?`<p>${esc(s.summary)}</p>`:''}</div><button class="linkbtn" type="button" data-msrc-del="${esc(s.id)}">Remove</button></li>`).join('')}</ul>`:'<p class="hint" style="margin:0">None yet.</p>'}
    <div class="so-row"><label class="btn small kit-up">Add PDFs<input type="file" data-msrc-file accept="application/pdf,.pdf" multiple hidden${busy?' disabled':''}></label>${busy?`<span class="hint"><span class="spin"></span><span data-msrc-note>${esc(busy)}</span></span>`:''}</div>
    <p class="hint" style="margin:0">The PDF is read here in your browser. Only its words and a picture of its first page are kept. A scanned PDF needs text recognition (OCR) first.</p></div>
  <div class="field"><label for="msrcPages">Other pages to read <span class="hint">: one web address per line, up to 10</span></label><textarea id="msrcPages" rows="3" placeholder="https://">${esc(pages)}</textarea></div>
  <div class="so-row"><button class="btn small" type="button" data-msrc-pages>Save the pages</button></div>`}
let kbPdfLib=null;async function kbPdfjs(){if(kbPdfLib)return kbPdfLib;await new Promise((ok,no)=>{const x=document.createElement('script');x.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';x.onload=ok;x.onerror=()=>no(new Error('Couldn’t load the PDF reader. Check your connection.'));document.head.appendChild(x)});
  kbPdfLib=window.pdfjsLib;kbPdfLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';return kbPdfLib}
function kbSample(t,room){if(t.length<=room)return t;let o=t.slice(0,Math.floor(room*.4));const n=12,len=Math.floor(room*.6/n),N=t.length;for(let i=1;i<=n;i++){const a=Math.floor(N*i/(n+1));o+='\n[…]\n'+t.slice(a,a+len)}return o}
function kbPdfNote(s){KIT.pdfNote=s;const el=document.querySelector('[data-msrc-note]');if(el)el.textContent=s;else socPaint()}
async function kbPdfAdd(f){if(!/\.pdf$/i.test(f.name)&&f.type!=='application/pdf')throw new Error(f.name+' isn’t a PDF.');
  const lib=await kbPdfjs(),doc=await lib.getDocument({data:await f.arrayBuffer()}).promise,n=Math.min(doc.numPages,1500);let text='';
  for(let i=1;i<=n;i++){const pg=await doc.getPage(i),c=await pg.getTextContent();let line='';c.items.forEach(t=>{line+=t.str+(t.hasEOL?'\n':' ')});text+=line.replace(/[ \t]+/g,' ')+'\n\n';if(i%10===0||i===n)kbPdfNote('Reading '+f.name+': page '+i+' of '+n+'…')}
  let title='';try{title=((await doc.getMetadata()).info||{}).Title||''}catch(_){}
  let cover='';try{const pg=await doc.getPage(1),v0=pg.getViewport({scale:1}),v=pg.getViewport({scale:Math.min(3,900/v0.width)}),cv=document.createElement('canvas');cv.width=v.width;cv.height=v.height;await pg.render({canvasContext:cv.getContext('2d'),viewport:v}).promise;
    const bl=await new Promise(r=>cv.toBlob(r,'image/jpeg',.86));const fd=new FormData();fd.append('file',bl,'cover.jpg');cover=(await api('upload',fd,true)).path}catch(_){}
  kbPdfNote('Claude is reading '+f.name+'…');
  const r=await api('socialsourceadd',{name:f.name,title,text:kbSample(text,300000),pages:doc.numPages,cover});KIT.sources=r.sources;return r.source}
app.addEventListener('change',async e=>{if(!e.target.matches||!e.target.matches('[data-msrc-file]'))return;const files=[...(e.target.files||[])];e.target.value='';if(!files.length||KIT.pdfNote)return;
  KIT.pdfNote='Opening…';socPaint();for(const f of files){try{const s=await kbPdfAdd(f);toast('Added “'+s.title+'”'+(s.dates&&s.dates.length?`, with ${s.dates.length} date${s.dates.length===1?'':'s'}`:''))}catch(err){toast(err.message||'Couldn’t read that PDF.')}}KIT.pdfNote='';socPaint()});
app.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-msrc-del],[data-msrc-pages]');if(!t)return;
  if(t.dataset.msrcDel){if(t.dataset.sure!=='1'){t.dataset.sure='1';t.textContent='Remove?';return}try{KIT.sources=(await api('socialsourcedel',{id:t.dataset.msrcDel})).sources;toast('Removed')}catch(err){toast(err.message)}socPaint();return}
  t.disabled=true;try{KIT.moments=Object.assign(KIT.moments||{},await api('socialmomentsettings',{pages:document.getElementById('msrcPages').value}));toast('Saved. Claude reads them at the next update.')}catch(err){toast(err.message)}t.disabled=false;socPaint()});
app.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-mom-restore]');if(!t)return;t.disabled=true;
  try{const r=await api('socialmomentrestore',{id:t.dataset.momRestore});KIT.moments=r.moments||KIT.moments;if(!((KIT.moments||{}).dismissedItems||[]).length)KIT.momKind='';toast('Back on the list')}catch(err){toast(err.message);t.disabled=false}socPaint()});
app.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-mom-kind]');if(!t)return;KIT.momKind=t.dataset.momKind||'';socPaint()});
function kbWhyMaybe(){const M=KIT.moments;if(KIT.whyTried||!KIT.ai||!M||!(M.items||[]).length||(M.whyV===2&&!(M.items||[]).some(x=>!x.why&&bookById(x.bookId))))return;KIT.whyTried=true;
  api('socialmomentwhy',{}).then(r=>{if(r&&r.added&&r.moments){KIT.moments=r.moments;socPaint()}}).catch(()=>{})}
function kbMomItems(){kbWhyMaybe();const M=KIT.moments;return (M&&M.items||[]).filter(x=>bookById(x.bookId))}
function kbMomBtn(){const n=kbMomItems().length;return `<button class="btn small kb-mombtn" type="button" data-kb-drawer aria-expanded="${!!SOC.drawer}">Upcoming moments${KIT.scanning?' <span class="spin"></span>':n?` <span class="kb-n">${n}</span>`:''}</button>`}
function kbMoments(){ // a drawer on the right: timely hooks found on the web
  const M=KIT.moments,ai=!!KIT.ai,its=kbMomItems(),first=!(M&&M.scannedAt);
  return `<aside class="kb-drawer" role="dialog" aria-label="Upcoming moments"><div class="kb-dhead"><b>Upcoming moments</b><button class="so-x" type="button" data-kb-drawer aria-label="Close">×</button></div>
    <div class="kb-dbody"><div class="so-row"><button class="btn ${first?'solid ':''}small" type="button" data-kb-scan${ai&&!KIT.scanning?'':' disabled'}>${KIT.scanning?'Searching…':first?'Look for moments':'Update the list'}</button>${M&&M.scannedAt?`<span class="hint">Last updated ${esc(fmtStamp(M.scannedAt))}</span>`:''}</div>
    <p class="hint" style="margin:0">Claude searches the web for birthdays, anniversaries, awareness days and exam dates in the next eight weeks linked to our courses and workshops, and checks each one. ${ai?'It takes a minute or two and uses a little of the Anthropic API credit.':'Add the Anthropic API key under Connect to Social › AI searches to switch this on.'}</p>
    ${KIT.scanning?kbProg('scan','scan'):''}
    ${kbWeekly()}
    ${its.length?`<div class="kb-sugs">${its.map(s=>{const bk=bookById(s.bookId);return `<div class="kb-sug"><div class="kb-sugtop">${s.date?`<span class="mono">${esc(kbD(s.date))}</span>`:''}<span class="pill">${esc(s.kind)}</span>${s.addedAt&&Date.now()-Date.parse(s.addedAt)<7*864e5?'<span class="pill new">New</span>':''}</div><b>${esc(s.title)}</b><p>${esc(s.opener)}</p><div class="so-row"><span class="hint">For: ${esc(bk.title)}${s.why?` · <span class="kb-why">Why: ${esc(s.why)}</span>`:''}</span>${s.url?`<a href="${esc(s.url)}" target="_blank" rel="noopener" class="hint">Source</a>`:''}</div><div class="so-row"><button class="btn solid small" type="button" data-kb-mom="${esc(s.id)}">Make a post</button><button class="linkbtn" type="button" data-kb-dismiss="${esc(s.id)}">Dismiss</button></div></div>`}).join('')}</div>`:(!KIT.scanning&&M?'<p class="hint">Nothing to show. Update the list in a few days.</p>':'')}
  </div></aside>`}
app.addEventListener('input',e=>{const D=e.target.dataset||{};if(D.kb===undefined)return;const b=bookById(KIT.book);if(!b)return;const B=kbB(b);const [g,k]=D.kb.split('.');
  if(k)B[g][k]=e.target.value;else B[g]=e.target.value;
  if(D.kb==='opener'&&B.type==='exhibition')B.openerAuto=false;
  if(D.kb==='tags')B.tagsEdited=true;else if(!B.tagsEdited){const tt=document.querySelector('[data-kb="tags"]');if(tt)tt.value=kitTagsFor(b,B)}
  const au=document.querySelector('.kb-auto');if(au&&B.openerAuto)au.innerHTML=esc(kbAutoOpener(b,B)).replace(/\n/g,'<br>')||'<span class="hint">Fill in the details above.</span>';
  kbRedraft(b);KIT_PL.forEach(p=>kbCountPaint(p.k))});
app.addEventListener('change',async e=>{const D=e.target.dataset||{};
  if(D.kb==='handles'){const b=bookById(KIT.book);if(b&&b.partner){KIT.handles=KIT.handles||{};KIT.handles[b.partner]=e.target.value.trim();try{await api('socialhandle',{partner:b.partner,handles:e.target.value})}catch(_){}}return}
  if(D.kbSsize!==undefined){KIT.slideSize=e.target.value;socPaint();return}
  if(D.kbAutoWeek!==undefined){try{KIT.moments=Object.assign(KIT.moments||{},await api('socialmomentsettings',{auto:e.target.checked}));toast(e.target.checked?'Weekly report switched on':'Weekly report switched off')}catch(err){toast(err.message)}socPaint();return}
  const b=bookById(KIT.book);if(!b)return;const B=kbB(b);
  if(D.kbOpt){B.opts[D.kbOpt]=e.target.checked;kbRedraft(b);socPaint();return}
  if(D.kbAll!==undefined){B.multi=e.target.checked?pool9(b,B):[];kbRedraft(b);socPaint();return}
  if(D.kbMulti){const id=D.kbMulti;B.multi=e.target.checked?[...B.multi.filter(x=>x!==id),id].slice(0,9):B.multi.filter(x=>x!==id);kbRedraft(b);socPaint();return}
  if(D.kbAuto!==undefined){B.openerAuto=e.target.checked;if(!B.openerAuto&&!B.opener)B.opener=kbAutoOpener(b,B);kbRedraft(b);socPaint();return}});
app.addEventListener('click',async e=>{if(!e.target.closest('#soc'))return;if(e.target.closest('[data-kb-drawer]')){SOC.drawer=!SOC.drawer;socPaint();return}
  const t=e.target.closest('[data-kb-wsave],[data-kb-wtest],[data-kb-tagreset],[data-kb-type],[data-kb-exk],[data-kb-find],[data-kb-use],[data-kb-scan],[data-kb-mom],[data-kb-dismiss],[data-kb-dlall],[data-kb-rewrite]');if(!t)return;const D=t.dataset;
  if(D.kbWsave!==undefined){t.disabled=true;try{KIT.moments=Object.assign(KIT.moments||{},await api('socialmomentsettings',{emails:document.getElementById('kbEmails').value}));toast('Saved')}catch(err){toast(err.message)}t.disabled=false;socPaint();return}
  if(D.kbWtest!==undefined){t.disabled=true;t.textContent='Sending…';try{const r=await api('socialmomenttest',{});toast('Test email sent to '+r.to)}catch(err){toast(err.message)}t.disabled=false;t.textContent='Send me a test email';return}
  if(D.kbScan!==undefined){if(KIT.scanning)return;KIT.scanning=true;kbRunStart('scan',100);socPaint();try{KIT.moments=await api('socialscan',{});toast(KIT.moments.added?`Added ${KIT.moments.added} new moment${KIT.moments.added===1?'':'s'}`:'No new moments this time')}catch(err){toast(err.message)}KIT.scanning=false;kbRunEnd('scan');socPaint();return}
  if(D.kbDismiss){try{const r=await api('socialmomentdismiss',{id:D.kbDismiss});if(r&&r.moments)KIT.moments=r.moments;else KIT.moments.items=KIT.moments.items.filter(x=>x.id!==D.kbDismiss);toast('Dismissed. Bring it back any time under Dismissed on the Moments page.');socPaint()}catch(err){toast(err.message)}return}
  if(D.kbMom){const s=(KIT.moments.items||[]).find(x=>x.id===D.kbMom);const b=s&&bookById(s.bookId);if(!b)return;kitOpenMoment(b,s);SOC.drawer=false;socPaint();window.scrollTo(0,0);return}
  const b=bookById(KIT.book);if(!b)return;const B=kbB(b);
  if(D.kbTagreset!==undefined){B.tagsEdited=false;B.tags='';kbRedraft(b);socPaint();return}
  if(D.kbType){B.type=D.kbType;kbRedraft(b);socPaint();return}
  if(D.kbExk){B.ex.kind=D.kbExk;kbRedraft(b);socPaint();return}
  if(D.kbRewrite){KIT.edited=KIT.edited||{};(KIT.edited[b.id]=KIT.edited[b.id]||{})[D.kbRewrite]=false;kbRedraft(b);socPaint();return}
  if(D.kbFind){if(KIT.runs['find:'+b.id])return;KIT.find=KIT.find||{};KIT.find[b.id]={loading:true};kbRunStart('find:'+b.id,45);socPaint();try{const r=await api('socialfind',{bookId:b.id,kind:D.kbFind});KIT.find[b.id]={items:r.suggestions||[]};toast(`Found ${KIT.find[b.id].items.length} suggestion${KIT.find[b.id].items.length===1?'':'s'} for ${b.title}`)}catch(err){KIT.find[b.id]={err:err.message,items:[]}}kbRunEnd('find:'+b.id);socPaint();return}
  if(D.kbUse!==undefined){const s=((KIT.find||{})[b.id]||{}).items[+D.kbUse];if(s){kbUse(b,s);socPaint()}return}
  if(D.kbDlall!==undefined){t.disabled=true;const size=KIT.slideSize||'portrait';const books=kbBooks(b,B);for(let i=0;i<books.length;i++){try{const bl=await kitBlob(books[i],size,'image/png');const a=document.createElement('a');a.href=URL.createObjectURL(bl);a.download=`ohsoed-slide-${i+1}-${books[i].id}-${size}.png`;document.body.appendChild(a);a.click();a.remove();await new Promise(r=>setTimeout(r,400))}catch(_){}}t.disabled=false;return}
});

app._soc={kitBuild,kitCount,KIT_PL,kbB,kbNew,state}; // for the draft-length checks
socBoot();
app.innerHTML=socView();
}
