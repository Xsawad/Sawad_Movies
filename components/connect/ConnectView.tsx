"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Device = { ip: string; url: string; name: string; ms: number; self: boolean };

const SAVED_KEY = "ct_host";

function normalizeHost(raw: string): string | null {
  const value = raw.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  if (!value) return null;
  const withPort = /:\d+$/.test(value) ? value : `${value}:3000`;
  const ipLike = /^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/;
  const hostLike = /^[a-z0-9-]+(\.[a-z0-9-]+)+[.:\d]*$/i;
  if (!ipLike.test(withPort) && !hostLike.test(withPort)) return null;
  if (ipLike.test(withPort)) {
    const parts = withPort.split(":")[0].split(".").map(Number);
    if (parts.some((part) => part < 0 || part > 255)) return null;
  }
  return `http://${withPort}`;
}

export function ConnectView() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [scanning, setScanning] = useState(true);
  const [scanned, setScanned] = useState(false);
  const [manual, setManual] = useState("");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [installReady, setInstallReady] = useState(false);
  const deployRef = useRef<{ prompt: () => Promise<void> } | null>(null);
  const alive = useRef(true);

  const scan = useCallback(async (force = false) => {
    setScanning(true);
    setNote("");
    try {
      const res = await fetch(`/api/discover${force ? "?force=1" : ""}`, { cache: "no-store" });
      const json = (await res.json()) as { ok?: boolean; devices?: Device[] };
      if (!alive.current) return;
      setDevices(json.devices ?? []);
      setScanned(true);
      if (!json.ok) setNote("تعذّر إكمال المسح — أعد المحاولة");
    } catch {
      if (!alive.current) return;
      setDevices([]);
      setScanned(true);
      setNote("تعذّر الوصول إلى مسح الشبكة");
    } finally {
      if (alive.current) setScanning(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    setSaved(window.localStorage.getItem(SAVED_KEY));
    scan(false);
    const handler = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as Event & { prompt: () => Promise<void> };
      deployRef.current = promptEvent;
      setInstallReady(true);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => {
      alive.current = false;
      window.removeEventListener("beforeinstallprompt", handler);
    };
  }, [scan]);

  const open = (url: string) => {
    window.location.href = url;
  };

  const remember = (url: string) => {
    window.localStorage.setItem(SAVED_KEY, url);
    setSaved(url);
    setNote("حُفظ الجهاز كافتراضي على هذا الهاتف");
  };

  const manualUrl = normalizeHost(manual);

  const install = async () => {
    const prompt = deployRef.current;
    if (!prompt) {
      setNote("افتح الموقع من Chrome على أندرويد ثم اختر «إضافة إلى الشاشة الرئيسية»");
      return;
    }
    await prompt.prompt();
    setInstallReady(false);
  };

  const selfDevice = devices.find((device) => device.self);

  return (
    <div className="cx">
      <style>{css}</style>

      <header className="cx-head">
        <div className="cx-brand">
          <span className="cx-logo">CT</span>
          <div>
            <h1>الاتصال الذكي بالشبكة</h1>
            <p>يجد جهاز Sawad Movies على شبكتك ويتصل به بضغطة واحدة</p>
          </div>
        </div>
        <button className="cx-ghost" type="button" onClick={() => scan(true)} disabled={scanning}>
          {scanning ? <span className="cx-spin" /> : <span className="cx-ic" aria-hidden />}
          <span>تحديث البحث</span>
        </button>
      </header>

      <section className="cx-radar-wrap">
        <div className={`cx-radar${scanning ? " is-scanning" : ""}`}>
          <span className="cx-ring r1" />
          <span className="cx-ring r2" />
          <span className="cx-ring r3" />
          <span className="cx-sweep" />
          <span className="cx-core">
            {scanning ? <span className="cx-spin big" /> : <span className="cx-count">{devices.length}</span>}
          </span>
          {!scanning &&
            devices.slice(0, 4).map((device, index) => (
              <span
                key={device.ip}
                className={`cx-blip b${index + 1}${device.self ? " self" : ""}`}
                title={`${device.name} — ${device.ip}`}
              />
            ))}
        </div>
        <div className="cx-radar-side">
          <div className="cx-stat">
            <span className="cx-k">أجهزة وجدت</span>
            <strong>{scanning ? "—" : devices.length}</strong>
          </div>
          <div className="cx-stat">
            <span className="cx-k">هذا الجهاز</span>
            <strong className="small">{selfDevice ? selfDevice.ip : "غير معروف"}</strong>
          </div>
          <div className="cx-stat">
            <span className="cx-k">المنفذ</span>
            <strong className="small">3000</strong>
          </div>
        </div>
      </section>

      <section className="cx-block">
        <div className="cx-block-head">
          <h2>الأجهزة على الشبكة</h2>
          {scanning ? <span className="cx-spin" /> : <span className="cx-tag">{devices.length}</span>}
        </div>

        {scanning && devices.length === 0 && (
          <div className="cx-skeletons">
            <span />
            <span />
            <span />
          </div>
        )}

        {!scanning && devices.length === 0 && (
          <div className="cx-empty">
            <span className="cx-empty-ic" aria-hidden />
            <h3>لم نجد جهازًا يشغّل Sawad Movies</h3>
            <p>تأكد أن الجهاز يعمل، وأن هاتفك على نفس شبكة الواي فاي، ثم أعد البحث.</p>
            <div className="cx-row">
              <button className="cx-primary" type="button" onClick={() => scan(true)}>
                بحث مرة أخرى
              </button>
              <button className="cx-ghost" type="button" onClick={() => scan(false)}>
                بحث سريع
              </button>
            </div>
          </div>
        )}

        {devices.length > 0 && (
          <ul className="cx-list">
            {devices.map((device) => (
              <li key={device.ip} className={device.self ? "is-self" : ""}>
                <span className="cx-device-ic" aria-hidden />
                <div className="cx-device-meta">
                  <strong>{device.name}</strong>
                  <span className="cx-ip" dir="ltr">
                    {device.ip}:3000
                  </span>
                </div>
                <span className="cx-lat">{device.ms}ms</span>
                {device.self && <span className="cx-badge">هذا الجهاز</span>}
                <div className="cx-device-actions">
                  <button className="cx-primary slim" type="button" onClick={() => open(device.url)}>
                    اتصال
                  </button>
                  <button className="cx-ghost slim" type="button" onClick={() => remember(device.url)}>
                    افتراضي
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {saved && (
        <div className="cx-saved">
          <div>
            <span className="cx-k">الجهاز المحفوظ</span>
            <strong dir="ltr">{saved.replace(/^https?:\/\//, "")}</strong>
          </div>
          <div className="cx-row">
            <button className="cx-primary slim" type="button" onClick={() => open(saved)}>
              افتح
            </button>
            <button
              className="cx-ghost slim"
              type="button"
              onClick={() => {
                window.localStorage.removeItem(SAVED_KEY);
                setSaved(null);
                setNote("أُزيل الجهاز المحفوظ");
              }}
            >
              إزالة
            </button>
          </div>
        </div>
      )}

      <section className="cx-block">
        <div className="cx-block-head">
          <h2>إدخال عنوان يدوي</h2>
        </div>
        <p className="cx-hint">إذا لم يظهر الجهاز، اكتب عنوانه كما يظهر على شاشته.</p>
        <div className="cx-manual">
          <span className="cx-prefix" dir="ltr">
            http://
          </span>
          <input
            dir="ltr"
            inputMode="numeric"
            placeholder="192.168.0.104:3000"
            value={manual}
            onChange={(event) => setManual(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && manualUrl) open(manualUrl);
            }}
          />
          <button className="cx-primary slim" type="button" disabled={!manualUrl} onClick={() => manualUrl && open(manualUrl)}>
            اتصال
          </button>
          <button
            className="cx-ghost slim"
            type="button"
            disabled={!manualUrl}
            onClick={() => manualUrl && remember(manualUrl)}
          >
            حفظ
          </button>
        </div>
      </section>

      <section className="cx-install">
        <div>
          <h2>ثبّت التطبيق على أندرويد</h2>
          <p>أيقونة على الشاشة الرئيسية، شاشة كاملة بلا شريط متصفح، وفتح أسرع.</p>
        </div>
        <button className="cx-primary" type="button" onClick={install}>
          {installReady ? "تثبيت الآن" : "كيف أثبّت؟"}
        </button>
      </section>

      <ul className="cx-tips">
        <li>الهاتف والجهاز يجب أن يكونا على نفس شبكة الواي فاي.</li>
        <li>إذا تغيّر عنوان الجهاز، يكتشفه البحث تلقائيًا من جديد.</li>
        <li>افتح عنوان الجهاز من Chrome لتحصل على المايك والغرف بكل خصائصها.</li>
      </ul>

      {note && <p className="cx-note">{note}</p>}
    </div>
  );
}

const css = `
.cx { max-width: 1080px; margin: 0 auto; padding: 34px 20px 90px; color: #f4f5f7; }
.cx * { box-sizing: border-box; }
.cx-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 22px; }
.cx-brand { display: flex; gap: 14px; align-items: center; }
.cx-logo { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; font-weight: 900; letter-spacing: -.5px;
  background: linear-gradient(150deg, #e50914, #7d0710); color: #fff; box-shadow: 0 16px 40px -18px rgba(229,9,20,.95); }
.cx-brand h1 { font-size: 22px; margin: 0 0 5px; font-weight: 800; }
.cx-brand p { margin: 0; font-size: 12.5px; color: #9aa1ad; }
.cx button { font-family: inherit; cursor: pointer; border: 0; }
.cx button:disabled { opacity: .55; cursor: default; }
.cx-primary { background: linear-gradient(160deg, #e50914, #b1070f); color: #fff; font-weight: 800; font-size: 13px;
  padding: 12px 20px; border-radius: 12px; display: inline-flex; align-items: center; gap: 8px;
  box-shadow: 0 14px 30px -16px rgba(229,9,20,.9); }
.cx-primary.slim, .cx-ghost.slim { padding: 9px 14px; font-size: 12px; border-radius: 10px; }
.cx-ghost { background: #14161b; border: 1px solid #24272f; color: #cfd3da; font-weight: 700; font-size: 12.5px;
  padding: 11px 16px; border-radius: 12px; display: inline-flex; align-items: center; gap: 9px; }
.cx-ghost:hover { border-color: #343843; color: #fff; }
.cx-spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(255,255,255,.18); border-top-color: #fff; animation: cxspin .8s linear infinite; display: inline-block; }
.cx-spin.big { width: 26px; height: 26px; border-width: 2.5px; border-top-color: #e50914; }
@keyframes cxspin { to { transform: rotate(360deg); } }
.cx-ic { width: 14px; height: 14px; border: 2px solid #cfd3da; border-radius: 50%; position: relative; }
.cx-radar-wrap { display: grid; grid-template-columns: minmax(0, 1fr) 190px; gap: 18px; background: linear-gradient(155deg, #101216, #0a0b0e);
  border: 1px solid #1b1e25; border-radius: 22px; padding: 22px; margin-bottom: 18px; }
.cx-radar { position: relative; aspect-ratio: 1 / 1; width: 100%; max-width: 320px; margin: 0 auto; border-radius: 50%;
  background: radial-gradient(circle at 50% 50%, rgba(229,9,20,.10), rgba(10,11,14,.9) 62%); overflow: hidden; }
.cx-ring { position: absolute; inset: 50% auto auto 50%; transform: translate(-50%,-50%); border: 1px solid rgba(255,255,255,.07); border-radius: 50%; }
.cx-ring.r1 { width: 34%; height: 34%; } .cx-ring.r2 { width: 64%; height: 64%; } .cx-ring.r3 { width: 94%; height: 94%; }
.cx-sweep { position: absolute; inset: 0; border-radius: 50%; opacity: 0; transition: opacity .4s;
  background: conic-gradient(from 0deg, rgba(229,9,20,.42), rgba(229,9,20,.06) 28%, transparent 46%); }
.is-scanning .cx-sweep { opacity: 1; animation: cxsweep 2.4s linear infinite; }
@keyframes cxsweep { to { transform: rotate(360deg); } }
.cx-core { position: absolute; inset: 50% auto auto 50%; transform: translate(-50%,-50%); width: 58px; height: 58px; border-radius: 50%;
  background: #0b0c10; border: 1px solid #23262e; display: grid; place-items: center; }
.cx-count { font-weight: 900; font-size: 20px; color: #fff; }
.cx-blip { position: absolute; width: 9px; height: 9px; border-radius: 50%; background: #e50914; box-shadow: 0 0 0 4px rgba(229,9,20,.18); }
.cx-blip.self { background: #35d07f; box-shadow: 0 0 0 4px rgba(53,208,127,.18); }
.cx-blip.b1 { top: 28%; right: 24%; } .cx-blip.b2 { bottom: 30%; left: 26%; } .cx-blip.b3 { top: 44%; left: 16%; } .cx-blip.b4 { bottom: 18%; right: 32%; }
.cx-radar-side { display: grid; gap: 10px; align-content: center; }
.cx-stat { background: #0e1014; border: 1px solid #1b1e25; border-radius: 14px; padding: 12px 14px; }
.cx-k { display: block; font-size: 10.5px; color: #7d838f; margin-bottom: 5px; letter-spacing: .3px; }
.cx-stat strong { font-size: 19px; font-weight: 800; }
.cx-stat strong.small { font-size: 13px; font-weight: 700; color: #e6e8ec; }
.cx-block { background: #0c0d11; border: 1px solid #191c22; border-radius: 20px; padding: 18px 20px; margin-bottom: 16px; }
.cx-block-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
.cx-block-head h2 { margin: 0; font-size: 15px; font-weight: 800; }
.cx-tag { font-size: 11.5px; font-weight: 800; color: #9aa1ad; background: #16191f; border: 1px solid #23262e; padding: 3px 9px; border-radius: 999px; }
.cx-skeletons { display: grid; gap: 9px; }
.cx-skeletons span { display: block; height: 62px; border-radius: 14px; background: linear-gradient(90deg, #12141a, #191c23, #12141a); background-size: 200% 100%; animation: cxshimmer 1.3s linear infinite; }
@keyframes cxshimmer { to { background-position: -200% 0; } }
.cx-empty { text-align: center; padding: 26px 10px 12px; }
.cx-empty-ic { display: block; width: 46px; height: 46px; margin: 0 auto 14px; border-radius: 14px; border: 1px solid #262a33;
  background: radial-gradient(circle at 50% 40%, rgba(229,9,20,.25), transparent 70%); position: relative; }
.cx-empty-ic::after { content: ""; position: absolute; inset: 0; margin: auto; width: 10px; height: 10px; border-radius: 50%; background: #e50914; }
.cx-empty h3 { margin: 0 0 8px; font-size: 15px; }
.cx-empty p { margin: 0 auto 18px; max-width: 380px; font-size: 12.5px; color: #9aa1ad; line-height: 1.9; }
.cx-row { display: flex; gap: 9px; justify-content: center; flex-wrap: wrap; }
.cx-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 9px; }
.cx-list li { display: flex; align-items: center; gap: 12px; background: #0f1115; border: 1px solid #1d2027; border-radius: 15px; padding: 12px 14px; flex-wrap: wrap; }
.cx-list li.is-self { border-color: rgba(53,208,127,.36); background: linear-gradient(100deg, rgba(53,208,127,.08), #0f1115 42%); }
.cx-device-ic { width: 34px; height: 34px; border-radius: 11px; background: #171a21; border: 1px solid #24272f; position: relative; flex: none; }
.cx-device-ic::after { content: ""; position: absolute; inset: 9px 7px; border: 1.5px solid #8b929e; border-radius: 3px; }
.cx-device-meta { display: grid; gap: 3px; min-width: 0; flex: 1; }
.cx-device-meta strong { font-size: 13.5px; }
.cx-ip { font-size: 11.5px; color: #8b929e; font-variant-numeric: tabular-nums; }
.cx-lat { font-size: 11px; font-weight: 700; color: #9aa1ad; background: #16191f; border: 1px solid #23262e; padding: 3px 8px; border-radius: 999px; }
.cx-badge { font-size: 10.5px; font-weight: 800; color: #35d07f; border: 1px solid rgba(53,208,127,.4); background: rgba(53,208,127,.1); padding: 3px 8px; border-radius: 999px; }
.cx-device-actions { display: flex; gap: 7px; margin-inline-start: auto; }
.cx-saved { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; background: #0c0d11;
  border: 1px solid #191c22; border-radius: 18px; padding: 14px 18px; margin-bottom: 16px; }
.cx-saved strong { font-size: 13.5px; font-variant-numeric: tabular-nums; }
.cx-hint { margin: 0 0 12px; font-size: 12.5px; color: #9aa1ad; }
.cx-manual { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; background: #0f1115; border: 1px solid #1d2027; border-radius: 14px; padding: 8px 10px; }
.cx-prefix { font-size: 12.5px; color: #6f7683; padding-inline-start: 4px; }
.cx-manual input { flex: 1; min-width: 150px; background: transparent; border: 0; outline: 0; color: #f4f5f7; font-size: 13.5px; font-family: inherit; padding: 7px 4px; }
.cx-manual input::placeholder { color: #565c67; }
.cx-install { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; background: linear-gradient(120deg, rgba(229,9,20,.16), rgba(10,11,14,.6) 60%), #0b0c0f;
  border: 1px solid rgba(229,9,20,.24); border-radius: 20px; padding: 18px 20px; margin-bottom: 16px; }
.cx-install h2 { margin: 0 0 6px; font-size: 15px; }
.cx-install p { margin: 0; font-size: 12.5px; color: #a9aeb8; }
.cx-tips { margin: 0; padding: 0 18px 0 0; display: grid; gap: 7px; font-size: 12px; color: #7d838f; list-style: none; }
.cx-tips li { position: relative; padding-inline-start: 14px; }
.cx-tips li::before { content: ""; position: absolute; inset-inline-start: 0; top: 7px; width: 5px; height: 5px; border-radius: 50%; background: #e50914; }
.cx-note { margin: 14px 0 0; font-size: 12px; color: #d7a2a2; }
@media (max-width: 720px) {
  .cx { padding: 22px 14px 80px; }
  .cx-radar-wrap { grid-template-columns: 1fr; }
  .cx-radar-side { grid-template-columns: repeat(3, minmax(0,1fr)); }
  .cx-radar { max-width: 250px; }
  .cx-device-actions { margin-inline-start: 0; width: 100%; }
  .cx-device-actions button { flex: 1; }
}
`;
