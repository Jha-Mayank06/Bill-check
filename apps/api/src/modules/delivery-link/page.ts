/**
 * The page a hired / outside driver opens from the WhatsApp link. Plain HTML + JS (no build step),
 * so it works in any phone browser. Script is served from /d/page.js because helmet's CSP blocks
 * inline scripts. Text is in Hindi and English.
 */
export const PAGE_HTML = `<!doctype html>
<html lang="hi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Anand Marble · Delivery</title>
<style>
  :root { --blue:#1F3F9A; --blue-dark:#162E73; --red:#D7262E; --text:#1C1917; --muted:#78716C; --line:#E7E5E4; --ok:#15803D; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Devanagari", sans-serif; background:#F5F5F4; color:var(--text); }
  header { background:var(--blue); color:#fff; padding:16px; border-bottom:4px solid var(--red); }
  header b { font-size:19px; display:block; }
  header span { opacity:.9; font-size:14px; }
  main { padding:14px; max-width:560px; margin:0 auto; }
  .card { background:#fff; border:1px solid var(--line); border-radius:14px; padding:14px; margin-bottom:12px; }
  .name { font-size:20px; font-weight:800; }
  .muted { color:var(--muted); font-size:14px; }
  .row { display:flex; gap:10px; align-items:center; padding:8px 0; border-top:1px solid var(--line); }
  .row:first-of-type { border-top:0; }
  .row a { color:var(--blue); font-weight:600; text-decoration:none; }
  .items div { display:flex; justify-content:space-between; padding:6px 0; border-top:1px solid var(--line); }
  .items div:first-child { border-top:0; }
  button { width:100%; min-height:60px; border:0; border-radius:14px; background:var(--blue); color:#fff; font-size:18px; font-weight:700; margin-top:10px; }
  button.secondary { background:#fff; color:var(--blue); border:1.5px solid var(--blue); min-height:44px; font-size:15px; }
  button:disabled { opacity:.5; }
  label { display:block; font-weight:600; margin:12px 0 6px; }
  input[type=text] { width:100%; padding:12px; font-size:16px; border:1px solid #D6D3D1; border-radius:10px; }
  .photo { display:block; border:1.5px dashed #A8A29E; border-radius:12px; padding:18px; text-align:center; color:var(--muted); background:#FAFAF9; }
  .photo img { max-width:100%; border-radius:10px; }
  canvas { width:100%; height:180px; border:1.5px dashed #A8A29E; border-radius:12px; background:#fff; touch-action:none; }
  .err { background:#FEE2E2; color:#B91C1C; padding:12px; border-radius:10px; margin-bottom:12px; font-weight:600; }
  .done { text-align:center; padding:30px 14px; }
  .done .tick { font-size:56px; color:var(--ok); }
  .hidden { display:none; }
</style>
</head>
<body>
<header><b>Anand Marble · Delivery</b><span>डिलीवरी · Bill Check</span></header>
<main>
  <div id="error" class="err hidden"></div>
  <div id="loading" class="muted">Loading… / लोड हो रहा है…</div>
  <div id="bill" class="hidden">
    <div class="card">
      <div class="name" id="party"></div>
      <div class="muted" id="billno"></div>
      <div class="row" id="phoneRow">📞 <a id="phone"></a></div>
      <div class="row" id="addrRow">📍 <a id="addr" target="_blank" rel="noopener"></a></div>
      <div class="row">🚚 <span id="vehicle"></span></div>
    </div>
    <div class="card items" id="items"></div>

    <div id="stepLeave" class="hidden">
      <button id="leaveBtn">Leaving for delivery<br><small>डिलीवरी के लिए निकल रहे हैं</small></button>
    </div>

    <div id="stepDeliver" class="hidden card">
      <b>Proof of delivery / डिलीवरी का सबूत</b>
      <label for="photoInput">1. Photo of the goods at the site / सामान की फोटो</label>
      <label class="photo" id="photoBox"><span id="photoHint">Tap to take photo / फोटो लें</span>
        <input id="photoInput" type="file" accept="image/*" capture="environment" class="hidden">
      </label>
      <label>2. Customer signature / ग्राहक के हस्ताक्षर</label>
      <canvas id="sign"></canvas>
      <button class="secondary" id="clearSign" type="button">Clear / मिटाएं</button>
      <label for="receiver">3. Received by (optional) / किसने लिया</label>
      <input id="receiver" type="text" maxlength="100" placeholder="Name / नाम">
      <button id="deliverBtn">Delivered / डिलीवर हो गया</button>
    </div>

    <div id="stepDone" class="hidden card done">
      <div class="tick">✓</div>
      <div class="name">Delivered / डिलीवर हो गया</div>
      <p class="muted">Thank you. The shop can see it now. / धन्यवाद।</p>
    </div>
  </div>
</main>
<script src="/d/page.js" defer></script>
</body>
</html>`;

