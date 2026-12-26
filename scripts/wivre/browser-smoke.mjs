import assert from 'node:assert/strict';
import {createServer as serve} from 'node:http';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium,expect} from '../../frontend/node_modules/@playwright/test/index.mjs';

const binary=resolve(process.argv[2]||'wivre');
const output=resolve(process.argv[3]||'wivre-screen-results');
mkdirSync(output,{recursive:true,mode:0o700});
const dir=mkdtempSync(join(tmpdir(),'wivre-ui-'));
const listen=createServer();
listen.listen(0,'127.0.0.1');await once(listen,'listening');
const port=listen.address().port;
listen.close();
const base='http://127.0.0.1:'+port+'/studio';
const credentials={email:'demo@example.org',password:randomBytes(16).toString('hex')};
const errors=[],checks=[];
const extras=process.argv.includes('--features')||process.argv.includes('--extended');
let browser,page,token,projectID;
const mockKey='sk-qa-'+randomBytes(16).toString('hex');
let calls=0;
const upstream=serve(async(req,res)=>{
 const chunks=[];for await(const part of req)chunks.push(part);
 if(req.url!='/v1/chat/completions'||req.headers.authorization!=='Bearer '+mockKey){res.writeHead(404);res.end();return;}
 const {model}=JSON.parse(Buffer.concat(chunks));
 calls++;
 res.writeHead(200,{'Content-Type':'application/json'});
 res.end(JSON.stringify({id:'chatcmpl-wivre-ui',object:'chat.completion',created:Math.floor(Date.now()/1000),model,choices:[{index:0,message:{role:'assistant',content:'Hello Wivre'},finish_reason:'stop'}],usage:{prompt_tokens:48,completion_tokens:12,total_tokens:60}}));
});
upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
const localProvider='http://127.0.0.1:'+upstream.address().port+'/v1';
writeFileSync(join(dir,'config.yml'),"server:\n  host: 127.0.0.1\n  port: "+port+"\n  base_path: /studio\ndb:\n  dsn: 'file:qa.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)'\nlog:\n  level: warn\n  file:\n    enabled: false\n");
const gateway=spawn(binary,[],{cwd:dir,env:{PATH:process.env.PATH,HOME:dir},stdio:'ignore'});
async function post(path,body){
 const r=await fetch(base+path,{method:'POST',signal:AbortSignal.timeout(25000),headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(projectID?{'X-Project-ID':projectID}:{})},body:JSON.stringify(body)});
 const value=await r.json();
 if(!r.ok||value.errors)throw Error('POST '+path+' '+String(value.errors?.[0]?.message??r.status).slice(0,155));
 return value.data??value;
}
const gql=(query,variables={})=>post('/admin/graphql',{query,variables});
let prefix='';
const shot=name=>page.screenshot({path:join(output,prefix+name+'.png'),animations:'disabled'});
async function visit(route){
 await page.goto(base+route,{waitUntil:'domcontentloaded',timeout:40000});
 await page.locator('#content').waitFor({timeout:20000});
 await page.waitForTimeout(430);
}
async function check(route,width){
 await visit(route);
 if(width<768 && route==='/channels')await expect(page.getByTestId('channel-cards')).toContainText('Studio test');
 if(width<768 && route==='/project/requests')await expect(page.getByTestId('request-cards')).toContainText('deepseek-chat');
 const state=await page.evaluate(()=>{
  const text=document.body.innerText;
  const content=document.querySelector('#content');
  const root=document.documentElement;
  const nav=document.querySelector('nav.wivre-glass');
  const bottom=nav?.getBoundingClientRect().top;
  const pager=content?.querySelector('[aria-label="Go to last page"],[aria-label="Last page"]');
  return {path:location.pathname,width:root.clientWidth,overflow:root.scrollWidth-root.clientWidth,
    contentOverflow:content ? content.scrollWidth-content.clientWidth : null,
    pagerBlocked:!!(pager&&bottom&&pager.getBoundingClientRect().bottom>bottom),
    nav:!!nav,rawKeys:(text.match(/\b(?:wivre|sidebar|system|channels|plugins|requests|dashboard|common)\.[a-zA-Z]+\.[a-zA-Z.]+/g)??[]).slice(0,5),
    fault:/Something went wrong|Unexpected Application Error|This page does not exist|404 Page Not Found|Cannot read properties/.test(text),
    heading:content?.querySelector('h1,h2,[data-slot="tabs-trigger"][aria-selected="true"]')?.textContent?.slice(0,50)
  };
 });
 checks.push({route,locale:prefix?'zh':'en',...state});
 if(state.path!=='/studio'+route.split('?')[0]||state.contentOverflow>1||state.overflow>1||state.fault||state.pagerBlocked||state.nav!==(width<768)||state.rawKeys.length) errors.push({route,...state});
 if(['/', '/channels','/analytics','/plugins?tab=market','/project/requests','/system/operations?tab=storage'].includes(route)){
  await shot(width+'-'+(route.split('?')[0].replaceAll('/','-').slice(1)||'home'));
 }
}
async function checkRefraction(){
 const nav=page.locator('nav.wivre-glass');
 await expect(nav).toHaveAttribute('data-refraction','');
 const box=await nav.boundingBox();
 assert.ok(box);
 await page.evaluate(()=>{
  const stripes=document.createElement('div');
  stripes.id='test-stripes';
  stripes.style.cssText='position:fixed;inset:0;z-index:39;pointer-events:none;background:repeating-linear-gradient(0deg,#111 0 17px,#ddd 17px 34px)';
  document.body.append(stripes);
 });
 await page.waitForTimeout(300);
 const capture=async()=>Buffer.from(await page.screenshot({clip:box,animations:'disabled'})).toString('base64');
 const original=await capture();
 await nav.evaluate(el=>{el.style.backdropFilter='blur(13px) saturate(155%)'});
 await page.waitForTimeout(300);
 const baseline=await capture();
 await nav.evaluate(el=>el.style.removeProperty('backdrop-filter'));
 await page.evaluate(()=>document.getElementById('test-stripes')?.remove());
 const delta=await page.evaluate(async([a,b])=>{
  const decode=async raw=>{
    const img=new Image();img.src='data:image/png;base64,'+raw;await img.decode();
    const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
    return ctx.getImageData(0,0,canvas.width,canvas.height);
  };
  const first=await decode(a), second=await decode(b);
  let edge=0,center=0;
  for(let y=0;y<first.height;y++)for(let x=0;x<first.width;x++){
    const k=(y*first.width+x)*4;
    const diff=Math.max(...[0,1,2].map(i=>Math.abs(first.data[k+i]-second.data[k+i])));
    if(diff>=1){
      if(Math.min(x,y,first.width-1-x,first.height-1-y)<15)edge++;else center++;
    }
  }
  return {edge,center};
 },[original,baseline]);
 console.log('Glass pixel difference',delta);
 assert.ok(delta.edge>25,'no visible refraction in Chromium');
}
try{
 for(let i=0;i<130;i++){if(gateway.exitCode!==null)throw Error('startup failed');if(await fetch(base+'/admin/system/status').then(r=>r.ok).catch(()=>false))break;await delay(160);}
 await post('/admin/system/initialize',{ownerEmail:credentials.email,ownerPassword:credentials.password,ownerFirstName:'Ada',ownerLastName:'Chen',brandName:'Wivre',preferLanguage:'en'});
 browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--disable-dev-shm-usage']});
 const context=await browser.newContext({locale:'en-US',viewport:{width:1440,height:940},colorScheme:'dark',reducedMotion:'reduce'});
 await context.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 page=await context.newPage();
 page.setDefaultTimeout(14000);
 page.on('pageerror',e=>errors.push({fault:'pageerror',message:e.message.slice(0,160)}));
 await page.goto(base+'/sign-in');
 await page.getByTestId('sign-in-email').waitFor();
 await shot('signin');
 await page.evaluate(()=>{localStorage.setItem('axonhub_access_token','legacy-fixture');sessionStorage.setItem('wivre:/other:access_token','other-fixture')});
 await page.reload();
 await page.getByTestId('sign-in-email').fill(credentials.email);
 await page.getByTestId('sign-in-password').fill(credentials.password);
 const signin=page.waitForResponse(r=>r.url().endsWith('/admin/auth/signin'));
 await page.getByTestId('sign-in-submit').click();
 const data=await (await signin).json();token=data.token??data.data?.token;assert.ok(token);
 await page.locator('#content').waitFor();
 await page.reload();await page.locator('#content').waitFor();
 assert.ok(await page.evaluate(()=>!!sessionStorage.getItem('wivre:/studio:access_token')&&sessionStorage.getItem('wivre:/other:access_token')==='other-fixture'&&localStorage.getItem('axonhub_access_token')==='legacy-fixture'));
 const other=await context.newPage();await other.goto(base+'/');await other.getByTestId('sign-in-email').waitFor();await other.close();
 console.log('PASS isolated login and reload');
 await page.getByRole('button',{name:'Connect a client'}).click();
 await expect(page.getByRole('dialog')).toContainText(base+'/v1');
 await shot('client');
 if(extras){
   const target=page.getByTestId('client-presets');
   await target.getByRole('tab',{name:'Codex'}).click();
   await expect(target.locator('code')).toContainText('base_url = "'+base+'/v1"');
   await expect(target.locator('code')).toContainText('env_key = "WIVRE_API_KEY"');
   await expect(target.locator('code')).toContainText('wire_api = "responses"');
   await shot('client-codex');
   await target.getByRole('tab',{name:'Claude Code'}).click();
   await expect(target.locator('code')).toContainText("export ANTHROPIC_BASE_URL='"+base+"'");
   await expect(target.locator('code')).toContainText('ANTHROPIC_AUTH_TOKEN=');
   assert.ok(!(await target.innerText()).includes(token));
   await shot('client-claude');
   console.log('PASS Codex and Claude Code subpath previews');
 }
 await page.keyboard.press('Escape');
 await visit('/plugins?tab=market');
 const entries=page.getByTestId('plugin-market-entry');
 await expect(entries).toHaveCount(4,{timeout:12000});
 const provider=entries.filter({hasText:'wivre.deepseek'});
 await provider.getByRole('combobox').selectOption('1.0.0');
 const install=page.waitForResponse(r=>r.request().postData()?.includes('mutation InstallPluginFromMarket'));
 await provider.getByRole('button',{name:'Install',exact:true}).click();
 const receipt=await (await install).json();
 if(receipt.errors)throw Error(receipt.errors[0].message.slice(0,150));
 const plugin=receipt.data.installPluginFromMarket.plugin;
 assert.equal(plugin.version,'1.0.0');
 const enabled=await gql('mutation Enable($id:ID!){enablePlugin(id:$id,grantedPermissions:[],grantedNetwork:[]){enabled}}',{id:plugin.id});assert.ok(enabled.enablePlugin.enabled);
 console.log('PASS bundled market selection, digest and enable');
 await visit('/channels');
 await page.getByTestId('add-channel-button').click();
 const selector=page.getByRole('combobox',{name:/Plugin provider preset/});
 await selector.selectOption('wivre.deepseek/chat');
 await expect(page.locator('input[name=baseURL]')).toHaveValue('https://api.deepseek.com/v1');
 await expect(page.getByTestId('channel-name-input')).toHaveValue('DeepSeek');
 await page.getByTestId('channel-api-key-input').fill('synthetic');
 await expect(selector).toBeDisabled();
 await page.getByTestId('channel-api-key-input').fill('');
 await shot('channel-form');
 await page.locator('input[name=baseURL]').fill(localProvider);
 await page.getByTestId('channel-name-input').fill('Studio test');
 await page.getByTestId('channel-api-key-input').fill(mockKey);
 const channelResponse=page.waitForResponse(r=>r.request().postData()?.includes('mutation CreateChannel('),{timeout:14000});
 await page.getByTestId('channel-submit-button').click();
 const response=await (await channelResponse).json();
 if(response.errors)throw Error(response.errors[0].message.slice(0,160));
 const channel=response.data.createChannel;
 assert.equal(channel.baseURL,localProvider);
 if(channel.status!=='enabled')await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}',{id:channel.id});
 console.log('PASS provider preset, credential lock, channel submission');
 projectID=(await gql('{projects(first:1){edges{node{id}}}}')).projects.edges[0].node.id;
 const key=(await gql('mutation($input:CreateAPIKeyInput!){createAPIKey(input:$input){key}}',{input:{name:'Studio fixture',projectID}})).createAPIKey.key;
 await delay(1200);
 const upstreamResult=await fetch(base+'/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:'deepseek-chat',messages:[{role:'user',content:'Hello'}]}),signal:AbortSignal.timeout(14000)});
 assert.equal(upstreamResult.status,200);
 assert.equal((await upstreamResult.json()).choices[0].message.content,'Hello Wivre');
 assert.equal(calls,1);
 console.log('PASS local API call for populated dashboard');
 const read='query {storagePolicy{optimizationMode requestBodyZstd storeRequestBody storeResponseBody} storageFootprint{databaseBytes available}}';
 const before=await gql(read);assert.ok(before.storageFootprint.available&&before.storageFootprint.databaseBytes>0);
 for(const mode of ['speed','space','balanced']){
   await gql('mutation {updateStoragePolicy(input:{optimizationMode:"'+mode+'"})}');
   const current=(await gql(read)).storagePolicy;
   assert.deepEqual(current,{...before.storagePolicy,optimizationMode:mode,requestBodyZstd:true});
 }
 console.log('PASS storage policy and footprint');
 const core=['/','/channels','/models','/project/api-keys','/project/requests','/analytics','/project/playground','/plugins?tab=market','/system/operations?tab=storage'];
 const more=['/projects','/prompt-protection-rules','/data-storages','/users','/roles','/plugins','/project/prompts','/project/traces','/project/threads','/project/usage-stats','/project/users','/project/roles','/settings/profile','/settings/appearance','/settings/display','/settings/notifications','/help-center','/dashboard/channel-success-rates'];
 for(const [section,tabs] of Object.entries({'':['general','security','brand','about'],'/requests':['retry','forwarding','proxy','quota'],'/integrations':['webhook','claude-code','codex'],'/operations':['diagnostics','backup']})){
   for(const tab of tabs)more.push('/system'+section+'?tab='+tab);
 }
 if(extras){
  await visit('/system/operations?tab=storage');
  const mode=page.locator('input[name=optimization][value=space]');
  await mode.check();
  const saved=page.waitForResponse(r=>r.request().postData()?.includes('updateStoragePolicy('));
  await page.getByTestId('storage-policy-save').click();
  assert.ok(!(await (await saved).json()).errors);
  const persisted=(await gql(read)).storagePolicy;
  assert.deepEqual(persisted,{...before.storagePolicy,optimizationMode:'space',requestBodyZstd:true});
  await page.reload();await expect(mode).toBeChecked();
  console.log('PASS storage settings form, reload and retention');
  await page.setViewportSize({width:390,height:844});
  await visit('/channels');
  await page.getByTestId('channel-more').click();
  await expect(page.getByRole('menuitem')).toHaveCount(5);
  await shot('mobile-channel-menu');
  await page.keyboard.press('Escape');
  const trigger=page.getByTestId('channel-cards').locator('article button[aria-expanded]').filter({hasText:'Channel details'});
  await trigger.click();await expect(trigger).toHaveAttribute('aria-expanded','true');
  await trigger.click();
  await page.getByTestId('channel-view').click();
  await expect(page.getByTestId('channels-table')).toBeVisible();
  await page.getByTestId('channel-view').click();
  await expect(page.getByTestId('channel-cards')).toBeVisible();
  await visit('/project/requests');
  await page.getByTestId('request-view').click();
  await expect(page.getByTestId('requests-table')).toBeVisible();
  await page.getByTestId('request-view').click();
  await page.getByTestId('request-cards').getByRole('button').first().click();
  await page.waitForURL(/\/project\/requests\/[^/?]+/);
  await expect(page.locator('#content')).toContainText('deepseek-chat');
  await shot('mobile-request-details');
  console.log('PASS channel menu, expansion, both table switches and request drilldown');
  await visit('/settings/appearance');
  await checkRefraction();
  const opacity=page.getByRole('switch',{name:'Reduce transparency'});
  await opacity.click();
  await expect(page.locator('html')).toHaveClass(/wivre-solid/);
  await expect(page.locator('nav.wivre-glass')).toHaveCSS('backdrop-filter','none');
  await page.reload();await expect(opacity).toBeChecked();
  await opacity.click();await expect(page.locator('html')).not.toHaveClass(/wivre-solid/);
  const motion=page.getByRole('switch',{name:'Reduce motion'});
  await motion.click();await expect(page.locator('html')).toHaveClass(/wivre-still/);
  await motion.click();await expect(page.locator('html')).not.toHaveClass(/wivre-still/);
  console.log('PASS transparency fallback and motion preferences');
 }
 const quick=process.argv.includes('--quick');
 for(const width of (quick?[390]:[1440,390,768,320])){
  await page.setViewportSize({width,height:width>768?940:844});
  if(width===390||width===768)await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});
  else await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
  for(const path of (quick?['/channels','/project/requests','/analytics']:width===1440||width===390?[...core,...more]:core)){
   try{await check(path,width)}catch(e){errors.push({width,path,failed:e.message.slice(0,170)})}
  }
  console.log('checked',width,checks.length,'errors',errors.length);writeFileSync(join(output,'checks.json'),JSON.stringify({checks,errors},null,2));
 }
 if(process.argv.includes('--extended')){
  await page.setViewportSize({width:1440,height:940});
  await page.locator('header button[title=English]').click();
  const changed=page.waitForResponse(r=>r.request().postData()?.includes('preferLanguage')&&r.request().postData()?.includes('mutation'));
  await page.getByRole('menuitem',{name:'中文'}).click();
  assert.ok(!(await (await changed).json()).errors);
  await expect(page.locator('header button[title=中文]')).toBeVisible();
  prefix='zh-';
  for(const width of [1440,1280,1024,820,390,360,320]){
    await page.setViewportSize({width,height:width>=768?940:844});
    await page.emulateMedia({colorScheme:width===390||width===1280?'light':'dark',reducedMotion:'reduce'});
    for(const route of core){
      try{await check(route,width)}catch(e){errors.push({width,route,failed:e.message.slice(0,170)})}
    }
    console.log('checked zh',width,checks.length,'errors',errors.length);
    writeFileSync(join(output,'checks.json'),JSON.stringify({checks,errors},null,2));
  }
 }
 if(errors.length)throw Error('route or layout checks failed');
 console.log('PASS',checks.length,'browser checks');
}catch(e){
 console.error(e.message.slice(0,600));
 if(page&& !page.isClosed()){await shot('failure').catch(()=>{});console.error('failure path',new URL(page.url()).pathname)}
 process.exitCode=1;
}finally{
 writeFileSync(join(output,'checks.json'),JSON.stringify({checks,errors},null,2));
 upstream.closeAllConnections();upstream.close();
 await browser?.close();if(gateway.exitCode===null){gateway.kill('SIGTERM');await once(gateway,'exit');}
 rmSync(dir,{recursive:true,force:true});
}
