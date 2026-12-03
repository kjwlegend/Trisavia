import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import Fastify from 'fastify';
import {registerSiteRoutes} from '../../apps/platform/transport/http/site-routes.ts';

const origin='https://trisavia.kjwlabs.com',website='1f32ccb6-71b3-4b5e-b09c-bae351c0d522';
const source=await readFile(new URL('../../apps/web/public/analytics.js',import.meta.url),'utf8');
function fixture(url=origin+'/',options:{dnt?:string;gpc?:boolean;disabled?:boolean;storageError?:boolean}={}){
 const scripts:any[]=[],listeners:Function[]=[],tasks:Function[]=[],location=new URL(url),navigator={doNotTrack:options.dnt,globalPrivacyControl:options.gpc};
 const localStorage={getItem(){if(options.storageError)throw new Error('storage unavailable');return options.disabled?'1':null;}};
 const document={querySelector:()=>scripts[0]??null,createElement:()=>({dataset:{}}),head:{append:(script:any)=>scripts.push(script)},addEventListener:(_type:string,listener:Function)=>listeners.push(listener)};
 const sandbox:any={location,navigator,localStorage,document,URL,setTimeout:(task:Function)=>tasks.push(task),addEventListener:()=>{}};sandbox.window=sandbox;
 const flush=()=>{while(tasks.length)tasks.shift()!();};
 const click=(href:string,zone:string,event:Record<string,unknown>={},flushTasks=true)=>{
  const link:any={href,closest:(selector:string)=>selector==='a[href]'?link:selector===zone?{}:null,hasAttribute:(name:string)=>name==='data-locale-link',matches:(selector:string)=>selector===zone};
  listeners.forEach(listener=>listener({isTrusted:true,button:0,target:link,...event}));
  if(flushTasks)flush();
 };
 const run=()=>runInNewContext(source,sandbox);run();return {sandbox,scripts,run,click,listeners,flush};
}
const payload={website,hostname:'trisavia.kjwlabs.com',url:origin+'/?utm_source=synthetic-secret#removed',title:'Synthetic private title',referrer:'https://example.invalid/private?token=synthetic-secret',screen:'1280x720',language:'en',id:'synthetic-user',tag:'synthetic-tag',extra:'synthetic-secret'};

test('one asynchronous tracker loads only on the exact public HTTPS host and known public routes',()=>{
 for(const path of ['/','/en','/en/','/zh-CN/','/releases','/en/kanban','/intro/','/intro/index.html','/intro/index.html#slide-3','/en/intro#slide-3','/zh-CN/intro/sources.html','/?atlas=1','/?utm_source=synthetic-secret']){
  const f=fixture(origin+path);assert.equal(f.scripts.length,1,path);f.run();assert.equal(f.scripts.length,1,'repeated bootstrap must not load twice');
  const script=f.scripts[0];assert.equal(script.src,'https://stats.kjwlabs.com/script.js');assert.equal(script.async,true);assert.equal(script.defer,true);assert.equal(script.referrerPolicy,'no-referrer');
  assert.equal(script.dataset.websiteId,website);assert.equal(script.dataset.domains,'trisavia.kjwlabs.com');assert.equal(script.dataset.excludeSearch,'true');assert.equal(script.dataset.excludeHash,'true');
 }
 for(const url of ['http://trisavia.kjwlabs.com/','https://trisavia.kjwlabs.com:8443/','http://localhost/','http://127.0.0.1/','https://world.kjwlabs.com/','https://preview.kjwlabs.com/','https://trisavia.kjwlabs.com.evil.invalid/',...['/owner','/en/owner','/residents/A001','/en/residents/A001','/agent/entry.md','/v1/private','/callback','/?code=synthetic-secret','/?token=synthetic-secret','/?unknown=synthetic-secret','/#handoff=synthetic-secret','/#assistance=synthetic-secret','/#login','/#register','/#account','/#agent=synthetic-secret'].map(path=>origin+path)])assert.equal(fixture(url).scripts.length,0,url);
 for(const options of [{dnt:'1'},{gpc:true},{disabled:true},{storageError:true}])assert.equal(fixture(origin+'/',options).scripts.length,0);
});

