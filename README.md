# GorClass AI / PTN Smart Board

**Smart Classroom Command Center** — ระบบนิเวศการสอนอัจฉริยะแบบ **3-Screen Ecosystem** (Teacher Controller + Stage Display + Student Mobile) พร้อมหน้า Portal หลัก ออกแบบตามมาตรฐาน PDPA, Role Isolation และ Offline-First Resilience

**Dev By Kru.gorthailand**

---

## หน้าจอและเส้นทางทั้งหมด (Routes)

| Route | Component | หน้าที่และการใช้งาน |
| --- | --- | --- |
| `/` | `LandingPage` | หน้าแรก (Portal) สำหรับเลือกเข้าสู่หน้าจอ Teacher Controller, Stage Display หรือ Student Join |
| `/controller` | `ControllerPage` | หน้าจอแท็บเล็ต / iPad ครู (สร้าง PIN 4 หลัก, Blackout, Lock คำตอบ, Reveal เฉลย, Undo, Multi-phase Timer, สุ่มชื่อไม่ซ้ำ, โพยสอน & Traffic Light ส่วนตัว, เช็กชื่ออัตโนมัติ + Export CSV ปถ.05) |
| `/stage`, `/stage/:pin` | `StagePage` | หน้าจอทีวี / โปรเจกเตอร์หน้าห้องแบบ **Read-Only** (แสดง QR/PIN, นาฬิกาจับเวลา, สุ่มชื่อ, ตัววัดระดับเสียง Web Audio API และโหมดสำรองออฟไลน์ รองรับการระบุ PIN ผ่าน Path หรือ `?pin=`) |
| `/join`, `/join/:pin` | `StudentPage` | หน้าจอมือถือนักเรียนแบบ **ไม่ต้องล็อกอิน** (กรอกหรือรับ PIN ผ่าน Path/`?pin=` + เลขที่ + ชื่อเล่น เช็กชื่ออัตโนมัติ และส่งสัญญาณไฟความเข้าใจ Traffic Light) |

> หมายเหตุ: เส้นทางที่ไม่ตรงกับรายการด้านบนจะ Redirect กลับไปที่ `/` และไฟล์ `vercel.json` รองรับ SPA Routing ทุกเส้นทางเรียบร้อยแล้ว

---

## โหมดการซิงก์และลำดับ Auto-Detect (Sync Modes)

แอปพลิเคชันรองรับ Backend การซิงก์ข้อมูล **4 โหมด** โดยเมื่อ `VITE_SYNC_MODE=auto` (หรือไม่ได้ตั้งค่าไว้) ระบบจะตรวจสอบและเลือกใช้งานอัตโนมัติตามลำดับดังนี้:

1. **`supabase`** — Supabase Cloud (Realtime + Postgres + RLS + Anonymous Auth) เมื่อกำหนดค่า `VITE_SUPABASE_URL` และ Key (`VITE_SUPABASE_PUBLISHABLE_KEY` หรือ `VITE_SUPABASE_ANON_KEY`)
2. **`lan`** — LAN Classroom Server (`ws://<LAN-IP>:4173/ws`) เมื่อตั้งค่า `VITE_LAN_WS_URL` (หรือกำหนดผ่านหน้า UI/URL)
3. **`firebase`** — Firebase Cloud (Firestore + Anonymous Auth) เมื่อกำหนดค่า `VITE_FIREBASE_*` ครบถ้วน
4. **`local`** — Local Browser Sync สำหรับซิงก์ข้ามแท็บในเบราว์เซอร์เครื่องเดียวกัน (ออฟไลน์/ทดสอบ)

### การ Override ผ่าน URL Query Parameters
- **`?sync=<mode>`** — บังคับเลือกโหมดซิงก์ชั่วคราวเฉพาะการเปิดหน้าปัจจุบัน (`auto`, `supabase`, `lan`, `firebase`, `local`) โดยไม่เขียนทับค่าใน `localStorage`
- **`?ws=<ws-url>`** — กำหนด URL ของ WebSocket Server ชั่วคราวเฉพาะแท็บปัจจุบัน (เช่น `?sync=lan&ws=ws://192.168.1.50:4173/ws`) โดยไม่บันทึกลง `localStorage`

### ข้อควรระวังเรื่อง HTTPS Mixed Content ในโหมด LAN
หากเปิดหน้าเว็บผ่าน **`https://`** (เช่น บน Vercel) แล้วพยายามเชื่อมต่อไปยัง LAN WebSocket แบบไม่เข้ารหัส (`ws://<LAN-IP>:4173/ws` ที่ไม่ใช่ `localhost` / `127.0.0.1`) เบราว์เซอร์จะบล็อกการเชื่อมต่อตามกฎ **Mixed Content**
- **วิธีใช้งานที่แนะนำในห้องเรียน:** รัน `npm run lan:start` บนเครื่องครู/เครื่องหน้าห้อง แล้วเปิดใช้งานทุกเครื่องผ่าน HTTP Origin ของเซิร์ฟเวอร์ LAN โดยตรงที่ **`http://<LAN-IP>:4173`** (เช่น `http://<LAN-IP>:4173/controller?sync=lan`) หรือใช้ Secure WebSocket (`wss://`) หากเชื่อมต่อจากหน้า HTTPS

---

## ตัวแปรสภาพแวดล้อมทั้งหมด (Environment Variables)

คัดลอกไฟล์ `.env.example` เป็น `.env` สำหรับค่าฝั่ง Client และตั้งค่า Secrets ฝั่ง Server ตามโหมดที่ใช้งาน

### 1. Client Variables (`.env`)

