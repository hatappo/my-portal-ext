import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync, mkdirSync, writeFileSync, cpSync, rmSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright';

test('Updating removes annotation access and automatic injection without erasing note data', {timeout:40000}, async t => {
  const root=mkdtempSync(path.join(tmpdir(),'portal-annotation-removal-')), extension=path.join(root,'extension'),profile=path.join(root,'profile');
  mkdirSync(extension);
  // Model an earlier installed build with persisted registration and private note data.
  writeFileSync(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'My Portal Extension',version:'0.0.1',permissions:['storage','scripting','contextMenus','activeTab','bookmarks'],host_permissions:['https://reading.example.test/*'],background:{service_worker:'background.js'}}));
  writeFileSync(path.join(extension,'background.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
  writeFileSync(path.join(extension,'comments.js'),'document.documentElement.dataset.legacyAnnotation="active";');
  let context;
  t.after(async()=>{await context?.close();rmSync(root,{recursive:true,force:true});});
  const launch=()=>chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,locale:'en-US',args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
  context=await launch();let worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  const id=new URL(worker.url()).host;
  const bookmarkId=await worker.evaluate(async()=>{
    await chrome.storage.local.set({'page-comment:legacy':{comment:'Keep legacy text'},commentDisplayMode:'expanded'});
    await chrome.scripting.registerContentScripts([{id:'my-portal-comments-auto',matches:['https://reading.example.test/*'],js:['comments.js'],persistAcrossSessions:true}]);
    const folder=await chrome.bookmarks.create({title:'inscribo'});
    const note=await chrome.bookmarks.create({parentId:folder.id,title:'Keep bookmark text',url:'https://reading.example.test/#:~:text=quote'});
    return note.id;
  });
  await context.route('https://reading.example.test/**',route=>route.fulfill({contentType:'text/html',body:'<p>quote</p>'}));
  let page=await context.newPage();await page.goto('https://reading.example.test/');
  await page.waitForFunction(()=>document.documentElement.dataset.legacyAnnotation==='active');
  await context.close();context=null;
  rmSync(extension,{recursive:true});cpSync(path.resolve('extension/.output/chrome-mv3'),extension,{recursive:true});
  context=await launch();worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  assert.equal(new URL(worker.url()).host,id);
  const state=await worker.evaluate(async ()=>({data:await chrome.storage.local.get(null),permissions:await chrome.permissions.getAll()}));
  assert.equal(state.data['page-comment:legacy'].comment,'Keep legacy text');
  const manager=await context.newPage();
  await manager.goto('chrome://bookmarks/');
  assert.equal(await manager.evaluate(async id=>(await chrome.bookmarks.get(id))[0].title,bookmarkId),'Keep bookmark text');
  for(const permission of ['scripting','activeTab','contextMenus']) assert.ok(!state.permissions.permissions.includes(permission));
  assert.deepEqual(state.permissions.origins,[]);
  await context.route('https://reading.example.test/**',route=>route.fulfill({contentType:'text/html',body:'<p>quote</p>'}));
  page=await context.newPage();await page.goto('https://reading.example.test/');await page.waitForTimeout(500);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.legacyAnnotation),undefined);
  assert.equal(readFileSync(path.join(extension,'manifest.json'),'utf8').includes('comments.js'),false);
  const panel=await context.newPage();await panel.goto('chrome-extension://'+id+'/sidepanel.html');
  await panel.getByLabel('Page URL').waitFor();
  assert.equal(await panel.locator('.comment-display-control').count(),0);
});