test('only sanitized pageviews survive; private navigation and later opt-out stop sends',()=>{
 const f=fixture(),send=(type:string,p:any)=>f.sandbox.trisaviaAnalyticsBeforeSend(type,p);
 const clean=send('event',{...payload,url:origin+'/?utm_source=synthetic-secret'});
 assert.deepEqual(JSON.parse(JSON.stringify(clean)),{website,hostname:'trisavia.kjwlabs.com',url:'/',title:'Trisavia',referrer:'',screen:'1280x720',language:'en'});
 for(const data of [{...payload,url:'/owner'},{...payload,url:'/residents/A001'},payload,{...payload,website:'other'},{...payload,hostname:'world.kjwlabs.com'},{...payload,url:'/',name:'custom'},{...payload,url:'/',data:{private:'secret'}}])assert.equal(send('event',data),false);
 for(const type of ['identify','error','performance'])assert.equal(send(type,{...payload,url:'/'}),false);
 f.sandbox.location=new URL(origin+'/#account');assert.equal(send('event',{...payload,url:'/'}),false);
 f.sandbox.location=new URL(origin+'/');f.sandbox.navigator.globalPrivacyControl=true;assert.equal(send('event',{...payload,url:'/'}),false);
});

test('the existing legacy introduction alias uses one public URL without weakening sensitive-entry guards',()=>{
 const f=fixture(origin+'/intro/index.html#slide-3');
 const clean=f.sandbox.trisaviaAnalyticsBeforeSend('event',{...payload,url:origin+'/intro/index.html'});
 assert.equal(clean.url,'/intro/');assert.equal(clean.title,'Trisavia · Introduction');
 for(const path of ['/intro/index.html?token=synthetic-secret','/intro/index.html#handoff=synthetic-secret','/intro/index.html#unknown','/en/intro/index.html'])assert.equal(fixture(origin+path).scripts.length,0,path);
});

test('named actions require an explicit public link click, drop all properties and deduplicate per document',()=>{
 const actions=[
  ['/', '/en/kanban', '#hud-map-menu', 'development_board_link_click'],
  ['/zh-CN/kanban', '/zh-CN/releases', '.product-header nav', 'release_notes_link_click'],
  ['/en/kanban', '/en/?atlas=1', '#map-board', 'world_map_link_click'],
  ['/intro/index.html#slide-10', '/', 'a.join-link', 'introduction_world_link_click'],
 ] as const;
 for(const [path,target,zone,name]of actions){
  const f=fixture(origin+path),sent:any[]=[];
  const send=(p:any)=>f.sandbox.trisaviaAnalyticsBeforeSend('event',p);
  f.sandbox.umami={track:(eventName:string)=>{const clean=send({...payload,url:origin+path,name:eventName});if(clean)sent.push(clean);}};
  assert.equal(send({...payload,name}),false,'even a known name needs the click boundary');
  f.click(origin+target,zone,{isTrusted:false});f.click(origin+target,zone,{defaultPrevented:true});f.click(origin+target,zone,{metaKey:true});
  assert.equal(sent.length,0);
  f.click(origin+target,zone);f.click(origin+target,zone);
  assert.deepEqual(JSON.parse(JSON.stringify(sent)),[{website,hostname:'trisavia.kjwlabs.com',name}],path);
  f.run();assert.equal(f.listeners.length,1,'repeated entry must not add a second handler');
 }
 for(const change of [
  (f:any)=>{f.sandbox.navigator.doNotTrack='1';},
  (f:any)=>{f.sandbox.navigator.globalPrivacyControl=true;},
  (f:any)=>{f.sandbox.localStorage.getItem=()=> '1';},
  (f:any)=>{f.sandbox.localStorage.getItem=()=>{throw new Error('denied');};},
  (f:any)=>{f.sandbox.location=new URL(origin+'/#account');},
  (f:any)=>{f.sandbox.location=new URL(origin+'/owner');},
  (f:any)=>{f.sandbox.location=new URL('https://world.kjwlabs.com/');},
 ]){
  const f=fixture();let calls=0;f.sandbox.umami={track:()=>{calls++;}};change(f);f.click(origin+'/kanban','#hud-map-menu');assert.equal(calls,0);
 }
 const f=fixture();let calls=0;f.sandbox.umami={track:()=>{calls++;}};
 for(const [target,zone]of [['/owner','#hud-map-menu'],['/residents/A001','#hud-map-menu'],['/agent/entry.md','#hud-map-menu'],['/kanban?token=private','#hud-map-menu'],['/kanban#private','#hud-map-menu'],['/kanban','#account'],['https://other.invalid/kanban','#hud-map-menu']] as const)f.click(new URL(target,origin).href,zone);
 assert.equal(calls,0);
 const late=fixture(),lateEvents:any[]=[];
 late.click(origin+'/kanban','#hud-map-menu',{},false);
 late.sandbox.umami={track:(name:string)=>{const result=late.sandbox.trisaviaAnalyticsBeforeSend('event',{website,hostname:'trisavia.kjwlabs.com',name});if(result)lateEvents.push(result);}};
 late.flush();assert.equal(lateEvents.length,0,'SDK becoming ready before timers run must not replay an earlier click');
 late.click(origin+'/kanban','#hud-map-menu');assert.equal(lateEvents.length,1,'a new ready-time click is still eligible');
});

