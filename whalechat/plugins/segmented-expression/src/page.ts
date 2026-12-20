/*! 分段式表达设置页（在 WhaleLife 控制台 iframe 内展示）。 */

export function renderSettingsPage(): string {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>分段式表达</title>
<style>
:root{color-scheme:light;--ink:#122a55;--muted:#5f76a5;--blue:#3468e8;--line:rgba(85,130,220,.18);--card:rgba(255,255,255,.78)}
*{box-sizing:border-box}body{margin:0;padding:18px;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:var(--ink);background:linear-gradient(150deg,#eaf4ff,#f5f9ff 55%,#e7f1ff);min-height:100vh}
.wrap{max-width:760px;margin:0 auto}.card{background:var(--card);border:1px solid rgba(255,255,255,.9);border-radius:20px;padding:18px 18px 16px;box-shadow:0 12px 34px rgba(42,85,166,.10);margin-bottom:14px;-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}
.eyebrow{font-size:11px;letter-spacing:.14em;color:#4e7ce0;font-weight:700;margin-bottom:4px}h1{font-size:23px;margin:0 0 6px}p{font-size:13px;line-height:1.7;color:var(--muted);margin:6px 0}
.row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 0;border-top:1px solid var(--line)}.row:first-of-type{border-top:0}.label{font-size:14px;font-weight:650}.hint{font-size:12px;color:var(--muted);margin-top:3px;line-height:1.55}
input[type=checkbox]{appearance:none;-webkit-appearance:none;width:46px;height:26px;border-radius:999px;background:#c9d9f4;position:relative;transition:.2s;flex:none;cursor:pointer;border:1px solid rgba(63,105,197,.15)}
input[type=checkbox]:checked{background:var(--blue)}input[type=checkbox]:before{content:"";position:absolute;width:20px;height:20px;border-radius:50%;background:#fff;top:2px;left:2px;transition:.2s;box-shadow:0 2px 5px rgba(20,50,110,.25)}input[type=checkbox]:checked:before{transform:translateX(20px)}
select{border:1px solid var(--line);border-radius:12px;background:#fff;color:var(--ink);padding:8px 10px;font-size:14px}
.btn{border:0;border-radius:12px;padding:10px 16px;font-size:14px;font-weight:650;color:#fff;background:linear-gradient(135deg,#5a91ff,#2f65e7);box-shadow:0 7px 16px rgba(47,102,232,.25);cursor:pointer}.btn:disabled{opacity:.55}
.status{font-size:12px;color:var(--muted);margin-left:10px}.status.ok{color:#16824a}.status.err{color:#b43a52}
pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;line-height:1.65;color:#264574;background:rgba(238,246,255,.85);border:1px solid var(--line);border-radius:14px;padding:12px;max-height:300px;overflow:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.badge{display:inline-block;padding:3px 9px;border-radius:999px;background:#e9f2ff;color:#3061cf;font-size:11px;font-weight:700;margin-left:8px}
.foot{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:8px}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.92em;background:rgba(64,102,190,.09);padding:1px 5px;border-radius:5px}
</style></head><body><div class="wrap">
<div class="card"><div class="eyebrow">PLUGIN · SEGMENTED EXPRESSION</div><h1>分段式表达<span class="badge" id="stateBadge">读取中</span></h1>
<p>像真实聊天一样把回复拆成多条短消息气泡。规则来自 <b>qq-bridge-plus</b> 的「分条与节奏」仿真约定，改成软件内可渲染的 <code>[[OW_SEG]]</code> 分隔协议：模型负责按意群分条，App 负责渲染成独立气泡，聊天历史仍只保存原文。</p></div>
<div class="card">
<div class="row"><div><div class="label">启用分段式表达</div><div class="hint">开启后，网页对话会在当轮参考资料中附带分条约定；关闭后模型按平常的一段式回复。</div></div><input id="enabled" type="checkbox" aria-label="启用分段式表达"></div>
<div class="row"><div><div class="label">单轮最多分几条</div><div class="hint">普通对话仍建议 1～2 条；上限仅限制讲故事、回忆、吐槽等可多分几条的场景。</div></div><select id="maxSegments" aria-label="单轮最多分几条"></select></div>
<div class="foot"><button class="btn" id="save">保存并应用</button><span class="status" id="status"></span></div>
<p class="hint">仅作用于 WhaleLife 网页聊天（应用内对话）。代码、表格、列表与工具调用不会被要求拆分。模型偶尔不遵守分隔约定时，会照常显示为一段。</p>
</div>
<div class="card"><div class="label">实际注入给模型的提示词 <span class="badge" id="budget"></span></div><p class="hint">作为官方「当轮插件参考资料」注入，不写入人格或聊天历史。</p><pre id="prompt"></pre></div>
</div>
<script>(function(){
var $=function(id){return document.getElementById(id)};
var st=$('status');
function setStatus(text,ok){st.textContent=text||'';st.className='status'+(ok===true?' ok':ok===false?' err':'');}
function fill(data){
  $('enabled').checked=!!data.enabled;
  var sel=$('maxSegments');sel.innerHTML='';
  for(var n=data.minSegments||1;n<=(data.maxSegmentsLimit||6);n++){var o=document.createElement('option');o.value=String(n);o.textContent=n+' 条';if(n===data.maxSegments)o.selected=true;sel.appendChild(o);}
  $('prompt').textContent=data.prompt||'';
  $('budget').textContent=(data.promptChars||0)+' 字符 / 约 '+(data.promptTokens||0)+' tokens';
  $('stateBadge').textContent=data.enabled?'已开启':'已关闭';
}
function load(){fetch('status',{cache:'no-store'}).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(fill).catch(function(e){setStatus('读取失败：'+e.message,false);$('stateBadge').textContent='错误';});}
$('save').onclick=function(){
  var btn=$('save');btn.disabled=true;setStatus('保存中…');
  fetch('config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:$('enabled').checked,maxSegments:Number($('maxSegments').value)})}).then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j}})}).then(function(x){if(!x.ok)throw Error(x.j&&x.j.error||'保存失败');fill(x.j.status);setStatus('已保存并生效',true);}).catch(function(e){setStatus(e.message||'保存失败',false);}).then(function(){btn.disabled=false;});
};
load();
})();</script></body></html>`;
}