| Variable | คำอธิบาย |
| --- | --- |
| `VITE_SYNC_MODE` | โหมดการซิงก์: `auto` \| `supabase` \| `lan` \| `firebase` \| `local` (ค่าเริ่มต้น `auto`) |
| `VITE_SUPABASE_URL` | Project URL จาก Supabase (Project Settings → API) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase Publishable Key (คีย์สาธารณะแบบใหม่) |
| `VITE_SUPABASE_ANON_KEY` | Supabase `anon` public key (ใช้แทนหรือร่วมกับ `VITE_SUPABASE_PUBLISHABLE_KEY`) |
| `VITE_LAN_WS_URL` | WebSocket URL ของ LAN Server (ไม่บังคับ; ค่าเริ่มต้นใช้ `/ws` ของ Origin ปัจจุบัน) |
| `VITE_FIREBASE_API_KEY` | Firebase Web App API Key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth Domain |
| `VITE_FIREBASE_PROJECT_ID` | Firebase Project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase Storage Bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase Messaging Sender ID |
| `VITE_FIREBASE_APP_ID` | Firebase App ID |
| `VITE_AI_PROXY_URL` | URL ของ Backend AI Proxy (เช่น Supabase Edge Function `ai-proxy`) โดยไม่เก็บ API Key ฝั่ง Client |

### 2. Server & Edge Function Secrets

- **Supabase Edge Function (`supabase/functions/ai-proxy`)** — ตั้งค่าด้วย `supabase secrets set`:
  - `GEMINI_API_KEY` *(จำเป็น)* — Google Gemini API Key ฝั่ง Server
  - `ALLOWED_ORIGIN` *(จำเป็น)* — Origin ที่อนุญาตให้เรียกใช้งาน (CORS) เช่น `https://your-app.vercel.app`
  - `GEMINI_MODEL` *(ไม่บังคับ)* — ชื่อโมเดล Gemini ที่ต้องการระบุเพิ่มเติม
- **LAN Classroom Server (`server/lanServer.mjs`)**:
  - `PORT` *(ไม่บังคับ)* — พอร์ตสำหรับ HTTP + WebSocket Server (ค่าเริ่มต้น **`4173`**)

---

## การ Deploy ขึ้น Vercel + Supabase (ฟรี ไม่ต้องผูกบัตรเครดิต)

### 1. ตั้งค่า Supabase (ฟรี)
1. สร้างโปรเจกต์ใหม่ที่ [Supabase](https://supabase.com/)
2. เปิด **SQL Editor** แล้วรันสคริปต์ทั้งหมดจากไฟล์ `supabase/schema.sql`
3. ไปที่ **Authentication → Providers → Anonymous Sign-Ins** แล้วกดเปิดใช้งาน (**Enable**)
4. คัดลอกค่า **Project URL** และ **Publishable / anon public key** จาก **Project Settings → API**
5. *(หากใช้งาน AI Proxy)* Deploy `supabase/functions/ai-proxy` และตั้งค่า Secrets (`GEMINI_API_KEY`, `ALLOWED_ORIGIN`, และ `GEMINI_MODEL` หากต้องการ)

### 2. นำเข้า (Import) โปรเจกต์ขึ้น Vercel
1. Import Repository นี้ใน [Vercel](https://vercel.com/) (Framework Preset: `Vite`)
2. เพิ่ม **Environment Variables** ใน Vercel Project Settings:
   - `VITE_SYNC_MODE` = `supabase`
   - `VITE_SUPABASE_URL` = *(Project URL จาก Supabase)*
   - `VITE_SUPABASE_PUBLISHABLE_KEY` หรือ `VITE_SUPABASE_ANON_KEY` = *(คีย์สาธารณะจาก Supabase)*
   - `VITE_AI_PROXY_URL` = *(URL ของ Edge Function `ai-proxy` หากใช้งาน AI)*
3. กด **Deploy**

---

## โหมดเสริม: LAN Classroom Server (ใช้ในวง Wi-Fi ห้องเรียนโดยไม่ต่อเน็ต)

```bash
npm install
npm run lan:start
```

คำสั่ง `lan:start` จะ Build ไฟล์ใน `dist/` แล้วรัน `server/lanServer.mjs` บนพอร์ต `4173` (เปลี่ยนได้ผ่าน `PORT`) พร้อมแสดงลิงก์ IP ในวง Wi-Fi เช่น:
- `http://<LAN-IP>:4173/controller?sync=lan`
- `http://<LAN-IP>:4173/stage?sync=lan`
- `http://<LAN-IP>:4173/join?sync=lan`

---

## คำสั่งทั้งหมด (Scripts)

| Command | Script จริง | คำอธิบาย |
| --- | --- | --- |
| `npm run dev` | `vite` | รันเซิร์ฟเวอร์พัฒนา (Vite Dev Server) |
| `npm run dev:host` | `vite --host` | รันเซิร์ฟเวอร์พัฒนาแบบเปิดให้เครื่องอื่นในวงเครือข่ายเข้าถึงได้ |
| `npm run lan:server` | `node server/lanServer.mjs` | รัน LAN WebSocket + Static Server ทันทีโดยใช้ไฟล์ที่ Build ไว้แล้วใน `dist/` |
| `npm run lan:start` | `npm run build && node server/lanServer.mjs` | Build โปรเจกต์และรัน LAN Classroom Server ในขั้นตอนเดียว |
| `npm run preview` | `vite preview` | ทดสอบพรีวิวไฟล์ Production Build จาก `dist/` |
| `npm test` | `vitest run` | รันชุดทดสอบ Unit & Integration Tests (Vitest) |
| `npm run typecheck` | `tsc --noEmit` | ตรวจสอบ TypeScript ทั้งโปรเจกต์โดยไม่สร้างไฟล์ Build |
| `npm run build` | `tsc -b && vite build` | ตรวจสอบ TypeScript และสร้าง Production Build ใน `dist/` |
