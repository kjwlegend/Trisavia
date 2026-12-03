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
 const scripts:any[]=[],location=new URL(url),navigator={doNotTrack:options.dnt,globalPrivacyControl:options.gpc};
 const localStorage={getItem(){if(options.storageError)throw new Error('storage unavailable');return options.disabled?'1':null;}};
 const document={querySelector:()=>scripts[0]??null,createElement:()=>({dataset:{}}),head:{append:(script:any)=>scripts.push(script)}};
 const sandbox:any={location,navigator,localStorage,document,URL};sandbox.window=sandbox;
 const run=()=>runInNewContext(source,sandbox);run();return {sandbox,scripts,run};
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
 const browser=await chromium.launch({headless:true,...(process.env.M1_TEST_CHROMIUM_PATH?{executablePath:process.env.M1_TEST_CHROMIUM_PATH}:{})});t.after(()=>browser.close());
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