test('CSP permits the single analytics origin on public HTML and keeps private responses restricted',async()=>{
 const app=Fastify();registerSiteRoutes(app,{assetMode:'source'});
 try{
  for(const path of ['/','/en/','/releases','/zh-CN/kanban','/intro','/en/intro/sources.html']){
   const response=await app.inject(path);assert.equal(response.statusCode,200,path);
   const csp=response.headers['content-security-policy'];assert.match(String(csp),/script-src 'self' https:\/\/stats\.kjwlabs\.com;/);assert.match(String(csp),/connect-src 'self' https:\/\/stats\.kjwlabs\.com;/);assert.equal(response.headers['referrer-policy'],'no-referrer');
  }
  for(const path of ['/owner','/en/owner','/residents/A001','/en/residents/A001','/missing'])assert.ok(!String((await app.inject(path)).headers['content-security-policy']).includes('stats.kjwlabs.com'),path);
 }finally{await app.close();}
});

// Use a separately fetched copy of the deployed public tracker. All browser
// requests below are fulfilled locally; none reach an analytics server.
test('built pages and the deployed tracker send isolated, sanitized browser pageviews',{skip:!process.env.M1_TEST_UMAMI_SCRIPT},async t=>{
 const {chromium,expect}=await import('@playwright/test');
 const tracker=await readFile(process.env.M1_TEST_UMAMI_SCRIPT!,'utf8');assert.ok(tracker.length>1000);
 const browser=await chromium.launch({headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND','--no-proxy-server'],...(process.env.M1_TEST_CHROMIUM_PATH?{executablePath:process.env.M1_TEST_CHROMIUM_PATH}:{})});t.after(()=>browser.close());
 const app=Fastify();registerSiteRoutes(app,{assetMode:'production',repoRoot:fileURLToPath(new URL('../../',import.meta.url))});t.after(()=>app.close());
 for(const path of ['/','/en/?utm_source=synthetic-secret','/zh-CN/releases','/en/kanban','/intro','/en/intro/','/en/intro/sources.html','/owner','/en/owner','/residents/A001','/#handoff=synthetic-secret','/#account','/?code=synthetic-secret']){
  const context=await browser.newContext();const sent:any[]=[],loads:string[]=[],violations:string[]=[];
  await context.addInitScript(()=>{document.addEventListener('securitypolicyviolation',e=>(window as any).__analyticsViolations=((window as any).__analyticsViolations??[]).concat(e.blockedURI));});
  await context.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin==='https://stats.kjwlabs.com'){
    assert.equal(request.headers().referer,undefined,'neither script nor collection request may send a Referer');
    if(url.pathname==='/script.js'){loads.push(request.url());return route.fulfill({body:tracker,contentType:'application/javascript'});}
    assert.equal(url.pathname,'/api/send');
    if(request.method()==='POST')sent.push(request.postDataJSON());
    return route.fulfill({body:'{}',contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'}});
   }
   if(url.origin!==origin)return route.abort();
   // The live /intro alias can serve older shared scripts than localized HTML.
   if(path==='/en/intro/'&&url.pathname==='/intro/deck.js')return route.fulfill({body:'/* Legacy deck without an analytics entry. */',contentType:'application/javascript'});
   if(path==='/en/intro/'&&url.pathname==='/intro/content.js')return route.fulfill({status:404,body:'Not found'});
   const response=await app.inject({method:'GET',url:url.pathname+url.search});
   const headers=Object.fromEntries(Object.entries(response.headers).filter(([name])=>!['content-length','transfer-encoding','connection'].includes(name)).map(([name,value])=>[name,String(value)]));
   return route.fulfill({status:response.statusCode,headers,body:response.rawPayload});
  });
  try{
   const page=await context.newPage();await page.goto(origin+path);
   const tracked=['/','/en/?utm_source=synthetic-secret','/zh-CN/releases','/en/kanban','/intro','/en/intro/','/en/intro/sources.html'].includes(path);
   if(tracked){
    await expect.poll(()=>sent.length,{message:`pageview for ${path}; tracker loads: ${loads.length}`}).toBe(1);assert.equal(loads.length,1,path);
    assert.equal(sent[0].type,'event');assert.equal(sent[0].payload.website,website);assert.equal(sent[0].payload.hostname,'trisavia.kjwlabs.com');assert.equal(sent[0].payload.url,new URL(origin+path).pathname);assert.equal(sent[0].payload.referrer,'');assert.ok(!JSON.stringify(sent).includes('synthetic-secret'));assert.equal(sent[0].payload.name,undefined);
    await page.addScriptTag({url:'/assets/analytics.js'});assert.equal(loads.length,1,'repeated entry does not duplicate the tracker');
    await page.evaluate(async()=>{history.pushState({},'','/owner?token=synthetic-secret');await (window as any).umami.track();});assert.equal(sent.length,1,'private SPA navigation emits no pageview');
   }else{assert.equal(loads.length,0,path);assert.equal(sent.length,0,path);}
   violations.push(...await page.evaluate(()=>(window as any).__analyticsViolations??[]));assert.deepEqual(violations,[],path);
  }finally{await context.close();}
 }
 t.diagnostic('7 built public pages sent one sanitized pageview each, including a localized introduction behind legacy shared scripts; 6 private/callback entries loaded no tracker. Every browser request was intercepted.');
});

test('built public links emit four property-free actions and respect initial opt-out and withdrawal',{skip:!process.env.M1_TEST_UMAMI_SCRIPT},async t=>{
 const {chromium,expect}=await import('@playwright/test');
 const tracker=await readFile(process.env.M1_TEST_UMAMI_SCRIPT!,'utf8');
 const browser=await chromium.launch({headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND','--no-proxy-server'],...(process.env.M1_TEST_CHROMIUM_PATH?{executablePath:process.env.M1_TEST_CHROMIUM_PATH}:{})});t.after(()=>browser.close());
 const app=Fastify();registerSiteRoutes(app,{assetMode:'production',repoRoot:fileURLToPath(new URL('../../',import.meta.url))});t.after(()=>app.close());
 async function open(path:string,privacy?:string,host=origin){
  const context=await browser.newContext({serviceWorkers:'block'}),sent:any[]=[],loads:string[]=[],writes:string[]=[];
  const page=await context.newPage();
  if(privacy)await context.addInitScript(signal=>{
   if(signal==='disabled')localStorage.setItem('umami.disabled','1');
   else Object.defineProperty(navigator,signal,{configurable:true,get:()=>signal==='doNotTrack'?'1':true});
  },privacy);
  await context.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin==='https://stats.kjwlabs.com'){
    assert.equal(request.headers().referer,undefined);
    if(url.pathname==='/script.js'){loads.push(url.href);return route.fulfill({body:tracker,contentType:'application/javascript'});}
    assert.equal(url.pathname,'/api/send');if(request.method()==='POST')sent.push(request.postDataJSON());
    return route.fulfill({body:'{}',contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'}});
   }
   if(url.origin!==host)return route.abort();
   if(request.method()!=='GET'){writes.push(request.method());return route.abort();}
   // Positive clicks open their real destination in another tab. Keep that
   // destination free of analytics so its pageview is not counted as the source.
   if(request.isNavigationRequest()&&url.href!==host+path)return route.fulfill({body:'<!doctype html><title>Public destination fixture</title>',contentType:'text/html'});
   const response=await app.inject({method:'GET',url:url.pathname+url.search});
   const headers=Object.fromEntries(Object.entries(response.headers).filter(([name])=>!['content-length','transfer-encoding','connection'].includes(name)).map(([name,value])=>[name,String(value)]));
   return route.fulfill({status:response.statusCode,headers,body:response.rawPayload});
  });
  await page.goto(host+path);
  return {context,page,sent,loads,writes,events:()=>sent.filter(item=>item.payload.name)};
 }
 async function follow(f:Awaited<ReturnType<typeof open>>,selector:string){
  const link=f.page.locator(selector);await link.evaluate(node=>{(node as HTMLAnchorElement).target='_blank';});
  const [destination]=await Promise.all([f.page.waitForEvent('popup'),link.click()]);
  await destination.waitForLoadState('domcontentloaded');await destination.close();
 }
 const actions=[
  {path:'/',selector:'#hud-map-menu a[data-locale-link="/kanban"]',name:'development_board_link_click',menu:true},
  {path:'/en/kanban',selector:'.product-header a[data-locale-link="/releases"]',name:'release_notes_link_click'},
  {path:'/zh-CN/releases',selector:'.product-header a[data-locale-link="/?atlas=1"]',name:'world_map_link_click'},
  {path:'/en/intro/',selector:'a.join-link[href="https://trisavia.kjwlabs.com"]',name:'introduction_world_link_click',intro:true},
 ];
 for(const action of actions){
  const f=await open(action.path);
  try{
   await expect.poll(()=>f.sent.length).toBe(1);assert.equal(f.loads.length,1);
   if(action.intro)await f.page.keyboard.press('End');
   await f.page.evaluate(()=>{document.title='synthetic-private-title';});
   await f.page.evaluate(async()=>{await (window as any).umami.track('development_board_link_click');await (window as any).umami.track('unknown_action',{email:'synthetic-private-email'});});assert.equal(f.events().length,0);
   if(action.menu)await f.page.locator('#hud-map-more').click();
   await follow(f,action.selector);await expect.poll(()=>f.events().length).toBe(1);
   if(action.menu)await f.page.locator('#hud-map-more').click();
   await follow(f,action.selector);
   await f.page.addScriptTag({url:'/assets/analytics.js'});
   assert.equal(f.loads.length,1);assert.equal(f.events().length,1);
   assert.deepEqual(f.events()[0],{type:'event',payload:{website,hostname:'trisavia.kjwlabs.com',name:action.name}});
   assert.equal(f.sent.filter(item=>!item.payload.name).length,1,'existing pageview remains separate');assert.deepEqual(f.writes,[]);
  }finally{await f.context.close();}
 }
 for(const signal of ['doNotTrack','globalPrivacyControl','disabled']){
  const initial=await open('/en/kanban',signal);
  try{await follow(initial,'.product-header a[data-locale-link="/?atlas=1"]');assert.equal(initial.loads.length,0);assert.equal(initial.sent.length,0);}finally{await initial.context.close();}
  const f=await open('/en/kanban');
  try{
   await expect.poll(()=>f.sent.length).toBe(1);
   await f.page.evaluate(value=>{if(value==='disabled')localStorage.setItem('umami.disabled','1');else Object.defineProperty(navigator,value,{configurable:true,get:()=>value==='doNotTrack'?'1':true});},signal);
   await follow(f,'.product-header a[data-locale-link="/?atlas=1"]');assert.equal(f.events().length,0);
   await f.page.evaluate(value=>{if(value==='disabled')localStorage.removeItem('umami.disabled');else Object.defineProperty(navigator,value,{configurable:true,get:()=>undefined});},signal);
   assert.equal(f.events().length,0,'restoring permission must not replay a past click');
   await follow(f,'.product-header a[data-locale-link="/?atlas=1"]');await expect.poll(()=>f.events().length).toBe(1);
   assert.equal(f.events()[0].payload.name,'world_map_link_click');assert.deepEqual(f.writes,[]);
  }finally{await f.context.close();}
 }
 const preview=await open('/en/kanban',undefined,'https://preview.kjwlabs.com');
 try{await follow(preview,'.product-header a[data-locale-link="/?atlas=1"]');assert.equal(preview.loads.length,0);assert.equal(preview.sent.length,0);}finally{await preview.context.close();}
 for(const scope of ['document','window']){
  const f=await open('/en/kanban');
  try{
   await expect.poll(()=>f.sent.length).toBe(1);
   await f.page.evaluate(value=>(value==='document'?document:window).addEventListener('click',event=>event.preventDefault(),{once:true}),scope);
   await f.page.locator('.product-header a[data-locale-link="/?atlas=1"]').click();
   await f.page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,0)));
   assert.equal(f.events().length,0,`a later ${scope} listener cancels the action`);
   await follow(f,'.product-header a[data-locale-link="/?atlas=1"]');await expect.poll(()=>f.events().length).toBe(1);
   assert.equal(f.events()[0].payload.name,'world_map_link_click','cancelled action did not consume the once-per-document allowance');
  }finally{await f.context.close();}
 }
 const lateSdk=await open('/en/kanban');
 try{
  await expect.poll(()=>lateSdk.sent.length).toBe(1);
  await lateSdk.page.evaluate(()=>{
   const w=window as any,readySdk=w.umami;w.umami=undefined;
   window.addEventListener('click',()=>{w.umami=readySdk;},{once:true});
  });
  await follow(lateSdk,'.product-header a[data-locale-link="/?atlas=1"]');
  await lateSdk.page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,0)));
  assert.equal(await lateSdk.page.evaluate(()=>typeof (window as any).umami?.track),'function');
  assert.equal(lateSdk.events().length,0,'a real click before SDK readiness must be discarded even if a later listener initializes the SDK');
  await follow(lateSdk,'.product-header a[data-locale-link="/?atlas=1"]');await expect.poll(()=>lateSdk.events().length).toBe(1);
 }finally{await lateSdk.context.close();}
 for(const [target,eventName]of [['/en/?atlas=1','world_map_link_click'],['/en/releases','release_notes_link_click']] as const){
 const sameTab=await open('/en/kanban');
 try{
  await expect.poll(()=>sameTab.sent.length).toBe(1);
  // Intercept at fetch invocation for this fast same-tab teardown case. The
  // local record survives navigation; no response completion is required.
  await sameTab.page.evaluate(()=>{
   const original=window.fetch.bind(window);
   window.fetch=(input,init)=>{
    if(String(input)==='https://stats.kjwlabs.com/api/send'){
     sessionStorage.setItem('analytics-test-send',JSON.stringify({method:init?.method,keepalive:init?.keepalive,event:JSON.parse(String(init?.body))}));
     return Promise.resolve(new Response('{}',{headers:{'content-type':'application/json'}}));
    }
    return original(input,init);
   };
  });
  await Promise.all([sameTab.page.waitForURL(origin+target),sameTab.page.locator(`.product-header a[href="${target}"]`).click()]);
  const captured=await sameTab.page.evaluate(()=>JSON.parse(sessionStorage.getItem('analytics-test-send')||'null'));
  assert.deepEqual(captured,{method:'POST',keepalive:true,event:{type:'event',payload:{website,hostname:'trisavia.kjwlabs.com',name:eventName}}});assert.deepEqual(sameTab.writes,[]);
 }finally{await sameTab.context.close();}
 }
 t.diagnostic('4 real public link navigations, 3 initial opt-outs, 3 withdrawal/resume cases, 1 non-production host, 2 later cancellation cases, 1 late SDK initialization and 2 same-tab navigations passed; all requests fulfilled locally, no production collection.');
});
