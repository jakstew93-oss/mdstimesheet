const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const uio=require('../ui-overhaul.js');
const siteConfig=require('../site-config.js');
const admin=require('../admin.js');

test('UI overhaul is restricted to Jak Stewart by default',()=>{
 assert.equal(uio.hasAccess('Jak Stewart',siteConfig.BASE_CONFIG),true);
 assert.equal(uio.isEnabled('Jak Stewart',siteConfig.BASE_CONFIG,null),true);
 assert.equal(uio.hasAccess('Cody Slack',siteConfig.BASE_CONFIG),false);
 assert.equal(uio.isEnabled('Cody Slack',siteConfig.BASE_CONFIG,null),false);
 assert.equal(uio.isEnabled('Cody Slack',siteConfig.BASE_CONFIG,'on'),false);
 assert.equal(uio.isEnabled('',siteConfig.BASE_CONFIG,null),false);
});

test('Admin config can grant and revoke UI overhaul access for other drivers',()=>{
 const granted={features:{uiOverhaul:['Jak Stewart','Cody Slack']}};
 assert.equal(uio.hasAccess('Cody Slack',granted),true);
 assert.equal(uio.isEnabled('Cody Slack',granted,null),true);
 assert.equal(uio.isEnabled('Cody Slack',granted,'off'),false);

 const revoked={features:{uiOverhaul:['Jak Stewart']}};
 assert.equal(uio.hasAccess('Cody Slack',revoked),false);
 assert.equal(uio.isEnabled('Cody Slack',revoked,'on'),false);
});

test('admin.updateSiteConfigSource persists uiOverhaul feature list',()=>{
 const original=fs.readFileSync('site-config.js','utf8');
 const nextCfg={
  ...siteConfig.BASE_CONFIG,
  features:{...siteConfig.BASE_CONFIG.features,uiOverhaul:['Jak Stewart','Ash Kemp']},
 };
 const out=admin.updateSiteConfigSource(original,nextCfg);
 assert.ok(out.includes('uiOverhaul:["Jak Stewart","Ash Kemp"]'));
 assert.doesNotThrow(()=>new Function(out));
});

test('parseHours and initials helpers handle common formats',()=>{
 assert.equal(uio.parseHours('8.5h'),8.5);
 assert.equal(uio.parseHours('7h 30m'),7.5);
 assert.equal(uio.parseHours('—'),0);
 assert.equal(uio.initials('Jak Stewart'),'JS');
 assert.equal(uio.initials('Admin'),'A');
 assert.equal(uio.initials(''),'MD');
});

test('ui-overhaul.css strictly scopes selectors to data-ui-overhaul and preserves hidden states',()=>{
 const css=fs.readFileSync('ui-overhaul.css','utf8');
 assert.ok(css.includes(':root[data-ui-overhaul="on"]'));
 assert.ok(css.includes(':root:not([data-ui-overhaul="on"])'));
 assert.ok(css.includes('#loginScreen.hidden'));
 assert.ok(!css.includes('#mds-app #loginScreen {'));
 assert.ok(!css.includes('.uio-bottom-nav'));
 assert.ok(css.includes('[data-app-theme="omarchy"]'));
});

test('Omarchy theme is strictly limited to Jak Stewart',()=>{
 assert.equal(uio.canUseOmarchy('Jak Stewart'),true);
 assert.equal(uio.canUseOmarchy('Cody Slack'),false);
 assert.equal(uio.canUseOmarchy('Ash Kemp'),false);
 assert.equal(uio.canUseOmarchy(''),false);
});
