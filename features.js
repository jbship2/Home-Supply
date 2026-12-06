export function initFeatures({db,getUser,getItems,load,recordEvent,toast}) {
  const $ = id => document.getElementById(id);
  let purchases = [], receipts = [], settings = {timezone:'America/Chicago', reminder_enabled:true, reminder_time:'09:00', reorder_buffer_days:14};
  let observer, bulkMode=false, activeReceiptId=null;
  const selectedItems=new Set();
  const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = n => '$' + Number(n || 0).toFixed(2);
  const style = document.createElement('style');
  style.textContent = '.feature-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:9px;margin:12px 0}.feature-card{background:#f7faf8;border:1px solid #e3eae5;border-radius:12px;padding:12px}.feature-card b{display:block;font-size:22px}.feature-card span,.feature-muted{font-size:12px;color:#6c7b75}.feature-form{display:grid;grid-template-columns:1fr 1fr;gap:10px}.feature-form .full{grid-column:1/-1}.feature-form label{display:block;margin-bottom:5px}.feature-form button{align-self:end}.feature-row{padding:10px 0;border-bottom:1px solid #e3eae5}.feature-row:last-child{border:0}.feature-bar{height:8px;background:#e9efeb;border-radius:8px;overflow:hidden;margin-top:6px}.feature-bar i{display:block;height:100%;background:#4c9278}.feature-input{width:100%;border:1px solid #e3eae5;border-radius:10px;padding:10px;background:white}.feature-actions{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0}.scanner-video{width:100%;border-radius:12px;background:#111}.feature-modal{max-width:520px}.feature-icon-button{padding:7px 10px;background:#e8f2ed;color:#1e5b4c;border-radius:10px;font-weight:650}';
  document.head.append(style);

  async function refreshData() {
    const u = getUser(); if (!u) return;
    const [p,r,s] = await Promise.all([
      db.from('purchases').select('*').order('purchased_at',{ascending:false}).limit(500),
      db.from('receipts').select('*').order('purchased_at',{ascending:false}).limit(100),
      db.from('user_settings').select('*').eq('user_id',u.id).maybeSingle()
    ]);
    purchases = p.data || []; receipts = r.data || [];
    if (s.data) settings = {...settings,...s.data};
    window.homeSupplySettings = settings;
    if (document.querySelector('[data-tab="reports"]')?.classList.contains('active')) renderReports();
    renderDashboard();
    if (document.querySelector('[data-tab="settings"]')?.classList.contains('active')) renderSettings();
    if (document.querySelector('[data-tab="dashboard"]')?.classList.contains('active')) renderDashboard();
  }

  function renderDashboard() {
    const root=$('dashboardRecent'); if(!root)return;
    const monthStart=new Date();monthStart.setDate(1);monthStart.setHours(0,0,0,0);
    const monthSpend=purchases.filter(p=>new Date(p.purchased_at)>=monthStart).reduce((n,p)=>n+Number(p.total_price||0),0);
    const recent=purchases.slice(0,4);
    root.innerHTML='<div class="dashboard-spend"><span>This month’s recorded spending</span><b>
    const root = $('featureReports'); if (!root) return;
    const now = new Date(), monthStart = new Date(now.getFullYear(),now.getMonth(),1);
    const month = purchases.filter(p=>new Date(p.purchased_at)>=monthStart);
    const monthSpend = month.reduce((n,p)=>n+Number(p.total_price||0),0);
    const totalSpend = purchases.reduce((n,p)=>n+Number(p.total_price||0),0);
    const byCategory = {};
    month.forEach(p=>{const item=getItems().find(i=>i.id===p.item_id);const c=item?.category||'Uncategorized';byCategory[c]=(byCategory[c]||0)+Number(p.total_price||0)});
    const categories=Object.entries(byCategory).sort((a,b)=>b[1]-a[1]);
    const latest={},previous={};
    purchases.forEach(p=>{const k=p.item_id||p.product_name;if(!latest[k])latest[k]=p;else if(!previous[k]||new Date(p.purchased_at)>new Date(previous[k].purchased_at))previous[k]=p});
    const prices=Object.entries(latest).filter(([,p])=>p.unit_price!=null).map(([k,p])=>({p,prior:previous[k]}));
    root.innerHTML =
      '<div class="feature-grid"><div class="feature-card"><b>'+money(monthSpend)+'</b><span>Spent this month</span></div><div class="feature-card"><b>'+money(totalSpend)+'</b><span>Recorded lifetime spend</span></div><div class="feature-card"><b>'+purchases.length+'</b><span>Purchase records</span></div><div class="feature-card"><b>'+receipts.length+'</b><span>Receipts saved</span></div></div>'+
      '<div class="feature-actions"><button class="primary small" id="featureLogPurchase">＋ Log purchase</button><button class="secondary small" id="featureScanReceipt">Scan receipt</button><button class="ghost small" id="featureExportPurchases">Export CSV</button><input type="file" id="featureReceiptFile" accept="image/*" capture="environment" class="hidden"></div>'+
      '<h3>Spending by category · this month</h3>'+
      (categories.length?categories.map(([name,value])=>'<div class="feature-row"><div style="display:flex;justify-content:space-between"><b>'+esc(name)+'</b><span>'+money(value)+'</span></div><div class="feature-bar"><i style="width:'+Math.min(100,monthSpend?value/monthSpend*100:0)+'%"></i></div></div>').join(''):'<p class="feature-muted">No priced purchases recorded this month.</p>')+
      '<h3 style="margin-top:18px">Latest unit prices</h3>'+
      (prices.length?prices.map(x=>{const p=x.p,prior=x.prior,delta=prior&&prior.unit_price!=null?Number(p.unit_price)-Number(prior.unit_price):null;return '<div class="feature-row"><b>'+esc(p.product_name)+'</b><div>'+money(p.unit_price)+' / '+esc(p.unit)+(delta==null?'':' · '+(delta>0?'▲ ':delta<0?'▼ ':'= ')+money(Math.abs(delta))+' vs prior')+'</div><span class="feature-muted">'+new Date(p.purchased_at).toLocaleDateString()+' · '+esc(p.merchant||'Store not recorded')+'</span></div>'}).join(''):'<p class="feature-muted">Price comparisons appear after logging purchases with a unit price.</p>')+
      '<h3 style="margin-top:18px">Recent purchases</h3>'+
      (purchases.length?purchases.slice(0,40).map(p=>'<div class="feature-row"><b>'+esc(p.product_name)+'</b><div>'+p.quantity+' '+esc(p.unit)+' · '+(Number(p.total_price)>0?money(p.total_price):'Price not recorded')+'</div><span class="feature-muted">'+new Date(p.purchased_at).toLocaleDateString()+' · '+esc(p.merchant||'Store not recorded')+'</span></div>').join(''):'<p class="feature-muted">No purchases recorded yet.</p>')+
      '<h3 style="margin-top:18px">Receipts</h3>'+
      (receipts.length?receipts.map(r=>'<div class="feature-row">🧾 <b>'+esc(r.merchant||'Receipt')+'</b><div class="feature-muted">'+new Date(r.purchased_at).toLocaleDateString()+' · '+(r.total==null?'Total unknown':money(r.total))+'</div><button class="ghost small" data-receipt="'+r.id+'">View OCR text</button></div>').join(''):'<p class="feature-muted">No receipts saved yet.</p>');
    $('featureLogPurchase').onclick=showPurchaseForm;
    $('featureScanReceipt').onclick=()=>$('featureReceiptFile').click();
    $('featureExportPurchases').onclick=exportPurchases;
    $('featureReceiptFile').onchange=e=>{if(e.target.files?.[0])processReceipt(e.target.files[0])};
    root.querySelectorAll('[data-receipt]').forEach(b=>b.onclick=()=>viewReceipt(b.dataset.receipt));
  }

  function exportPurchases() {
    const headers=['Date','Product','Quantity','Unit','Unit Price','Total Price','Merchant'];
    const rows=purchases.map(p=>[new Date(p.purchased_at).toISOString().slice(0,10),p.product_name,p.quantity,p.unit,p.unit_price??'',p.total_price,p.merchant||'']);
    const csv=[headers,...rows].map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='home-supply-purchases.csv';document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
  }

  function renderSettings() {
    const root=$('featureSettings'); if(!root)return;
    const times=Array.from({length:96},(_,n)=>String(Math.floor(n/4)).padStart(2,'0')+':'+String((n%4)*15).padStart(2,'0'));
    root.innerHTML='<form id="featureSettingsForm" class="feature-form"><div><label>Time zone</label><select class="feature-input" name="timezone">'+['America/Chicago','America/New_York','America/Denver','America/Los_Angeles','America/Phoenix','America/Anchorage','Pacific/Honolulu'].map(v=>'<option value="'+v+'">'+v+'</option>').join('')+'</select></div><div><label>Reminder time</label><select class="feature-input" name="reminder_time">'+times.map(v=>'<option value="'+v+'">'+v+'</option>').join('')+'</select></div><div><label>Reorder buffer (days)</label><input class="feature-input" name="reorder_buffer_days" type="number" min="1" max="90" required></div><div style="display:flex;align-items:center;padding-top:22px"><label><input name="reminder_enabled" type="checkbox" style="width:auto"> Enable daily reminders</label></div><div class="full"><button class="primary">Save settings</button></div></form><p class="note">Reminder schedule settings will be applied by the scheduled reminder service. The default is 9:00 AM Central.</p>';
    const f=$('featureSettingsForm'); f.timezone.value=settings.timezone;f.reminder_time.value=settings.reminder_time.slice(0,5);f.reorder_buffer_days.value=settings.reorder_buffer_days;f.reminder_enabled.checked=settings.reminder_enabled;
    f.onsubmit=async e=>{e.preventDefault();const p={user_id:getUser().id,timezone:f.timezone.value,reminder_time:f.reminder_time.value,reorder_buffer_days:Number(f.reorder_buffer_days.value),reminder_enabled:f.reminder_enabled.checked,updated_at:new Date().toISOString()};const r=await db.from('user_settings').upsert(p,{onConflict:'user_id'});if(r.error)toast(r.error.message);else{settings={...settings,...p};window.homeSupplySettings=settings;toast('Settings saved')}};
  }

  function showPurchaseForm() {
    const items=getItems();
    const root=$('modalRoot');
    root.innerHTML='<div class="modalback" id="featurePurchaseBack"><form class="modal feature-modal" id="featurePurchaseForm"><h2>Log purchase</h2><div class="feature-form"><div class="full"><label>Inventory item (optional)</label><select class="feature-input" name="item_id"><option value="">General purchase / not in inventory</option>'+items.map(i=>'<option value="'+i.id+'">'+esc(i.name)+'</option>').join('')+'</select></div><div class="full"><label>Purchase description</label><input class="feature-input" name="product_name" required placeholder="Item or product name"></div><div><label>Quantity</label><input class="feature-input" name="quantity" type="number" min="0.001" step="0.001" value="1" required></div><div><label>Unit</label><input class="feature-input" name="unit" value="each" required></div><div><label>Unit price ($)</label><input class="feature-input" name="unit_price" type="number" min="0" step="0.0001" placeholder="Optional"></div><div><label>Store / merchant</label><input class="feature-input" name="merchant" placeholder="Optional"></div><div class="full"><label>Purchase date</label><input class="feature-input" name="purchased_at" type="date" value="'+new Date().toISOString().slice(0,10)+'"></div></div><div class="modalactions"><button type="button" class="ghost" id="featurePurchaseCancel">Cancel</button><button class="primary">Save purchase</button></div></form></div>';
    $('featurePurchaseCancel').onclick=()=>{activeReceiptId=null;root.innerHTML=''};
    $('featurePurchaseBack').onclick=e=>{if(e.target.id==='featurePurchaseBack')root.innerHTML=''};
    const f=$('featurePurchaseForm');
    f.elements.item_id.onchange=()=>{const i=items.find(x=>x.id===f.elements.item_id.value);if(i){f.elements.product_name.value=i.name;f.elements.unit.value=i.unit}};
    f.onsubmit=async e=>{e.preventDefault();const item=items.find(x=>x.id===f.elements.item_id.value);const qty=Number(f.elements.quantity.value),unitPrice=f.elements.unit_price.value===''?null:Number(f.elements.unit_price.value);const date=f.elements.purchased_at.value;const payload={user_id:getUser().id,item_id:item?.id||null,receipt_id:activeReceiptId||null,product_name:f.elements.product_name.value.trim(),quantity:qty,unit:f.elements.unit.value.trim(),unit_price:unitPrice,total_price:unitPrice==null?0:Number((qty*unitPrice).toFixed(2)),merchant:f.elements.merchant.value.trim()||null,purchased_at:date?new Date(date+'T12:00:00').toISOString():new Date().toISOString()};const r=await db.from('purchases').insert(payload);if(r.error){toast(r.error.message);return}if(item){const before=Number(item.quantity),after=Number((before+qty).toFixed(3));const u=await db.from('items').update({quantity:after,last_restocked:new Date().toISOString().slice(0,10),shopping:false}).eq('id',item.id);if(u.error)toast('Purchase saved, but inventory update failed: '+u.error.message);else if(recordEvent)await recordEvent(item,'restock',before,after,'Purchase logged')}root.innerHTML='';activeReceiptId=null;await load();await refreshData();toast('Purchase recorded')};
  }

  async function processReceipt(file) {
    if(file.type==='application/pdf'){toast('Choose a receipt photo; PDF OCR is not enabled yet.');return}
    if(file.size>10*1024*1024){toast('Receipt image must be 10 MB or smaller.');return}
    const u=getUser();if(!u)return;
    let path=u.id+'/'+crypto.randomUUID()+'.'+(file.type.split('/')[1]||'jpg');let uploaded=false;
    try{
      toast('Uploading receipt securely…');
      const up=await db.storage.from('home-supply-receipts').upload(path,file,{contentType:file.type,upsert:false});
      if(up.error)throw up.error;uploaded=true;
      toast('Extracting receipt text. First use may download the OCR engine.');
      const mod=await import('https://cdn.jsdelivr.net/npm/tesseract.js@5/+esm');
      const worker=await mod.createWorker('eng');
      const result=await worker.recognize(file);await worker.terminate();
      const text=result.data.text||'';
      const merchant=prompt('Store / merchant name (optional)','');
      const total=prompt('Receipt total (optional)','');
      if(total!==null&&total.trim()!==''&&(!Number.isFinite(Number(total))||Number(total)<0)){toast('Invalid total; saving the receipt without a total.');total=''}
      const saved=await db.from('receipts').insert({user_id:u.id,storage_path:path,merchant:merchant?.trim()||null,total:total&&total.trim()?Number(total):null,ocr_text:text}).select().single();
      if(saved.error)throw saved.error;
      activeReceiptId=saved.data.id;
      await refreshData();
      $('modalRoot').innerHTML='<div class="modalback" id="featureOcrBack"><div class="modal feature-modal"><h2>Receipt OCR results</h2><p class="feature-muted">Review the recognized text. OCR may misread prices and item descriptions; verify it before using it for records.</p><textarea id="featureOcrText" rows="14" style="width:100%">'+esc(text)+'</textarea><div class="modalactions"><button class="ghost" id="featureOcrClose">Close</button><button class="secondary" id="featureOcrAddPurchase">Add purchase</button><button class="primary" id="featureOcrSave">Save text</button></div></div></div>';
      $('featureOcrClose').onclick=()=>{activeReceiptId=null;$('modalRoot').innerHTML=''};
      $('featureOcrAddPurchase').onclick=()=>{$('modalRoot').innerHTML='';showPurchaseForm()};
      $('featureOcrSave').onclick=async()=>{const x=await db.from('receipts').update({ocr_text:$('featureOcrText').value}).eq('id',saved.data?.id);if(x.error)toast(x.error.message);else{await refreshData();$('modalRoot').innerHTML='';toast('Receipt text updated')}};
      toast('Receipt saved');
    }catch(e){if(uploaded)await db.storage.from('home-supply-receipts').remove([path]);toast('Receipt scan failed: '+(e.message||'Unknown error'))}
  }

  async function viewReceipt(id) {
    const r=receipts.find(x=>x.id===id);if(!r)return;
    $('modalRoot').innerHTML='<div class="modalback" id="featureReceiptBack"><div class="modal feature-modal"><h2>'+esc(r.merchant||'Receipt')+'</h2><p class="feature-muted">'+new Date(r.purchased_at).toLocaleString()+' · '+(r.total==null?'Total unknown':money(r.total))+'</p><textarea rows="14" style="width:100%" readonly>'+esc(r.ocr_text||'No OCR text saved.')+'</textarea><div class="modalactions"><button class="ghost" id="featureReceiptClose">Close</button><button class="secondary" id="featureReceiptOpenImage">Open image</button><button class="primary" id="featureReceiptAddPurchase">Add purchase</button></div></div></div>';
    $('featureReceiptClose').onclick=()=>{activeReceiptId=null;$('modalRoot').innerHTML=''};
    $('featureReceiptOpenImage').onclick=async()=>{if(!r.storage_path){toast('No receipt image is stored');return}const x=await db.storage.from('home-supply-receipts').createSignedUrl(r.storage_path,60);if(x.error)toast(x.error.message);else window.open(x.data.signedUrl,'_blank','noopener')};
    $('featureReceiptAddPurchase').onclick=()=>{activeReceiptId=r.id;$('modalRoot').innerHTML='';showPurchaseForm()};
  }

  async function lookupBarcode(code) {
    code=String(code||'').replace(/\D/g,'');if(code.length<8){toast('Enter a valid barcode');return}
    try{
      const r=await fetch('https://world.openfoodfacts.org/api/v2/product/'+encodeURIComponent(code)+'.json?fields=product_name,brands,categories_tags');
      const j=await r.json();if(j.status!==1||!j.product){toast('No matching product found. Enter the details manually.');return}
      const f=$('form');if(!f)return;f.elements.name.value=j.product.product_name||f.elements.name.value;f.elements.brand.value=j.product.brands||'';f.elements.barcode.value=code;
      const cats=(j.product.categories_tags||[]).join(' ').toLowerCase();if(/beverage|drink|water|juice/.test(cats))f.elements.category.value='Drinks';else if(/food|dairy|snack|cereal|frozen/.test(cats))f.elements.category.value='Food';
      toast('Product found. Review the details before saving.');
    }catch(e){toast('Barcode lookup failed. Enter details manually.')}
  }

  async function scanBarcode() {
    if(!('BarcodeDetector' in window)){const c=prompt('Camera barcode detection is unavailable. Enter the barcode manually:');if(c){const f=$('form');if(f)f.elements.barcode.value=c;await lookupBarcode(c)}return}
    const root=$('scannerRoot')||$('modalRoot');root.innerHTML='<div class="modalback" id="featureScannerBack"><div class="modal feature-modal"><h2>Scan barcode</h2><video id="featureBarcodeVideo" class="scanner-video" autoplay playsinline></video><p class="feature-muted">Hold the barcode inside the camera view.</p><div class="modalactions"><button type="button" class="ghost" id="featureScannerCancel">Cancel</button></div></div></div>';
    let stream,active=true;
    try{
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      const v=$('featureBarcodeVideo');v.srcObject=stream;const detector=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128']});
      const stop=()=>{active=false;if(stream)stream.getTracks().forEach(t=>t.stop());root.innerHTML=''};
      $('featureScannerCancel').onclick=stop;
      const scan=async()=>{if(!active)return;try{const found=await detector.detect(v);if(found.length){const code=found[0].rawValue;stop();const f=$('form');if(f)f.elements.barcode.value=code;await lookupBarcode(code);return}}catch{}requestAnimationFrame(scan)};
      v.onloadedmetadata=()=>scan();
    }catch(e){if(stream)stream.getTracks().forEach(t=>t.stop());root.innerHTML='';toast('Camera permission unavailable. Enter the barcode manually.')}
  }

  function enhanceItemForm() {
    const f=$('form');if(!f||f.dataset.featuresReady)return;
    const qty=f.elements.quantity;if(!qty)return;
    f.dataset.featuresReady='1';
    const box=document.createElement('div');box.className='full';box.innerHTML='<label>Quick-add template</label><select class="feature-input" id="featureTemplate"><option value="">Choose common supply…</option><option value="Toilet paper|Household|🧻|rolls|1|3">Toilet paper</option><option value="Paper towels|Household|🧻|rolls|2|3">Paper towels</option><option value="Laundry detergent|Cleaning|🧺|bottles|14|3">Laundry detergent</option><option value="Dish soap|Cleaning|🧼|bottles|14|3">Dish soap</option><option value="Trash bags|Household|🗑️|boxes|30|3">Trash bags</option><option value="Pull-ups|Personal care|🩲|packs|7|3">Pull-ups</option><option value="Baby wipes|Personal care|🧻|packs|7|3">Baby wipes</option><option value="Milk|Food|🥛|gallons|3|1">Milk</option><option value="Eggs|Food|🥚|dozens|7|2">Eggs</option><option value="Bottled water|Drinks|💧|cases|7|2">Bottled water</option></select><div style="margin-top:10px"><label>Brand</label><input name="brand" class="feature-input" placeholder="Optional"></div><div style="margin-top:10px"><label>Barcode / UPC</label><div style="display:flex;gap:7px"><input name="barcode" id="featureBarcodeInput" class="feature-input" placeholder="Scan or enter barcode"><button type="button" class="feature-icon-button" id="featureScanBarcode">Scan</button></div></div><div style="margin-top:10px"><label>Target stock days</label><input name="target_stock_days" type="number" min="1" max="365" value="'+(settings.reorder_buffer_days||14)+'" class="feature-input"></div>';
    qty.parentElement.parentElement.before(box);
    $('featureTemplate').onchange=()=>{if(!$('featureTemplate').value)return;const a=$('featureTemplate').value.split('|');f.elements.name.value=a[0];f.elements.category.value=a[1];f.elements.emoji.value=a[2];f.elements.unit.value=a[3];f.elements.days_per_unit.value=a[4];f.elements.lead_days.value=a[5]};
    $('featureBarcodeInput').onchange=()=>lookupBarcode($('featureBarcodeInput').value);
    $('featureScanBarcode').onclick=scanBarcode;
  }

  function enhanceItemCards() {
    document.querySelectorAll('#items article.item').forEach(card=>{
      const edit=card.querySelector('[data-edit]'),actions=card.querySelector('.actions');
      if(edit&&actions&&!actions.querySelector('[data-feature-purchase]')){
        const b=document.createElement('button');b.className='ghost small';b.textContent='Log purchase';b.dataset.featurePurchase=edit.dataset.edit;
        b.onclick=()=>showPurchaseFormForItem(b.dataset.featurePurchase);
        actions.insertBefore(b,actions.firstChild);
      }
      const existing=card.querySelector('.feature-bulk-check');
      if(bulkMode&&!existing&&edit){
        const check=document.createElement('input');check.type='checkbox';check.className='feature-bulk-check';check.setAttribute('aria-label','Select item for bulk edit');check.dataset.bulkItem=edit.dataset.edit;
        check.style.cssText='width:20px;height:20px;align-self:flex-start;margin:4px 0 0 2px';
        check.onchange=()=>{if(check.checked)selectedItems.add(check.dataset.bulkItem);else selectedItems.delete(check.dataset.bulkItem);updateBulkCount()};
        card.prepend(check);
      } else if(!bulkMode&&existing){selectedItems.delete(existing.dataset.bulkItem);existing.remove()}
    });
  }

  function setupBulkUI() {
    const controls=document.querySelector('.inventory-controls');
    const heading=document.querySelector('.inventory-heading');
    if(!controls||!heading)return;
    if(!$('bulkToggle')){
      const b=document.createElement('button');b.id='bulkToggle';b.className='ghost small';b.textContent='Bulk edit';controls.append(b);
      b.onclick=()=>{bulkMode=!bulkMode;selectedItems.clear();b.textContent=bulkMode?'Exit bulk edit':'Bulk edit';$('bulkToolbar').classList.toggle('hidden',!bulkMode);enhanceItemCards();updateBulkCount()};
    }
    if(!$('bulkToolbar')){
      const bar=document.createElement('div');bar.id='bulkToolbar';bar.className='feature-actions hidden';bar.innerHTML='<span id="bulkCount" class="feature-muted">0 selected</span><select id="bulkAction" class="feature-input" style="max-width:190px"><option value="category">Set category</option><option value="lead_days">Set check lead days</option><option value="target_stock_days">Set target stock days</option><option value="shopping_on">Add to shopping list</option><option value="shopping_off">Remove from shopping list</option></select><select id="bulkCategory" class="feature-input" style="max-width:150px"><option>Food</option><option>Drinks</option><option>Household</option><option>Personal care</option><option>Cleaning</option><option>Pet supplies</option><option>Other</option></select><input id="bulkNumber" class="feature-input" type="number" min="0" max="365" value="2" style="max-width:100px"><button id="bulkApply" class="primary small">Apply</button>';
      heading.after(bar);
      $('bulkAction').onchange=()=>{const a=$('bulkAction').value;$('bulkCategory').classList.toggle('hidden',a!=='category');$('bulkNumber').classList.toggle('hidden',!['lead_days','target_stock_days'].includes(a))};
      $('bulkAction').dispatchEvent(new Event('change'));
      $('bulkApply').onclick=applyBulk;
    }
  }

  function updateBulkCount(){if($('bulkCount'))$('bulkCount').textContent=selectedItems.size+' selected'}

  async function applyBulk(){
    const ids=Array.from(selectedItems);if(!ids.length){toast('Select at least one item');return}
    const action=$('bulkAction').value;let payload={};
    if(action==='category')payload.category=$('bulkCategory').value;
    if(action==='lead_days'||action==='target_stock_days'){const n=Number($('bulkNumber').value);if(!Number.isFinite(n)||n<(action==='target_stock_days'?1:0)){toast('Enter a valid number');return}payload[action]=n}
    if(action==='shopping_on')payload.shopping=true;
    if(action==='shopping_off')payload.shopping=false;
    const r=await db.from('items').update(payload).in('id',ids);if(r.error){toast(r.error.message);return}
    selectedItems.clear();await load();enhanceItemCards();updateBulkCount();toast('Updated '+ids.length+' items')
  }

  function showPurchaseFormForItem(id) {
    showPurchaseForm();
    const f=$('featurePurchaseForm');if(f){f.elements.item_id.value=id;f.elements.item_id.dispatchEvent(new Event('change'))}
  }

  const originalToast=toast;
  document.addEventListener('click',e=>{if(e.target.closest('[data-tab="reports"]'))setTimeout(renderReports,0);if(e.target.closest('[data-tab="settings"]'))setTimeout(renderSettings,0);if(e.target.closest('[data-tab="dashboard"]'))setTimeout(renderDashboard,0)});
  const authListener=()=>{if(getUser())refreshData()};
  db.auth.onAuthStateChange(authListener);
  observer=new MutationObserver(()=>{enhanceItemForm();enhanceItemCards()});
  observer.observe($('modalRoot'),{childList:true,subtree:true});
  observer.observe($('items'),{childList:true,subtree:true});
  setupBulkUI();
  try { const saved=localStorage.getItem('home-supply-category-filter'); if(saved&&$('categoryFilter')){$('categoryFilter').value=saved;$('categoryFilter').dispatchEvent(new Event('change',{bubbles:true}))} } catch {}
  document.addEventListener('change',e=>{if(e.target?.id==='categoryFilter'){try{localStorage.setItem('home-supply-category-filter',e.target.value)}catch{}}});
  refreshData();
}
+monthSpend.toFixed(2)+'</b><button class="ghost small" id="dashboardLogPurchase">＋ Log purchase</button></div>'+
      (recent.length?recent.map(p=>'<div class="dashboard-list-row"><span class="dashboard-item-icon">🧾</span><span class="dashboard-item-main"><b>'+esc(p.product_name)+'</b><small>'+new Date(p.purchased_at).toLocaleDateString()+' · '+esc(p.merchant||'Store not recorded')+'</small></span><span class="feature-muted">'+(Number(p.total_price)>0?'
    const root = $('featureReports'); if (!root) return;
    const now = new Date(), monthStart = new Date(now.getFullYear(),now.getMonth(),1);
    const month = purchases.filter(p=>new Date(p.purchased_at)>=monthStart);
    const monthSpend = month.reduce((n,p)=>n+Number(p.total_price||0),0);
    const totalSpend = purchases.reduce((n,p)=>n+Number(p.total_price||0),0);
    const byCategory = {};
    month.forEach(p=>{const item=getItems().find(i=>i.id===p.item_id);const c=item?.category||'Uncategorized';byCategory[c]=(byCategory[c]||0)+Number(p.total_price||0)});
    const categories=Object.entries(byCategory).sort((a,b)=>b[1]-a[1]);
    const latest={},previous={};
    purchases.forEach(p=>{const k=p.item_id||p.product_name;if(!latest[k])latest[k]=p;else if(!previous[k]||new Date(p.purchased_at)>new Date(previous[k].purchased_at))previous[k]=p});
    const prices=Object.entries(latest).filter(([,p])=>p.unit_price!=null).map(([k,p])=>({p,prior:previous[k]}));
    root.innerHTML =
      '<div class="feature-grid"><div class="feature-card"><b>'+money(monthSpend)+'</b><span>Spent this month</span></div><div class="feature-card"><b>'+money(totalSpend)+'</b><span>Recorded lifetime spend</span></div><div class="feature-card"><b>'+purchases.length+'</b><span>Purchase records</span></div><div class="feature-card"><b>'+receipts.length+'</b><span>Receipts saved</span></div></div>'+
      '<div class="feature-actions"><button class="primary small" id="featureLogPurchase">＋ Log purchase</button><button class="secondary small" id="featureScanReceipt">Scan receipt</button><button class="ghost small" id="featureExportPurchases">Export CSV</button><input type="file" id="featureReceiptFile" accept="image/*" capture="environment" class="hidden"></div>'+
      '<h3>Spending by category · this month</h3>'+
      (categories.length?categories.map(([name,value])=>'<div class="feature-row"><div style="display:flex;justify-content:space-between"><b>'+esc(name)+'</b><span>'+money(value)+'</span></div><div class="feature-bar"><i style="width:'+Math.min(100,monthSpend?value/monthSpend*100:0)+'%"></i></div></div>').join(''):'<p class="feature-muted">No priced purchases recorded this month.</p>')+
      '<h3 style="margin-top:18px">Latest unit prices</h3>'+
      (prices.length?prices.map(x=>{const p=x.p,prior=x.prior,delta=prior&&prior.unit_price!=null?Number(p.unit_price)-Number(prior.unit_price):null;return '<div class="feature-row"><b>'+esc(p.product_name)+'</b><div>'+money(p.unit_price)+' / '+esc(p.unit)+(delta==null?'':' · '+(delta>0?'▲ ':delta<0?'▼ ':'= ')+money(Math.abs(delta))+' vs prior')+'</div><span class="feature-muted">'+new Date(p.purchased_at).toLocaleDateString()+' · '+esc(p.merchant||'Store not recorded')+'</span></div>'}).join(''):'<p class="feature-muted">Price comparisons appear after logging purchases with a unit price.</p>')+
      '<h3 style="margin-top:18px">Recent purchases</h3>'+
      (purchases.length?purchases.slice(0,40).map(p=>'<div class="feature-row"><b>'+esc(p.product_name)+'</b><div>'+p.quantity+' '+esc(p.unit)+' · '+(Number(p.total_price)>0?money(p.total_price):'Price not recorded')+'</div><span class="feature-muted">'+new Date(p.purchased_at).toLocaleDateString()+' · '+esc(p.merchant||'Store not recorded')+'</span></div>').join(''):'<p class="feature-muted">No purchases recorded yet.</p>')+
      '<h3 style="margin-top:18px">Receipts</h3>'+
      (receipts.length?receipts.map(r=>'<div class="feature-row">🧾 <b>'+esc(r.merchant||'Receipt')+'</b><div class="feature-muted">'+new Date(r.purchased_at).toLocaleDateString()+' · '+(r.total==null?'Total unknown':money(r.total))+'</div><button class="ghost small" data-receipt="'+r.id+'">View OCR text</button></div>').join(''):'<p class="feature-muted">No receipts saved yet.</p>');
    $('featureLogPurchase').onclick=showPurchaseForm;
    $('featureScanReceipt').onclick=()=>$('featureReceiptFile').click();
    $('featureExportPurchases').onclick=exportPurchases;
    $('featureReceiptFile').onchange=e=>{if(e.target.files?.[0])processReceipt(e.target.files[0])};
    root.querySelectorAll('[data-receipt]').forEach(b=>b.onclick=()=>viewReceipt(b.dataset.receipt));
  }

  function exportPurchases() {
    const headers=['Date','Product','Quantity','Unit','Unit Price','Total Price','Merchant'];
    const rows=purchases.map(p=>[new Date(p.purchased_at).toISOString().slice(0,10),p.product_name,p.quantity,p.unit,p.unit_price??'',p.total_price,p.merchant||'']);
    const csv=[headers,...rows].map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='home-supply-purchases.csv';document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
  }

  function renderSettings() {
    const root=$('featureSettings'); if(!root)return;
    const times=Array.from({length:96},(_,n)=>String(Math.floor(n/4)).padStart(2,'0')+':'+String((n%4)*15).padStart(2,'0'));
    root.innerHTML='<form id="featureSettingsForm" class="feature-form"><div><label>Time zone</label><select class="feature-input" name="timezone">'+['America/Chicago','America/New_York','America/Denver','America/Los_Angeles','America/Phoenix','America/Anchorage','Pacific/Honolulu'].map(v=>'<option value="'+v+'">'+v+'</option>').join('')+'</select></div><div><label>Reminder time</label><select class="feature-input" name="reminder_time">'+times.map(v=>'<option value="'+v+'">'+v+'</option>').join('')+'</select></div><div><label>Reorder buffer (days)</label><input class="feature-input" name="reorder_buffer_days" type="number" min="1" max="90" required></div><div style="display:flex;align-items:center;padding-top:22px"><label><input name="reminder_enabled" type="checkbox" style="width:auto"> Enable daily reminders</label></div><div class="full"><button class="primary">Save settings</button></div></form><p class="note">Reminder schedule settings will be applied by the scheduled reminder service. The default is 9:00 AM Central.</p>';
    const f=$('featureSettingsForm'); f.timezone.value=settings.timezone;f.reminder_time.value=settings.reminder_time.slice(0,5);f.reorder_buffer_days.value=settings.reorder_buffer_days;f.reminder_enabled.checked=settings.reminder_enabled;
    f.onsubmit=async e=>{e.preventDefault();const p={user_id:getUser().id,timezone:f.timezone.value,reminder_time:f.reminder_time.value,reorder_buffer_days:Number(f.reorder_buffer_days.value),reminder_enabled:f.reminder_enabled.checked,updated_at:new Date().toISOString()};const r=await db.from('user_settings').upsert(p,{onConflict:'user_id'});if(r.error)toast(r.error.message);else{settings={...settings,...p};window.homeSupplySettings=settings;toast('Settings saved')}};
  }

  function showPurchaseForm() {
    const items=getItems();
    const root=$('modalRoot');
    root.innerHTML='<div class="modalback" id="featurePurchaseBack"><form class="modal feature-modal" id="featurePurchaseForm"><h2>Log purchase</h2><div class="feature-form"><div class="full"><label>Inventory item (optional)</label><select class="feature-input" name="item_id"><option value="">General purchase / not in inventory</option>'+items.map(i=>'<option value="'+i.id+'">'+esc(i.name)+'</option>').join('')+'</select></div><div class="full"><label>Purchase description</label><input class="feature-input" name="product_name" required placeholder="Item or product name"></div><div><label>Quantity</label><input class="feature-input" name="quantity" type="number" min="0.001" step="0.001" value="1" required></div><div><label>Unit</label><input class="feature-input" name="unit" value="each" required></div><div><label>Unit price ($)</label><input class="feature-input" name="unit_price" type="number" min="0" step="0.0001" placeholder="Optional"></div><div><label>Store / merchant</label><input class="feature-input" name="merchant" placeholder="Optional"></div><div class="full"><label>Purchase date</label><input class="feature-input" name="purchased_at" type="date" value="'+new Date().toISOString().slice(0,10)+'"></div></div><div class="modalactions"><button type="button" class="ghost" id="featurePurchaseCancel">Cancel</button><button class="primary">Save purchase</button></div></form></div>';
    $('featurePurchaseCancel').onclick=()=>{activeReceiptId=null;root.innerHTML=''};
    $('featurePurchaseBack').onclick=e=>{if(e.target.id==='featurePurchaseBack')root.innerHTML=''};
    const f=$('featurePurchaseForm');
    f.elements.item_id.onchange=()=>{const i=items.find(x=>x.id===f.elements.item_id.value);if(i){f.elements.product_name.value=i.name;f.elements.unit.value=i.unit}};
    f.onsubmit=async e=>{e.preventDefault();const item=items.find(x=>x.id===f.elements.item_id.value);const qty=Number(f.elements.quantity.value),unitPrice=f.elements.unit_price.value===''?null:Number(f.elements.unit_price.value);const date=f.elements.purchased_at.value;const payload={user_id:getUser().id,item_id:item?.id||null,receipt_id:activeReceiptId||null,product_name:f.elements.product_name.value.trim(),quantity:qty,unit:f.elements.unit.value.trim(),unit_price:unitPrice,total_price:unitPrice==null?0:Number((qty*unitPrice).toFixed(2)),merchant:f.elements.merchant.value.trim()||null,purchased_at:date?new Date(date+'T12:00:00').toISOString():new Date().toISOString()};const r=await db.from('purchases').insert(payload);if(r.error){toast(r.error.message);return}if(item){const before=Number(item.quantity),after=Number((before+qty).toFixed(3));const u=await db.from('items').update({quantity:after,last_restocked:new Date().toISOString().slice(0,10),shopping:false}).eq('id',item.id);if(u.error)toast('Purchase saved, but inventory update failed: '+u.error.message);else if(recordEvent)await recordEvent(item,'restock',before,after,'Purchase logged')}root.innerHTML='';activeReceiptId=null;await load();await refreshData();toast('Purchase recorded')};
  }

  async function processReceipt(file) {
    if(file.type==='application/pdf'){toast('Choose a receipt photo; PDF OCR is not enabled yet.');return}
    if(file.size>10*1024*1024){toast('Receipt image must be 10 MB or smaller.');return}
    const u=getUser();if(!u)return;
    let path=u.id+'/'+crypto.randomUUID()+'.'+(file.type.split('/')[1]||'jpg');let uploaded=false;
    try{
      toast('Uploading receipt securely…');
      const up=await db.storage.from('home-supply-receipts').upload(path,file,{contentType:file.type,upsert:false});
      if(up.error)throw up.error;uploaded=true;
      toast('Extracting receipt text. First use may download the OCR engine.');
      const mod=await import('https://cdn.jsdelivr.net/npm/tesseract.js@5/+esm');
      const worker=await mod.createWorker('eng');
      const result=await worker.recognize(file);await worker.terminate();
      const text=result.data.text||'';
      const merchant=prompt('Store / merchant name (optional)','');
      const total=prompt('Receipt total (optional)','');
      if(total!==null&&total.trim()!==''&&(!Number.isFinite(Number(total))||Number(total)<0)){toast('Invalid total; saving the receipt without a total.');total=''}
      const saved=await db.from('receipts').insert({user_id:u.id,storage_path:path,merchant:merchant?.trim()||null,total:total&&total.trim()?Number(total):null,ocr_text:text}).select().single();
      if(saved.error)throw saved.error;
      activeReceiptId=saved.data.id;
      await refreshData();
      $('modalRoot').innerHTML='<div class="modalback" id="featureOcrBack"><div class="modal feature-modal"><h2>Receipt OCR results</h2><p class="feature-muted">Review the recognized text. OCR may misread prices and item descriptions; verify it before using it for records.</p><textarea id="featureOcrText" rows="14" style="width:100%">'+esc(text)+'</textarea><div class="modalactions"><button class="ghost" id="featureOcrClose">Close</button><button class="secondary" id="featureOcrAddPurchase">Add purchase</button><button class="primary" id="featureOcrSave">Save text</button></div></div></div>';
      $('featureOcrClose').onclick=()=>{activeReceiptId=null;$('modalRoot').innerHTML=''};
      $('featureOcrAddPurchase').onclick=()=>{$('modalRoot').innerHTML='';showPurchaseForm()};
      $('featureOcrSave').onclick=async()=>{const x=await db.from('receipts').update({ocr_text:$('featureOcrText').value}).eq('id',saved.data?.id);if(x.error)toast(x.error.message);else{await refreshData();$('modalRoot').innerHTML='';toast('Receipt text updated')}};
      toast('Receipt saved');
    }catch(e){if(uploaded)await db.storage.from('home-supply-receipts').remove([path]);toast('Receipt scan failed: '+(e.message||'Unknown error'))}
  }

  async function viewReceipt(id) {
    const r=receipts.find(x=>x.id===id);if(!r)return;
    $('modalRoot').innerHTML='<div class="modalback" id="featureReceiptBack"><div class="modal feature-modal"><h2>'+esc(r.merchant||'Receipt')+'</h2><p class="feature-muted">'+new Date(r.purchased_at).toLocaleString()+' · '+(r.total==null?'Total unknown':money(r.total))+'</p><textarea rows="14" style="width:100%" readonly>'+esc(r.ocr_text||'No OCR text saved.')+'</textarea><div class="modalactions"><button class="ghost" id="featureReceiptClose">Close</button><button class="secondary" id="featureReceiptOpenImage">Open image</button><button class="primary" id="featureReceiptAddPurchase">Add purchase</button></div></div></div>';
    $('featureReceiptClose').onclick=()=>{activeReceiptId=null;$('modalRoot').innerHTML=''};
    $('featureReceiptOpenImage').onclick=async()=>{if(!r.storage_path){toast('No receipt image is stored');return}const x=await db.storage.from('home-supply-receipts').createSignedUrl(r.storage_path,60);if(x.error)toast(x.error.message);else window.open(x.data.signedUrl,'_blank','noopener')};
    $('featureReceiptAddPurchase').onclick=()=>{activeReceiptId=r.id;$('modalRoot').innerHTML='';showPurchaseForm()};
  }

  async function lookupBarcode(code) {
    code=String(code||'').replace(/\D/g,'');if(code.length<8){toast('Enter a valid barcode');return}
    try{
      const r=await fetch('https://world.openfoodfacts.org/api/v2/product/'+encodeURIComponent(code)+'.json?fields=product_name,brands,categories_tags');
      const j=await r.json();if(j.status!==1||!j.product){toast('No matching product found. Enter the details manually.');return}
      const f=$('form');if(!f)return;f.elements.name.value=j.product.product_name||f.elements.name.value;f.elements.brand.value=j.product.brands||'';f.elements.barcode.value=code;
      const cats=(j.product.categories_tags||[]).join(' ').toLowerCase();if(/beverage|drink|water|juice/.test(cats))f.elements.category.value='Drinks';else if(/food|dairy|snack|cereal|frozen/.test(cats))f.elements.category.value='Food';
      toast('Product found. Review the details before saving.');
    }catch(e){toast('Barcode lookup failed. Enter details manually.')}
  }

  async function scanBarcode() {
    if(!('BarcodeDetector' in window)){const c=prompt('Camera barcode detection is unavailable. Enter the barcode manually:');if(c){const f=$('form');if(f)f.elements.barcode.value=c;await lookupBarcode(c)}return}
    const root=$('scannerRoot')||$('modalRoot');root.innerHTML='<div class="modalback" id="featureScannerBack"><div class="modal feature-modal"><h2>Scan barcode</h2><video id="featureBarcodeVideo" class="scanner-video" autoplay playsinline></video><p class="feature-muted">Hold the barcode inside the camera view.</p><div class="modalactions"><button type="button" class="ghost" id="featureScannerCancel">Cancel</button></div></div></div>';
    let stream,active=true;
    try{
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      const v=$('featureBarcodeVideo');v.srcObject=stream;const detector=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128']});
      const stop=()=>{active=false;if(stream)stream.getTracks().forEach(t=>t.stop());root.innerHTML=''};
      $('featureScannerCancel').onclick=stop;
      const scan=async()=>{if(!active)return;try{const found=await detector.detect(v);if(found.length){const code=found[0].rawValue;stop();const f=$('form');if(f)f.elements.barcode.value=code;await lookupBarcode(code);return}}catch{}requestAnimationFrame(scan)};
      v.onloadedmetadata=()=>scan();
    }catch(e){if(stream)stream.getTracks().forEach(t=>t.stop());root.innerHTML='';toast('Camera permission unavailable. Enter the barcode manually.')}
  }

  function enhanceItemForm() {
    const f=$('form');if(!f||f.dataset.featuresReady)return;
    const qty=f.elements.quantity;if(!qty)return;
    f.dataset.featuresReady='1';
    const box=document.createElement('div');box.className='full';box.innerHTML='<label>Quick-add template</label><select class="feature-input" id="featureTemplate"><option value="">Choose common supply…</option><option value="Toilet paper|Household|🧻|rolls|1|3">Toilet paper</option><option value="Paper towels|Household|🧻|rolls|2|3">Paper towels</option><option value="Laundry detergent|Cleaning|🧺|bottles|14|3">Laundry detergent</option><option value="Dish soap|Cleaning|🧼|bottles|14|3">Dish soap</option><option value="Trash bags|Household|🗑️|boxes|30|3">Trash bags</option><option value="Pull-ups|Personal care|🩲|packs|7|3">Pull-ups</option><option value="Baby wipes|Personal care|🧻|packs|7|3">Baby wipes</option><option value="Milk|Food|🥛|gallons|3|1">Milk</option><option value="Eggs|Food|🥚|dozens|7|2">Eggs</option><option value="Bottled water|Drinks|💧|cases|7|2">Bottled water</option></select><div style="margin-top:10px"><label>Brand</label><input name="brand" class="feature-input" placeholder="Optional"></div><div style="margin-top:10px"><label>Barcode / UPC</label><div style="display:flex;gap:7px"><input name="barcode" id="featureBarcodeInput" class="feature-input" placeholder="Scan or enter barcode"><button type="button" class="feature-icon-button" id="featureScanBarcode">Scan</button></div></div><div style="margin-top:10px"><label>Target stock days</label><input name="target_stock_days" type="number" min="1" max="365" value="'+(settings.reorder_buffer_days||14)+'" class="feature-input"></div>';
    qty.parentElement.parentElement.before(box);
    $('featureTemplate').onchange=()=>{if(!$('featureTemplate').value)return;const a=$('featureTemplate').value.split('|');f.elements.name.value=a[0];f.elements.category.value=a[1];f.elements.emoji.value=a[2];f.elements.unit.value=a[3];f.elements.days_per_unit.value=a[4];f.elements.lead_days.value=a[5]};
    $('featureBarcodeInput').onchange=()=>lookupBarcode($('featureBarcodeInput').value);
    $('featureScanBarcode').onclick=scanBarcode;
  }

  function enhanceItemCards() {
    document.querySelectorAll('#items article.item').forEach(card=>{
      const edit=card.querySelector('[data-edit]'),actions=card.querySelector('.actions');
      if(edit&&actions&&!actions.querySelector('[data-feature-purchase]')){
        const b=document.createElement('button');b.className='ghost small';b.textContent='Log purchase';b.dataset.featurePurchase=edit.dataset.edit;
        b.onclick=()=>showPurchaseFormForItem(b.dataset.featurePurchase);
        actions.insertBefore(b,actions.firstChild);
      }
      const existing=card.querySelector('.feature-bulk-check');
      if(bulkMode&&!existing&&edit){
        const check=document.createElement('input');check.type='checkbox';check.className='feature-bulk-check';check.setAttribute('aria-label','Select item for bulk edit');check.dataset.bulkItem=edit.dataset.edit;
        check.style.cssText='width:20px;height:20px;align-self:flex-start;margin:4px 0 0 2px';
        check.onchange=()=>{if(check.checked)selectedItems.add(check.dataset.bulkItem);else selectedItems.delete(check.dataset.bulkItem);updateBulkCount()};
        card.prepend(check);
      } else if(!bulkMode&&existing){selectedItems.delete(existing.dataset.bulkItem);existing.remove()}
    });
  }

  function setupBulkUI() {
    const controls=document.querySelector('.inventory-controls');
    const heading=document.querySelector('.inventory-heading');
    if(!controls||!heading)return;
    if(!$('bulkToggle')){
      const b=document.createElement('button');b.id='bulkToggle';b.className='ghost small';b.textContent='Bulk edit';controls.append(b);
      b.onclick=()=>{bulkMode=!bulkMode;selectedItems.clear();b.textContent=bulkMode?'Exit bulk edit':'Bulk edit';$('bulkToolbar').classList.toggle('hidden',!bulkMode);enhanceItemCards();updateBulkCount()};
    }
    if(!$('bulkToolbar')){
      const bar=document.createElement('div');bar.id='bulkToolbar';bar.className='feature-actions hidden';bar.innerHTML='<span id="bulkCount" class="feature-muted">0 selected</span><select id="bulkAction" class="feature-input" style="max-width:190px"><option value="category">Set category</option><option value="lead_days">Set check lead days</option><option value="target_stock_days">Set target stock days</option><option value="shopping_on">Add to shopping list</option><option value="shopping_off">Remove from shopping list</option></select><select id="bulkCategory" class="feature-input" style="max-width:150px"><option>Food</option><option>Drinks</option><option>Household</option><option>Personal care</option><option>Cleaning</option><option>Pet supplies</option><option>Other</option></select><input id="bulkNumber" class="feature-input" type="number" min="0" max="365" value="2" style="max-width:100px"><button id="bulkApply" class="primary small">Apply</button>';
      heading.after(bar);
      $('bulkAction').onchange=()=>{const a=$('bulkAction').value;$('bulkCategory').classList.toggle('hidden',a!=='category');$('bulkNumber').classList.toggle('hidden',!['lead_days','target_stock_days'].includes(a))};
      $('bulkAction').dispatchEvent(new Event('change'));
      $('bulkApply').onclick=applyBulk;
    }
  }

  function updateBulkCount(){if($('bulkCount'))$('bulkCount').textContent=selectedItems.size+' selected'}

  async function applyBulk(){
    const ids=Array.from(selectedItems);if(!ids.length){toast('Select at least one item');return}
    const action=$('bulkAction').value;let payload={};
    if(action==='category')payload.category=$('bulkCategory').value;
    if(action==='lead_days'||action==='target_stock_days'){const n=Number($('bulkNumber').value);if(!Number.isFinite(n)||n<(action==='target_stock_days'?1:0)){toast('Enter a valid number');return}payload[action]=n}
    if(action==='shopping_on')payload.shopping=true;
    if(action==='shopping_off')payload.shopping=false;
    const r=await db.from('items').update(payload).in('id',ids);if(r.error){toast(r.error.message);return}
    selectedItems.clear();await load();enhanceItemCards();updateBulkCount();toast('Updated '+ids.length+' items')
  }

  function showPurchaseFormForItem(id) {
    showPurchaseForm();
    const f=$('featurePurchaseForm');if(f){f.elements.item_id.value=id;f.elements.item_id.dispatchEvent(new Event('change'))}
  }

  const originalToast=toast;
  document.addEventListener('click',e=>{if(e.target.closest('[data-tab="reports"]'))setTimeout(renderReports,0);if(e.target.closest('[data-tab="settings"]'))setTimeout(renderSettings,0)});
  const authListener=()=>{if(getUser())refreshData()};
  db.auth.onAuthStateChange(authListener);
  observer=new MutationObserver(()=>{enhanceItemForm();enhanceItemCards()});
  observer.observe($('modalRoot'),{childList:true,subtree:true});
  observer.observe($('items'),{childList:true,subtree:true});
  setupBulkUI();
  try { const saved=localStorage.getItem('home-supply-category-filter'); if(saved&&$('categoryFilter')){$('categoryFilter').value=saved;$('categoryFilter').dispatchEvent(new Event('change',{bubbles:true}))} } catch {}
  document.addEventListener('change',e=>{if(e.target?.id==='categoryFilter'){try{localStorage.setItem('home-supply-category-filter',e.target.value)}catch{}}});
  refreshData();
}
+Number(p.total_price).toFixed(2):'—')+'</span></div>').join(''):'<div class="dashboard-empty">Purchase activity will appear here when you log your first purchase.</div>');
    $('dashboardLogPurchase').onclick=showPurchaseForm;
  }

  function renderReports() {
    const root = $('featureReports'); if (!root) return;
    const now = new Date(), monthStart = new Date(now.getFullYear(),now.getMonth(),1);
    const month = purchases.filter(p=>new Date(p.purchased_at)>=monthStart);
    const monthSpend = month.reduce((n,p)=>n+Number(p.total_price||0),0);
    const totalSpend = purchases.reduce((n,p)=>n+Number(p.total_price||0),0);
    const byCategory = {};
    month.forEach(p=>{const item=getItems().find(i=>i.id===p.item_id);const c=item?.category||'Uncategorized';byCategory[c]=(byCategory[c]||0)+Number(p.total_price||0)});
    const categories=Object.entries(byCategory).sort((a,b)=>b[1]-a[1]);
    const latest={},previous={};
    purchases.forEach(p=>{const k=p.item_id||p.product_name;if(!latest[k])latest[k]=p;else if(!previous[k]||new Date(p.purchased_at)>new Date(previous[k].purchased_at))previous[k]=p});
    const prices=Object.entries(latest).filter(([,p])=>p.unit_price!=null).map(([k,p])=>({p,prior:previous[k]}));
    root.innerHTML =
      '<div class="feature-grid"><div class="feature-card"><b>'+money(monthSpend)+'</b><span>Spent this month</span></div><div class="feature-card"><b>'+money(totalSpend)+'</b><span>Recorded lifetime spend</span></div><div class="feature-card"><b>'+purchases.length+'</b><span>Purchase records</span></div><div class="feature-card"><b>'+receipts.length+'</b><span>Receipts saved</span></div></div>'+
      '<div class="feature-actions"><button class="primary small" id="featureLogPurchase">＋ Log purchase</button><button class="secondary small" id="featureScanReceipt">Scan receipt</button><button class="ghost small" id="featureExportPurchases">Export CSV</button><input type="file" id="featureReceiptFile" accept="image/*" capture="environment" class="hidden"></div>'+
      '<h3>Spending by category · this month</h3>'+
      (categories.length?categories.map(([name,value])=>'<div class="feature-row"><div style="display:flex;justify-content:space-between"><b>'+esc(name)+'</b><span>'+money(value)+'</span></div><div class="feature-bar"><i style="width:'+Math.min(100,monthSpend?value/monthSpend*100:0)+'%"></i></div></div>').join(''):'<p class="feature-muted">No priced purchases recorded this month.</p>')+
      '<h3 style="margin-top:18px">Latest unit prices</h3>'+
      (prices.length?prices.map(x=>{const p=x.p,prior=x.prior,delta=prior&&prior.unit_price!=null?Number(p.unit_price)-Number(prior.unit_price):null;return '<div class="feature-row"><b>'+esc(p.product_name)+'</b><div>'+money(p.unit_price)+' / '+esc(p.unit)+(delta==null?'':' · '+(delta>0?'▲ ':delta<0?'▼ ':'= ')+money(Math.abs(delta))+' vs prior')+'</div><span class="feature-muted">'+new Date(p.purchased_at).toLocaleDateString()+' · '+esc(p.merchant||'Store not recorded')+'</span></div>'}).join(''):'<p class="feature-muted">Price comparisons appear after logging purchases with a unit price.</p>')+
      '<h3 style="margin-top:18px">Recent purchases</h3>'+
      (purchases.length?purchases.slice(0,40).map(p=>'<div class="feature-row"><b>'+esc(p.product_name)+'</b><div>'+p.quantity+' '+esc(p.unit)+' · '+(Number(p.total_price)>0?money(p.total_price):'Price not recorded')+'</div><span class="feature-muted">'+new Date(p.purchased_at).toLocaleDateString()+' · '+esc(p.merchant||'Store not recorded')+'</span></div>').join(''):'<p class="feature-muted">No purchases recorded yet.</p>')+
      '<h3 style="margin-top:18px">Receipts</h3>'+
      (receipts.length?receipts.map(r=>'<div class="feature-row">🧾 <b>'+esc(r.merchant||'Receipt')+'</b><div class="feature-muted">'+new Date(r.purchased_at).toLocaleDateString()+' · '+(r.total==null?'Total unknown':money(r.total))+'</div><button class="ghost small" data-receipt="'+r.id+'">View OCR text</button></div>').join(''):'<p class="feature-muted">No receipts saved yet.</p>');
    $('featureLogPurchase').onclick=showPurchaseForm;
    $('featureScanReceipt').onclick=()=>$('featureReceiptFile').click();
    $('featureExportPurchases').onclick=exportPurchases;
    $('featureReceiptFile').onchange=e=>{if(e.target.files?.[0])processReceipt(e.target.files[0])};
    root.querySelectorAll('[data-receipt]').forEach(b=>b.onclick=()=>viewReceipt(b.dataset.receipt));
  }

  function exportPurchases() {
    const headers=['Date','Product','Quantity','Unit','Unit Price','Total Price','Merchant'];
    const rows=purchases.map(p=>[new Date(p.purchased_at).toISOString().slice(0,10),p.product_name,p.quantity,p.unit,p.unit_price??'',p.total_price,p.merchant||'']);
    const csv=[headers,...rows].map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='home-supply-purchases.csv';document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
  }

  function renderSettings() {
    const root=$('featureSettings'); if(!root)return;
    const times=Array.from({length:96},(_,n)=>String(Math.floor(n/4)).padStart(2,'0')+':'+String((n%4)*15).padStart(2,'0'));
    root.innerHTML='<form id="featureSettingsForm" class="feature-form"><div><label>Time zone</label><select class="feature-input" name="timezone">'+['America/Chicago','America/New_York','America/Denver','America/Los_Angeles','America/Phoenix','America/Anchorage','Pacific/Honolulu'].map(v=>'<option value="'+v+'">'+v+'</option>').join('')+'</select></div><div><label>Reminder time</label><select class="feature-input" name="reminder_time">'+times.map(v=>'<option value="'+v+'">'+v+'</option>').join('')+'</select></div><div><label>Reorder buffer (days)</label><input class="feature-input" name="reorder_buffer_days" type="number" min="1" max="90" required></div><div style="display:flex;align-items:center;padding-top:22px"><label><input name="reminder_enabled" type="checkbox" style="width:auto"> Enable daily reminders</label></div><div class="full"><button class="primary">Save settings</button></div></form><p class="note">Reminder schedule settings will be applied by the scheduled reminder service. The default is 9:00 AM Central.</p>';
    const f=$('featureSettingsForm'); f.timezone.value=settings.timezone;f.reminder_time.value=settings.reminder_time.slice(0,5);f.reorder_buffer_days.value=settings.reorder_buffer_days;f.reminder_enabled.checked=settings.reminder_enabled;
    f.onsubmit=async e=>{e.preventDefault();const p={user_id:getUser().id,timezone:f.timezone.value,reminder_time:f.reminder_time.value,reorder_buffer_days:Number(f.reorder_buffer_days.value),reminder_enabled:f.reminder_enabled.checked,updated_at:new Date().toISOString()};const r=await db.from('user_settings').upsert(p,{onConflict:'user_id'});if(r.error)toast(r.error.message);else{settings={...settings,...p};window.homeSupplySettings=settings;toast('Settings saved')}};
  }

  function showPurchaseForm() {
    const items=getItems();
    const root=$('modalRoot');
    root.innerHTML='<div class="modalback" id="featurePurchaseBack"><form class="modal feature-modal" id="featurePurchaseForm"><h2>Log purchase</h2><div class="feature-form"><div class="full"><label>Inventory item (optional)</label><select class="feature-input" name="item_id"><option value="">General purchase / not in inventory</option>'+items.map(i=>'<option value="'+i.id+'">'+esc(i.name)+'</option>').join('')+'</select></div><div class="full"><label>Purchase description</label><input class="feature-input" name="product_name" required placeholder="Item or product name"></div><div><label>Quantity</label><input class="feature-input" name="quantity" type="number" min="0.001" step="0.001" value="1" required></div><div><label>Unit</label><input class="feature-input" name="unit" value="each" required></div><div><label>Unit price ($)</label><input class="feature-input" name="unit_price" type="number" min="0" step="0.0001" placeholder="Optional"></div><div><label>Store / merchant</label><input class="feature-input" name="merchant" placeholder="Optional"></div><div class="full"><label>Purchase date</label><input class="feature-input" name="purchased_at" type="date" value="'+new Date().toISOString().slice(0,10)+'"></div></div><div class="modalactions"><button type="button" class="ghost" id="featurePurchaseCancel">Cancel</button><button class="primary">Save purchase</button></div></form></div>';
    $('featurePurchaseCancel').onclick=()=>{activeReceiptId=null;root.innerHTML=''};
    $('featurePurchaseBack').onclick=e=>{if(e.target.id==='featurePurchaseBack')root.innerHTML=''};
    const f=$('featurePurchaseForm');
    f.elements.item_id.onchange=()=>{const i=items.find(x=>x.id===f.elements.item_id.value);if(i){f.elements.product_name.value=i.name;f.elements.unit.value=i.unit}};
    f.onsubmit=async e=>{e.preventDefault();const item=items.find(x=>x.id===f.elements.item_id.value);const qty=Number(f.elements.quantity.value),unitPrice=f.elements.unit_price.value===''?null:Number(f.elements.unit_price.value);const date=f.elements.purchased_at.value;const payload={user_id:getUser().id,item_id:item?.id||null,receipt_id:activeReceiptId||null,product_name:f.elements.product_name.value.trim(),quantity:qty,unit:f.elements.unit.value.trim(),unit_price:unitPrice,total_price:unitPrice==null?0:Number((qty*unitPrice).toFixed(2)),merchant:f.elements.merchant.value.trim()||null,purchased_at:date?new Date(date+'T12:00:00').toISOString():new Date().toISOString()};const r=await db.from('purchases').insert(payload);if(r.error){toast(r.error.message);return}if(item){const before=Number(item.quantity),after=Number((before+qty).toFixed(3));const u=await db.from('items').update({quantity:after,last_restocked:new Date().toISOString().slice(0,10),shopping:false}).eq('id',item.id);if(u.error)toast('Purchase saved, but inventory update failed: '+u.error.message);else if(recordEvent)await recordEvent(item,'restock',before,after,'Purchase logged')}root.innerHTML='';activeReceiptId=null;await load();await refreshData();toast('Purchase recorded')};
  }

  async function processReceipt(file) {
    if(file.type==='application/pdf'){toast('Choose a receipt photo; PDF OCR is not enabled yet.');return}
    if(file.size>10*1024*1024){toast('Receipt image must be 10 MB or smaller.');return}
    const u=getUser();if(!u)return;
    let path=u.id+'/'+crypto.randomUUID()+'.'+(file.type.split('/')[1]||'jpg');let uploaded=false;
    try{
      toast('Uploading receipt securely…');
      const up=await db.storage.from('home-supply-receipts').upload(path,file,{contentType:file.type,upsert:false});
      if(up.error)throw up.error;uploaded=true;
      toast('Extracting receipt text. First use may download the OCR engine.');
      const mod=await import('https://cdn.jsdelivr.net/npm/tesseract.js@5/+esm');
      const worker=await mod.createWorker('eng');
      const result=await worker.recognize(file);await worker.terminate();
      const text=result.data.text||'';
      const merchant=prompt('Store / merchant name (optional)','');
      const total=prompt('Receipt total (optional)','');
      if(total!==null&&total.trim()!==''&&(!Number.isFinite(Number(total))||Number(total)<0)){toast('Invalid total; saving the receipt without a total.');total=''}
      const saved=await db.from('receipts').insert({user_id:u.id,storage_path:path,merchant:merchant?.trim()||null,total:total&&total.trim()?Number(total):null,ocr_text:text}).select().single();
      if(saved.error)throw saved.error;
      activeReceiptId=saved.data.id;
      await refreshData();
      $('modalRoot').innerHTML='<div class="modalback" id="featureOcrBack"><div class="modal feature-modal"><h2>Receipt OCR results</h2><p class="feature-muted">Review the recognized text. OCR may misread prices and item descriptions; verify it before using it for records.</p><textarea id="featureOcrText" rows="14" style="width:100%">'+esc(text)+'</textarea><div class="modalactions"><button class="ghost" id="featureOcrClose">Close</button><button class="secondary" id="featureOcrAddPurchase">Add purchase</button><button class="primary" id="featureOcrSave">Save text</button></div></div></div>';
      $('featureOcrClose').onclick=()=>{activeReceiptId=null;$('modalRoot').innerHTML=''};
      $('featureOcrAddPurchase').onclick=()=>{$('modalRoot').innerHTML='';showPurchaseForm()};
      $('featureOcrSave').onclick=async()=>{const x=await db.from('receipts').update({ocr_text:$('featureOcrText').value}).eq('id',saved.data?.id);if(x.error)toast(x.error.message);else{await refreshData();$('modalRoot').innerHTML='';toast('Receipt text updated')}};
      toast('Receipt saved');
    }catch(e){if(uploaded)await db.storage.from('home-supply-receipts').remove([path]);toast('Receipt scan failed: '+(e.message||'Unknown error'))}
  }

  async function viewReceipt(id) {
    const r=receipts.find(x=>x.id===id);if(!r)return;
    $('modalRoot').innerHTML='<div class="modalback" id="featureReceiptBack"><div class="modal feature-modal"><h2>'+esc(r.merchant||'Receipt')+'</h2><p class="feature-muted">'+new Date(r.purchased_at).toLocaleString()+' · '+(r.total==null?'Total unknown':money(r.total))+'</p><textarea rows="14" style="width:100%" readonly>'+esc(r.ocr_text||'No OCR text saved.')+'</textarea><div class="modalactions"><button class="ghost" id="featureReceiptClose">Close</button><button class="secondary" id="featureReceiptOpenImage">Open image</button><button class="primary" id="featureReceiptAddPurchase">Add purchase</button></div></div></div>';
    $('featureReceiptClose').onclick=()=>{activeReceiptId=null;$('modalRoot').innerHTML=''};
    $('featureReceiptOpenImage').onclick=async()=>{if(!r.storage_path){toast('No receipt image is stored');return}const x=await db.storage.from('home-supply-receipts').createSignedUrl(r.storage_path,60);if(x.error)toast(x.error.message);else window.open(x.data.signedUrl,'_blank','noopener')};
    $('featureReceiptAddPurchase').onclick=()=>{activeReceiptId=r.id;$('modalRoot').innerHTML='';showPurchaseForm()};
  }

  async function lookupBarcode(code) {
    code=String(code||'').replace(/\D/g,'');if(code.length<8){toast('Enter a valid barcode');return}
    try{
      const r=await fetch('https://world.openfoodfacts.org/api/v2/product/'+encodeURIComponent(code)+'.json?fields=product_name,brands,categories_tags');
      const j=await r.json();if(j.status!==1||!j.product){toast('No matching product found. Enter the details manually.');return}
      const f=$('form');if(!f)return;f.elements.name.value=j.product.product_name||f.elements.name.value;f.elements.brand.value=j.product.brands||'';f.elements.barcode.value=code;
      const cats=(j.product.categories_tags||[]).join(' ').toLowerCase();if(/beverage|drink|water|juice/.test(cats))f.elements.category.value='Drinks';else if(/food|dairy|snack|cereal|frozen/.test(cats))f.elements.category.value='Food';
      toast('Product found. Review the details before saving.');
    }catch(e){toast('Barcode lookup failed. Enter details manually.')}
  }

  async function scanBarcode() {
    if(!('BarcodeDetector' in window)){const c=prompt('Camera barcode detection is unavailable. Enter the barcode manually:');if(c){const f=$('form');if(f)f.elements.barcode.value=c;await lookupBarcode(c)}return}
    const root=$('scannerRoot')||$('modalRoot');root.innerHTML='<div class="modalback" id="featureScannerBack"><div class="modal feature-modal"><h2>Scan barcode</h2><video id="featureBarcodeVideo" class="scanner-video" autoplay playsinline></video><p class="feature-muted">Hold the barcode inside the camera view.</p><div class="modalactions"><button type="button" class="ghost" id="featureScannerCancel">Cancel</button></div></div></div>';
    let stream,active=true;
    try{
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      const v=$('featureBarcodeVideo');v.srcObject=stream;const detector=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128']});
      const stop=()=>{active=false;if(stream)stream.getTracks().forEach(t=>t.stop());root.innerHTML=''};
      $('featureScannerCancel').onclick=stop;
      const scan=async()=>{if(!active)return;try{const found=await detector.detect(v);if(found.length){const code=found[0].rawValue;stop();const f=$('form');if(f)f.elements.barcode.value=code;await lookupBarcode(code);return}}catch{}requestAnimationFrame(scan)};
      v.onloadedmetadata=()=>scan();
    }catch(e){if(stream)stream.getTracks().forEach(t=>t.stop());root.innerHTML='';toast('Camera permission unavailable. Enter the barcode manually.')}
  }

  function enhanceItemForm() {
    const f=$('form');if(!f||f.dataset.featuresReady)return;
    const qty=f.elements.quantity;if(!qty)return;
    f.dataset.featuresReady='1';
    const box=document.createElement('div');box.className='full';box.innerHTML='<label>Quick-add template</label><select class="feature-input" id="featureTemplate"><option value="">Choose common supply…</option><option value="Toilet paper|Household|🧻|rolls|1|3">Toilet paper</option><option value="Paper towels|Household|🧻|rolls|2|3">Paper towels</option><option value="Laundry detergent|Cleaning|🧺|bottles|14|3">Laundry detergent</option><option value="Dish soap|Cleaning|🧼|bottles|14|3">Dish soap</option><option value="Trash bags|Household|🗑️|boxes|30|3">Trash bags</option><option value="Pull-ups|Personal care|🩲|packs|7|3">Pull-ups</option><option value="Baby wipes|Personal care|🧻|packs|7|3">Baby wipes</option><option value="Milk|Food|🥛|gallons|3|1">Milk</option><option value="Eggs|Food|🥚|dozens|7|2">Eggs</option><option value="Bottled water|Drinks|💧|cases|7|2">Bottled water</option></select><div style="margin-top:10px"><label>Brand</label><input name="brand" class="feature-input" placeholder="Optional"></div><div style="margin-top:10px"><label>Barcode / UPC</label><div style="display:flex;gap:7px"><input name="barcode" id="featureBarcodeInput" class="feature-input" placeholder="Scan or enter barcode"><button type="button" class="feature-icon-button" id="featureScanBarcode">Scan</button></div></div><div style="margin-top:10px"><label>Target stock days</label><input name="target_stock_days" type="number" min="1" max="365" value="'+(settings.reorder_buffer_days||14)+'" class="feature-input"></div>';
    qty.parentElement.parentElement.before(box);
    $('featureTemplate').onchange=()=>{if(!$('featureTemplate').value)return;const a=$('featureTemplate').value.split('|');f.elements.name.value=a[0];f.elements.category.value=a[1];f.elements.emoji.value=a[2];f.elements.unit.value=a[3];f.elements.days_per_unit.value=a[4];f.elements.lead_days.value=a[5]};
    $('featureBarcodeInput').onchange=()=>lookupBarcode($('featureBarcodeInput').value);
    $('featureScanBarcode').onclick=scanBarcode;
  }

  function enhanceItemCards() {
    document.querySelectorAll('#items article.item').forEach(card=>{
      const edit=card.querySelector('[data-edit]'),actions=card.querySelector('.actions');
      if(edit&&actions&&!actions.querySelector('[data-feature-purchase]')){
        const b=document.createElement('button');b.className='ghost small';b.textContent='Log purchase';b.dataset.featurePurchase=edit.dataset.edit;
        b.onclick=()=>showPurchaseFormForItem(b.dataset.featurePurchase);
        actions.insertBefore(b,actions.firstChild);
      }
      const existing=card.querySelector('.feature-bulk-check');
      if(bulkMode&&!existing&&edit){
        const check=document.createElement('input');check.type='checkbox';check.className='feature-bulk-check';check.setAttribute('aria-label','Select item for bulk edit');check.dataset.bulkItem=edit.dataset.edit;
        check.style.cssText='width:20px;height:20px;align-self:flex-start;margin:4px 0 0 2px';
        check.onchange=()=>{if(check.checked)selectedItems.add(check.dataset.bulkItem);else selectedItems.delete(check.dataset.bulkItem);updateBulkCount()};
        card.prepend(check);
      } else if(!bulkMode&&existing){selectedItems.delete(existing.dataset.bulkItem);existing.remove()}
    });
  }

  function setupBulkUI() {
    const controls=document.querySelector('.inventory-controls');
    const heading=document.querySelector('.inventory-heading');
    if(!controls||!heading)return;
    if(!$('bulkToggle')){
      const b=document.createElement('button');b.id='bulkToggle';b.className='ghost small';b.textContent='Bulk edit';controls.append(b);
      b.onclick=()=>{bulkMode=!bulkMode;selectedItems.clear();b.textContent=bulkMode?'Exit bulk edit':'Bulk edit';$('bulkToolbar').classList.toggle('hidden',!bulkMode);enhanceItemCards();updateBulkCount()};
    }
    if(!$('bulkToolbar')){
      const bar=document.createElement('div');bar.id='bulkToolbar';bar.className='feature-actions hidden';bar.innerHTML='<span id="bulkCount" class="feature-muted">0 selected</span><select id="bulkAction" class="feature-input" style="max-width:190px"><option value="category">Set category</option><option value="lead_days">Set check lead days</option><option value="target_stock_days">Set target stock days</option><option value="shopping_on">Add to shopping list</option><option value="shopping_off">Remove from shopping list</option></select><select id="bulkCategory" class="feature-input" style="max-width:150px"><option>Food</option><option>Drinks</option><option>Household</option><option>Personal care</option><option>Cleaning</option><option>Pet supplies</option><option>Other</option></select><input id="bulkNumber" class="feature-input" type="number" min="0" max="365" value="2" style="max-width:100px"><button id="bulkApply" class="primary small">Apply</button>';
      heading.after(bar);
      $('bulkAction').onchange=()=>{const a=$('bulkAction').value;$('bulkCategory').classList.toggle('hidden',a!=='category');$('bulkNumber').classList.toggle('hidden',!['lead_days','target_stock_days'].includes(a))};
      $('bulkAction').dispatchEvent(new Event('change'));
      $('bulkApply').onclick=applyBulk;
    }
  }

  function updateBulkCount(){if($('bulkCount'))$('bulkCount').textContent=selectedItems.size+' selected'}

  async function applyBulk(){
    const ids=Array.from(selectedItems);if(!ids.length){toast('Select at least one item');return}
    const action=$('bulkAction').value;let payload={};
    if(action==='category')payload.category=$('bulkCategory').value;
    if(action==='lead_days'||action==='target_stock_days'){const n=Number($('bulkNumber').value);if(!Number.isFinite(n)||n<(action==='target_stock_days'?1:0)){toast('Enter a valid number');return}payload[action]=n}
    if(action==='shopping_on')payload.shopping=true;
    if(action==='shopping_off')payload.shopping=false;
    const r=await db.from('items').update(payload).in('id',ids);if(r.error){toast(r.error.message);return}
    selectedItems.clear();await load();enhanceItemCards();updateBulkCount();toast('Updated '+ids.length+' items')
  }

  function showPurchaseFormForItem(id) {
    showPurchaseForm();
    const f=$('featurePurchaseForm');if(f){f.elements.item_id.value=id;f.elements.item_id.dispatchEvent(new Event('change'))}
  }

  const originalToast=toast;
  document.addEventListener('click',e=>{if(e.target.closest('[data-tab="reports"]'))setTimeout(renderReports,0);if(e.target.closest('[data-tab="settings"]'))setTimeout(renderSettings,0)});
  const authListener=()=>{if(getUser())refreshData()};
  db.auth.onAuthStateChange(authListener);
  observer=new MutationObserver(()=>{enhanceItemForm();enhanceItemCards()});
  observer.observe($('modalRoot'),{childList:true,subtree:true});
  observer.observe($('items'),{childList:true,subtree:true});
  setupBulkUI();
  try { const saved=localStorage.getItem('home-supply-category-filter'); if(saved&&$('categoryFilter')){$('categoryFilter').value=saved;$('categoryFilter').dispatchEvent(new Event('change',{bubbles:true}))} } catch {}
  document.addEventListener('change',e=>{if(e.target?.id==='categoryFilter'){try{localStorage.setItem('home-supply-category-filter',e.target.value)}catch{}}});
  refreshData();
}