export const PAGE_JS = `(function () {
  var token = location.pathname.split('/').pop();
  var api = '/api/v1/public/delivery/' + encodeURIComponent(token);
  var $ = function (id) { return document.getElementById(id); };
  var photoBlob = null, signed = false;

  function show(id, on) { $(id).classList.toggle('hidden', !on); }
  function error(msg) { $('error').textContent = msg; show('error', !!msg); window.scrollTo(0, 0); }

  function call(method, path, body) {
    return fetch(api + path, { method: method, body: body }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error((j.error && j.error.message) || 'Something went wrong. Try again. / फिर से कोशिश करें।');
        return j.bill;
      });
    });
  }

  function render(b) {
    show('loading', false); show('bill', true);
    $('party').textContent = b.partyName;
    $('billno').textContent = b.billNo + ' · ' + b.uniqueCode;
    show('phoneRow', !!b.partyPhone);
    if (b.partyPhone) { $('phone').textContent = b.partyPhone; $('phone').href = 'tel:' + b.partyPhone; }
    show('addrRow', !!b.address);
    if (b.address) { $('addr').textContent = b.address; $('addr').href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(b.address); }
    $('vehicle').textContent = b.vehicleNo + (b.driverName ? ' · ' + b.driverName : '');
    var items = $('items'); items.textContent = '';
    (b.items || []).forEach(function (it) {
      var row = document.createElement('div');
      var n = document.createElement('span'); n.textContent = it.name;
      var q = document.createElement('b'); q.textContent = it.qty + ' ' + (it.unit || '');
      row.appendChild(n); row.appendChild(q); items.appendChild(row);
    });
    show('stepLeave', b.status === 'ASSIGNED' || b.status === 'LOADED');
    show('stepDeliver', b.status === 'LEFT');
    show('stepDone', b.status === 'DELIVERED');
    if (b.status === 'LEFT') setupCanvas();
  }

  $('leaveBtn').onclick = function () {
    error(''); this.disabled = true; var btn = this;
    call('POST', '/left').then(render, function (e) { error(e.message); }).then(function () { btn.disabled = false; });
  };

  // Photo: shrink on the phone so it uploads quickly on a weak network.
  $('photoInput').onchange = function () {
    var f = this.files && this.files[0]; if (!f) return;
    var img = new Image();
    var reader = new FileReader();
    reader.onload = function () {
      img.onload = function () {
        var scale = Math.min(1, 1600 / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (blob) { photoBlob = blob; }, 'image/jpeg', 0.8);
        var prev = document.createElement('img'); prev.src = c.toDataURL('image/jpeg', 0.6);
        $('photoBox').replaceChildren(prev, $('photoInput'));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(f);
  };

  var ctx = null;
  function setupCanvas() {
    if (ctx) return;
    var c = $('sign'), ratio = window.devicePixelRatio || 1;
    c.width = c.clientWidth * ratio; c.height = c.clientHeight * ratio;
    ctx = c.getContext('2d'); ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.strokeStyle = '#111';
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    var drawing = false;
    function pos(e) { var r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    c.onpointerdown = function (e) { drawing = true; c.setPointerCapture(e.pointerId); var p = pos(e); ctx.beginPath(); ctx.moveTo(p[0], p[1]); };
    c.onpointermove = function (e) { if (!drawing) return; var p = pos(e); ctx.lineTo(p[0], p[1]); ctx.stroke(); signed = true; };
    c.onpointerup = c.onpointercancel = function () { drawing = false; };
    $('clearSign').onclick = function () { ctx.fillRect(0, 0, c.width, c.height); signed = false; };
  }

  $('deliverBtn').onclick = function () {
    error('');
    if (!photoBlob) return error('Take a photo of the goods first. / पहले फोटो लें।');
    if (!signed) return error('Ask the customer to sign. / ग्राहक से हस्ताक्षर करवाएं।');
    var btn = this; btn.disabled = true;
    $('sign').toBlob(function (sig) {
      var fd = new FormData();
      fd.append('photo', photoBlob, 'photo.jpg');
      fd.append('signature', sig, 'signature.png');
      if ($('receiver').value.trim()) fd.append('receivedByName', $('receiver').value.trim());
      call('POST', '/deliver', fd).then(render, function (e) { error(e.message); }).then(function () { btn.disabled = false; });
    }, 'image/png');
  };

  call('GET', '').then(render, function (e) { show('loading', false); error(e.message); });
})();`;
